import './rewards.js';
import {account,ready,rpc,signIn,signOut,refreshAccount,browserFilms,savedFilms,setFilm} from './account.js';
import {escapeHTML as e,filmCard} from './ui.js';
const $=s=>document.querySelector(s);
const date=v=>new Date(v).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const msg=err=>err?.message&&err.message.length<200?err.message:'Something went wrong. Please try again.';
import {sigil} from './emblems.js';
import {achievementArt} from './achievement-art.js';
import './rewards.js';
const empty=(title,copy)=>`<div class="empty-state"><h3>${e(title)}</h3><p>${e(copy)}</p></div>`;
let metadata={achievements:[]},catalog=[],generation=0,collection='saved',inboxBefore=null;
async function submit(form,work){const b=form.querySelector('button[type=submit]'),s=form.querySelector('.form-status');b.disabled=true;s.textContent='Saving…';try{await work(new FormData(form));s.textContent='Saved.';}catch(err){s.textContent=msg(err);}finally{b.disabled=false;}}
const titleFor=id=>metadata.achievements.find(b=>b.id===id)?.title||'A voice in the common room';
function showLogin(){
 const f=$('#portal-login-form'),s=$('#account-status');if(!s)return;
 const enabled=account.db&&account.flags.members;
 f.hidden=!enabled||!!account.user;
 s.textContent=account.error||(account.user?'You are signed in.':enabled?'Sign in with a link sent to your email. No password to remember.':'Member accounts are being prepared. Explore the films and try the lore quiz while the doors open.');
}
$('#portal-login-form')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button'),s=f.querySelector('.form-status');b.disabled=true;s.textContent='Sending your sign-in link…';try{await signIn(new FormData(f).get('email'),document.body.dataset.page);s.textContent='Check your inbox for your sign-in link.';}catch(err){s.textContent=msg(err);}finally{b.disabled=false;}});
$('#portal-sign-out')?.addEventListener('click',async()=>{try{await signOut();}catch(err){const target=$('#account-status')||$('#studio-status');if(target)target.textContent=msg(err);}});
function renderCollection(){
 const grid=$('#member-films');if(!grid)return;
 const member=!!account.user&&account.flags.members;
 const ids=collection==='saved'?savedFilms():member?account.films.filter(f=>f.watched).map(f=>f.film_id):[];
 const chosen=catalog.filter(f=>ids.includes(f.id));
 grid.innerHTML=chosen.length?chosen.map(f=>`<div class="collection-film">${filmCard(f)}${member?`<button class="watched-toggle text-link" data-watched="${f.id}" aria-pressed="${!!account.films.find(x=>x.film_id===f.id)?.watched}">${account.films.find(x=>x.film_id===f.id)?.watched?'✓ Watched · undo':'Mark as watched'}</button>`:''}</div>`).join(''):empty(collection==='watched'?'Your watched list is waiting.':'A shelf for your favourite moments.',collection==='watched'?'Sign in and mark films in your saved collection as watched.':'Use the ＋ button on a film to keep it here.');
 grid.querySelectorAll('[data-save]').forEach(b=>{const state=savedFilms().includes(b.dataset.save);b.setAttribute('aria-pressed',String(state));b.textContent=state?'✓':'＋';b.title=state?'Remove from saved films':'Save for later';});
 $('#collection-note').textContent=member?'Your private collection is saved to your account. Watched status is marked by you, not tracked from YouTube.':'These saved films stay in this browser. Sign in to use a private collection across devices.';
 $('#import-films').hidden=!member||!account.profile||!browserFilms().some(id=>!savedFilms().includes(id));
}
$('#import-films')?.addEventListener('click',async ev=>{const b=ev.currentTarget;b.disabled=true;const owner=account.user?.id;try{for(const id of browserFilms()){if(account.user?.id!==owner)throw Error('Account changed. Import stopped.');if(!savedFilms().includes(id))await setFilm(id,{saved:true});}$('#collection-note').textContent='Your browser’s films have been copied to your account. The browser collection is unchanged.';}catch(err){$('#collection-note').textContent=msg(err);}finally{b.disabled=false;renderCollection();}});
document.querySelectorAll('[data-collection]').forEach(b=>b.onclick=()=>{collection=b.dataset.collection;document.querySelectorAll('[data-collection]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});renderCollection();});
$('#member-films')?.addEventListener('click',async ev=>{const b=ev.target.closest('[data-watched]');if(!b)return;b.disabled=true;try{await setFilm(b.dataset.watched,{watched:b.getAttribute('aria-pressed')!=='true'});}catch(err){$('#collection-note').textContent=msg(err);}finally{b.disabled=false;}});
async function loadMembers(){
 const gen=++generation;showLogin();renderCollection();
 $('#member-identity').hidden=true;$('#member-profile-form').hidden=true;$('#portal-login').hidden=false;$('#public-profile-link').hidden=true;
 $('#inbox-list').innerHTML='<p>Sign in to see your notices.</p>';$('#mark-read').hidden=true;
 if(!account.user){$('#member-profile-form').reset();$('#member-profile-form').elements.badge.innerHTML='<option value="">No featured title</option>';$('#member-name').textContent='';$('#member-title').textContent='';$('#public-profile-link').removeAttribute('href');$('#badges-note').textContent='Sign in to earn and keep your achievements. Locked marks are a preview of what you can earn.';}
 document.querySelectorAll('[data-badge]').forEach(n=>{n.classList.remove('earned');n.querySelector('.badge-state').textContent=n.dataset.badge==='patron'?'Supporter reward':'Not earned';n.querySelector('.badge-date').textContent='';});
 $('#badge-summary').textContent='28 community achievements. Four hidden discoveries. A story of your own.';
 if(!account.user||!account.flags.members||account.loading)return;
 const u=account.user.id;
 $('#profile-lock').textContent=account.profile?'':'Choose a display name to begin your chapter.';
 $('#member-profile-form').hidden=false;
 try{
 if(account.profile)await rpc('portal_refresh_badges');
 const achievementCatalog=await rpc('portal_achievement_catalog');if(gen!==generation)return;metadata.achievements=achievementCatalog;
 const [{data:p,error:pe},{data:badges,error:be}]=await Promise.all([
 account.db.from('portal_profiles').select('bio,avatar,public_profile,featured_badge').eq('id',u).maybeSingle(),
 account.db.from('portal_badges').select('badge,earned_at').eq('member_id',u)]);
 if(pe||be)throw pe||be;if(gen!==generation||account.user?.id!==u)return;
 $('#portal-login').hidden=true;$('#member-identity').hidden=false;$('#member-name').textContent=account.profile?.display_name||'Your chapter awaits';$('#member-title').textContent=p?.featured_badge&&badges.some(b=>b.badge===p.featured_badge)?titleFor(p.featured_badge):'A voice in the common room';
 $('#member-identity .badge-sigil').outerHTML=sigil(p?.avatar||'serpent');
 const form=$('#member-profile-form');form.elements.name.value=account.profile?.display_name||'';form.elements.bio.value=p?.bio||'';form.elements.avatar.value=p?.avatar||'serpent';form.elements.public.checked=!!p?.public_profile;
 const earned=new Map((badges||[]).map(b=>[b.badge,b.earned_at]));
 form.elements.badge.innerHTML='<option value="">No featured title</option>'+metadata.achievements.filter(b=>earned.has(b.id)).map(b=>`<option value="${b.id}">${e(b.title)}</option>`).join('');form.elements.badge.value=p?.featured_badge||'';
 for(const [id,when] of earned){const n=$(`[data-badge="${id}"]`);if(n){n.classList.add('earned');n.querySelector('.badge-state').textContent='Earned';n.querySelector('.badge-date').textContent=date(when);}}
 $('#badge-summary').textContent=`${[...earned.keys()].filter(id=>id!=="patron").length} of 28 community marks earned. Explore your points and progress.`;
 $('#badges-note').textContent='Open the achievement chronicle for daily points, hidden marks and the leaderboard. Patron of the Story stays separate from your ranking.';
 const link=$('#public-profile-link');link.hidden=!p?.public_profile;link.href=`profile.html?member=${u}`;
 if(account.profile){inboxBefore=new Date().toISOString();const notices=await rpc('portal_inbox');if(gen!==generation||account.user?.id!==u)return;
 $('#inbox-list').innerHTML=notices.length?notices.map(n=>`<a class="inbox-notice" href="${n.kind==='reply'?`community.html?thread=${n.id}`:`journal.html#note-${n.id}`}"><span>${n.kind==='reply'?'◇':'✧'}</span><div><strong>${e(n.title)}</strong><small>${date(n.created_at)}${n.kind==='reply'?` · ${n.count} ${n.count===1?'reply':'replies'}`:''}</small></div><b><svg class="portal-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14"/></svg></b></a>`).join(''):'<p>All caught up. Follow a conversation to hear when someone replies.</p>';$('#mark-read').hidden=!notices.length;}
 }catch(err){if(gen!==generation)return;$('#profile-lock').textContent=msg(err);$('#inbox-list').textContent='Your notices could not be loaded. Please refresh.';}
}
$('#mark-read')?.addEventListener('click',async ev=>{ev.currentTarget.disabled=true;try{await rpc('portal_read_inbox',{p_before:inboxBefore});await loadMembers();}catch(err){$('#inbox-list').textContent=msg(err);}finally{ev.currentTarget.disabled=false;}});
$('#member-profile-form')?.addEventListener('submit',async ev=>{ev.preventDefault();await submit(ev.currentTarget,async f=>{await rpc('portal_save_profile',{p_name:f.get('name'),p_bio:f.get('bio'),p_avatar:f.get('avatar'),p_public:f.has('public'),p_badge:f.get('badge')||null});await refreshAccount();});});
async function loadPublicProfile(){
 const id=new URLSearchParams(location.search).get('member');
 if(!account.db||!account.flags.members||!id||!/^[a-f0-9-]{36}$/i.test(id)){$('#public-member').innerHTML=empty('This chapter is private.','The member may not have made a public profile available.');return;}
 try{const p=await rpc('portal_public_profile',{p_member:id});if(!p){$('#public-member').innerHTML=empty('This chapter is private.','The member may not have made a public profile available.');return;}
 metadata.achievements=await rpc('portal_achievement_catalog',{p_member:id});
 $('#public-member').innerHTML=`<div class="public-profile-card">${sigil(p.avatar)}<p class="eyebrow">A MEMBER OF THE COMMON ROOM</p><h2>${e(p.name)}</h2><p class="public-title">${e(titleFor(p.featured_badge))}</p><p class="post-body">${e(p.bio||'Every story has another side.')}</p><small>Joined ${date(p.joined)}</small></div><div class="section-heading"><h2>Marks of belonging.</h2></div><div class="badge-grid">${p.badges.map(b=>{const m=metadata.achievements.find(x=>x.id===b.badge);return m?`<article class="badge-card earned">${achievementArt(m.art||m.id)}<span class="badge-state">Earned</span><h3>${e(m.name)}</h3><p>${e(m.description)}</p><span class="badge-date">${date(b.earned_at)}</span></article>`:'';}).join('')}</div>`;
 }catch{$('#public-member').innerHTML=empty('This chapter could not be opened.','Please try again in a moment.');}
}
let quiz=null,answers=[],step=0;
function renderQuestion(){const q=quiz.questions[step];$('#quiz-card').innerHTML=`<div class="quiz-top"><span>BEHIND THE NAME</span><span>${step+1} / ${quiz.questions.length}</span></div><progress value="${step}" max="${quiz.questions.length}" aria-label="Quiz progress"></progress><form id="quiz-step"><fieldset><legend>${e(q.prompt)}</legend>${q.options.map((o,i)=>`<label class="quiz-option"><input type="radio" name="answer" value="${i}" ${answers[step]===i?'checked':''} required><span>${String.fromCharCode(65+i)}</span>${e(o)}</label>`).join('')}</fieldset><div class="quiz-controls">${step?'<button type="button" class="text-link" id="quiz-back">Previous</button>':'<span>Take your time.</span>'}<button type="submit" class="button">${step===quiz.questions.length-1?'Reveal my score':'Next question'}</button></div><p class="form-status" role="status"></p></form>`;
 $('#quiz-back')?.addEventListener('click',()=>{const v=$('#quiz-step input:checked')?.value;if(v!==undefined)answers[step]=Number(v);step--;renderQuestion();$('#quiz-card legend').tabIndex=-1;$('#quiz-card legend').focus();});
 $('#quiz-step').onsubmit=async ev=>{ev.preventDefault();answers[step]=Number(new FormData(ev.currentTarget).get('answer'));if(step<quiz.questions.length-1){step++;renderQuestion();$('#quiz-card legend').tabIndex=-1;$('#quiz-card legend').focus();}else{const b=ev.currentTarget.querySelector('button[type=submit]');b.disabled=true;try{let result;
 if(account.user&&account.flags.members&&account.profile){result=await rpc('portal_submit_quiz',{p_id:quiz.id,p_version:quiz.version,p_answers:answers});}
 else{const r=await fetch('/api/quiz',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:quiz.version,answers})});result=await r.json();if(!r.ok)throw Error(result.error||'The quiz could not be scored.');}
 renderResult(result);
 }catch(err){$('#quiz-step .form-status').textContent=msg(err);b.disabled=false;}}};
}
function renderResult(r){$('#quiz-card').innerHTML=`<div class="quiz-result">${sigil(r.percent>=80?'star':'book')}<p class="eyebrow">${r.mode==='member'?'YOUR CHAPTER, RECORDED':'PRACTICE COMPLETE'}</p><h3>${r.score} <em>/ ${r.total}</em></h3><p>${r.percent>=80?'You know your way around this world.':'There is always another detail to discover.'}</p><p class="small-note">${r.mode==='member'?(r.awarded?'Lorekeeper is in your badge cabinet. Your best score has been saved.':'Your best score is saved. Reach 80% to earn Lorekeeper.'):'Practice scores are not saved and do not award member badges.'}</p></div><details class="quiz-review"><summary>Explore the answers</summary>${r.results.map((v,i)=>`<article><strong>${i+1}. ${e(quiz.questions[i].prompt)}</strong><p>${v.correct?'✓ Correct':'Revisit this detail'} · ${e(quiz.questions[i].options[v.answer])}</p><small>${e(v.explanation)}</small></article>`).join('')}</details><div class="quiz-controls"><button class="button button-ghost" id="quiz-retry">Try again</button><a class="text-link" href="members.html">My chapter</a></div>`;$('#quiz-retry').onclick=()=>{answers=[];step=0;renderQuestion();};$('#quiz-card').tabIndex=-1;$('#quiz-card').focus();}
async function loadQuiz(){try{if(account.db&&account.flags.members)quiz=await rpc('portal_quiz',{p_id:'draconia-beginnings'});if(!quiz){const r=await fetch('/api/quiz');if(!r.ok)throw Error();quiz=await r.json();}$('#quiz-mode').textContent=account.user&&account.profile?'Member mode. Your best score is saved. Reach 80% to earn Lorekeeper.':'Practice is open to everyone. Sign in with a profile to save a score and earn Lorekeeper at 80%.';renderQuestion();}catch{$('#quiz-card').innerHTML=empty('The book could not be opened.','Refresh this page to try again.');}}
async function loadJournal(){const gen=++generation;if(!account.db||!account.flags.members)return;if(!account.user)$('#journal-polls').textContent='Loading community polls…';try{const p=await rpc('portal_public');if(gen!==generation)return;$('#journal-updates').innerHTML=p.updates.length?p.updates.map(n=>`<article class="journal-note" id="note-${n.id}"><p class="eyebrow">FROM THE CREATOR · ${date(n.published_at)}</p><h3>${e(n.title)}</h3><p class="post-body">${e(n.body)}</p>${n.film_id?`<button class="button button-ghost" data-video="${e(n.film_id)}">Watch this film</button>`:''}</article>`).join(''):empty('A fresh page.','The next production note is still being written.');
 $('#journal-polls').innerHTML=p.polls.length?p.polls.map(p=>{const sum=p.counts.reduce((a,b)=>a+Number(b),0);return `<form class="community-poll" data-poll="${p.id}"><h3>${e(p.question)}</h3><p class="small-note">${p.closed?'Closed':'Closes'} ${date(p.closes_at)} · ${sum} ${sum===1?'vote':'votes'}</p><fieldset ${p.closed||!account.user||!account.profile?'disabled':''}><legend class="sr-only">${e(p.question)}</legend>${p.options.map((o,i)=>`<label class="poll-option"><span><input type="radio" name="choice" value="${i}" ${p.my_choice===i?'checked':''} required>${e(o)}<b>${sum?Math.round(p.counts[i]/sum*100):0}%</b></span><progress value="${p.counts[i]}" max="${sum||1}" aria-label="${e(o)}: ${p.counts[i]} votes"></progress></label>`).join('')}</fieldset>${!p.closed&&account.user&&account.profile?`<button type="submit" class="button button-ghost">${p.my_choice===null?'Cast my vote':'Update my vote'}</button>`:!p.closed?'<a class="text-link" href="members.html">Sign in with a profile to vote</a>':''}<p class="form-status" role="status"></p></form>`;}).join(''):'<p class="small-note">No polls have been published yet.</p>';
 $('#journal-polls').querySelectorAll('form').forEach(f=>f.onsubmit=async ev=>{ev.preventDefault();await submit(f,async data=>{await rpc('portal_vote',{p_poll:f.dataset.poll,p_choice:Number(data.get('choice'))});await loadJournal();});});
 }catch{if(gen!==generation)return;$('#journal-updates').innerHTML=empty('The noticeboard is temporarily unavailable.','Refresh this page to try again.');}}
let studio={updates:[],polls:[],settings:{}};
const localTime=v=>{if(!v)return '';const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
async function loadStudio(){const gen=++generation;showLogin();$('#studio-workspace').hidden=true;$('#portal-login').hidden=false;$('#studio-audit').replaceChildren();if(!account.user){studio={updates:[],polls:[],settings:{}};document.querySelectorAll('#studio-workspace form').forEach(f=>f.reset());$('#edit-update').innerHTML='<option value="">New note</option>';$('#edit-poll').innerHTML='<option value="">New poll</option>';$('#studio-status').textContent='';}if(!account.user||!account.flags.members||account.loading)return;try{const data=await rpc('portal_studio');if(gen!==generation)return;studio=data;$('#portal-login').hidden=true;$('#studio-workspace').hidden=false;$('#studio-status').textContent='Signed in as the creator. Changes are saved to the connected database.';
 $('#edit-update').innerHTML='<option value="">New note</option>'+studio.updates.map(n=>`<option value="${n.id}">${e(n.title)}${n.published?'':' · Draft'}</option>`).join('');
 $('#edit-poll').innerHTML='<option value="">New poll</option>'+studio.polls.map(n=>`<option value="${n.id}">${e(n.question)}${n.published?'':' · Draft'}</option>`).join('');
 const f=$('#settings-form');f.elements.founding.value=localTime(studio.settings.founding_until);for(const id of ['youtube'])f.elements[id].value=studio.settings.socials[id]||'';
 $('#studio-audit').innerHTML=studio.audit.map(a=>`<p>${e(a.action)} · ${date(a.created_at)}${a.target?`<br><small>${e(a.target)}</small>`:''}</p>`).join('')||'<p>No changes recorded yet.</p>';
 }catch{$('#account-status').textContent='This account does not have access to the creator’s studio.';$('#portal-login-form').hidden=true;const b=document.createElement('button');b.className='text-link';b.textContent='Sign out';b.onclick=()=>signOut();$('#account-status').append(b);}}
$('#edit-update')?.addEventListener('change',ev=>{const n=studio.updates.find(x=>x.id===ev.target.value),f=$('#update-form');f.reset();f.elements.id.value=n?.id||'';if(n){f.elements.title.value=n.title;f.elements.body.value=n.body;f.elements.film.value=n.film_id||'';f.elements.publish.checked=n.published;}});
$('#edit-poll')?.addEventListener('change',ev=>{const n=studio.polls.find(x=>x.id===ev.target.value),f=$('#poll-form');f.reset();f.elements.id.value=n?.id||'';if(n){f.elements.question.value=n.question;f.elements.options.value=n.options.join('\n');f.elements.closes.value=localTime(n.closes_at);f.elements.publish.checked=n.published;}});
$('#update-form')?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;await submit(form,async f=>{const id=await rpc('portal_edit_update',{p_id:form.elements.id.value||(form.elements.id.value=crypto.randomUUID()),p_title:f.get('title'),p_body:f.get('body'),p_film:f.get('film')||null,p_publish:f.has('publish')});form.elements.id.value=id;await loadStudio();$('#edit-update').value=id;});});
$('#poll-form')?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;await submit(form,async f=>{const options=f.get('options').split('\n').map(s=>s.trim()).filter(Boolean);if(options.length<2||options.length>6)throw Error('Use two to six options.');const id=await rpc('portal_edit_poll',{p_id:form.elements.id.value||(form.elements.id.value=crypto.randomUUID()),p_question:f.get('question'),p_options:options,p_closes:new Date(f.get('closes')).toISOString(),p_publish:f.has('publish')});form.elements.id.value=id;await loadStudio();$('#edit-poll').value=id;});});
$('#settings-form')?.addEventListener('submit',async ev=>{ev.preventDefault();await submit(ev.currentTarget,async f=>{const socials=Object.fromEntries(['youtube'].map(id=>[id,f.get(id).trim()||null]));await rpc('portal_edit_settings',{p_until:f.get('founding')?new Date(f.get('founding')).toISOString():null,p_socials:socials});await loadStudio();});});
$('#artist-form')?.addEventListener('submit',async ev=>{ev.preventDefault();await submit(ev.currentTarget,async f=>{await rpc('portal_feature_artist',{p_member:f.get('member'),p_award:f.get('award')==='true'});await loadStudio();});});
try{const [m,c]=await Promise.all([fetch('data/portal.json'),fetch('data/films.json')]);if(!m.ok||!c.ok)throw Error();metadata=await m.json();if(metadata.supporterAchievement)metadata.achievements.push(metadata.supporterAchievement);catalog=(await c.json()).items;}catch{ /* The static page remains readable. */ }
await ready;
const page=document.body.dataset.page;
if(page==='members.html'){try{const r=await fetch('/api/films');if(r.ok){const fresh=await r.json();if(fresh.items?.length)catalog=fresh.items;}}catch{}await loadMembers();}
if(page==='profile.html')await loadPublicProfile();
if(page==='lore.html')await loadQuiz();
if(page==='journal.html')await loadJournal();
if(page==='studio.html')await loadStudio();
document.addEventListener('draconia-account',()=>{if(page==='members.html')loadMembers();if(page==='studio.html')loadStudio();if(page==='journal.html')loadJournal();});
