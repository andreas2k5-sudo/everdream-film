import {prepareImage} from './forum-images.js';

export function setupComposer({form,account,rpc,onPublished}) {
  const preview=document.querySelector('#gallery-preview');
  const note=document.querySelector('#gallery-form-status');
  const progress=document.querySelector('#gallery-upload-progress');
  const meter=document.querySelector('#gallery-upload-meter');
  const fields=form.elements;
  let member=null, item=null, version=0, preparing=false, posting=false;
  const key=id=>'draconia-gallery-caption:'+id;
  function paint() {
    const caption=fields.caption.value.trim(),alt=fields.alt.value.trim();
    document.querySelector('#gallery-post-preview').hidden=!item&&!caption;
    preview.hidden=!item;
    if(item){preview.src=item.preview;preview.alt=alt||'Your selected picture';}
    else preview.removeAttribute('src');
    document.querySelector('#gallery-preview-credit').textContent='By '+(account.profile?.display_name || 'you');
    document.querySelector('#gallery-preview-caption').textContent=caption;
  }
  function status(text,step) {
    note.textContent=text;
    progress.hidden=step===undefined;
    if(step!==undefined)meter.value=step;
  }
  function stash() {
    if(!member || member!==account.user?.id)return;
    try {
      if(fields.caption.value||fields.alt.value) localStorage.setItem(key(member),JSON.stringify({caption:fields.caption.value,alt:fields.alt.value}));
      else localStorage.removeItem(key(member));
    }catch{/* The form also retains its text in memory. */}
  }
  function restore() {
    if(!member)return;
    try {
      const draft=JSON.parse(localStorage.getItem(key(member))||'null');
      if(draft){
        fields.caption.value=String(draft.caption||'').slice(0,1200);fields.alt.value=String(draft.alt||'').slice(0,160);
        status('Draft text restored. Choose your picture to continue.');
      }
    }catch{/* A broken or unavailable local draft does not block uploading. */}
  }
  async function dispose(file,published=false) {
    if(!file)return;
    URL.revokeObjectURL(file.preview);
    if(!file.reservation||published||file.owner!==account.user?.id)return;
    try {
      const {error}=await account.db.storage.from('forum-images').remove([file.reservation.path]);
      if(!error)await rpc('forum_discard_images',{p_ids:[file.reservation.id]});
    }catch{/* Retryable reservations remain subject to the upload policy. */}
  }
  function setUser(id) {
    if(id===member){paint();return;}
    ++version;
    const old=item;item=null;member=id;posting=false;preparing=false;
    form.reset();for(const field of fields)field.disabled=false;
    status('');restore();paint();void dispose(old);
  }
  form.addEventListener('input',event=>{if(event.target===fields.caption||event.target===fields.alt){stash();paint();}});
  fields.picture.addEventListener('change',async event=>{
    const token=++version,file=event.target.files[0],old=item;item=null;
    preparing=!!file;paint();void dispose(old);
    if(!file){status('');return;}
    status('Preparing picture for your preview…',0);
    try {
      const next=await prepareImage(file);
      if(token!==version){await dispose(next);return;}
      next.owner=member;item=next;paint();status('Preview ready. Review your picture and caption.',1);
    }catch(error){if(token===version){fields.picture.value='';status(error.message);}}
    finally{if(token===version)preparing=false;}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(posting)return;
    if(!member||member!==account.user?.id)return;
    if(preparing||!item){status(preparing?'Preparing your picture…':'Choose a picture first.');return;}
    const caption=fields.caption.value.trim(),alt=fields.alt.value.trim();
    if(caption.length<10){status('Write a caption of at least 10 characters.');fields.caption.focus();return;}
    const file=item,token=version,owner=member;
    const active=()=>token===version&&owner===account.user?.id&&member===owner;
    posting=true;for(const field of fields)field.disabled=true;
    try {
      status('Preparing the upload…',1);
      if(!file.reservation){
        const reservations=await rpc('forum_reserve_images',{p_images:[{width:file.width,height:file.height,size:file.blob.size}]});
        file.reservation=reservations[0];
      }
      if(!active())return;
      status('Uploading picture…',2);
      const bucket=account.db.storage.from('forum-images');
      if(!file.uploaded){
        const {error}=await bucket.upload(file.reservation.path,file.blob,{contentType:'image/jpeg',cacheControl:'300',upsert:false});
        if(error && (await bucket.createSignedUrl(file.reservation.path,60)).error)throw error;
        file.uploaded=true;
      }
      if(!active())return;
      status('Publishing picture and caption…',3);
      await rpc('gallery_publish',{p_image:file.reservation.id,p_caption:caption,p_alt:alt});
      if(!active())return;
      item=null;await dispose(file,true);form.reset();stash();paint();
      status('Published. Your picture is in this week’s exhibition.',4);
      await onPublished();
    }catch(error){
      if(active())status((error?.message?.length<180?error.message:'The publish request could not be completed.')+' Your draft is still here. Try publishing again.');
    }finally{if(active()){posting=false;for(const field of fields)field.disabled=false;}}
  });
  window.addEventListener('offline',()=>{if(member && (item||fields.caption.value)){stash();status('You’re offline. Your draft is still here. Reconnect to publish.');}});
  window.addEventListener('online',()=>{if(member&&!posting&&(item||fields.caption.value))status('Back online. You can continue your draft.');});
  return {setUser};
}
