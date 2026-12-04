import {account,ready,rpc} from './account.js';
import {achievementCard,leaderboardRows,levelFor,categories} from './achievement-ui.js';
const $=s=>document.querySelector(s);
let catalog=[],summary=null,category='all',period='all',generation=0,boardGeneration=0,identity=null;
const message=err=>err?.message&&err.message.length<180?err.message:'The chronicle could not be loaded. Please try again.';
function renderCollection(){
 const query=$('#achievement-search').value.trim().toLowerCase(),state=$('#achievement-state').value,sort=$('#achievement-sort').value;
 const list=catalog.filter(a=>a.category!=='supporter'&&(category==='all'||a.category===category)&&(!query||`${a.name} ${a.description}`.toLowerCase().includes(query))&&(state==='all'||(state==='earned'?a.earned_at:!a.earned_at)));
 const progress=a=>(summary?.progress[a.id]||0)/(a.target||1);
 if(sort==='points')list.sort((a,b)=>b.points-a.points);
 if(sort==='recent')list.sort((a,b)=>new Date(b.earned_at||0)-new Date(a.earned_at||0));
 if(sort==='progress')list.sort((a,b)=>Number(!!a.earned_at)-Number(!!b.earned_at)||progress(b)-progress(a));
 $('#achievement-list').innerHTML=list.length?list.map(a=>achievementCard(a,summary?.progress[a.id]||0,!!summary)).join(''):'<div class="empty-state"><h3>No marks in this view.</h3><p>Try another category or clear your filters.</p></div>';
 $('#achievement-results').textContent=`${list.length} ${list.length===1?'achievement':'achievements'} shown${query?` for “${query}”`:''}.`;
 for(const id of Object.keys(categories)){const matches=catalog.filter(a=>a.category!=='supporter'&&(id==='all'||a.category===id));$(`[data-category-count="${id}"]`).textContent=summary?`${matches.filter(a=>a.earned_at).length}/${matches.length}`:matches.length;}
}
function renderSummary(){
 const member=!!summary,points=summary?.points||0,l=levelFor(points),earned=catalog.filter(a=>a.category!=='supporter'&&a.earned_at).length;
 $('#member-level').textContent=['I','II','III','IV','V','VI'][l.level-1];$('#level-name').textContent=l.name;
 $('#achievement-member-label').textContent=member?`${account.profile.display_name} · LEVEL ${l.level}`:'YOUR NEXT CHAPTER';
 $('#level-copy').textContent=member?(l.next?`${points} total points · ${l.next.min-points} to ${l.next.name}`:'The highest title. Your story keeps growing.'):'Sign in to earn marks and keep your progress.';
 $('#level-progress').max=l.max;$('#level-progress').value=l.progress;
 $('#total-points').textContent=member?points.toLocaleString('en-GB'):'—';$('#total-earned').textContent=member?`${earned} / 28`:'— / 28';$('#current-streak').textContent=member?summary.streak:'—';
 $('#achievement-profile-link').textContent=account.user?'My chapter':'Join free / Sign in';
 $('#daily-status').textContent=member?(summary.checked_in?'Today’s ember is yours. Your 5 points are saved.':'Visit while signed in to collect today’s ember.'):'Your first signed-in visit each day earns 5 points.';
 $('#daily-action').hidden=member;
 $('#daily-reset').textContent=member?`Next daily ember: ${new Date(summary.next_day).toLocaleString(undefined,{weekday:'short',hour:'2-digit',minute:'2-digit'})} in your local time. Best streak: ${summary.best_streak} days.`:'Days reset at midnight UTC. No need to sign out and back in.';
 $('#daily-week').innerHTML=(summary?.recent_days||Array.from({length:7},()=>({}))).map(d=>`<div class="daily-day${d.visited?' is-visited':''}"><span>${d.day?new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en-GB',{weekday:'short'}):'—'}</span><b aria-label="${d.day||'Day'}: ${d.visited?'visited':'no recorded visit'}">${d.visited?'✧':'·'}</b></div>`).join('');
 $('#leaderboard-visibility').hidden=!member;$('#leaderboard-signin').hidden=member;
 if(member)$('#leaderboard-visibility').elements.public.checked=summary.leaderboard_public;
}
async function loadBoard(){const g=++boardGeneration;try{
 const board=await rpc('portal_leaderboard',{p_period:period});if(g!==boardGeneration)return;
 $('#leaderboard-rows').innerHTML=leaderboardRows(board.rows);$('#member-rank').textContent=board.my_rank?`#${board.my_rank}`:'—';
 $('#leaderboard-note').textContent=`${board.total} participating ${board.total===1?'member':'members'}. ${board.my_rank?`Your ${period==='month'?'monthly':'all-time'} rank: #${board.my_rank} · ${board.my_points} points.`:'Only members who opt in are listed.'}`;
 $('#leaderboard-period-note').textContent=period==='month'?`${new Date().toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})} · UTC`:'All community points';
 }catch(err){if(g!==boardGeneration)return;$('#leaderboard-rows').innerHTML='<tr><td colspan="4">The leaderboard is temporarily unavailable.</td></tr>';$('#leaderboard-note').textContent=message(err);}}
