import {account, ready, rpc} from './account.js';
import {escapeHTML as e} from './ui.js';
import {loadPostImages, enlargeImage} from './forum-images.js';

import {pictureURL,pictureImage,closesLabel,leaderFeature,folderPanel,arrangeControls} from './gallery-display.js';
import {setupComposer} from './gallery-composer.js';

const $ = selector => document.querySelector(selector);
const form = $('#gallery-form');
const signIn = 'login.html?next=%2Fgallery';
const grid = $('#gallery-grid');
const format = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const weekLabel = day => format.format(new Date(day+'T00:00:00Z'));
const message = error => error?.message?.length < 210 ? error.message : 'Something went wrong. Please try again.';
const params = new URLSearchParams(location.search);
let week = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') || '') ? params.get('week') : null;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let picture=uuid.test(params.get('picture')||'')?params.get('picture'):null;
let intent=params.get('intent')==='like'?'like':null;
let returned=false, folderScope='all', folders=[];
let collage = false;
let revision = 0;
let offset = 0;
let currentWeek;
let moderator = false;
let viewer;
let reconcile;
async function syncEditions() {
  if(!reconcile) reconcile=fetch('/api/gallery-editions').then(response=>{
    if(!response.ok) throw Error('Daily entries could not be refreshed.');
  }).catch(()=>{reconcile=null;});
  await reconcile;
}
const canPost = () => Boolean(account.user && account.profile && !account.recovery);
const say = text => { $('#gallery-status').textContent = text; };
const composer=setupComposer({form,account,rpc,onPublished:async()=>{
  collage=false;week=null;clearPictureRoute();await load();
}});
function clearPictureRoute() {
  picture=null;intent=null;returned=false;
  history.replaceState(null,'',location.pathname+(week?'?week='+encodeURIComponent(week):''));
}
function folderNote(text) {
  const box=$('#gallery-folder-status');box.hidden=!text;box.textContent=text;
}

function authUI() {
  const loggedIn = canPost();
  form.hidden = loggedIn === false;
  const prompt = $('#gallery-signin');
  prompt.hidden = loggedIn;
  const link = prompt.querySelector('a');
  link.href = account.user && !account.recovery ? 'members.html' : signIn;
  link.textContent = account.user && !account.recovery ? 'Choose your display name to post' : 'Sign in to share a picture';
}

function card(row) {
  const open = row.week === currentWeek;
  const canLike = open && !row.own && canPost();
  const thread = 'community.html?category=fan-art&amp;thread='+encodeURIComponent(row.id);
  const official = Number.isInteger(row.official_day);
  const likeLogin='login.html?next='+encodeURIComponent(pictureURL(row,'like'));
  const pictureLogin='login.html?next='+encodeURIComponent(pictureURL(row));
  const linkLabel=account.user?'Complete your profile':'Log in';
  const tally = row.likes+' '+(row.likes===1?'vote':'votes');
  const reaction = canLike
    ? `<button class="gallery-vote" data-action="like" aria-pressed="${row.liked}">${row.liked?'Remove my vote':'Vote for this picture'}</button>`
    : open && !canPost() ? `<a class="gallery-vote" data-like-login href="${e(likeLogin)}">${linkLabel} to vote</a>`
    : `<span class="gallery-vote-state">${open?'Your entry':'Voting closed'}</span>`;
  const save = canPost()
    ? `<button data-action="save" aria-pressed="${row.saved}">${row.saved?'Saved to collage':'Save to collage'}</button>`
    : `<a href="${e(pictureLogin)}">${linkLabel} to save</a>`;
  return `<article class="gallery-card" data-topic="${e(row.id)}" id="picture-${e(row.id)}" tabindex="-1">
    <button class="gallery-picture" data-enlarge="${e(row.path)}" ${official?'data-edition':''} aria-label="Enlarge picture by ${e(row.name)}">
      ${pictureImage(row)}</button>
    <div class="gallery-card-body"><p class="gallery-credit">${official?'Daily edition '+row.official_day+' · ':''}By ${e(row.name)}${collage?' · Week of '+weekLabel(row.week):''}</p>${row.title?'<h3>'+e(row.title)+'</h3>':''}<p class="gallery-caption">${e(row.caption)}</p>
    <div class="gallery-vote-row">${reaction}<span class="gallery-vote-count">${tally}</span></div><div class="gallery-actions">${save}${official?'':'<a href="'+thread+'">Discussion</a>'}${moderator?'<button data-hide>Hide picture</button>':''}</div>
    ${collage?arrangeControls(row,folders,folderScope):''}
    ${canPost()?'<details class="gallery-report"><summary>Report picture</summary><form data-report><label>Reason<input name="reason" minlength="5" maxlength="1000" required></label><button>Send report</button></form></details>':''}</div>
  </article>`;
}

