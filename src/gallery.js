import {account, ready, rpc} from './account.js';
import {escapeHTML as e} from './ui.js';
import {prepareImage, loadPostImages, enlargeImage} from './forum-images.js';

const $ = selector => document.querySelector(selector);
const form = $('#gallery-form');
const signIn = 'login.html?next=%2Fgallery';
const grid = $('#gallery-grid');
const format = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const weekLabel = day => format.format(new Date(day+'T00:00:00Z'));
const message = error => error?.message?.length < 210 ? error.message : 'Something went wrong. Please try again.';
const params = new URLSearchParams(location.search);
let week = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') || '') ? params.get('week') : null;
let collage = false;
let revision = 0;
let offset = 0;
let currentWeek;
let moderator = false;
let draft;
let draftVersion = 0;
let posting = false;
let preparing = false;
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
const formNote = text => { $('#gallery-form-status').textContent = text; };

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
  const image = official ? '/'+row.path : null;
  const reaction = canLike
    ? `<button data-action="like" aria-pressed="${row.liked}">${row.liked?'Liked':'Like'} · ${row.likes}</button>`
    : `<span>${row.likes} ${row.likes===1?'like':'likes'}</span>`;
  const save = canPost()
    ? `<button data-action="save" aria-pressed="${row.saved}">${row.saved?'Saved to collage':'Save to collage'}</button>`
    : `<a href="${account.user?'members.html':signIn}">${account.user?'Complete your profile':'Sign in'} to participate</a>`;
  return `<article class="gallery-card" data-topic="${e(row.id)}" id="picture-${e(row.id)}">
    <button class="gallery-picture" data-enlarge="${e(row.path)}" ${official?'data-edition':''} aria-label="Enlarge picture by ${e(row.name)}">
      <img ${official?'src="'+e(image)+'"':'data-forum-image-src="'+e(row.path)+'"'} alt="${e(row.alt || 'Picture by '+row.name)}" width="${Number(row.width)}" height="${Number(row.height)}" loading="lazy"><span ${official?'hidden':''}>Loading image…</span></button>
    <div class="gallery-card-body"><p class="gallery-credit">${official?'Daily edition '+row.official_day+' · ':''}By ${e(row.name)}${collage?' · Week of '+weekLabel(row.week):''}</p>${row.title?'<h3>'+e(row.title)+'</h3>':''}<p class="gallery-caption">${e(row.caption)}</p>
    <div class="gallery-actions">${reaction}${save}${official?'':'<a href="'+thread+'">Discussion</a>'}${moderator?'<button data-hide>Hide picture</button>':''}</div>
    ${canPost()?'<details class="gallery-report"><summary>Report picture</summary><form data-report><label>Reason<input name="reason" minlength="5" maxlength="1000" required></label><button>Send report</button></form></details>':''}</div>
  </article>`;
}

function showRecap(recap) {
  const result = $('#gallery-result');
  result.hidden = collage;
  if (collage) return;
  const names = [...new Set(recap.leaders.map(row=>row.name))].join(', ');
  const leaders = names ? ` ${recap.closed?'Winner':'Leading artist'}${recap.leaders.length>1?'s':''} · ${names} (${recap.leaders[0].likes} ${recap.leaders[0].likes===1?'like':'likes'}${recap.leaders.length>1?' each':''}).` :
    recap.closed ? ' No winner this week.' : '';
  result.textContent = `${recap.closed?'Final result':'This week'} · ${recap.entries} ${recap.entries===1?'picture':'pictures'} · ${recap.likes} ${recap.likes===1?'like':'likes'}.${leaders}`;
}

async function load(append=false) {
  const request = ++revision;
  $('#gallery-week-label').hidden = collage;
  $('#gallery-wall-title').textContent = collage ? 'My collage' : 'The weekly exhibition';
  $('#gallery-period').textContent = collage ? 'Your private collection of saved pictures from every exhibition.' : 'Voting closes every Monday at 00:00 UTC. Tied pictures with at least one like share first place.';
  for (const button of document.querySelectorAll('[data-collection]')) button.setAttribute('aria-pressed',String((button.dataset.collection==='collage')===collage));
  $('#gallery-more').hidden = true;
  if (!append) {
    grid.replaceChildren();
    offset = 0;
    $('#gallery-result').hidden = true;
  }
  if (collage && !account.user) {
    $('#gallery-status').innerHTML = `<a class="text-link" href="${signIn}">Sign in</a> to keep a personal collage.`;
    return;
  }
  say('Loading pictures…');
  try {
    await syncEditions();
    const data = await rpc('gallery_feed',{p_week:week,p_collage:collage,p_offset:offset});
    if (request!==revision) return;
    currentWeek = data.current_week;
    moderator = data.moderator;
    $('#gallery-review').hidden = !moderator;
    $('#gallery-week').innerHTML = [...new Set([data.week,...data.weeks])].sort().reverse().map(w=>`<option value="${e(w)}" ${w===data.week?'selected':''}>${weekLabel(w)}${w===currentWeek?' · this week':''}</option>`).join('');
    showRecap(data.recap);
    grid.insertAdjacentHTML('beforeend',data.rows.map(card).join(''));
    offset += data.rows.length;
    $('#gallery-more').hidden = !data.has_more;
    say(offset ? '' : collage ? 'Your collage is empty. Choose “Save to collage” on a picture you love.' : 'No pictures have been entered for this week.');
    await loadPostImages(account.db,grid);
  } catch (error) {
    if(request!==revision) return;
    say(account.db ? message(error) : 'The community gallery is temporarily unavailable.');
    const retry = document.createElement('button');
    retry.className='text-link'; retry.textContent='Try again'; retry.addEventListener('click',()=>load(append),{once:true});
    $('#gallery-status').append(' ',retry);
  }
}

