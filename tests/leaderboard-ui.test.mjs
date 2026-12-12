import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {leaderboardPage,donationAdmin} from '../scripts/leaderboard-template.mjs';
import {honoursRows,donationHistory} from '../src/leaderboard-ui.js';

const plugin={name:'account-fixture',setup(b){b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const account=globalThis.fixture.account,ready=Promise.resolve(),rpc=(...args)=>globalThis.fixture.rpc(...args);'}));}};
const [page,admin]=await Promise.all(['src/leaderboards.js','src/donation-admin.js'].map(async entry=>(await build({entryPoints:[entry],bundle:true,write:false,format:'esm',plugins:[plugin]})).outputFiles[0].text));
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setTimeout(r,0));};
const board={total:1,rows:[{rank:1,name:'Reader',avatar:'moon',points:100,badges:3}],my_rank:null};
const support={total:1,amountMinor:1500,listedMinor:500,rows:[{rank:1,name:'Supporter',avatar:'star',amountMinor:500,donations:1}],my_rank:null};
async function fixture(t,signedIn=false){
 const dom=new JSDOM(leaderboardPage()[2],{url:'https://draconia.example/leaderboards',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,calls=[],account={loading:false,user:signedIn?{id:'one'}:null,profile:signedIn?{display_name:'Reader'}:null};
 const f={account,async rpc(name,args){calls.push([name,args]);if(name==='portal_leaderboard_page')return board;if(name==='donation_leaderboard')return support;if(name==='portal_achievement_summary')return {points:100,leaderboard_public:true};if(name==='donation_my_support')return {public:false,amountMinor:500,claims:[{id:'claim-one',status:'requested',reference:'PRIVATE-RECEIPT',note:'',amountMinor:null}]};}};
 w.fixture=f;await w.eval('(async()=>{'+page+'})()');return {w,doc:w.document,f,calls};
}
test('public boards switch between all-time and monthly, report unlisted money, and escape all member content',async t=>{
 const {doc,calls}=await fixture(t);assert.match(doc.querySelector('#honours-rows').textContent,/Reader/);
 doc.querySelector('[data-board=donations]').click();await settle();assert.match(doc.querySelector('#honours-rows').textContent,/Supporter/);assert.equal(doc.querySelector('#honours-stat-3').textContent,'$10');assert.equal(doc.querySelector('#donation-linking').hidden,true);
 doc.querySelector('[data-period=month]').click();await settle();assert.equal(calls.at(-1)[0],'donation_leaderboard');assert.equal(calls.at(-1)[1].p_period,'month');
 const html=honoursRows([{rank:1,name:'<img src=x onerror=alert(1)>',avatar:'<script>',amountMinor:500,donations:1,id:null}], 'donations');assert.doesNotMatch(html,/<img|<script|profile.html/);assert.match(html,/&lt;img/);
 assert.doesNotMatch(donationHistory([{id:'safe',status:'requested',reference:'<svg onload=x>',note:'<script>x</script>',amountMinor:null}]),/<svg|<script/);
});
test('automatic achievement participation retains donation opt-in and clears private requests on sign-out',async t=>{
 const {w,doc,f,calls}=await fixture(t,true);assert.equal(doc.querySelector('#honours-visibility').hidden,true);assert.match(doc.querySelector('#honours-participation-copy').textContent,/automatically/);
 doc.querySelector('[data-board=donations]').click();await settle();assert.equal(doc.querySelector('#honours-visibility').elements.public.checked,false);assert.equal(doc.querySelector('#donation-linking').hidden,false);assert.match(doc.querySelector('#donation-history').textContent,/PRIVATE-RECEIPT/);
 const form=doc.querySelector('#honours-visibility');form.elements.public.checked=true;form.dispatchEvent(new w.Event('submit',{cancelable:true}));await settle();assert.equal(calls.find(c=>c[0]==='donation_set_public')[1].p_public,true);
 let finish;const rpc=f.rpc;f.rpc=(name,args)=>name==='donation_my_support'?new Promise(r=>finish=r):rpc(name,args);doc.querySelector('#honours-refresh').click();await settle();
 f.account.user=null;f.account.profile=null;w.document.dispatchEvent(new w.Event('draconia-account'));await settle();finish({public:true,amountMinor:900,claims:[{id:'old',reference:'OLD-PRIVATE-DATA',status:'approved',note:'',amountMinor:900}]});await settle();
 assert.equal(doc.querySelector('#honours-member').hidden,true);assert.equal(doc.querySelector('#donation-linking').hidden,true);assert.equal(doc.querySelector('#donation-history').textContent,'');assert.doesNotMatch(doc.body.textContent,/OLD-PRIVATE-DATA/);
});
test('late leaderboard responses cannot overwrite a newly selected board; unavailable is distinct from empty',async t=>{
 const {doc,f}=await fixture(t);let finish;f.rpc=name=>name==='portal_leaderboard_page'?new Promise(r=>finish=r):Promise.resolve(support);
 doc.querySelector('#honours-refresh').click();doc.querySelector('[data-board=donations]').click();await settle();finish(board);await settle();assert.match(doc.querySelector('#honours-rows').textContent,/Supporter/);assert.doesNotMatch(doc.querySelector('#honours-rows').textContent,/Reader/);
 f.rpc=async()=>{throw Error('Network failed');};doc.querySelector('#honours-refresh').click();await settle();assert.match(doc.querySelector('#honours-status').textContent,/unavailable/);assert.equal(doc.querySelector('#honours-stat-1').textContent,'—');
});
test('creator request data is cleared on account changes and late responses cannot restore it',async t=>{
 const dom=new JSDOM(donationAdmin(),{url:'https://draconia.example/admin',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,doc=w.document;let finish;
 const account={user:{id:'owner'},loading:false};w.fixture={account,rpc:()=>new Promise(r=>finish=r)};
 await w.eval('(async()=>{'+admin.replace('export {\n  loadDonationQueue\n};','')+'})()');doc.querySelector('#donation-admin-refresh').click();account.user={id:'different'};doc.dispatchEvent(new w.Event('draconia-account'));finish([{id:'c',name:'Private name',email:'private@example.test',reference:'secret-ref',status:'requested',createdAt:'2026-12-01'}]);await settle();assert.equal(doc.querySelector('#donation-admin-queue').textContent,'');assert.equal(doc.querySelector('#donation-review-form').hidden,true);
});
test('member pagination appends new rows and ignores an old page after switching boards',async t=>{
 const {doc,f,calls}=await fixture(t);const original=f.rpc;
 f.rpc=async(name,args)=>{calls.push([name,args]);if(name==='portal_leaderboard_page')return args.p_offset?{...board,total:2,rows:[{rank:2,name:'Second reader',points:0,badges:0}],has_more:false}:{...board,total:2,has_more:true};return original(name,args);};
 doc.querySelector('#honours-refresh').click();await settle();assert.equal(doc.querySelector('#honours-more').hidden,false);
 doc.querySelector('#honours-more').click();await settle();assert.equal(doc.querySelectorAll('#honours-rows tr').length,2);assert.match(doc.querySelector('#honours-rows').textContent,/Second reader/);assert.equal(doc.querySelector('#honours-more').hidden,true);assert.equal(calls.find(c=>c[1]?.p_offset===1)[0],'portal_leaderboard_page');
 doc.querySelector('#honours-refresh').click();await settle();let finish;f.rpc=(name,args)=>name==='portal_leaderboard_page'&&args.p_offset?new Promise(r=>finish=r):original(name,args);
 doc.querySelector('#honours-more').click();doc.querySelector('[data-board=donations]').click();await settle();finish({...board,rows:[{rank:2,name:'Stale member',points:0,badges:0}]});await settle();assert.doesNotMatch(doc.querySelector('#honours-rows').textContent,/Stale member/);assert.match(doc.querySelector('#honours-rows').textContent,/Supporter/);
});
test('personal neighbours stay independent of loaded pages, change with periods and vanish for private supporters',async t=>{
 const {doc,w,f}=await fixture(t,true);const original=f.rpc;
 const neighbors=rank=>[{name:'Above',rank,position:50,points:20},{name:'Reader',rank,position:51,points:20,self:true},{name:'Below',rank:rank+1,position:52,points:10}];
 f.rpc=(name,args)=>name==='portal_leaderboard_page'?Promise.resolve({...board,total:120,my_rank:args.p_period==='month'?3:7,neighbors:neighbors(args.p_period==='month'?3:7),has_more:!args.p_offset}):original(name,args);
 doc.querySelector('#honours-refresh').click();await settle();const panel=doc.querySelector('#honours-rank-neighborhood');
 assert.equal(panel.hidden,false);assert.match(panel.textContent,/rank: #7/);assert.match(panel.textContent,/Listed 51 of 120/);
 doc.querySelector('#honours-more').click();await settle();assert.match(panel.textContent,/Listed just above · tied/);assert.match(panel.textContent,/Reader/);
 doc.querySelector('[data-period=month]').click();await settle();assert.match(panel.textContent,/rank: #3/);
 doc.querySelector('[data-board=donations]').click();await settle();assert.equal(panel.hidden,true);assert.equal(panel.textContent,'');
 let finish;f.rpc=(name,args)=>name==='donation_leaderboard'?new Promise(r=>finish=r):original(name,args);
 doc.querySelector('#honours-refresh').click();await settle();f.account.user=null;f.account.profile=null;
 const pending=finish;f.rpc=(name,args)=>name==='donation_leaderboard'?Promise.resolve({...support,neighbors:[]}):original(name,args);
 doc.dispatchEvent(new w.Event('draconia-account'));await settle();pending({...support,neighbors:[{self:true,rank:1,position:1,name:'STALE PRIVATE SUPPORT',amountMinor:500}]});await settle();
 assert.equal(panel.hidden,true);assert.doesNotMatch(doc.body.textContent,/STALE PRIVATE SUPPORT/);
});
