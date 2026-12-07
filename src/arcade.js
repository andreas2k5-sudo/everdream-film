import {account,ready,rpc} from './account.js';
import {loginURL} from './auth-flow.js';
import {runePlayer,runeAction} from './arcade/rune-play.js';
import {catalog} from './arcade/catalog.js';
import {games,hz,maxTicks,validGame,displayScore,challenge} from './arcade/rules.mjs';
import {escapeHTML as escape} from './ui.js';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
let game=params.get('game');
if(game==='broom'){game='hex';params.set('game',game);history.replaceState(null,'',location.pathname+'?'+params+location.hash)}
if(validGame(game)) openGame(game);

function openGame(id) {
  const info=catalog[id], engine=games[id], screen=$('game-screen'), ctx=screen.getContext('2d');
  const cover=$('stage-cover'), start=$('start'), pause=$('pause'), resultBox=$('run-result');
  const pad=[...document.querySelectorAll('[data-mask]')];
  let period=challenge(id).period, offset=0, boardRequest=0, run=null, phase='idle', frameId=0;
  let previousTime=0, lag=0, lastHud='', pending=null, saving=false, board=null;
  const keys=new Map(), contacts=new Map();
  let pulses=0;
  const isRune=id==='runes';
  const storageKey='draconia-arcade-finish-'+(isRune?'rune-ladder-v2':id);
  const backdrop=new Image();backdrop.src='assets/arcade/'+({curfew:'curfew-tiles',hex:'hex-field',runes:'rune-field'})[id]+'.webp';
  const rune=isRune?runePlayer({paint:drawRune,hud:value=>text('hud',value),announce:value=>text('rune-voice',value),end:finish}):null;
  if(isRune){
    pause.textContent='Finish run';
    for(const button of pad.sort((a,b)=>Number(a.dataset.mask)-Number(b.dataset.mask))){
      const n=Math.log2(Number(button.dataset.mask))+1;button.textContent=n;
      button.setAttribute('aria-label','Rune '+n);button.parentElement.append(button);
    }
  }else if(id==='hex'){
    pad.find(b=>b.dataset.mask==='4').hidden=true;
    const cast=pad.find(b=>b.dataset.mask==='1');cast.textContent='Cast';cast.setAttribute('aria-label','Launch or arm Nova');
  }
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const keyBits={ArrowUp:1,KeyW:1,Digit1:1,ArrowRight:2,KeyD:2,Digit2:2,ArrowDown:4,KeyS:4,Digit3:4,ArrowLeft:8,KeyA:8,Digit4:8};
  const text=(key,value)=>{$(key).textContent=value};
  const status=value=>text('play-status',value);
  let periodObserved=period;
  function showPeriod(){
    text('board-cycle',info.cycle);
    text('board-period',(id==='runes'?'Day of ':'Week of ')+new Date(period+'T12:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})+' · UTC');
  }
  $('arcade-lobby').hidden=true;$('arcade-room').hidden=false;
  document.title=info.name+' | Draconia Arcade';
  text('crumb',info.name);text('game-title',info.name);text('game-cycle',info.kind+' · '+info.cycle);
  text('objective',info.description);text('controls-copy',info.controls);text('stage-heading',info.name);
  $('stage-art').src='assets/arcade/'+id+'.webp';screen.setAttribute('aria-label',info.name+' game field. '+info.controls);
  showPeriod();text('hud',info.goal);
  fetch('data/portal.json').then(r=>r.json()).then(data=>{
    const marks=data.achievements.filter(a=>info.badges.includes(a.name));
    $('game-marks').innerHTML=marks.map(a=>'<li><strong>'+escape(a.name)+'</strong><small>'+escape(a.description)+' · '+a.points+' points</small></li>').join('');
  }).catch(()=>{$('game-marks').innerHTML=info.badges.map(n=>'<li>'+escape(n)+'</li>').join('')});
  function clearInput(){keys.clear();contacts.clear();pulses=0;updatePad()}
  function mask(){let value=0;for(const bit of [...keys.values(),...contacts.values()])value|=bit;return value}
  function updatePad(){const held=mask();for(const b of pad)b.classList.toggle('is-held',!!(held&Number(b.dataset.mask)))}
  function keyUp(e){if(keys.delete(e.code)){e.preventDefault();updatePad()}}
  window.addEventListener('keydown',e=>{
    if(phase!=='playing'||e.ctrlKey||e.altKey||e.metaKey||!keyBits[e.code])return;
    if(document.activeElement!==screen&&!pad.includes(document.activeElement))return;
    e.preventDefault();if(!keys.has(e.code)){keys.set(e.code,keyBits[e.code]);pulses|=keyBits[e.code];rune?.tap(keyBits[e.code]);updatePad()}
  });
  window.addEventListener('keyup',keyUp);
  function contact(el,e,bit){
    if(phase!=='playing'||!bit)return;e.preventDefault();el.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId,bit);pulses|=bit;rune?.tap(bit);updatePad();
  }
  for(const button of pad){
    button.addEventListener('pointerdown',e=>contact(button,e,Number(button.dataset.mask)));
    button.addEventListener('click',e=>{if(phase==='playing'&&e.detail===0){const bit=Number(button.dataset.mask);pulses|=bit;rune?.tap(bit)}});
  }
  screen.addEventListener('pointerdown',e=>{
    if(!engine.hit)return;
    const rect=screen.getBoundingClientRect();contact(screen,e,engine.hit((e.clientX-rect.left)*800/rect.width,(e.clientY-rect.top)*480/rect.height));
  });
  for(const el of [screen,...pad])for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>{contacts.delete(e.pointerId);updatePad()});
  function canvasSize(){
    const width=Math.min(1600,Math.max(400,Math.round(screen.getBoundingClientRect().width*(devicePixelRatio||1))));
    const height=Math.round(width*.6);
    if(screen.width!==width||screen.height!==height){screen.width=width;screen.height=height}
    ctx.setTransform(width/800,0,0,height/480,0,0);
  }
  function drawRune(state){
    canvasSize();engine.draw(ctx,state,{backdrop,reducedMotion:motion.matches});
  }
  function draw(){
    canvasSize();engine.draw(ctx,run.state,{backdrop,reducedMotion:motion.matches});
    const label=engine.hud(run.state);if(lastHud!==label){text('hud',label);lastHud=label}
  }
  function frame(time){
    if(phase!=='playing')return;
    const elapsed=time-previousTime;previousTime=time;
    if(elapsed>2200){pauseGame();return}
    lag+=Math.max(0,elapsed);
    let stepped=false;
    while(lag>=1000/hz&&phase==='playing'){
      lag-=1000/hz;stepped=true;
      const input=mask()|pulses;pulses=0;
      if(input!==run.last){run.tape.push([run.ticks,input]);run.last=input}
      engine.step(run.state,input,run.ticks);
      run.ticks++;
      const outcome=engine.result(run.state);
      if(outcome||run.ticks>=maxTicks){draw();finish(outcome);return}
    }
    if(stepped)draw();frameId=requestAnimationFrame(frame);
  }
  function pauseGame(){
    if(phase!=='playing')return;
    if(isRune){rune.stop();return}
    cancelAnimationFrame(frameId);phase='paused';run.ticket=null;clearInput();
    cover.hidden=false;text('stage-heading','Run paused');start.textContent='Resume practice';pause.hidden=true;$('restart').hidden=false;
    status('Pausing makes this a practice run. You can still finish it.');start.focus({preventScroll:true});
  }
  pause.onclick=pauseGame;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame()});
  window.addEventListener('blur',()=>{clearInput();pauseGame()});
  function resume(){
    phase='playing';document.body.classList.add('arcade-playing');cover.hidden=true;pause.hidden=false;start.disabled=false;$('restart').hidden=true;
    $('stage').scrollIntoView({block:'start',behavior:'instant'});
    screen.focus({preventScroll:true});if(isRune){rune.start(run.opened);return}
    previousTime=performance.now();lag=0;draw();frameId=requestAnimationFrame(frame);
  }
  async function begin(){
    if(phase==='paused'){resume();return}
    if(phase==='playing'||phase==='loading'||saving)return;
    phase='loading';start.disabled=true;clearInput();text('stage-heading','Opening challenge…');
    let fresh=challenge(id),ticket=null,opened=null;
    try{
      if(isRune){opened=await runeAction('open');if(!opened?.token)throw Error();fresh=opened;ticket=opened.token}
      else{
        const response=await fetch('/api/arcade?'+new URLSearchParams({game:id}),{cache:'no-store',signal:AbortSignal.timeout(6000)});
        if(response.ok){const data=await response.json();if(data.ticket){fresh=data;ticket=data.ticket}}
      }
    }catch{opened=null}
    if(period!==fresh.period){period=fresh.period;offset=0;showPeriod();loadBoard()}
    run={state:isRune?null:engine.create(fresh.seed),ticket,opened,period:fresh.period,ticks:0,tape:[],last:0};
    resultBox.hidden=true;status(ticket?(isRune?'Ranked run. Finishing early keeps completed levels.':'Ranked challenge. Pausing switches to practice.'):'Practice run. Ranked service is offline.');
    resume();
  }
  start.onclick=begin;$('again').onclick=begin;
  $('restart').onclick=()=>{phase='idle';$('restart').hidden=true;begin()};
  function storePending(value){pending=value;try{if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));else sessionStorage.removeItem(storageKey)}catch{}}
  function finish(outcome,reason){
    phase='finished';document.body.classList.remove('arcade-playing');clearInput();pause.hidden=true;cover.hidden=false;start.disabled=false;
    const resultTitle=isRune?({complete:'All ten runes mastered',wrong:'The pattern broke',timeout:'Time is up',timing:'Timing could not be verified',connection:'Timing connection lost',stopped:'Run finished'}[reason]||'Run finished'):outcome?'Challenge complete':'Time is up';
    text('stage-heading',resultTitle);text('result-title',resultTitle);status('');
    if(isRune)text('hud',resultTitle+' · '+displayScore(id,outcome.score,outcome.metric));start.textContent='Play again';
    resultBox.hidden=false;resultBox.scrollIntoView({block:'center',behavior:'instant'});text('result-value',outcome?displayScore(id,outcome.score,outcome.metric):'Course time limit reached.');
    $('save-actions').replaceChildren();text('save-status','');
    if(isRune&&['connection','timing'].includes(reason)){text('save-status','This run could not be verified. Start a new challenge.');return}
    if(!outcome||(isRune&&outcome.metric===0)||(id==='hex'&&outcome.score===0)){
      text('save-status',isRune?'Complete at least one pattern to rank.':id==='hex'?'Shatter a pane to rank.':'Reach the finish in under three minutes to rank.');return}
    if(!run.ticket){text('save-status','Practice result. Start a fresh run to enter the leaderboard.');return}
    storePending({id,ticket:run.ticket,ticks:run.ticks,tape:run.tape,score:outcome.score,metric:outcome.metric,at:Date.now(),owner:account.user?.id||null,period:run.period});
    saveResult();
  }
  async function saveResult(){
    if(!pending||saving)return;
    await ready;if(!pending||saving)return;
    $('save-actions').replaceChildren();resultBox.hidden=false;text('result-value',displayScore(id,pending.score,pending.metric));
    if(pending.owner&&account.user&&pending.owner!==account.user.id){text('save-status','Log in with the member account that played this run.');return}
    if(!account.user||!account.profile){
      text('save-status',account.user?'Choose a display name to save this run.':'Keep this run and earn achievements by logging in within 30 minutes of starting.');
      const link=document.createElement('a');link.textContent=account.user?'Open My chapter':'Log in and save my run';
      link.href=account.user?'members.html':loginURL('/games?game='+id);$('save-actions').append(link);return;
    }
    saving=true;start.disabled=true;text('save-status',isRune?'Saving your verified time…':'Checking your replay…');
    try{
      const token=(await account.db.auth.getSession()).data.session?.access_token;
      const response=await fetch(isRune?'/api/rune-trial':'/api/arcade',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},
        body:JSON.stringify(isRune?{action:'claim',token:pending.ticket}:{ticket:pending.ticket,ticks:pending.ticks,tape:pending.tape}),signal:AbortSignal.timeout(12000)});
      const value=await response.json();
      if(!response.ok){if([410,422].includes(response.status))storePending(null);throw Error(value.error||'Try saving again.')}
      period=pending.period;showPeriod();storePending(null);
      text('save-status','Saved to the leaderboard.'+(value.earned?.length?' Achievement unlocked: '+value.earned.join(' · ')+'.':''));
      offset=0;await loadBoard();
    }catch(err){
      text('save-status',err.message||'Your run could not be saved.');
      if(pending){const retry=document.createElement('button');retry.type='button';retry.textContent='Retry saving';retry.onclick=saveResult;$('save-actions').append(retry)}
    }finally{saving=false;start.disabled=false}
  }
  async function loadBoard(){
    const version=++boardRequest;await ready;if(version!==boardRequest)return;
    try{
      const data=await rpc('arcade_board',{p_game:isRune?'rune-ladder':id,p_period:period,p_offset:offset});
      if(version!==boardRequest)return;
      board=data;const box=$('board-rows');box.replaceChildren();
      if(!board.rows.length){box.textContent='No ranked finishes yet. Set the first score.'}
      for(const row of board.rows){
        const line=document.createElement('div');line.className='rank-row'+(row.self?' rank-self':'');
        const rank=document.createElement('span'), name=document.createElement('strong'),score=document.createElement('span');
        rank.textContent='#'+row.rank;name.textContent=row.name+(row.self?' (you)':'');score.className='rank-score';score.textContent=displayScore(id,row.score,row.level);
        line.append(rank,name,score);
        box.append(line);
      }
      $('previous').hidden=offset===0;$('next').hidden=offset+20>=board.total;
      text('self-rank',board.mine?'Your best: '+displayScore(id,board.mine.score,board.mine.level)+' · #'+board.mine.rank+(board.ahead?' · Next: '+board.ahead.name+' ('+displayScore(id,board.ahead.score,board.ahead.level)+')':' · Joint or outright leader'):'');
    }catch{if(version!==boardRequest)return;text('board-rows','Rankings are temporarily unavailable. You can still play.');text('self-rank','');$('previous').hidden=true;$('next').hidden=true}
  }
  $('previous').onclick=()=>{offset=Math.max(0,offset-20);loadBoard()};$('next').onclick=()=>{offset+=20;loadBoard()};$('refresh-board').onclick=()=>{
    const now=challenge(id).period;if(now!==periodObserved){period=now;periodObserved=now;offset=0;showPeriod()}loadBoard()};
  loadBoard();let previousAccount;
  document.addEventListener('draconia-account',()=>{if(account.loading||previousAccount===account.user?.id)return;previousAccount=account.user?.id;loadBoard();if(pending)saveResult()});
  try{const item=JSON.parse(sessionStorage.getItem(storageKey));if(item?.id===id&&item.at>Date.now()-30*60*1000){pending=item;saveResult()}else storePending(null)}catch{}
}
