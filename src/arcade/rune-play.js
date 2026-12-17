const LEAD=700, BEAT=460, FLASH=345;
const randomRune=()=>crypto.getRandomValues(new Uint8Array(1))[0]%4;
export async function runeAction(action,fields={}){
  const response=await fetch('/api/rune-trial',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({action,...fields}),cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error('Timing connection lost.');
  return response.json();
}
export function runePlayer({paint,hud,announce,end}){
  let state,token,started,first,currentKey,lastFlash,frame,version=0,inflight,stopping;
  let firstDeadline,announced,lastCountdown;
  function updateHud(message){
    hud(message+' · '+state.cleared+'/10 cleared · '+(state.totalMs/1000).toFixed(3)+' s');
  }
  function show(data){
    started=performance.now();first=null;lastFlash=0;currentKey=-1;announced=-1;lastCountdown=-1;
    const watch=LEAD+data.level*BEAT, serverWait=data.readyAt-data.serverNow;
    firstDeadline=started+(Number.isFinite(serverWait)?Math.min(watch,Math.max(0,serverWait)):watch)+8000;
    state={level:data.level,cleared:data.cleared,sequence:data.sequence||[],totalMs:data.totalMs,
      phase:'watch',tick:0,cursor:0,watchIndex:-1,levelMs:0,lit:-1,reason:''};
  }
  function finish(reason){
    if(!state||state.phase==='done')return;
    announce('');state.phase='done';state.reason=reason;state.lit=-1;cancelAnimationFrame(frame);paint(state);
    end({score:state.totalMs,metric:state.cleared,clean:state.cleared===10},reason);
  }
  function receive(data){
    if(!state||state.phase==='done')return;
    if(data.reason){
      state.cleared=data.cleared;state.totalMs=data.totalMs;finish(data.reason);
    }else if(data.level>state.level){
      show(data);updateHud('Watch the next pattern · level '+state.level);
    }
  }
  async function stop(reason='stopped'){
    if(stopping||!state||state.phase==='done')return;
    stopping=true;const epoch=version;
    if(!token){finish(reason);return}
    try{
      await Promise.allSettled([...inflight]);if(version!==epoch||state.phase==='done')return;
      const data=await runeAction('stop',{token});
      if(version===epoch&&state.phase!=='done'){
        state.totalMs=data.totalMs;state.cleared=data.cleared;finish(data.reason==='stopped'?reason:data.reason);
      }
    }catch{if(version===epoch)finish('connection')}
  }
  function update(now){
    if(!state||state.phase==='done')return;
    const age=now-started;state.tick=Math.floor(age*30/1000);
    if(state.phase==='watch'){
      const beat=age-LEAD;state.watchIndex=beat<0?-1:Math.floor(beat/BEAT);
      state.lit=beat>=0&&beat%BEAT<FLASH?state.sequence[state.watchIndex]??-1:-1;
      if(state.lit>=0&&announced!==state.watchIndex){announced=state.watchIndex;announce('Step '+(announced+1)+', rune '+(state.lit+1))}
      if(beat>=state.level*BEAT){state.phase='repeat';state.lit=-1;announce('Your turn.');updateHud('Your turn · '+state.level+' rune'+(state.level===1?'':'s'))}
    }else if(state.phase==='repeat'){
      state.lit=now-lastFlash<150?currentKey:-1;
      if(first!==null)state.levelMs=Math.max(0,now-first);
      const left=Math.ceil(((first===null?firstDeadline:first+12000)-now)/1000);
      if(left>0&&left<=3&&left!==lastCountdown){lastCountdown=left;updateHud((first===null?'Begin':'Finish')+' within '+left+' s')}
      if(!stopping&&left<=0)stop('timeout');
    }
    if(state.phase!=='done'){paint(state);frame=requestAnimationFrame(update)}
  }
  function tap(bit){
    if(stopping||!state||state.phase!=='repeat')return;
    const key=[1,2,4,8].indexOf(bit);if(key<0)return;
    const time=performance.now(),index=state.cursor,level=state.level,correct=state.sequence[index]===key;
    if(time>(first===null?firstDeadline:first+12000)){stop('timeout');return}
    if(first===null)first=time;state.levelMs=time-first;lastFlash=time;currentKey=key;state.lit=key;
    if(correct)state.cursor++;
    const sealed=correct&&state.cursor===level;
    if(sealed||!correct)state.phase='clear';
    if(token){
      const epoch=version;
      const task=runeAction('tap',{token,level,index,key}).then(data=>{if(version===epoch)receive(data)})
        .catch(()=>{if(version===epoch&&state.phase!=='done')finish('connection')});
      const queue=inflight;queue.add(task);task.finally(()=>queue.delete(task));
      if(sealed)updateHud('Checking level '+level+'…');
    }else if(!correct)finish('wrong');
    else if(sealed){
      state.totalMs+=Math.round(time-first);state.cleared=level;
      if(level===10)finish('complete');
      else{show({...state,level:level+1,sequence:[...state.sequence,randomRune()]});updateHud('Watch the next pattern · level '+state.level)}
    }
  }
  return {tap,stop,start(opened){
    version++;cancelAnimationFrame(frame);inflight=new Set();stopping=false;token=opened?.token||null;
    show(opened||{level:1,cleared:0,sequence:[randomRune()],totalMs:0});updateHud('Watch the pattern · level 1');frame=requestAnimationFrame(update);
  }};
}