async function load(){
 const g=++generation;
 if(identity!==account.user?.id){identity=account.user?.id;++boardGeneration;$('#leaderboard-rows').innerHTML='<tr><td colspan="4">Loading the community leaderboard…</td></tr>';$('#member-rank').textContent='—';summary=null;catalog=catalog.map(a=>({...a,earned_at:null,...(a.secret?{name:'Hidden achievement',description:'Explore, take part, and let the story surprise you.',art:'secret',title:'A secret still waiting'}:{})}));renderSummary();renderCollection();}
 if(account.loading)return;
 try{
 if(!account.db||!account.flags.members)throw Error('Member services are temporarily unavailable. The achievement preview is still open.');
 const nextSummary=account.user&&account.profile?await rpc('portal_achievement_summary'):null;
 if(g!==generation)return;
 const nextCatalog=await rpc('portal_achievement_catalog');if(g!==generation)return;
 summary=nextSummary;catalog=nextCatalog;
 renderSummary();renderCollection();
 $('#achievement-status').textContent=account.error||(!account.user?'Browse every public achievement. Sign in to begin your own collection.':!account.profile?'Choose a display name in My chapter to start earning achievements.':'Your progress is saved. Daily points are automatic when you visit while signed in.');
 await loadBoard();
 }catch(err){if(g===generation){$('#achievement-status').textContent=message(err);$('#leaderboard-rows').innerHTML='<tr><td colspan="4">The leaderboard is temporarily unavailable.</td></tr>';}}
}
for(const el of ['#achievement-search','#achievement-state','#achievement-sort'])$(el).addEventListener(el.includes('search')?'input':'change',renderCollection);
document.querySelectorAll('[data-achievement-category]').forEach(b=>b.onclick=()=>{category=b.dataset.achievementCategory;document.querySelectorAll('[data-achievement-category]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderCollection();});
document.querySelectorAll('[data-leaderboard-period]').forEach(b=>b.onclick=()=>{period=b.dataset.leaderboardPeriod;document.querySelectorAll('[data-leaderboard-period]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});loadBoard();});
$('#leaderboard-visibility').onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('button'),s=f.querySelector('.form-status'),u=account.user?.id;b.disabled=true;s.textContent='Saving…';try{await rpc('portal_set_leaderboard',{p_public:f.elements.public.checked});if(account.user?.id!==u)return;summary.leaderboard_public=f.elements.public.checked;s.textContent=f.elements.public.checked?'You have joined the leaderboard.':'You are no longer listed on the leaderboard.';await loadBoard();}catch(err){s.textContent=message(err);}finally{b.disabled=false;}};
try{const r=await fetch('data/portal.json');const p=await r.json();catalog=[...p.achievements,...Array.from({length:4},(_,i)=>({id:`secret-${i+1}`,name:'Hidden achievement',description:'Explore, take part, and let the story surprise you.',category:'secrets',secret:true,points:[40,40,40,50][i],target:1,art:'secret'}))];}catch{}
await ready;await load();document.addEventListener('draconia-account',load);
