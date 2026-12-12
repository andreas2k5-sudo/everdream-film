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
  let previousTime=0, lag=0, lastHud='', saving=false, board=null;
  const keys=new Map(), contacts=new Map();
  let pulses=0;
  const isRune=id==='runes';
  const storageKey='draconia-arcade-finish-'+(isRune?'rune-ladder-v2':id);
  let queue=[];
  try{
    const old=JSON.parse(sessionStorage.getItem(storageKey));
    queue=(Array.isArray(old)?old:[old]).filter(item=>item?.id===id&&typeof item.ticket==='string'&&item.at>Date.now()-30*60*1000);
  }catch{}
  let shownTicket=null, receipt=null;
  const boardGame=isRune?'rune-ladder':id;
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
  text('board-rule',({curfew:'Fastest escape time wins, including sighting penalties.',hex:'Highest score wins.',runes:'Most runes wins, then fastest total time.'})[id]+' Each player appears once. Equal results share a place.');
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
  window.addEventListener('blur',clearInput);
  function resume(){
    phase='playing';document.body.classList.add('arcade-playing');cover.hidden=true;pause.hidden=false;start.disabled=false;$('restart').hidden=true;
    $('stage').scrollIntoView({block:'start',behavior:'instant'});
    screen.focus({preventScroll:true});if(isRune){rune.start(run.opened);return}
    previousTime=performance.now();lag=0;draw();frameId=requestAnimationFrame(frame);
  }
  async function begin(practice=false){
    if(phase==='paused'){resume();return}
    if(phase==='playing'||phase==='loading'||saving)return;
    phase='loading';start.disabled=true;shownTicket=null;receipt=null;resultBox.hidden=true;clearInput();text('stage-heading','Opening challenge…');
    let fresh=challenge(id),ticket=null,opened=null;
    if(!practice)try{
      if(isRune){opened=await runeAction('open');if(!opened?.token)throw Error();fresh=opened;ticket=opened.token}
      else{
        const response=await fetch('/api/arcade?'+new URLSearchParams({game:id}),{cache:'no-store',signal:AbortSignal.timeout(6000)});
        if(response.ok){const data=await response.json();if(data.ticket){fresh=data;ticket=data.ticket}}
      }
    }catch{opened=null}
    if(!ticket&&!practice){
      phase='offline';start.disabled=false;start.textContent='Retry ranked run';text('stage-heading','Ranked play is unavailable');
      const alternate=$('restart');alternate.hidden=false;alternate.textContent='Play practice';
      status('Try the ranked service again, or play a practice run without a placement.');return;
    }
    $('restart').textContent='Start over';
    if(period!==fresh.period){period=fresh.period;offset=0;showPeriod();loadBoard()}
    run={state:isRune?null:engine.create(fresh.seed),ticket,opened,owner:account.user?.id||null,at:Date.now(),period:fresh.period,ticks:0,tape:[],last:0};
    resultBox.hidden=true;status(ticket?(isRune?'Ranked run. Finishing early keeps completed levels.':'Ranked challenge. Pausing switches to practice.'):'Practice run. Scores are not ranked.');
    resume();
  }
  start.onclick=()=>begin();$('again').onclick=()=>begin();
  $('restart').onclick=()=>{const practice=phase==='offline';phase='idle';$('restart').hidden=true;begin(practice)};
  function persist(){
    try{if(queue.length)sessionStorage.setItem(storageKey,JSON.stringify(queue));else sessionStorage.removeItem(storageKey)}catch{}
  }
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
    shownTicket=run.ticket;
    queue.push({id,ticket:run.ticket,ticks:run.ticks,tape:run.tape,score:outcome.score,metric:outcome.metric,at:run.at,owner:run.owner||account.user?.id||null,period:run.period});
    persist();
    saveResult();
  }
  function placement(data){
    return '#'+data.mine.rank+' of '+data.total+' ranked player'+(data.total===1?'':'s');
  }
  function showReceipt(data){
    if(!receipt||receipt.ticket!==shownTicket||receipt.owner!==account.user?.id)return;
    const prefix='Run saved. ';
    let message;
    if(data?.mine){
      const best=data.mine, matches=best.score===receipt.score&&(!isRune||best.level===receipt.metric);
      message='Your place: '+placement(data)+'. '+(matches?'This run matches your best.':'Your earlier best of '+displayScore(id,best.score,best.level)+' sets your place.');
    }else message='Your placement is currently unavailable.';
    text('save-status',prefix+message+(receipt.period!==period?' Period starting '+receipt.period+' (UTC).':'')+receipt.awards);
  }
  function savePrompt(message,label,action){
    text('save-status',message);const box=$('save-actions');box.replaceChildren();
    const link=document.createElement(typeof action==='string'?'a':'button');link.textContent=label;
    if(typeof action==='string')link.href=action;else{link.type='button';link.onclick=action}
    box.append(link);
  }
  async function saveResult(){
    await ready;if(saving||account.loading||!queue.length)return;
    const member=account.user?.id;
    const eligible=queue.filter(item=>!item.owner||item.owner===member);
    if(!shownTicket&&(phase==='idle'||phase==='finished')&&eligible.length&&resultBox.hidden){
      const latest=eligible.at(-1);shownTicket=latest.ticket;resultBox.hidden=false;
      text('result-title','Your last run');text('result-value',displayScore(id,latest.score,latest.metric));
    }
    const selected=queue.find(item=>item.ticket===shownTicket);
    if(selected?.owner&&selected.owner!==member){
      text('save-status','Sign in with the member account that played this run.');$('save-actions').replaceChildren();
    }
    if(!eligible.length)return;
    if(!member||!account.profile){
      if(selected&&eligible.includes(selected)){
        if(member)savePrompt('Choose a display name to save your runs.','Open My chapter','members.html');
        else savePrompt('Log in within 30 minutes of starting to save your ranked runs.','Log in and save my runs',loginURL('/games?game='+id));
      }
      return;
    }
    saving=true;
    start.disabled=true;$('again').disabled=true;
    let saved=false;
    try{
      const session=(await account.db.auth.getSession()).data.session;
      if(session?.user?.id!==member||account.user?.id!==member)throw Error('Sign in again to save your runs.');
      for(const item of eligible){
        if(account.user?.id!==member)break;
        if(!item.owner){item.owner=member;persist()}
        if(item.ticket===shownTicket){$('save-actions').replaceChildren();text('save-status','Saving your ranked run…')}
        const response=await fetch(isRune?'/api/rune-trial':'/api/arcade',{method:'POST',
          headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},
          body:JSON.stringify(isRune?{action:'claim',token:item.ticket}:{ticket:item.ticket,ticks:item.ticks,tape:item.tape}),
          signal:AbortSignal.timeout(12000)});
        const value=await response.json();
        if(!response.ok&&![410,422].includes(response.status))throw Error(value.error||'Your runs are waiting to be saved.');
        if(response.ok&&!value.saved)throw Error('Save confirmation unavailable. Please retry.');
        queue=queue.filter(other=>other.ticket!==item.ticket);persist();
        if(response.ok)saved=true;
        if(item.ticket!==shownTicket||account.user?.id!==member)continue;
        if(!response.ok){text('save-status',value.error||'This run could not be ranked.');continue}
        receipt={...item,score:value.score??item.score,metric:value.level??item.metric,period:value.period||item.period,
          awards:value.earned?.length?' Achievement unlocked: '+value.earned.join(' · ')+'.':''};
        text('result-value',displayScore(id,receipt.score,receipt.metric));text('save-status','Run saved. Checking your placement…');
      }
    }catch(error){
      if(account.user?.id===member&&selected&&queue.includes(selected))savePrompt(error.message||'Your runs are waiting to be saved.','Retry saving',saveResult);
    }finally{
      if(saved&&account.user?.id===member){
        offset=0;await refreshBoard();
        if(receipt&&receipt.period!==period){
          const finished=receipt;
          try{const data=await rpc('arcade_board',{p_game:boardGame,p_period:finished.period,p_offset:0});if(receipt===finished)showReceipt(data)}
          catch{if(receipt===finished)showReceipt(null)}
        }
      }
      saving=false;start.disabled=phase==='loading';$('again').disabled=false;
      if(account.user?.id!==member)saveResult();
    }
  }
  async function loadBoard(){
    const version=++boardRequest;await ready;if(version!==boardRequest)return;
    try{
      const data=await rpc('arcade_board',{p_game:boardGame,p_period:period,p_offset:offset});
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
      const cycle=isRune?'today':'this week';
      text('self-rank',board.mine?'Your place: '+placement(board)+' · Best: '+displayScore(id,board.mine.score,board.mine.level):
        account.user?'You have no ranked result '+cycle+'.':'Log in to see your place.');
      if(receipt?.period===period)showReceipt(board);
    }catch{if(version!==boardRequest)return;if(receipt?.period===period)showReceipt(null);text('board-rows','Rankings are temporarily unavailable. You can still play.');text('self-rank','');$('previous').hidden=true;$('next').hidden=true}
  }
  function refreshBoard(){
    const now=challenge(id).period;if(now!==period){
      const prior=period;period=now;
      if(receipt?.period===prior&&board?.mine)showReceipt(board);
      offset=0;showPeriod();
    }
    return loadBoard();
  }
  $('previous').onclick=()=>{offset=Math.max(0,offset-20);loadBoard()};
  $('next').onclick=()=>{offset+=20;loadBoard()};$('refresh-board').onclick=refreshBoard;
  let refreshTimer;
  function onReturn(){
    if(document.hidden)return;
    clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{refreshBoard();saveResult()},100);
  }
  window.addEventListener('focus',onReturn);document.addEventListener('visibilitychange',onReturn);
  window.setInterval(()=>{if(!document.hidden&&phase!=='playing')refreshBoard()},60000);
  let previousMember,previousProfile;
  document.addEventListener('draconia-account',()=>{
    const member=account.user?.id,profile=Boolean(account.profile);
    if(account.loading||(previousMember===member&&previousProfile===profile))return;
    if(previousMember!==member){
      offset=0;board=null;text('self-rank','');$('board-rows').replaceChildren();
      const owner=receipt?.owner||queue.find(item=>item.ticket===shownTicket)?.owner;
      if(owner&&owner!==member){receipt=null;shownTicket=null;resultBox.hidden=true}
    }
    previousMember=member;previousProfile=profile;
    refreshBoard();saveResult();
  });
  persist();refreshBoard();saveResult();
}
