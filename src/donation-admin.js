import {account,rpc} from './account.js';
import {escapeHTML as e} from './ui.js';
const $=s=>document.querySelector(s);
let queue=[],revision=0,identity=account.user?.id;
function clear(){revision++;queue=[];$('#donation-admin-queue')?.replaceChildren();const f=$('#donation-review-form');if(f){f.hidden=true;f.reset();f.querySelector('.form-status').textContent='';}$('#donation-review-select')?.replaceChildren();}
const message=err=>err?.message&&err.message.length<220?err.message:'The request could not be saved. Please try again.';
export async function loadDonationQueue(){
 if(!$('#donation-admin-queue'))return;
 const ticket=++revision,owner=account.user?.id;
 $('#donation-admin-queue').textContent='Loading private requests…';$('#donation-review-form').hidden=true;
 try{
  const rows=await rpc('donation_admin_queue');
  if(ticket!==revision||owner!==account.user?.id)return;
  queue=rows.sort((a,b)=>Number(b.status==='requested')-Number(a.status==='requested')||b.createdAt.localeCompare(a.createdAt));
  $('#donation-admin-queue').innerHTML=queue.length?queue.map(r=>`<article class="reward-admin-item"><span class="tag">${e(r.status)}</span><p><strong>${e(r.name)}</strong> · ${e(r.email)}<br>Submitted reference: ${e(r.reference)}</p>${r.transaction?`<p>Linked transaction: ${e(r.transaction)}</p>`:''}${r.note?`<p>${e(r.note)}</p>`:''}</article>`).join(''):'<p>No donation verification requests yet.</p>';
  const active=queue.filter(r=>['requested','approved'].includes(r.status));
  $('#donation-review-select').innerHTML='<option value="">Choose a request</option>'+active.map(r=>`<option value="${e(r.id)}">${e(r.name)} · ${e(r.reference)} · ${e(r.status)}</option>`).join('');
  $('#donation-review-form').hidden=!active.length;
 }catch(err){if(ticket===revision)$('#donation-admin-queue').textContent=message(err);}
}
$('#donation-admin-refresh')?.addEventListener('click',loadDonationQueue);
$('#donation-review-select')?.addEventListener('change',ev=>{const r=queue.find(r=>r.id===ev.target.value),f=$('#donation-review-form');f.elements.transaction.value=r?.transaction||'';f.elements.note.value=r?.note||'';f.elements.verified.checked=false;f.elements.action.value='approved';});
$('#donation-review-form')?.addEventListener('submit',async ev=>{
 ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button'),status=f.querySelector('.form-status'),owner=account.user?.id,ticket=revision;
 b.disabled=true;status.textContent='Saving verification…';
 try{await rpc('donation_review',{p_id:f.elements.claim.value,p_action:f.elements.action.value,p_transaction:f.elements.transaction.value,p_verified:f.elements.verified.checked,p_note:f.elements.note.value});if(ticket!==revision||owner!==account.user?.id)return;f.reset();await loadDonationQueue();if(owner===account.user?.id)status.textContent='Verification saved. Public visibility remains the member’s choice.';}
 catch(err){if(ticket===revision)status.textContent=message(err);}finally{b.disabled=false;}
});
document.addEventListener('draconia-account',()=>{if(identity!==account.user?.id||account.loading){identity=account.user?.id;clear();}});
