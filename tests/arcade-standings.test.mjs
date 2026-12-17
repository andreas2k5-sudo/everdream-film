import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {arcadePage} from '../scripts/arcade-template.mjs';
import {challenge,displayScore,games,verifyReplay} from '../src/arcade/rules.mjs';

const plugin={name:'arcade-account',setup(b){
  b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account',namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:
    'export const account=window.fixture.account,ready=Promise.resolve(),rpc=(...args)=>window.fixture.rpc(...args)'}));
}};
const script=(await build({entryPoints:['src/arcade.js'],bundle:true,format:'iife',write:false,plugins:[plugin]})).outputFiles[0].text;
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));

function setup(t,id,pending){
  const dom=new JSDOM(arcadePage()[2],{url:'https://test.invalid/games?game='+id,runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document,el=key=>d.getElementById(key);
  const key='draconia-arcade-finish-'+(id==='runes'?'rune-ladder-v2':id);
  if(pending)w.sessionStorage.setItem(key,JSON.stringify(pending));
  const account={loading:false,user:null,profile:null,db:{auth:{getSession:async()=>({data:{session:{user:account.user,access_token:'test'}}})}}};
  const f={account,rpc:async()=>({total:0,mine:null,rows:[]})};
  w.fixture=f;w.fetch=(...args)=>f.fetch(...args);
  f.fetch=async()=>Response.json({achievements:[]});
  w.AbortSignal=AbortSignal;w.matchMedia=()=>({matches:false});
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const gradient={addColorStop(){}};
  const context=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,canvas:el('game-screen')},{get(obj,k){return obj[k]??(()=>{})}});
  w.HTMLCanvasElement.prototype.getContext=()=>context;
  let frame=0,now=0;const frames=new Map();
  w.requestAnimationFrame=callback=>{frames.set(++frame,callback);return frame};
  w.cancelAnimationFrame=ref=>frames.delete(ref);
  w.performance.now=()=>now;
  function tick(){now+=1000/30+.001;const work=[...frames.values()];frames.clear();for(const callback of work)callback(now)}
  function changed(){d.dispatchEvent(new w.Event('draconia-account'))}
  return {w,f,d,el,key,tick,changed,boot:()=>w.eval(script)};
}

