import {escapeHTML as e} from './ui.js';
import {achievementArt} from './achievement-art.js';
export const categories={all:'All achievements',beginnings:'First steps',collection:'The film collection',community:'The common room',lore:'Lore & knowledge',arcade:'The Arcade',legacy:'Retired trials',gallery:'The picture gallery',dailyquiz:'The daily quiz',loyalty:'The daily ritual',secrets:'Hidden discoveries'};
export const levels=[{name:'Story Seeker',min:0},{name:'Ember Keeper',min:100},{name:'Silver Wanderer',min:250},{name:'Lore Guardian',min:500},{name:'Castle Chronicler',min:1000},{name:'Draconia Legend',min:2000}];
export function levelFor(points){let index=levels.findLastIndex(l=>points>=l.min);index=Math.max(0,index);const current=levels[index],next=levels[index+1];return {...current,level:index+1,next,progress:next?Math.max(0,points-current.min):1,max:next?next.min-current.min:1};}
const actions={arcade:['games.html','Play the Arcade'],gallery:['gallery.html','The picture gallery'],dailyquiz:['daily-quiz.html','Play the daily quiz'],beginnings:['members.html','My chapter'],collection:['members.html#collection','My collection'],community:['community.html','The common room'],lore:['lore.html#lore-quiz','Try the lore quiz'],loyalty:['#daily-status','The daily ember']};
const nextActions={
 'first-chapter':['profile','members.html','Complete my profile'],
 archivist:['saved','films.html','Choose a film'],curator:['saved','films.html','Choose a film'],
 'first-screening':['watched','members.html#collection','Open my collection'],'film-circle':['watched','members.html#collection','Open my collection'],'cinema-keeper':['watched','members.html#collection','Open my collection'],
 'first-words':['posts','community.html','Enter the common room'],'conversation-starter':['topics','community.html','Start a conversation'],'returning-voice':['topic-days','community.html','Enter the common room'],
 'room-regular':['replies','community.html','Find a conversation'],'bridge-builder':['replies','community.html','Find a conversation'],'picture-story':['images','community.html','Share in the common room'],
 'listening-ear':['follows','community.html','Find a conversation'],'room-observer':['follows','community.html','Find a conversation'],
 lorekeeper:['score','lore.html#lore-quiz','Play the lore quiz'],'community-choice':['votes','journal.html','Find a community poll'],
 'three-day-flame':['streak','#daily-status','See my daily ember'],'seven-day-flame':['streak','#daily-status','See my daily ember'],'thirty-day-flame':['streak','#daily-status','See my daily ember'],
 'ten-visits':['visits','#daily-status','See my daily ember'],'thirty-visits':['visits','#daily-status','See my daily ember'],'hundred-visits':['visits','#daily-status','See my daily ember'],
 'first-frame':['gallery','gallery.html','Visit the picture gallery'],'private-curator':['collage','gallery.html','Build my collage'],
 'daily-debut':['daily','daily-quiz.html','Play the daily quiz'],'daily-seven':['daily','daily-quiz.html','Play the daily quiz'],'daily-perfect':['perfect','daily-quiz.html','Play the daily quiz'],'daily-complete':['questions','daily-quiz.html','Play the daily quiz']
};
const count=(n,singular,plural=`${singular}s`)=>`${n} ${n===1?singular:plural}`;
function remainingAction(type,n,target){return ({
 profile:'Choose a display name to complete your member profile.',
 saved:`Save ${count(n,'more different film')} to your collection.`,
 watched:`Mark ${count(n,'more different film')} as watched in your collection.`,
 posts:`Publish ${count(n,'more visible conversation or reply','more visible conversations or replies')}.`,
 topics:`Start ${count(n,'more visible forum thread')}.`,
 'topic-days':`Start a visible thread on ${count(n,'more different UTC day')}.`,
 replies:`Reply to ${count(n,'more different thread')} started by other members.`,
 images:`Share ${count(n,'more image')} in a visible conversation or reply.`,
 follows:`Follow ${count(n,'more different conversation')}.`,
 score:`Reach ${target}% in the lore quiz — ${count(n,'percentage point')} above your best score.`,
 votes:`Vote in ${count(n,'more published community poll')} when one is open.`,
 streak:`Visit while signed in on ${count(n,'more consecutive UTC day')}.`,
 visits:`Visit while signed in on ${count(n,'more different UTC day')}.`,
 gallery:`Publish ${count(n,'more captioned gallery image')}.`,
 collage:`Keep ${count(n,'more gallery picture')} in your personal collage.`,
 daily:`Get a correct daily quiz answer on ${count(n,'more UTC day')}.`,
 perfect:'Answer all five questions correctly in one daily quiz.',
 questions:`Correctly answer ${count(n,'more different daily quiz question')}.`
 })[type];}
