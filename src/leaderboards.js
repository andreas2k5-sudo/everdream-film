import {account,ready,rpc} from './account.js';
import {honoursRows,donationHistory,rankNeighborhood} from './leaderboard-ui.js';
import {money} from './funding-model.js';
const $=s=>document.querySelector(s);
const params=new URLSearchParams(location.search);
let kind=params.get('board')==='donations'?'donations':'achievements',period=params.get('period')==='month'?'month':'all',generation=0,member=null,loadedRows=0;
const failure=err=>err?.message&&err.message.length<200?err.message:'This could not be loaded. Please try again.';
function showView(){
 const donations=kind==='donations';
 document.querySelectorAll('[data-board]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.board===kind)));
 document.querySelectorAll('[data-period]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.period===period));b.classList.toggle('active',b.dataset.period===period);});
 $('#honours-kicker').textContent=donations?'HELPING THE NEXT CHAPTER HAPPEN':'EVERY DISCOVERY COUNTS';
 $('#honours-title').textContent=donations?'The supporter leaderboard.':'The achievement leaderboard.';
 $('#honours-description').textContent=donations?'A thank-you to the members supporting Draconia through Ko-fi.':'Earn your place through achievements and daily visits.';
 $('#honours-caption').textContent=donations?'Verified donation leaderboard':'Achievement points leaderboard';
 $('#honours-column-3').textContent=donations?'Donations':'Achievements';$('#honours-column-4').textContent=donations?'Total USD':'Points';
 $('#honours-stat-label-1').textContent=donations?'Recorded Ko-fi donations':'Members on the board';
 $('#honours-stat-label-2').textContent=donations?'Public supporters':'Leading score';
 $('#honours-stat-label-3').textContent=donations?'Anonymous & unlisted support':'Your rank';
 $('#honours-consent-text').textContent=donations?'Show my display name, emblem, verified donation total and donation count on the public supporter leaderboard.':'Show my display name, emblem, points and achievement count on the public achievement leaderboard.';
 $('#honours-participation-kicker').textContent=donations?'YOUR NAME, YOUR CHOICE':'EVERY MEMBER BELONGS';
 $('#honours-participation-title').textContent=donations?'Take your place.':'Already part of the story.';
 $('#honours-participation-copy').textContent=donations?'Your support counts whether you appear here or keep it private.':'Every active member profile appears automatically with its display name, emblem, points and achievement count. No extra sign-up or checkbox.';
 $('#honours-visibility').hidden=!donations;
 $('#honours-automatic-note').hidden=donations;
 $('#honours-ranking-rules').textContent=donations?'Equal totals share a rank. The top 50 participating supporters are displayed. Monthly rankings use the UTC calendar month.':'Every active member profile is included, even with 0 points. Equal scores share a rank. Use Show more members to browse beyond the first 50. Monthly rankings use the UTC calendar month.';
 $('#honours-counting-note').textContent=donations?'Only recorded live USD Ko-fi donations count, before processing fees and after recorded refunds. Other currencies, YouTube income, test payments and manual corrections are excluded. Monthly support follows the original payment date.':'Achievement rankings include daily visit points. A new month starts a new monthly ranking; your all-time progress stays with you.';
 const link=$('#honours-board-link');link.href=donations?'support.html':'achievements.html';link.textContent=donations?'Help fund the next episode':'Explore all achievements';
 $('#honours-period').textContent=period==='month'?`${new Date().toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})} · UTC`:'All-time rankings';
 const next=encodeURIComponent(`/leaderboards?board=${kind}&period=${period}`);
 $('#honours-login').href=`login?next=${next}`;$('#honours-signup').href=`login?mode=signup&next=${next}`;
}
function clearPrivate(){
 $('#honours-rank-neighborhood').replaceChildren();$('#honours-rank-neighborhood').hidden=true;
 member=null;$('#honours-member').hidden=true;$('#donation-linking').hidden=true;$('#honours-visibility').reset();$('#donation-claim-form').reset();delete $('#donation-claim-form').dataset.requestId;$('#donation-history').replaceChildren();$('#honours-my-summary').textContent='';
 document.querySelectorAll('#honours-member .form-status,#donation-linking .form-status').forEach(el=>el.textContent='');
}
async function load(){
 const ticket=++generation,identity=account.user?.id,donations=kind==='donations';
 showView();clearPrivate();$('#honours-guest').hidden=false;
 $('#honours-access').textContent=account.loading?'Checking your account…':account.user&&!account.profile?'Choose a display name in My chapter to complete your member profile.':donations?'Log in to manage your place on the board.':'Log in to see your own rank and keep earning points.';
 if(account.user&&!account.profile){$('#honours-login').href='members.html';$('#honours-login').textContent='My chapter';}else $('#honours-login').textContent='Log in';
 $('#honours-status').textContent='Loading rankings…';$('.honours-board').setAttribute('aria-busy','true');$('#honours-rows').innerHTML='<tr><td colspan="4"><p class="honours-loading">Loading rankings…</p></td></tr>';
 for(let i=1;i<=3;i++)$(`#honours-stat-${i}`).textContent='—';
 loadedRows=0;$('#honours-more').hidden=true;$('#honours-more').disabled=false;$('#honours-more').textContent='Show more members';
 $('#honours-board-note').textContent=donations?'Only members who choose to participate are listed.':'Every active member profile is included automatically.';
 if(account.loading)return;
 try{
  const board=await rpc(donations?'donation_leaderboard':'portal_leaderboard_page',{p_period:period,...(!donations?{p_offset:0}:{})});
  if(ticket!==generation||identity!==account.user?.id)return;
  $('#honours-rows').innerHTML=honoursRows(board.rows,kind);
  const neighborhood=$('#honours-rank-neighborhood');neighborhood.innerHTML=account.user&&account.profile?rankNeighborhood(board,kind):'';neighborhood.hidden=!neighborhood.innerHTML;
  loadedRows=board.rows.length;$('#honours-more').hidden=donations||!board.has_more;
  $('#honours-stat-1').textContent=donations?money(board.amountMinor):board.total.toLocaleString('en-GB');
  $('#honours-stat-2').textContent=donations?board.total.toLocaleString('en-GB'):`${(board.rows[0]?.points||0).toLocaleString('en-GB')} pts`;
  $('#honours-stat-3').textContent=donations?money(board.amountMinor-board.listedMinor):board.my_rank?`#${board.my_rank}`:'—';
  $('#honours-status').textContent=board.my_rank?`Your ${period==='month'?'monthly':'all-time'} rank: #${board.my_rank}${donations?` · ${money(board.my_amount)}`:''}.`:'Rankings are up to date.';
  $('#honours-board-note').textContent=donations?`${board.total} participating supporter${board.total===1?'':'s'}. Anonymous and unlisted donations still count toward production funding.`:`Showing ${loadedRows} of ${board.total} members. Everyone is included automatically. Payments never add achievement points.`;
  if(account.user&&account.profile&&!account.error){
   try{
    const personal=await rpc(donations?'donation_my_support':'portal_achievement_summary');
    if(ticket!==generation||identity!==account.user?.id)return;
    member=personal;$('#honours-guest').hidden=true;$('#honours-member').hidden=false;
    $('#honours-visibility').elements.public.checked=donations?personal.public:false;
    $('#honours-my-summary').textContent=donations?`Your verified support: ${money(personal.amountMinor)} in total.`:`Your collection: ${personal.points} points.`;
    $('#donation-linking').hidden=!donations;
    if(donations)$('#donation-history').innerHTML=donationHistory(personal.claims);
   }catch(err){if(ticket===generation)$('#honours-access').textContent=failure(err);}
  }
 }catch(err){if(ticket!==generation)return;$('#honours-status').textContent='This leaderboard is temporarily unavailable.';$('#honours-rows').innerHTML='<tr><td colspan="4"><p class="honours-loading">Rankings could not be loaded. Please try Refresh.</p></td></tr>';}
 finally{if(ticket===generation)$('.honours-board').setAttribute('aria-busy','false');}
}
function selectView(nextKind,nextPeriod){kind=nextKind;period=nextPeriod;const url=new URL(location.href);url.searchParams.set('board',kind);url.searchParams.set('period',period);history.replaceState(null,'',url);load();}
document.querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>selectView(b.dataset.board,period));
document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>selectView(kind,b.dataset.period));
$('#honours-refresh').onclick=load;
$('#honours-more').onclick=async()=>{
 if(kind!=='achievements')return;
 const ticket=generation,identity=account.user?.id,b=$('#honours-more');b.disabled=true;b.textContent='Loading more members…';
 try{
  const board=await rpc('portal_leaderboard_page',{p_period:period,p_offset:loadedRows});
  if(ticket!==generation||identity!==account.user?.id)return;
  if(board.rows.length)$('#honours-rows').insertAdjacentHTML('beforeend',honoursRows(board.rows,'achievements'));
  const neighborhood=$('#honours-rank-neighborhood');neighborhood.innerHTML=account.user&&account.profile?rankNeighborhood(board):'';neighborhood.hidden=!neighborhood.innerHTML;
  $('#honours-stat-3').textContent=board.my_rank?`#${board.my_rank}`:'—';
  loadedRows+=board.rows.length;b.hidden=!board.has_more;
  $('#honours-board-note').textContent=`Showing ${loadedRows} of ${board.total} members. Everyone is included automatically. Payments never add achievement points.`;
  $('#honours-status').textContent=`${loadedRows} members loaded.`;
 }catch(err){if(ticket===generation)$('#honours-status').textContent='More members could not be loaded. Please try again.';}
 finally{if(ticket===generation){b.disabled=false;b.textContent='Show more members';}}
};
$('#honours-visibility').onsubmit=async ev=>{
 ev.preventDefault();if(!member||kind!=='donations')return;const f=ev.currentTarget,b=f.querySelector('button'),status=f.querySelector('.form-status'),view=kind,identity=account.user?.id,ticket=generation,visible=f.elements.public.checked;b.disabled=true;status.textContent='Saving…';
 try{await rpc('donation_set_public',{p_public:visible});if(ticket!==generation||identity!==account.user?.id)return;await load();if(view===kind&&identity===account.user?.id)status.textContent=visible?'You have joined this leaderboard.':'You are no longer listed on this leaderboard.';}
 catch(err){if(ticket===generation)status.textContent=failure(err);}finally{b.disabled=false;}
};
$('#donation-claim-form').addEventListener('input',ev=>{delete ev.currentTarget.dataset.requestId;});
$('#donation-claim-form').onsubmit=async ev=>{
 ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button'),status=f.querySelector('.form-status'),identity=account.user?.id,ticket=generation;b.disabled=true;status.textContent='Sending your private request…';f.dataset.requestId||=crypto.randomUUID();
 try{await rpc('donation_claim',{p_id:f.dataset.requestId,p_reference:f.elements.reference.value.trim()});if(ticket!==generation||identity!==account.user?.id)return;await load();if(kind!=='donations'||identity!==account.user?.id)return;status.textContent='Request saved. Your donation appears after verification if you choose to join the board.';}
 catch(err){if(ticket===generation)status.textContent=failure(err);}finally{b.disabled=false;}
};
$('#donation-history').onclick=async ev=>{const b=ev.target.closest('[data-withdraw-donation]');if(!b)return;const ticket=generation;b.disabled=true;try{await rpc('donation_withdraw',{p_id:b.dataset.withdrawDonation});if(ticket===generation)await load();}catch(err){if(ticket===generation){$('#donation-claim-form .form-status').textContent=failure(err);b.disabled=false;}}};
document.addEventListener('draconia-account',load);
await ready;await load();