for(const [id,best,replay] of [
  ['curfew',[25000,0],[31000,1]],['hex',[3200,2],[800,0]],['runes',[2500,5],[350,4]]
]){
  test(id+' restores all guest finishes, retries and reports the server rank of the best run',async t=>{
    const {period}=challenge(id);
    const items=[best,replay].map(([score,metric],i)=>({id,period,score,metric,ticket:'run-'+i,ticks:123,tape:[],at:Date.now(),owner:null}));
    const {w,f,el,key,changed,boot}=setup(t,id,items);
    let fail=true;const saved=[];
    f.rpc=async(name,args)=>{
      assert.equal(name,'arcade_board');assert.equal(args.p_period,period);
      assert.equal(args.p_game,id==='runes'?'rune-ladder':id);
      const mine=saved.length?{name:'Player',self:true,score:best[0],level:best[1],rank:3}:null;
      return {total:3,rows:mine?[mine]:[],mine};
    };
    f.fetch=async(url,options)=>{
      if(url==='data/portal.json')return Response.json({achievements:[]});
      assert.equal(options.headers.authorization,'Bearer test');
      if(fail)return Response.json({error:'Try saving again.'},{status:503});
      const body=JSON.parse(options.body),token=body.ticket||body.token;
      saved.push(token);const item=items.find(r=>r.ticket===token);
      return Response.json({saved:true,score:item.score,level:item.metric,period});
    };
    boot();await wait();
    assert.match(el('save-actions').textContent,/Log in/);
    f.account.user={id:'player'};changed();await wait();
    assert.match(el('save-status').textContent,/display name/);
    f.account.profile={display_name:'Player'};changed();await wait();
    assert.equal(JSON.parse(w.sessionStorage.getItem(key)).length,2);
    assert.match(el('save-status').textContent,/Try saving again/);
    fail=false;el('save-actions').querySelector('button').click();await wait();
    assert.deepEqual(saved,['run-0','run-1']);assert.equal(w.sessionStorage.getItem(key),null);
    assert.equal(el('result-value').textContent,displayScore(id,...replay));
    assert.match(el('save-status').textContent,/#3 of 3 ranked players/);
    assert(el('save-status').textContent.includes('earlier best of '+displayScore(id,...best)));
    assert(el('self-rank').textContent.includes('Best: '+displayScore(id,...best)));
    f.account.user=null;f.account.profile=null;changed();await wait();
    assert.equal(el('run-result').hidden,true);
  });
}

test('two actual guest Hexbreaker rounds keep separate ranked tickets after window blur',async t=>{
  const id='hex',{w,f,d,el,key,tick,boot}=setup(t,id);
  const fresh=challenge(id);let count=0;
  f.fetch=async url=>url==='data/portal.json'?Response.json({achievements:[]}):Response.json({...fresh,ticket:'hex-'+(++count)});
  boot();await wait();
  for(let n=1;n<=2;n++){
    el('start').click();await wait();
    assert.equal(el('stage-cover').hidden,true);
    w.dispatchEvent(new w.Event('blur'));
    assert.equal(el('stage-cover').hidden,true);
    d.querySelector('[data-mask="1"]').click();
    for(let i=0;i<3000&&el('run-result').hidden;i++)tick();
    assert.equal(el('run-result').hidden,false);
    await wait();
    const queued=JSON.parse(w.sessionStorage.getItem(key));
    assert.equal(queued.length,n);assert(queued.every(item=>item.score>0));
    assert.equal(queued.at(-1).ticket,'hex-'+n);
  }
});

test('legacy pending runs use the original period across midnight and offline ranked starts require a choice',async t=>{
  const id='curfew',old='2026-01-05';
  const item={id,period:old,ticket:'old',at:Date.now(),score:25500,metric:0,ticks:765,tape:[],owner:'player'};
  const {f,el,boot,key,w}=setup(t,id,item);
  f.account.user={id:'player'};f.account.profile={display_name:'Player'};
  f.fetch=async(url,opts)=>{
    if(url==='data/portal.json')return Response.json({achievements:[]});
    if(opts?.method==='POST')return Response.json({saved:true,score:item.score,period:old});
    return Response.json({},{status:503});
  };
  f.rpc=async(_,args)=>{
    const mine=args.p_period===old?{rank:1,score:item.score,level:0,self:true,name:'Player'}:null;
    return {total:mine?1:0,rows:mine?[mine]:[],mine};
  };
  boot();await wait();assert.equal(w.sessionStorage.getItem(key),null);
  assert.match(el('save-status').textContent,/#1 of 1 ranked player/);assert(el('save-status').textContent.includes(old));
  assert.match(el('self-rank').textContent,/no ranked result this week/);
  el('start').click();await wait();assert.equal(el('start').textContent,'Retry ranked run');assert.equal(el('restart').textContent,'Play practice');
  el('restart').click();await wait();assert.equal(el('stage-cover').hidden,true);assert.match(el('play-status').textContent,/Practice run/);
});

test('a completed After Curfew course reaches the replay verifier and shows the returned placement',async t=>{
  const id='curfew',fresh=challenge(id),state=games.curfew.create(fresh.seed);
  const {w,f,el,tick,boot}=setup(t,id);
  f.account.user={id:'player'};f.account.profile={display_name:'Player'};
  let mine=null;
  f.rpc=async()=>({total:mine?1:0,rows:mine?[mine]:[],mine});
  f.fetch=async(url,options)=>{
    if(url==='data/portal.json')return Response.json({achievements:[]});
    if(options?.method!=='POST')return Response.json({...fresh,ticket:'curfew-run'});
    const {tape,ticks}=JSON.parse(options.body),verified=verifyReplay(id,fresh.seed,tape,ticks);
    assert(verified);mine={name:'Player',self:true,rank:1,score:verified.score,level:verified.metric};
    return Response.json({saved:true,score:mine.score,period:fresh.period});
  };
  boot();await wait();el('start').click();await wait();
  function move(code,tiles){
    w.dispatchEvent(new w.KeyboardEvent('keydown',{code,cancelable:true}));
    for(let i=0;i<tiles*12;i++)tick();
    w.dispatchEvent(new w.KeyboardEvent('keyup',{code,cancelable:true}));
  }
  // Follow the outer corridors from each seal to the exit.
  const across=state.start<23*2?'ArrowDown':'ArrowUp';
  move('ArrowRight',20);move(across,10);move('ArrowLeft',21-state.seals[0]%23);move('ArrowRight',21-state.seals[0]%23);
  await wait();assert.equal(el('run-result').hidden,false);assert.equal(el('result-value').textContent,displayScore(id,mine.score));
  assert.match(el('save-status').textContent,/#1 of 1 ranked player/);
});
