import {escapeHTML as e} from './ui.js';
import {money} from './funding-model.js';
const emblems={serpent:'S',moon:'☾',book:'◇',star:'✧',quill:'✎',castle:'♜'};
export function rankNeighborhood(board,kind='achievements'){
 const rows=Array.isArray(board?.neighbors)?board.neighbors:[],own=rows.find(r=>r.self===true);
 if(!own||rows.length>3)return '';
 const selfIndex=rows.indexOf(own),donations=kind==='donations';
 return `<div class="rank-neighborhood-heading"><div><p class="eyebrow">YOUR PLACE IN THE STORY</p><h3>Your rank: #${Number(own.rank)}</h3></div><p>Listed ${Number(own.position)} of ${Number(board.total)} ${donations?'public supporters':'members'}.</p></div><ol class="rank-neighbors">${rows.map((r,i)=>{
 const relation=r.self?'You':i<selfIndex?'Listed just above':'Listed just below',tied=!r.self&&r.rank===own.rank;
 return `<li class="rank-neighbor${r.self?' is-you':''}"><p class="rank-neighbor-relation">${relation}${tied?' · tied':''}</p><div class="rank-neighbor-person"><span class="rank-number">#${Number(r.rank)}</span>${r.id?`<a href="profile.html?member=${encodeURIComponent(r.id)}">${e(r.name)}</a>`:`<span>${e(r.name)}</span>`}</div><strong>${donations?money(r.amountMinor):`${Number(r.points).toLocaleString('en-GB')} points`}</strong></li>`;
 }).join('')}</ol><p class="rank-neighborhood-note">Your immediate neighbours across the whole board, even beyond the first page. Equal totals share a rank; tied names are listed alphabetically.</p>`;
}
export function honoursRows(rows,kind){
 if(!rows.length)return `<tr><td colspan="4"><div class="honours-empty"><span aria-hidden="true">◇</span><h3>${kind==='donations'?'The first names are still to come.':'Your chapter could begin here.'}</h3><p>${kind==='donations'?'Donations already help the story. Names appear here once a member’s payment is verified and they choose to be listed.':'Every member profile appears automatically. Create your profile and start collecting your first points.'}</p><a class="text-link" href="${kind==='donations'?'support.html':'achievements.html'}">${kind==='donations'?'Support the next episode':'Find your first achievement'}</a></div></td></tr>`;
 return rows.map(r=>`<tr${r.self?' class="is-you"':''}><td><span class="rank-number${r.rank<=3?' rank-medal':''}">${Number(r.rank)}</span></td><td><span class="honours-member-name"><span class="rank-emblem" aria-hidden="true">${emblems[r.avatar]||'◇'}</span>${r.id?`<a href="profile.html?member=${encodeURIComponent(r.id)}">${e(r.name)}</a>`:`<span>${e(r.name)}</span>`}${r.self?'<small class="you-label">YOU</small>':''}</span></td><td>${Number(kind==='donations'?r.donations:r.badges)||0}</td><td><strong>${kind==='donations'?money(r.amountMinor):Number(r.points).toLocaleString('en-GB')}</strong></td></tr>`).join('');
}
export function donationHistory(claims){
 const states={requested:'Awaiting verification',approved:'Verified',declined:'Declined',withdrawn:'Withdrawn'};
 return claims.length?claims.map(c=>`<article class="donation-history-item"><div><strong>${e(states[c.status]||c.status)}</strong>${c.amountMinor!==null?`<span>${money(c.amountMinor)}</span>`:''}</div><p class="donation-reference">${e(c.reference)}</p>${c.note?`<p>${e(c.note)}</p>`:''}${c.status==='approved'&&c.amountMinor===0?'<p>This donation has no remaining balance after refunds.</p>':''}${['requested','approved'].includes(c.status)?`<button class="text-link" type="button" data-withdraw-donation="${e(c.id)}">${c.status==='approved'?'Unlink this donation':'Withdraw request'}</button>`:''}</article>`).join(''):'<p class="small-note">No donation verification requests yet.</p>';
}
