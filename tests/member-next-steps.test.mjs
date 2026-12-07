import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {closestAchievements,nextAchievementCards,achievementCard} from '../src/achievement-ui.js';
import {rankNeighborhood} from '../src/leaderboard-ui.js';
import {achievementPage} from '../scripts/achievement-template.mjs';

const metadata=JSON.parse(await readFile('data/portal.json','utf8'));
test('next steps are the three closest actionable public marks, with precise units and stable ties',()=>{
 const progress={archivist:4,curator:8,'daily-seven':6,lorekeeper:60,'artists-mark':0,'founding-member':0};
 const summary={progress,streak:1},catalog=metadata.achievements;
 assert.deepEqual(closestAchievements(catalog,summary).map(a=>a.id),['daily-seven','archivist','curator']);
 const html=nextAchievementCards(catalog,summary);
 assert.match(html,/Finish the daily quiz on 1 more different UTC day/);assert.match(html,/Save 1 more different film/);assert.match(html,/Save 2 more different films/);
 assert.match(html,/href="daily-quiz.html"/);assert.match(html,/href="films.html"/);
 assert.equal(closestAchievements(catalog,summary).length,3);
 const score=closestAchievements(catalog.filter(a=>a.id==='lorekeeper'),summary)[0];assert.equal(score.remaining,20);assert.match(score.next,/Reach 80%.*20 percentage points/);
 const tie=catalog.filter(a=>['first-words','first-screening'].includes(a.id));assert.deepEqual(closestAchievements(tie,{progress:{}}).map(a=>a.id),tie.map(a=>a.id));
});
test('next steps respect completed marks, broken streaks, secrets, manual awards and guest state',()=>{
 const catalog=metadata.achievements.map(a=>({...a,earned_at:'2026-12-01'}));
 const hidden={id:'secret-1',secret:true,name:'PRIVATE SECRET',description:'PRIVATE REQUIREMENT',target:1,category:'secrets',points:40};
 assert.doesNotMatch(achievementCard(hidden),/PRIVATE SECRET|PRIVATE REQUIREMENT/);
 assert.deepEqual(closestAchievements([...catalog,hidden],{progress:{'secret-1':0.99}}),[]);
 assert.match(nextAchievementCards(catalog,{progress:{}}),/available next steps are complete/);
 assert.doesNotMatch(nextAchievementCards([hidden],{progress:{}}),/PRIVATE SECRET|PRIVATE REQUIREMENT/);
 assert.deepEqual(closestAchievements(metadata.achievements,null),[]);assert.match(nextAchievementCards(metadata.achievements,null),/Sign in/);
 const unavailable=metadata.achievements.filter(a=>['artists-mark','founding-member','weekly-laureate','gallery-audience'].includes(a.id));
 assert.deepEqual(closestAchievements(unavailable,{progress:{}}),[]);
 const streak=metadata.achievements.filter(a=>a.id==='seven-day-flame');
 const next=closestAchievements(streak,{streak:1,progress:{'seven-day-flame':6}})[0];assert.equal(next.remaining,6);assert.equal(next.current,1);
 const completed=metadata.achievements.filter(a=>a.id==='archivist');assert.deepEqual(closestAchievements(completed,{progress:{archivist:5}}),[]);
 assert.equal(closestAchievements(completed,{progress:{archivist:4}}).length,1);
});
test('rank neighbourhood renders shared ranks and escapes names without inventing public profiles',()=>{
 const rows=[{rank:4,position:50,name:'Above',points:20},{rank:4,position:51,name:'<img onerror=x>',points:20,self:true,id:null},{rank:5,position:52,name:'Below',points:10}];
 const html=rankNeighborhood({total:120,neighbors:rows});
 assert.match(html,/Listed just above · tied/);assert.match(html,/Listed 51 of 120/);assert.match(html,/Listed just below/);
 assert.doesNotMatch(html,/<img|profile.html/);assert.match(html,/&lt;img/);
 assert.equal(rankNeighborhood({neighbors:rows.filter(r=>!r.self)}),'');assert.equal(rankNeighborhood(null),'');
 assert.match(rankNeighborhood({total:1,neighbors:[{rank:1,position:1,name:'Self',amountMinor:500,self:true}]},'donations'),/\$5/);
});

const plugin={name:'account-fixture',setup(b){b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const account=globalThis.fixture.account,ready=Promise.resolve(),rpc=(...args)=>globalThis.fixture.rpc(...args);'}));}};
const source=(await build({entryPoints:['src/achievements.js'],bundle:true,write:false,format:'esm',plugins:[plugin]})).outputFiles[0].text;
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setTimeout(r,0));};
test('achievement dashboard changes periods and clears personal next steps and neighbours on sign-out',async t=>{
 const dom=new JSDOM(achievementPage()[2],{url:'https://draconia.example/achievements',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,doc=w.document,calls=[];
 const summary={progress:{archivist:4},points:20,streak:1,best_streak:1,recent_days:[],checked_in:true,next_day:'2026-12-08'};
 const account={user:{id:'one'},profile:{display_name:'Reader'},db:{},flags:{members:true},loading:false};
 w.fetch=async()=>({json:async()=>metadata});
 const fixture={account,async rpc(name,args){calls.push([name,args]);if(name==='portal_achievement_summary')return summary;if(name==='portal_achievement_catalog')return metadata.achievements;if(name==='portal_leaderboard')return {total:120,rows:[],my_rank:args.p_period==='month'?3:7,neighbors:account.user?[{name:'Reader',self:true,rank:args.p_period==='month'?3:7,position:51,points:20}]:[]};}};
 w.fixture=fixture;await w.eval('(async()=>{'+source+'})()');
 assert.match(doc.querySelector('#next-achievements').textContent,/Save 1 more different film/);
 assert.match(doc.querySelector('#achievement-rank-neighborhood').textContent,/rank: #7/);
 doc.querySelector('[data-leaderboard-period=month]').click();await settle();assert.match(doc.querySelector('#achievement-rank-neighborhood').textContent,/rank: #3/);
 assert.equal(calls.findLast(([name])=>name==='portal_leaderboard')[1].p_period,'month');
 let finish;const rpc=fixture.rpc;fixture.rpc=(name,args)=>name==='portal_achievement_summary'?new Promise(r=>finish=r):rpc(name,args);
 doc.dispatchEvent(new w.Event('draconia-account'));await settle();account.user=null;account.profile=null;doc.dispatchEvent(new w.Event('draconia-account'));await settle();finish(summary);await settle();
 assert.match(doc.querySelector('#next-achievements').textContent,/Sign in/);assert.doesNotMatch(doc.querySelector('#next-achievements').textContent,/Save 1 more/);
 assert.equal(doc.querySelector('#achievement-rank-neighborhood').hidden,true);assert.equal(doc.querySelector('#achievement-rank-neighborhood').textContent,'');
});