function showRecap(recap) {
  const result = $('#gallery-result');
  result.hidden = collage;
  if (collage) return;
  result.innerHTML=leaderFeature(recap);
}

async function load(append=false) {
  const request = ++revision;
  $('#gallery-week-label').hidden=collage;
  $('#gallery-wall-title').textContent=collage?'My collage':'Vote for picture of the week';
  $('#gallery-period').textContent=collage?'Your private collection of saved pictures from every exhibition.':(canPost()?'Select':'Sign in and select')+' “Vote for this picture” beneath a favourite. You can vote once on each entry by another artist, and remove your vote while voting is open.';
  for(const button of document.querySelectorAll('[data-collection]'))button.setAttribute('aria-pressed',String((button.dataset.collection==='collage')===collage));
  $('#gallery-more').hidden=true;
  const panel=$('#gallery-folders'),linked=$('#gallery-linked'),hint=$('#gallery-intent');
  if(!append){
    grid.replaceChildren();offset=0;linked.replaceChildren();linked.hidden=true;hint.hidden=true;
    $('#gallery-result').hidden=true;panel.hidden=true;panel.replaceChildren();
  }
  if(collage&&!canPost()){
    $('#gallery-status').innerHTML=`<a class="text-link" href="${account.user?'members.html':signIn}">${account.user?'Complete your profile':'Sign in'}</a> to keep a personal collage.`;
    return;
  }
  say('Loading pictures…');
  try {
    await syncEditions();
    let target=null;
    if(picture&&!collage&&!append){
      target=await rpc('gallery_picture',{p_picture:picture});
      if(request!==revision)return;
      if(target)week=target.week;
    }
    const data=collage?await rpc('gallery_collection',{p_folder:uuid.test(folderScope)?folderScope:null,p_unfiled:folderScope==='unfiled',p_offset:offset}):
      await rpc('gallery_feed',{p_week:week,p_collage:false,p_offset:offset});
    if(request!==revision)return;
    currentWeek=data.current_week;
    if(collage){
      folders=data.folders;panel.innerHTML=folderPanel(data,folderScope);panel.hidden=false;
      $('#gallery-review').hidden=true;
    }else{
      moderator=data.moderator;$('#gallery-review').hidden=!moderator;
      $('#gallery-week').innerHTML=[...new Set([data.week,...data.weeks])].sort().reverse().map(w=>`<option value="${e(w)}" ${w===data.week?'selected':''}>${weekLabel(w)}${w===currentWeek?' · this week':''}</option>`).join('');
      if(data.week!==currentWeek)$('#gallery-period').textContent='Voting has closed for this week. Choose “This week” to see the entries you can vote on now.';
      if(!append)showRecap(data.recap);
    }
    if(!collage&&picture&&data.rows.some(r=>r.id===picture)){linked.replaceChildren();linked.hidden=true;}
    if(target&&!data.rows.some(r=>r.id===picture)){linked.innerHTML=card(target);linked.hidden=false;}
    grid.insertAdjacentHTML('beforeend',data.rows.map(card).join(''));
    offset+=data.rows.length;$('#gallery-more').hidden=!data.has_more;
    say(offset?'':collage?'No saved pictures here yet.':data.week===currentWeek?'Voting opens as soon as the first picture is posted this week.':'There were no entries this week.');
    if(picture&&!append&&!collage){
      hint.hidden=false;
      hint.textContent=!target?'This picture is no longer available.':intent!=='like'?'Selected picture.':
        target.week!==currentWeek?'Voting has closed for this picture.':target.own?'This is your entry. You can vote for other artists’ pictures.':target.liked?'Your vote is counted.':canPost()?'Choose “Vote for this picture” below.':'Log in to vote for this picture.';
      if(target){
        const selected=document.getElementById('picture-'+picture);
        selected?.setAttribute('data-returned','');
        if(!returned){
          returned=true;
          const destination=intent==='like'&&selected?.querySelector('[data-action="like"],[data-like-login]')||selected;
          destination?.focus({preventScroll:true});destination?.scrollIntoView?.({block:'center'});
        }
      }
    }
    await Promise.all([loadPostImages(account.db,$('#gallery-wall')),loadPostImages(account.db,$('#gallery-result'))]);
  } catch (error) {
    if(request!==revision) return;
    say(account.db ? message(error) : 'The community gallery is temporarily unavailable.');
    const retry = document.createElement('button');
    retry.className='text-link'; retry.textContent='Try again'; retry.addEventListener('click',()=>load(append),{once:true});
    $('#gallery-status').append(' ',retry);
  }
}

