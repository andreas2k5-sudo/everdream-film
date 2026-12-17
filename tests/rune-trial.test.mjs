import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/rune-trial.js';
import {runePlayer} from '../src/arcade/rune-play.js';

test('Rune Rush records server receipt times and verifies the member at claim',async t=>{
  const token=crypto.randomUUID(),member=crypto.randomUUID();
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  const calls=[];
  t.mock.method(Date,'now',()=>123456789);
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const args=JSON.parse(options.body);calls.push({url,args});
    if(url.endsWith('arcade_identity'))return Response.json(member);
    if(url.endsWith('rune_claim'))return Response.json({saved:true,level:2,score:340});
    return Response.json({level:2});
  });
  const api=(body,headers={})=>onRequest({env,request:new Request('https://game.example/api/rune-trial',{method:'POST',
    headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})});
  const move={action:'tap',level:2,index:1,key:0,token};
  assert.equal((await api({...move,arrived:0,totalMs:1})).status,200);
  assert.deepEqual(calls[0].args,{p_token:token,p_level:2,p_index:1,p_key:0,p_arrived:123456789,p_stop:false});
  assert.equal((await api({...move,index:2})).status,400);
  assert.equal((await api({action:'claim',token})).status,401);
  assert.equal((await api({action:'claim',score:0,token},{authorization:'Bearer fixture'})).status,200);
  assert.deepEqual(calls.at(-1).args,{p_token:token,p_member:member});
  assert.equal((await api(move,{origin:'https://other.invalid'})).status,403);
  assert.equal((await api({data:'z'.repeat(1700)})).status,400);
});

test('the ten-stage memory game measures only successful first-to-last intervals',t=>{
  let time=0,frame,painted,answer,ended;
  const spoken=[];t.mock.method(performance,'now',()=>time);
  t.mock.method(crypto,'getRandomValues',arr=>{arr[0]=1;return arr});
  const oldRaf=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame=cb=>{frame=cb;return 1};globalThis.cancelAnimationFrame=()=>{};
  t.after(()=>{if(oldRaf)globalThis.requestAnimationFrame=oldRaf;else delete globalThis.requestAnimationFrame;
    if(oldCancel)globalThis.cancelAnimationFrame=oldCancel;else delete globalThis.cancelAnimationFrame});
  const player=runePlayer({paint:s=>{painted={...s}},hud:()=>{},announce:m=>spoken.push(m),end:(v,why)=>{answer=v;ended=why}});
  player.start(null);
  for(let n=1;n<=10;n++){
    const start=time;time=start+700;frame(time);
    assert.equal(painted.phase,'watch');assert.equal(painted.sequence.length,n);
    player.tap(2);assert.equal(painted.cursor,0);
    time=start+700+460*n+1;frame(time);
    assert.equal(painted.phase,'repeat');
    time+=3000;
    for(let i=0;i<n;i++){if(i)time+=120;player.tap(2)}
  }
  assert.equal(ended,'complete');assert.deepEqual(answer,{score:5400,metric:10,clean:true});assert(spoken.includes('Step 1, rune 2'));
  player.start(null);time+=1161;frame(time);player.tap(2);time+=1621;frame(time);
  time+=8200;frame(time);assert.equal(ended,'timeout');assert.deepEqual(answer,{score:0,metric:1,clean:false});
});
