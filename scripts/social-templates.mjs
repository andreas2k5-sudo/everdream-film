import {faYoutube,faInstagram,faTiktok,faXTwitter} from '@fortawesome/free-brands-svg-icons';
import {escapeHTML as e} from '../src/ui.js';
import {profileHandle, socialProfile} from '../src/social-model.js';

const brands={youtube:faYoutube,instagram:faInstagram,tiktok:faTiktok,x:faXTwitter};
const names={youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',x:'X'};
export function brandLogo(id){
  const [width,height,,,path]=brands[id].icon;
  return `<svg class="platform-logo" viewBox="0 0 ${width} ${height}" fill="currentColor" aria-hidden="true" focusable="false">${[path].flat().map(d=>`<path d="${d}"/>`).join('')}</svg>`;
}
const copy={
  youtube:['The films. The full story.','Settle in for the complete episodes, character stories and everything from Beyond Hogwarts.'],
  instagram:['A closer look.','Portraits, glimpses of the world and the details between chapters.'],
  tiktok:['A moment to get lost in.','Short scenes, familiar faces and little pieces of a much bigger story.'],
  x:['Keep the conversation going.','A place for thoughts, updates and conversations beyond the screen.'],
};
export function socialCards(config,{feature=false}={}){
 return `<div class="social-grid${feature?' channel-grid':''}">${Object.keys(brands).map(id=>{
  const url=socialProfile(id,config.socials[id]);
  return `<article class="social-card${feature?' channel-card':''}${feature&&id==='youtube'?' channel-flagship':''}" data-platform="${id}" data-linked="${Boolean(url)}">
  ${feature&&id==='youtube'?`<div class="channel-still"><img src="assets/draconia/${config.featuredVideoId}.webp" alt="Draconia in Welcome to Hogwarts" width="1280" height="720"><span>BEYOND HOGWARTS · THE FILM COLLECTION</span><button class="channel-play" data-video="${config.featuredVideoId}" aria-label="Watch Welcome to Hogwarts"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button></div>`:''}
  <div class="channel-body"><div class="social-top"><span class="social-symbol social-brand-${id}">${brandLogo(id)}</span><div><h3>${names[id]}</h3><span class="channel-handle" data-handle="${id}">${url?e(profileHandle(id,url)):'Profile coming soon'}</span></div></div>
  ${feature?`<h4 class="channel-promise">${copy[id][0]}</h4><p class="channel-description">${copy[id][1]}</p>`:''}
  <div class="channel-stat"><p class="social-count" data-count="${id}">—</p><p class="social-unit">${id==='youtube'?'subscribers':'followers'}</p></div><p class="metric-note" data-metric-note="${id}">${url?'Checking the count…':'Not connected yet'}</p>
  <div class="social-action" data-social-action="${id}">${url?`<a class="channel-link" href="${e(url)}" target="_blank" rel="noopener noreferrer">${id==='youtube'?'Subscribe on YouTube':`Follow on ${names[id]}`}</a>`:'<span class="unavailable-link">Channel coming soon</span>'}</div>
  ${feature&&id==='tiktok'&&url?'<button class="profile-preview-button" type="button" data-tiktok-profile>View TikTok profile & stats</button>':''}
  ${feature&&id==='youtube'?'<div class="channel-milestone" data-youtube-milestone hidden><div><span>THE NEXT MILESTONE</span><strong data-milestone-label></strong></div><progress data-milestone-progress max="100" value="0" aria-label="YouTube subscriber milestone"></progress><p data-milestone-copy></p></div>':''}
  </div></article>`;
 }).join('')}</div>`;
}
export function followPage(config){return `
 <section class="follow-hero"><div class="follow-hero-art"><img src="assets/draconia/draconia-story.webp" alt="Draconia in the green light of the common room" width="1672" height="941"></div><div class="container follow-hero-content"><p class="eyebrow">BEYOND THE SCREEN</p><h1>The story continues.<br><em>Come a little closer.</em></h1><p>For the scenes you replay. The details you notice.<br class="desktop-break"> And the next chapter you can’t wait to see.</p><a class="button button-ghost" href="#channels">Find your favourite channel</a><div class="follow-brand-ribbon" aria-label="YouTube, Instagram, TikTok and X">${Object.keys(brands).map(id=>`<span title="${names[id]}">${brandLogo(id)}</span>`).join('')}<span class="ribbon-label">ONE WORLD. MORE WAYS IN.</span></div></div></section>
 <section class="container section follow-channels" id="channels"><div class="section-heading"><div><p class="eyebrow">THE BEYOND HOGWARTS CHANNELS</p><h2>Find your side<br><em>of the story.</em></h2></div><p>Full films, fleeting moments and conversations<br class="desktop-break"> that stay with you. Choose where we meet.</p></div>${socialCards(config,{feature:true})}<p class="follow-count-note">Counts are provided by each platform. YouTube’s public subscriber count is rounded. Dated snapshots are labelled when automatic counts are unavailable.</p></section>
 <section class="container follow-invitation"><img src="assets/draconia/common-room.webp" alt="" loading="lazy" width="1536" height="1024"><div><p class="eyebrow">SOME CONVERSATIONS DESERVE A HOME</p><h2>Stay for<br><em>the conversation.</em></h2><p>Theories, favourite scenes and people who see the story the way you do. There’s a place for you in the common room.</p><div class="button-row"><a class="button" href="community.html">Enter the common room</a><button class="button button-ghost" id="share-site">Share Draconia</button></div></div></section>
 <dialog class="social-profile-dialog" id="tiktok-profile-dialog" aria-labelledby="tiktok-profile-title"><div class="profile-dialog-heading"><h2 id="tiktok-profile-title">Beyond Hogwarts on TikTok</h2><button class="icon-button" data-close-dialog aria-label="Close TikTok profile">×</button></div><div id="tiktok-profile-content"></div></dialog><section class="container follow-outro"><span class="ornament" aria-hidden="true">◇</span><p>Every follow brings someone new into this world.</p><span>THANK YOU FOR BEING PART OF IT.</span></section>`;}
