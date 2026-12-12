import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {allAchievementLeaders, offsetWeek, upcomingPremiere, weeklyScript} from '../src/weekly-broadcast.js';

const now = new Date('2026-12-07T00:01:00Z');
const row = (name,title,likes=5) => ({name,title,likes});
const previous = {week:'2026-11-23',closed:true,entries:2,likes:5,leaders:[row('Earlier artist','Moonrise')]};
const closed = {week:'2026-11-30',closed:true,entries:4,likes:15,leaders:[row('Aster','Silver light'),row('Birch','The lake'),row('Aster','Another picture')]};
const current = {week:'2026-12-07',closed:false,entries:1,likes:1,leaders:[row('Cedar','Today',1)]};
const input = {previous,closed,current,now};

test('script credits all tied pictures and compares only consecutive completed UTC weeks',()=>{
  const {text,asOf} = weeklyScript({...input,achievementLeaders:[{name:'Ada',points:20},{name:'Bea',points:20}]});
  assert.match(text,/Sharing first place are “Silver light” by Aster, “The lake” by Birch, and “Another picture” by Aster/);
  assert.match(text,/Entries rose from 2 to 4, up by 2 \(100%\)/);
  assert.match(text,/Likes rose from 5 to 15, up by 10 \(200%\)/);
  assert.match(text,/That earlier exhibition's first-place picture was “Moonrise” by Earlier artist/);
  assert.match(text,/Currently leading is “Today” by Cedar/);
  assert.match(text,/Voting is still open/);
  assert.doesNotMatch(text,/visitors|attendance|not a weekly|no percentage change|;/);
  assert.match(text,/Ada and Bea share the current lead with 20 points each/);
  assert.equal(asOf,'7 December 2026, 00:01 UTC');
  assert.doesNotMatch(text,/premiere/i);
  assert.equal(offsetWeek('2027-01-04',-1),'2026-12-28');
  assert.throws(()=>weeklyScript({...input,closed:{...closed,closed:false}}),/incomplete/);
  assert.throws(()=>weeklyScript({...input,previous:{...previous,week:'2026-11-16'}}),/incomplete/);
});

test('zero, missing and malformed data cannot become invented winners, percentages, or attendance',()=>{
  const empty = {...previous,entries:0,likes:0,leaders:[]};
  const growth = weeklyScript({...input,previous:empty}).text;
  assert.match(growth,/Entries rose from 0 to 4\./);
  assert.doesNotMatch(growth,/Infinity|NaN|%/);
  const noWinner = weeklyScript({...input,closed:{...closed,entries:2,likes:0,leaders:[]},previous:null}).text;
  assert.match(noWinner,/No picture received a like/);
  assert.doesNotMatch(noWinner,/Compared with the previous|Entries rose|Likes rose/);
  assert.throws(()=>weeklyScript({...input,closed:{...closed,entries:null}}),/incomplete/);
  assert.throws(()=>weeklyScript({...input,closed:{...closed,likes:1}}),/incomplete/);
  assert.throws(()=>offsetWeek('2026-02-30',-1),/Invalid/);
});

test('only an explicitly configured future premiere with a valid date, timezone and HTTPS link is announced',()=>{
  const nextPremiere = {title:'The next chapter',startsAt:'2026-12-10T20:30:00+01:00',url:'https://www.youtube.com/watch?v=example'};
  assert.match(weeklyScript({...input,nextPremiere}).text,/next scheduled premiere is “The next chapter” on 10 December 2026 at 19:30 UTC/);
  for(const value of [null,{}, {...nextPremiere,startsAt:'2026-12-01T20:30:00Z'}, {...nextPremiere,startsAt:'2026-12-10T20:30:00'}, {...nextPremiere,startsAt:'2027-02-30T20:30:00Z'}, {...nextPremiere,url:'javascript:alert(1)'}, {...nextPremiere,url:'https://private@example.com/'}]) {
    assert.equal(upcomingPremiere(value,now),null);
    assert.doesNotMatch(weeklyScript({...input,nextPremiere:value}).text,/premiere/i);
  }
});

test('achievement lead includes ties across pages and does not invent a winner from zero points',async()=>{
  const calls=[];
  const leaders = await allAchievementLeaders(async(name,args)=>{
    calls.push([name,args]);
    return args.p_offset===0 ? {has_more:true,rows:[{rank:1,name:'First',points:10},{rank:1,name:'Second',points:10}]} : {has_more:true,rows:[{rank:1,name:'Third',points:10},{rank:2,name:'Fourth',points:5}]};
  });
  assert.deepEqual(leaders.map(r=>r.name),['First','Second','Third']);
  assert.equal(calls[1][1].p_offset,2);
  assert.deepEqual(await allAchievementLeaders(async()=>({has_more:true,rows:[{rank:1,name:'Unscored',points:0}]})),[]);
  await assert.rejects(allAchievementLeaders(async()=>({has_more:true,rows:[]})),/incomplete/);
});

const plugin={name:'account-fixture',setup(b){b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const ready=Promise.resolve(),rpc=(...args)=>globalThis.fixture.rpc(...args);'}));}};
const code=(await build({entryPoints:['src/daily-plates.js'],bundle:true,write:false,format:'iife',plugins:[plugin]})).outputFiles[0].text;
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setTimeout(r,0));};
async function fixture(t) {
  const dom=new JSDOM('<section id="daily-plates"></section>',{url:'https://draconia.example/gallery',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,calls=[];
  w.fetch=async()=>({ok:true});
  const f={async rpc(name,args){
    calls.push([name,args]);
    if(name==='gallery_chronicle') return [{day:1,date:'2026-12-06',title:'A first picture',image:'assets/example.webp',alt:'A scene',caption:'Its story.'}];
    if(name==='portal_leaderboard_page') return {rows:[{rank:1,name:'Member',points:5}],has_more:false};
    if(name==='gallery_recap') return !args?current:args.p_week===closed.week?closed:previous;
    throw Error('Unexpected RPC');
  }};
  w.fixture=f;w.eval(code);await settle();
  const details=w.document.querySelector('#weekly-roundup');details.open=true;details.dispatchEvent(new w.Event('toggle'));await settle();
  return {w,doc:w.document,f,calls};
}

test('chronicle remains visible; copy uses plain text and offers an accessible selection fallback',async t=>{
  const {w,doc,f,calls}=await fixture(t);
  assert.match(doc.querySelector('#plate-entries').textContent,/A first picture/);
  assert.equal(calls.filter(([name])=>name==='gallery_recap').length,3);
  assert.deepEqual(calls.filter(([name])=>name==='gallery_recap').map(([,args])=>args?.p_week),[undefined,'2026-11-30','2026-11-23']);
  const field=doc.querySelector('#broadcast-script'),copy=doc.querySelector('#broadcast-copy');
  assert.equal(copy.disabled,false);assert.equal(field.readOnly,true);
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}},configurable:true});
  copy.click();await settle();assert.equal(copied,field.value);assert.match(doc.querySelector('#broadcast-copy-status').textContent,/copied/);
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async()=>{throw Error('Denied');}},configurable:true});
  copy.click();await settle();assert.equal(doc.activeElement,field);assert.equal(field.selectionEnd,field.value.length);assert.match(doc.querySelector('#broadcast-copy-status').textContent,/Ctrl\+C/);
  const original=f.rpc;
  f.rpc=(name,args)=>name==='gallery_recap'&&!args?Promise.resolve({...current,leaders:[row('<img src=x onerror=alert(1)>','Unsafe-looking title',1)]}):original(name,args);
  doc.querySelector('#broadcast-refresh').click();await settle();
  assert.match(field.value,/<img src=x onerror=alert\(1\)>/);assert.equal(doc.querySelectorAll('img').length,1);
});

test('failed or late refresh cannot leave a stale script available for copying',async t=>{
  const {w,doc,f}=await fixture(t);
  let finish;
  f.rpc=(name)=>name==='gallery_recap'?new Promise(r=>finish=r):Promise.resolve([]);
  doc.querySelector('#broadcast-refresh').click();await settle();
  assert.equal(doc.querySelector('#broadcast-copy').disabled,true);
  assert.equal(doc.querySelector('#broadcast-script').value,'');
  f.rpc=async name=>{if(name==='gallery_chronicle')return [];throw Error('Offline');};
  w.document.dispatchEvent(new w.Event('gallery-visibility-changed'));await settle();
  finish(current);await settle();
  assert.match(doc.querySelector('#broadcast-summary').textContent,/temporarily unavailable/);
  assert.equal(doc.querySelector('#broadcast-copy').disabled,true);
  assert.equal(doc.querySelector('.broadcast-script').hidden,true);
  assert.equal(doc.querySelector('#broadcast-refresh').disabled,false);
});