// Only known, actionable public requirements qualify. Launch windows, purchases,
// creator choices and other members' votes must not become promised next steps.
export function closestAchievements(catalog,summary){
 if(!summary)return [];
 return catalog.flatMap((a,index)=>{
  const action=nextActions[a.id],target=Number(a.target);
  if(a.secret||a.earned_at||['supporter','secrets'].includes(a.category)||!action||!Number.isFinite(target)||target<1)return [];
  const raw=action[0]==='streak'?summary.streak:summary.progress?.[a.id];
  const current=Math.max(0,Math.floor(Number(raw)||0));
  if(current>=target||Number(summary.progress?.[a.id])>=target)return [];
  const remaining=target-current;
  return [{...a,current,target,remaining,ratio:current/target,order:index,href:action[1],label:action[2],next:remainingAction(action[0],remaining,target)}];
 }).sort((a,b)=>b.ratio-a.ratio||a.remaining-b.remaining||a.order-b.order).slice(0,3);
}
export function nextAchievementCards(catalog,summary){
 if(!summary)return '<p class="next-marks-empty">Sign in with a member profile to see the three marks closest to your progress. <a class="text-link" href="members.html">Open My chapter</a></p>';
 const next=closestAchievements(catalog,summary);
 if(!next.length)return '<p class="next-marks-empty">Your available next steps are complete. Hidden discoveries and creator-awarded marks are not shown here. <a class="text-link" href="#achievement-library">Explore your collection</a></p>';
 return next.map(a=>`<article class="next-mark"><div class="next-mark-heading"><span class="achievement-icon" aria-hidden="true">${achievementArt(a.art||a.id)}</span><div><span class="eyebrow">${Number(a.points)||0} POINTS</span><h3>${e(a.name)}</h3></div></div><p>${e(a.next)}</p><div class="achievement-progress"><progress value="${a.current}" max="${a.target}" aria-label="${e(a.name)} progress"></progress><span>${a.current} / ${a.target}</span></div><a class="text-link" href="${a.href}">${a.label}</a></article>`).join('');
}
export function achievementCard(a,progress=0,member=false){
 const earned=!!a.earned_at,hidden=a.secret&&!earned,target=a.target||1,current=earned?target:Math.min(target,Math.max(0,progress));
 if(hidden)a={...a,name:'Hidden achievement',description:'Explore, take part, and let the story surprise you.',art:'secret',title:'A secret still waiting'};
 const action=a.id==='community-choice'?['journal.html','The noticeboard']:actions[a.category];
 return `<article class="achievement-row${earned?' is-earned':''}${hidden?' is-secret':''}" data-achievement="${e(a.id)}"><div class="achievement-icon">${achievementArt(a.art||a.id)}</div><div class="achievement-detail"><div class="achievement-meta"><span>${e(categories[a.category]||'Community')}</span><span class="achievement-state">${earned?'✓ Earned':hidden?'◇ Undiscovered':a.category==='legacy'?'Retired':'Not yet earned'}</span></div><h3>${e(a.name)}</h3><p>${e(a.description)}</p>${hidden?'<span class="secret-rule">The story has not revealed this mark yet.</span>':a.category==='legacy'&&!earned?'':`<div class="achievement-progress"><progress value="${current}" max="${target}" aria-label="${e(a.name)} progress"></progress><span>${member?`${current} / ${target}`:'Sign in to begin'}</span></div>`}<div class="achievement-bottom">${earned?`<span>Earned ${new Date(a.earned_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</span>`:!hidden&&action?`<a href="${action[0]}" class="text-link">${action[1]}</a>`:'<span></span>'}${earned?`<span>Title: ${e(a.title)}</span>`:''}</div></div><div class="achievement-points"><strong>${Number(a.points)||0}</strong><span>POINTS</span></div></article>`;
}
export function leaderboardRows(rows){return rows.length?rows.map(r=>`<tr${r.self?' class="is-you"':''}><td><span class="rank-number${r.rank<=3?' rank-medal':''}">${r.rank}</span></td><td><span class="rank-emblem" aria-hidden="true">${e(({serpent:'S',moon:'☾',book:'◇',star:'✧',quill:'✎',castle:'♜'})[r.avatar]||'◇')}</span>${r.id?`<a href="profile.html?member=${encodeURIComponent(r.id)}">${e(r.name)}</a>`:`<span>${e(r.name)}</span>`}${r.self?'<small class="you-label">YOU</small>':''}</td><td>${Number(r.badges)||0}</td><td><strong>${Number(r.points)||0}</strong></td></tr>`).join(''):'<tr><td colspan="4"><div class="leaderboard-empty"><span aria-hidden="true">◇</span><h3>A new chapter awaits.</h3><p>Member profiles appear here automatically. Create your profile and start collecting your first marks.</p></div></td></tr>';}