$('#gallery-week').addEventListener('change',event=>{week=event.target.value;clearPictureRoute();folderNote('');void load();});
$('#gallery-more').addEventListener('click',()=>load(true));
for(const button of document.querySelectorAll('[data-collection]')) button.addEventListener('click',()=>{collage=button.dataset.collection==='collage';clearPictureRoute();folderNote('');void load();});
$('#gallery-wall').addEventListener('click',async event=>{
  const button=event.target.closest('button');
  const topic=button?.closest('[data-topic]')?.dataset.topic;
  if(!topic)return;
  if(button.dataset.arrange || button.dataset.cover) {
    await organise(button,()=>button.dataset.cover?rpc('gallery_folder_change',{p_action:'cover',p_folder:button.dataset.cover,p_picture:topic}):rpc('gallery_arrange',{p_picture:topic,p_action:button.dataset.arrange}),button.dataset.cover?'Folder cover updated.':'Picture order updated.');return;
  }
  if(button.hasAttribute('data-enlarge')){
    const dialog=$('#gallery-dialog');
    dialog.querySelector('img').alt=button.querySelector('img').alt;
    if(button.hasAttribute('data-edition')){
      dialog.querySelector('[role=status]').textContent='';
      dialog.querySelector('img').src=button.querySelector('img').src;dialog.showModal();return;
    }
    try{await enlargeImage(account.db,button.dataset.enlarge,dialog);}catch(error){dialog.querySelector('[role=status]').textContent=message(error);}
    return;
  }
  if(!button.dataset.action && !button.hasAttribute('data-hide')) return;
  button.disabled=true;
  try {
    if(button.hasAttribute('data-hide')){
      if(!window.confirm('Hide this picture from the gallery and chronicle?'))return;
      await rpc('gallery_moderate',{p_topic:topic,p_action:'hide'});document.dispatchEvent(new Event('gallery-visibility-changed'));
    } else {
      await rpc('gallery_react',{p_topic:topic,p_action:button.dataset.action,p_active:button.getAttribute('aria-pressed')!=='true'});
    }
    const voted=button.dataset.action==='like';
    const added=button.getAttribute('aria-pressed')!=='true';
    const sameView=revision;
    if(voted && !collage && offset>24){picture=topic;intent='like';}
    await load();
    if(voted && revision===sameView+1) {
      say(added?'Your vote has been counted.':'Your vote has been removed.');
      document.getElementById('picture-'+topic)?.querySelector('[data-action="like"]')?.focus({preventScroll:true});
    }
  } catch(error){say(message(error));} finally{button.disabled=false;}
});
$('#gallery-wall').addEventListener('submit',async event=>{
  const report=event.target.closest('[data-report]');if(!report)return;
  event.preventDefault();
  const button=report.querySelector('button');button.disabled=true;
  try {
    await rpc('gallery_report',{p_topic:report.closest('[data-topic]').dataset.topic,p_reason:report.elements.reason.value.trim()});
    const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Report sent to the moderators.';
    report.closest('details').replaceWith(note);
  } catch(error){say(message(error));} finally{button.disabled=false;}
});