async function dispose(item, published=false) {
  if (!item) return;
  URL.revokeObjectURL(item.preview);
  if (!item.reservation || published) return;
  try {
    const {error} = await account.db.storage.from('forum-images').remove([item.reservation.path]);
    if (!error) await rpc('forum_discard_images',{p_ids:[item.reservation.id]});
  } catch { /* The storage policy leaves published pictures intact if the response was interrupted. */ }
}

form.elements.picture.addEventListener('change',async event=>{
  const version=++draftVersion;
  const file=event.target.files[0];
  const old=draft; draft=null;
  void dispose(old);
  const preview=$('#gallery-preview');
  preview.hidden=true; preview.removeAttribute('src');
  preparing=Boolean(file);
  if(!file){formNote('');return;}
  formNote('Preparing your picture…');
  try {
    const item=await prepareImage(file);
    if(version!==draftVersion){await dispose(item);return;}
    draft=item; preview.src=item.preview; preview.hidden=false; formNote('');
  } catch(error) {
    if(version===draftVersion){form.elements.picture.value='';formNote(message(error));}
  } finally { if(version===draftVersion) preparing=false; }
});

async function publish(item,caption,alt) {
  if (!item.reservation) {
    const data=await rpc('forum_reserve_images',{p_images:[{width:item.width,height:item.height,size:item.blob.size}]});
    item.reservation=data[0];
  }
  const bucket=account.db.storage.from('forum-images');
  if (!item.uploaded) {
    const {error}=await bucket.upload(item.reservation.path,item.blob,{contentType:'image/jpeg',cacheControl:'300',upsert:false});
    if (error && (await bucket.createSignedUrl(item.reservation.path,60)).error) throw error;
    item.uploaded=true;
  }
  return rpc('gallery_publish',{p_image:item.reservation.id,p_caption:caption,p_alt:alt});
}

form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (posting) return;
  if (preparing || !draft) {formNote(preparing?'Your picture is still being prepared.':'Choose an image first.');return;}
  const caption=form.elements.caption.value.trim(),alt=form.elements.alt.value.trim();
  if(caption.length<10){formNote('Write a caption of at least 10 characters.');form.elements.caption.focus();return;}
  const item=draft;
  posting=true;
  for (const field of form.elements) field.disabled=true;
  formNote('Publishing your picture…');
  try {
    await publish(item,caption,alt);
    if(draft!==item) return;
    draft=null; await dispose(item,true);
    form.reset(); $('#gallery-preview').hidden=true; $('#gallery-preview').removeAttribute('src');
    formNote('Your picture is in this week’s exhibition.'); collage=false; week=null; await load();
  } catch(error) {formNote(message(error));}
  finally {posting=false;for(const field of form.elements) field.disabled=false;}
});

$('#gallery-week').addEventListener('change',event=>{week=event.target.value;void load();});
$('#gallery-more').addEventListener('click',()=>load(true));
for(const button of document.querySelectorAll('[data-collection]')) button.addEventListener('click',()=>{collage=button.dataset.collection==='collage';void load();});
grid.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button) return;
  const topic=button.closest('[data-topic]').dataset.topic;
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
    await load();
  } catch(error){say(message(error));} finally{button.disabled=false;}
});
grid.addEventListener('submit',async event=>{
  const report=event.target.closest('[data-report]');if(!report)return;
  event.preventDefault();
  const button=report.querySelector('button');button.disabled=true;
  try {
    await rpc('gallery_report',{p_topic:report.closest('[data-topic]').dataset.topic,p_reason:report.elements.reason.value.trim()});
    const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Report sent to the moderators.';
    report.closest('details').replaceWith(note);
  } catch(error){say(message(error));} finally{button.disabled=false;}
});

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
  if(viewer!==undefined && draft){void dispose(draft);draft=null;form.reset();$('#gallery-preview').hidden=true;}
  viewer=identity;
  authUI();void load();
}
document.addEventListener('draconia-account',sync);
ready.then(sync);
