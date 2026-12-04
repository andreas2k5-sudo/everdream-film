import {escapeHTML as e} from './ui.js';
export const MAX_IMAGES=3, MAX_SOURCE_BYTES=10*1024*1024;
export function validateImageFile(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG or WebP image.');
 if(!file.size||file.size>MAX_SOURCE_BYTES)throw Error('Each original image must be smaller than 10 MB.');
}
export async function prepareImage(file){
 validateImageFile(file);
 const image=await createImageBitmap(file).catch(()=>{throw Error('This image could not be opened. Try another JPG, PNG or WebP.');});
 try{
  if(image.width*image.height>50000000)throw Error('This image is too large. Resize it before uploading.');
  const scale=Math.min(1,1600/Math.max(image.width,image.height));
  const width=Math.max(1,Math.round(image.width*scale)),height=Math.max(1,Math.round(image.height*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');context.fillStyle='#ffffff';context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
  if(!blob||blob.size>2097152)throw Error('This image is still too large. Try a smaller image.');
  return {blob,width,height,name:file.name,alt:'',preview:URL.createObjectURL(blob)};
 }finally{image.close();}
}
export function imageFields(){return `<fieldset class="image-composer"><legend>Add images <span>optional</span></legend><label class="image-picker">Choose images<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-image-input></label><p class="small-note">Up to 3 JPG, PNG or WebP images, 10 MB each. We resize images before uploading. Share only images you have permission to publish.</p><div class="image-drafts"></div><p class="image-status" role="status"></p></fieldset>`;}
export class ImageComposer{
 constructor(form,db){this.form=form;this.db=db;this.items=[];this.busy=false;this.version=0;this.root=form.querySelector('.image-composer');
  this.root.querySelector('[data-image-input]').addEventListener('change',ev=>this.add([...ev.target.files]));
  this.root.addEventListener('input',ev=>{if(ev.target.dataset.imageAlt!==undefined)this.items[Number(ev.target.dataset.imageAlt)].alt=ev.target.value;});
  this.root.addEventListener('click',ev=>{const b=ev.target.closest('[data-image-remove]');if(!b||this.busy)return;const [item]=this.items.splice(Number(b.dataset.imageRemove),1);URL.revokeObjectURL(item.preview);this.discard([item]);this.paint();});
 }
 say(message){this.root.querySelector('.image-status').textContent=message;}
 async add(files){if(this.busy)return;const version=this.version;this.busy=true;this.say('Preparing images…');
  try{if(this.items.length+files.length>MAX_IMAGES)throw Error('You can add up to 3 images per post.');
   for(const file of files){const item=await prepareImage(file);if(version!==this.version){URL.revokeObjectURL(item.preview);return;}this.items.push(item);}
   this.say('Images are ready. They will be uploaded when you publish.');
  }catch(err){this.say(err.message);}finally{this.busy=false;this.root.querySelector('[data-image-input]').value='';this.paint();}
 }
 paint(){this.root.querySelector('.image-drafts').innerHTML=this.items.map((v,i)=>`<div class="image-draft"><img src="${v.preview}" alt="Selected image ${i+1}"><div><label>Image description <span class="small-note">(optional)</span><input data-image-alt="${i}" maxlength="160" value="${e(v.alt)}" placeholder="Describe the image for other readers"></label><button type="button" class="text-link" data-image-remove="${i}">Remove image ${i+1}</button></div></div>`).join('');}
 async discard(items){const reserved=items.filter(v=>v.reservation);if(!reserved.length)return;
  try{const {error}=await this.db.storage.from('forum-images').remove(reserved.map(v=>v.reservation.path));if(!error)await this.db.rpc('forum_discard_images',{p_ids:reserved.map(v=>v.reservation.id)});}catch{/* Best effort; quotas still count unfinished uploads. */}
 }
 clear(published=false){++this.version;const old=this.items;this.items=[];old.forEach(v=>URL.revokeObjectURL(v.preview));if(!published)this.discard(old);this.say('');this.paint();}
 async upload(){if(this.busy)throw Error('Please wait for your images to finish preparing.');
  if(!this.items.length)return [];
  this.busy=true;
  try{for(let index=0;index<this.items.length;index++){
   const item=this.items[index];this.say(`Uploading image ${index+1} of ${this.items.length}…`);
   if(!item.reservation){const {data,error}=await this.db.rpc('forum_reserve_images',{p_images:[{width:item.width,height:item.height,size:item.blob.size}]});if(error)throw error;item.reservation=data[0];}
   if(!item.uploaded){const {error}=await this.db.storage.from('forum-images').upload(item.reservation.path,item.blob,{contentType:'image/jpeg',cacheControl:'300',upsert:false});
    if(error){
     // An interrupted response may still have stored the object. A signed read verifies it.
     const check=await this.db.storage.from('forum-images').createSignedUrl(item.reservation.path,60);
     if(check.error)throw error;
    }
    item.uploaded=true;
   }
  }
  return this.items.map(v=>({id:v.reservation.id,alt:v.alt.trim()}));
  }finally{this.busy=false;}
 }
}
export function imageGallery(images=[]){if(!images.length)return '';return `<div class="post-images">${[...images].sort((a,b)=>a.position-b.position).map((v,i)=>`<figure><button class="post-image-button" data-forum-image="${e(v.object_path)}" aria-label="Enlarge image ${i+1}${v.alt_text?': '+e(v.alt_text):''}"><img data-forum-image-src="${e(v.object_path)}" alt="${e(v.alt_text||'Image shared with this post')}" width="${v.width}" height="${v.height}" loading="lazy"><span class="image-load-state">Loading image…</span></button>${v.alt_text?`<figcaption>${e(v.alt_text)}</figcaption>`:''}</figure>`).join('')}</div>`;}
export async function loadPostImages(db,root){
 const images=[...root.querySelectorAll('img[data-forum-image-src]:not([src])')];if(!images.length)return;
 const paths=[...new Set(images.map(el=>el.dataset.forumImageSrc))];
 const {data,error}=await db.storage.from('forum-images').createSignedUrls(paths,300);
 for(const img of images){if(!img.isConnected)continue;const value=data?.find(v=>v.path===img.dataset.forumImageSrc),status=img.nextElementSibling;
  if(error||!value?.signedUrl){status.textContent='Image unavailable. Refresh to try again.';continue;}
  img.onload=()=>{status.hidden=true;};img.onerror=()=>{status.hidden=false;status.textContent='Image unavailable. Refresh to try again.';};img.src=value.signedUrl;
 }
}
export async function enlargeImage(db,path,dialog){const status=dialog.querySelector('[role=status]'),image=dialog.querySelector('img');image.removeAttribute('src');status.textContent='Opening image…';dialog.showModal();
 const {data,error}=await db.storage.from('forum-images').createSignedUrl(path,300);
 if(!dialog.open)return;
 if(error){status.textContent='This image is no longer available.';return;}
 image.onload=()=>{status.textContent='';};image.onerror=()=>{status.textContent='The image could not be loaded.';};image.src=data.signedUrl;
}
