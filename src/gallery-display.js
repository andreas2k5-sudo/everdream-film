import {escapeHTML as e} from './ui.js';

export function pictureURL(row, intent='') {
  const params=new URLSearchParams({week:row.week,picture:row.id});
  if(intent==='like')params.set('intent','like');
  return '/gallery?'+params;
}
export function pictureImage(row,{lazy=true}={}) {
  const official=Number.isInteger(row.official_day);
  return `<img ${official?'src="'+e('/'+row.path)+'"':'data-forum-image-src="'+e(row.path)+'"'} alt="${e(row.alt || (row.name?'Picture by '+row.name:''))}" ${row.width?'width="'+Number(row.width)+'" height="'+Number(row.height)+'"':''} ${lazy?'loading="lazy"':''}><span class="gallery-image-state" ${official?'hidden':''}>Loading image…</span>`;
}

const absoluteTime=new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const durationNumber=new Intl.NumberFormat(undefined);
export function closesLabel(iso,closed,now=Date.now()) {
  const ms=new Date(iso).getTime()-now;
  if(!Number.isFinite(ms))return '';
  const local=absoluteTime.format(new Date(iso));
  if(closed || ms<=0)return 'Voting closed '+local;
  const minutes=Math.ceil(ms/60000),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);
  const remaining=days?durationNumber.format(days)+'d '+durationNumber.format(hours)+'h':hours?durationNumber.format(hours)+'h '+durationNumber.format(minutes%60)+'m':durationNumber.format(minutes)+'m';
  return remaining+' left · Closes '+local;
}
export function leaderFeature(recap) {
  const number=recap.leaders.length;
  const heading=number>1?(recap.closed?'Joint winners':'Tied for the lead'):number?(recap.closed?'Winning picture':'Leading picture'):(recap.closed?'Exhibition results':'Picture of the week');
  const end=recap.closes_at || (recap.week?new Date(Date.parse(recap.week+'T00:00:00Z')+7*86400000).toISOString():'');
  return `<div class="gallery-lead-head"><div><h3>${heading}</h3><div class="gallery-total">${recap.entries} ${recap.entries===1?'entry':'entries'} · ${recap.likes} ${recap.likes===1?'like':'likes'}</div></div>
    ${end?'<time datetime="'+e(end)+'" data-closed="'+Boolean(recap.closed)+'">'+e(closesLabel(end,recap.closed))+'</time>':''}</div>
    ${number?`<div class="gallery-lead-track" aria-label="Pictures sharing first place">${recap.leaders.map((row,index)=>`<figure class="gallery-lead-slide"><a href="${e(pictureURL({...row,week:row.week||recap.week}))}" aria-label="View picture by ${e(row.name)}">${pictureImage(row,{lazy:index>0})}</a><figcaption><div>${row.title?'<strong>'+e(row.title)+'</strong>':''}<span>By ${e(row.name)}</span></div><b>${row.likes} ${row.likes===1?'like':'likes'}</b></figcaption></figure>`).join('')}</div>
    ${number>1?'<div class="gallery-lead-controls"><button type="button" class="text-link" data-slide="-1">Previous picture</button><button type="button" class="text-link" data-slide="1">Next picture</button></div>':''}`:
    '<p class="gallery-no-leader">'+(recap.closed?'No picture received a vote this week.':recap.entries?'Voting is open. The first like will put a picture in the lead.':'The wall is open. <a href="#share-picture">Share the first picture this week.</a>')+'</p>'}`;
}

export function folderPanel(data,selected) {
  const folder=data.folders.find(f=>f.id===selected);
  const tab=(id,name,count,cover=null)=>`<button type="button" data-folder="${e(id)}" aria-pressed="${selected===id}" class="gallery-folder-tile">
    ${cover?'<span class="gallery-folder-cover">'+pictureImage(cover)+'</span>':''}<span>${e(name)} <small>${count}</small></span></button>`;
  return `<div class="gallery-folder-tabs" aria-label="Choose a folder">${tab('all','All saved',data.totals.all)}${tab('unfiled','Unfiled',data.totals.unfiled)}${data.folders.map(f=>tab(f.id,f.name,f.count,f.cover)).join('')}</div>
    <div class="gallery-folder-tools"><form data-folder-form="create"><label>New folder<input name="name" maxlength="60" required placeholder="Folder name" autocomplete="off"></label><button>Create folder</button></form>
    ${folder?`<details><summary>Manage ${e(folder.name)}</summary><form data-folder-form="rename"><label>Folder name<input name="name" maxlength="60" required value="${e(folder.name)}"></label><button>Rename</button></form>
    <div class="gallery-actions"><button data-folder-action="up" ${data.folders[0].id===selected?'disabled':''}>Move folder earlier</button><button data-folder-action="down" ${data.folders.at(-1).id===selected?'disabled':''}>Move folder later</button><button data-folder-action="delete">Delete folder</button></div></details>`:''}</div>`;
}
export function arrangeControls(row,folders,scope) {
  return `<details class="gallery-arrange"><summary>Organise picture</summary><label>Folder<select data-move-folder><option value="">Unfiled</option>${folders.map(f=>`<option value="${e(f.id)}" ${f.id===row.folder_id?'selected':''}>${e(f.name)}</option>`).join('')}</select></label>
    <div class="gallery-actions">${scope!=='all'?'<button data-arrange="up">Move earlier</button><button data-arrange="down">Move later</button>':''}${row.folder_id?'<button data-cover="'+e(row.folder_id)+'">Use as folder cover</button>':''}</div></details>`;
}