async function organise(control,mutate,notice) {
  control.disabled=true;
  const user=account.user?.id;
  try {await mutate();if(user!==account.user?.id)return;folderNote(notice);await load();}
  catch(error){if(user===account.user?.id)folderNote(message(error));}
  finally{control.disabled=false;}
}
$('#gallery-wall').addEventListener('change',async event=>{
  const select=event.target.closest('[data-move-folder]');if(!select)return;
  await organise(select,()=>rpc('gallery_arrange',{p_picture:select.closest('[data-topic]').dataset.topic,p_action:'move',p_folder:select.value||null}),'Picture moved.');
});
$('#gallery-folders').addEventListener('click',async event=>{
  const tab=event.target.closest('[data-folder]');if(tab){folderScope=tab.dataset.folder;folderNote('');await load();return;}
  const action=event.target.closest('[data-folder-action]');if(!action)return;
  const operation=action.dataset.folderAction,id=folderScope;
  if(operation==='delete'&&!window.confirm('Delete this folder and move its pictures to Unfiled?'))return;
  await organise(action,async()=>{await rpc('gallery_folder_change',{p_action:operation,p_folder:id});if(operation==='delete')folderScope='unfiled';},operation==='delete'?'Folder removed. Your pictures are in Unfiled.':'Folder order updated.');
});
$('#gallery-folders').addEventListener('submit',async event=>{
  const editor=event.target.closest('[data-folder-form]');if(!editor)return;event.preventDefault();
  const operation=editor.dataset.folderForm,name=editor.elements.name.value.trim(),owner=account.user?.id;
  if(!name)return;
  await organise(editor.querySelector('button'),async()=>{
    const id=await rpc('gallery_folder_change',{p_action:operation,p_folder:operation==='create'?null:folderScope,p_name:name});
    if(account.user?.id===owner)folderScope=id;
  },operation==='create'?'Folder created.':'Folder renamed.');
});
$('#gallery-result').addEventListener('click',event=>{
  const button=event.target.closest('[data-slide]');if(!button)return;
  const track=$('.gallery-lead-track'),step=track.querySelector('figure').getBoundingClientRect().width+16;
  track.scrollBy({left:Number(button.dataset.slide)*step,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
});
let reloadedDeadline='';
setInterval(()=>{
  const timer=$('#gallery-result time');if(!timer||$('#gallery-result').hidden)return;
  const closed=timer.dataset.closed==='true';timer.textContent=closesLabel(timer.dateTime,closed);
  if(!closed&&Date.parse(timer.dateTime)<=Date.now()&&reloadedDeadline!==timer.dateTime){reloadedDeadline=timer.dateTime;void load();}
},30000);

async function review() {
  const panel=$('#gallery-review-list');
  try{
    const rows=await rpc('gallery_review');
    panel.innerHTML=rows.length?rows.map(r=>`<article><strong>Day ${Number(r.day)} · ${e(r.title)}</strong><p>${e(r.reason)}</p><button class="text-link" data-review-topic="${e(r.topic_id)}" data-operation="resolve">Dismiss reports</button> <button class="text-link" data-review-topic="${e(r.topic_id)}" data-operation="hide">Hide picture</button></article>`).join(''):'No open reports for daily entries.';
  }catch(error){panel.textContent=message(error);}
}
$('#gallery-review').addEventListener('toggle',event=>{if(event.target.open)void review();});
$('#gallery-review-list').addEventListener('click',async event=>{
  const button=event.target.closest('[data-review-topic]');if(!button)return;
  if(button.dataset.operation==='hide'&&!window.confirm('Hide this picture from public view?'))return;
  button.disabled=true;
  try{await rpc('gallery_moderate',{p_topic:button.dataset.reviewTopic,p_action:button.dataset.operation});document.dispatchEvent(new Event('gallery-visibility-changed'));await review();await load();}
  catch(error){say(message(error));button.disabled=false;}
});
function sync() {
  if(account.loading)return;
  const identity=(account.user?.id || '')+'|'+(account.profile?.display_name || '')+'|'+Boolean(account.db);
  if(viewer===identity) return;
  if(viewer!==undefined){
    folders=[];folderScope='all';folderNote('');$('#gallery-review-list').replaceChildren();$('#gallery-review').hidden=true;
  }
  viewer=identity;
  composer.setUser(account.user?.id||null);
  authUI();void load();
}
document.addEventListener('draconia-account',sync);
ready.then(sync);
