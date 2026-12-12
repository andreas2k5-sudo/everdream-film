import {account,ready,rpc} from './account.js';
import {escapeHTML as e} from './ui.js';
const $=s=>document.querySelector(s);
const labels={requested:'Waiting for the creator’s review',approved:'Verified · reward unlocked',delivered:'Your greeting is in the episode',declined:'Request declined',eligibility_lost:'No longer eligible after a refund'};
const date=s=>new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const errorText=err=>err?.message&&err.message.length<220?err.message:'The request could not be saved. Please try again.';
let revision=0,memberID=null;
async function loadMyRewards(){
 if(!$('#reward-access'))return;
 const ticket=++revision;
 if(memberID!==account.user?.id){$('#reward-claim').reset();delete $('#reward-claim').dataset.requestId;$('#reward-history').replaceChildren();memberID=account.user?.id;}
 $('#reward-claim').hidden=true;
 if(!account.flags.perks){$('#reward-access').textContent='The supporter reward is being prepared. It opens when Ko-fi support is connected.';return;}
 if(!account.user){$('#reward-access').textContent='Sign in above to manage your private supporter request.';return;}
 if(account.loading)return;
 if(!account.profile){$('#reward-access').textContent='Save your member profile below before requesting your supporter reward.';return;}
 $('#reward-access').textContent='Your payment reference and greeting details are visible only to you and the creator.';
 try {
  const {data,error}=await account.db.from('perk_requests').select('id,reference,greeting_name,public_consent,status,creator_note,episode_id,created_at').eq('member_id',memberID).order('created_at',{ascending:false}).limit(100);
  if(error)throw error;if(ticket!==revision)return;
  $('#reward-claim').hidden=false;
  $('#reward-history').innerHTML=data.map(r=>`<article class="reward-request"><strong>${e(labels[r.status]||r.status)}</strong><small>${date(r.created_at)} · ${e(r.reference)}</small><p>${r.public_consent?`Greeting name: ${e(r.greeting_name)}`:'Badge only · no public greeting requested'}</p>${r.creator_note?`<p>${e(r.creator_note)}</p>`:''}${r.episode_id?`<a class="text-link" href="https://www.youtube.com/watch?v=${e(r.episode_id)}" target="_blank" rel="noopener">Watch your episode ↗</a>`:''}${r.public_consent&&['requested','approved'].includes(r.status)?`<button class="text-link" type="button" data-withdraw="${r.id}">Withdraw permission for a public greeting</button>`:''}</article>`).join('');
 }catch{if(ticket===revision)$('#reward-access').textContent='Your reward requests could not be loaded. Please refresh to try again.';}
}
$('#reward-claim')?.addEventListener('input',ev=>{delete ev.currentTarget.dataset.requestId;});
$('#reward-claim')?.addEventListener('submit',async ev=>{
 ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button'),s=f.querySelector('.form-status'),owner=account.user?.id;const data=new FormData(f);
 b.disabled=true;s.textContent='Sending your private request…';f.dataset.requestId||=crypto.randomUUID();
 try{await rpc('perk_request',{p_id:f.dataset.requestId,p_reference:data.get('reference'),p_name:data.get('greeting'),p_note:data.get('note'),p_consent:data.has('consent')});if(account.user?.id!==owner)return;f.reset();delete f.dataset.requestId;await loadMyRewards();s.textContent='Request saved. The creator will verify your payment before confirming the reward.';}
 catch(err){if(account.user?.id===owner)s.textContent=errorText(err);}finally{b.disabled=false;}
});
$('#reward-history')?.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-withdraw]');if(!b)return;b.disabled=true;
 try{await rpc('perk_withdraw_greeting',{p_request:b.dataset.withdraw});await loadMyRewards();}
 catch(err){$('#reward-access').textContent=errorText(err);b.disabled=false;}
});
let queue=[];
export async function loadRewardQueue(){
 if(!$('#reward-queue'))return;
 if(!account.flags.perks){$('#reward-queue').textContent='The reward integration is prepared but not enabled yet.';$('#reward-review').hidden=true;return;}
 const owner=account.user?.id;
 const {data,error}=await account.db.from('perk_requests').select('*').order('created_at',{ascending:false}).limit(200);
 if(error)throw error;if(owner!==account.user?.id)return;queue=data;
 $('#reward-queue').innerHTML=queue.length?queue.map(r=>`<article class="reward-admin-item"><span class="tag">${e(labels[r.status])}</span><small>${date(r.created_at)}</small><p><strong>Submitted reference:</strong> ${e(r.reference)}<br><strong>Member:</strong> <code>${e(r.member_id)}</code><br><strong>Greeting:</strong> ${r.public_consent?e(r.greeting_name):'No public greeting · badge only'}${r.pronunciation?`<br><strong>Member note:</strong> ${e(r.pronunciation)}`:''}</p>${r.goal_id?`<p>Goal: <code>${e(r.goal_id)}</code></p>`:''}${r.creator_note?`<p>Decision note: ${e(r.creator_note)}</p>`:''}${r.episode_id?`<a class="text-link" href="https://www.youtube.com/watch?v=${e(r.episode_id)}" target="_blank" rel="noopener">Released episode ↗</a>`:''}</article>`).join(''):'<p>No reward requests yet.</p>';
 $('#reward-select').innerHTML='<option value="">Choose a request</option>'+queue.filter(r=>['requested','approved','delivered'].includes(r.status)).map(r=>`<option value="${r.id}">${e(r.greeting_name||'Badge only')} · ${e(r.reference)} · ${e(r.status)}</option>`).join('');
 $('#reward-review').hidden=!queue.some(r=>['requested','approved','delivered'].includes(r.status));
}
$('#refresh-rewards')?.addEventListener('click',async()=>{try{await loadRewardQueue();}catch{$('#reward-queue').textContent='Requests could not be loaded. Please try again.';}});
$('#reward-select')?.addEventListener('change',ev=>{const r=queue.find(r=>r.id===ev.target.value),f=$('#reward-review');f.elements.transaction.value='';f.elements.verified.checked=false;f.elements.note.value=r?.creator_note||'';f.elements.video.value=r?.episode_id||'';f.elements.action.value=r?.status==='approved'||r?.status==='delivered'?'delivered':'approved';});
$('#reward-review')?.addEventListener('submit',async ev=>{
 ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button[type=submit]'),s=f.querySelector('.form-status'),d=new FormData(f);b.disabled=true;s.textContent='Saving reward decision…';
 try{await rpc('perk_review',{p_request:d.get('claim'),p_action:d.get('action'),p_transaction:d.get('transaction'),p_verified:d.has('verified'),p_video:d.get('video')||null,p_note:d.get('note')});f.reset();await loadRewardQueue();s.textContent='Reward decision saved.';}
 catch(err){s.textContent=errorText(err);}finally{b.disabled=false;}
});
document.addEventListener('draconia-account',()=>{loadMyRewards();if(!account.user){queue=[];$('#reward-queue')?.replaceChildren();$('#reward-review')?.reset();}});
if($('#reward-access')){await ready;await loadMyRewards();}
