import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {galleryPage} from '../scripts/gallery-template.mjs';

const compiled=await build({entryPoints:['src/gallery.js'],bundle:true,format:'iife',write:false,plugins:[{
 name:'gallery-ui-fixture',setup(b){
  b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'gallery-fixture'}));
  b.onLoad({filter:/.*/,namespace:'gallery-fixture'},()=>({contents:'export const account=window.fixture.account,rpc=window.fixture.rpc,ready=Promise.resolve();'}));
 }
}]});
const week='2026-12-07',id='3d44d2f3-0601-48cb-8337-aa2314d44b15';
const row={id,week,name:'Beyond Hogwarts',official_day:2,caption:'A little light on the stone tower.',path:'assets/chronicle/day-002.webp',alt:'Stone tower.',title:'Stone tower',width:200,height:200,likes:1,saved:false,liked:false,own:false};
const nextTick=()=>new Promise(r=>setTimeout(r,5));
async function start(t,{link='',signedIn=true,draft=null,archived=false}={}) {
 const dom=new JSDOM(galleryPage()[2],{url:'https://draconia.example/gallery'+link,runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,d=w.document,progress=[],calls=[],storage={};
 const account={user:signedIn?{id:'viewer'}:null,profile:signedIn?{display_name:'Reader'}:null,db:{storage:{from:()=>storage}}};
 let failUpload=false;
 storage.upload=async()=>{progress.push(d.querySelector('#gallery-form-status').textContent);return {error:failUpload?{message:'Network interrupted'}:null};};
 storage.createSignedUrl=async()=>({error:'Missing'});
 w.fixture={account,async rpc(name,args){
   calls.push(name);
   if(name==='gallery_picture')return row;
   if(name==='forum_reserve_images'){progress.push(d.querySelector('#gallery-form-status').textContent);return [{path:'viewer/photo.jpg',id:'reserved-image'}];}
   if(name==='gallery_publish'){
     progress.push(d.querySelector('#gallery-form-status').textContent);
     assert.equal(args.p_caption,'My new picture of the tower.');return 'published';
   }
   assert.equal(name,'gallery_feed');
   return {week,current_week:archived?'2026-12-14':week,weeks:[week],rows:[],has_more:false,moderator:false,
    recap:{week,closes_at:'2026-12-14T00:00:00Z',leaders:[row],entries:2,likes:1,closed:archived}};
 }};
 w.fetch=async()=>({ok:true});
 if(draft)w.localStorage.setItem('draconia-gallery-caption:viewer',JSON.stringify(draft));
 w.createImageBitmap=async()=>({width:200,height:100,close(){}});
 w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
 w.HTMLCanvasElement.prototype.toBlob=function(cb){cb(new w.Blob(['photo'],{type:'image/jpeg'}));};
 w.URL.createObjectURL=()=> 'blob:https://draconia.example/preview';w.URL.revokeObjectURL=()=>{};
 w.eval(compiled.outputFiles[0].text);await nextTick();
 function input(field,value){const f=d.querySelector('#gallery-form').elements[field];f.value=value;f.dispatchEvent(new w.Event('input',{bubbles:true}));}
 return {w,d,account,calls,progress,input,setUploadFailure:v=>{failUpload=v;}};
}

test('outside the first 24, direct picture logins preserve vote intent and focus without submitting a vote, also for closed votes',async t=>{
 const link='?week='+week+'&picture='+id+'&intent=like';
 const anon=await start(t,{link,signedIn:false});
 const vote=anon.d.querySelector('#gallery-linked [data-like-login]');
 assert.equal(new URL(vote.href).searchParams.get('next'),'/gallery'+link);
 assert.equal(anon.d.activeElement,vote);
 const member=await start(t,{link});
 assert.equal(member.d.activeElement,member.d.querySelector('#gallery-linked [data-action="like"]'));
 assert.equal(member.d.querySelector('#gallery-result img').getAttribute('alt'),'Stone tower.');
 assert(member.d.querySelector('.gallery-lead-head time').textContent);
 assert(!member.calls.includes('gallery_react'));
 const archive=await start(t,{link,archived:true});
 assert.match(archive.d.querySelector('#gallery-intent').textContent,/Voting has closed/);
 assert.equal(archive.d.querySelector('#gallery-linked [data-action="like"]'),null);
 assert.equal(archive.d.activeElement.id,'picture-'+id);
});

test('caption and alt draft survive reload and account switches privately, publication preview and retry reflect actual stages',async t=>{
 const first=await start(t);first.input('caption','My new picture of the tower.');first.input('alt','A stone tower at dusk.');
 const key='draconia-gallery-caption:viewer',draft=JSON.parse(first.w.localStorage.getItem(key));
 first.w.dispatchEvent(new first.w.Event('offline'));assert.match(first.d.querySelector('#gallery-form-status').textContent,/offline/);
 first.account.user=null;first.account.profile=null;first.d.dispatchEvent(new first.w.Event('draconia-account'));
 assert.equal(first.d.querySelector('#gallery-form').elements.caption.value,'');
 first.account.user={id:'other'};first.account.profile={display_name:'Other'};first.d.dispatchEvent(new first.w.Event('draconia-account'));
 assert.equal(first.d.querySelector('#gallery-form').elements.caption.value,'');
 const {w,d,calls,progress,setUploadFailure}=await start(t,{draft});
 const form=d.querySelector('#gallery-form');
 assert.equal(form.elements.caption.value,draft.caption);
 assert.equal(form.elements.alt.value,draft.alt);
 assert.match(d.querySelector('#gallery-form-status').textContent,/restored/);
 Object.defineProperty(form.elements.picture,'files',{value:[new w.File(['file'],'tower.jpg',{type:'image/jpeg'})],configurable:true});
 form.elements.picture.dispatchEvent(new w.Event('change',{bubbles:true}));await nextTick();
 assert.equal(d.querySelector('#gallery-post-preview').hidden,false);
 assert.equal(d.querySelector('#gallery-preview-caption').textContent,draft.caption);
 assert.equal(d.querySelector('#gallery-preview-credit').textContent,'By Reader');assert.equal(d.querySelector('#gallery-preview').alt,draft.alt);
 setUploadFailure(true);form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await nextTick();
 assert.match(d.querySelector('#gallery-form-status').textContent,/draft is still here/);assert.equal(form.elements.caption.value,draft.caption);
 setUploadFailure(false);form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await nextTick();
 assert.equal(calls.filter(n=>n==='forum_reserve_images').length,1);assert.equal(calls.filter(n=>n==='gallery_publish').length,1);
 assert(progress.some(p=>/Preparing the upload/.test(p)));assert(progress.some(p=>/Uploading picture/.test(p)));assert(progress.some(p=>/Publishing picture and caption/.test(p)));
 assert.match(d.querySelector('#gallery-form-status').textContent,/Published/);assert.equal(w.localStorage.getItem(key),null);
});
