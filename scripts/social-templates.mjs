import {faYoutube} from '@fortawesome/free-brands-svg-icons';
import {escapeHTML as e} from '../src/ui.js';
import {profileHandle, socialProfile} from '../src/social-model.js';

const brands={youtube:faYoutube};
const names={youtube:'YouTube'};
export function brandLogo(id){
  const [width,height,,,path]=brands[id].icon;
  return `<svg class="platform-logo" viewBox="0 0 ${width} ${height}" fill="currentColor" aria-hidden="true" focusable="false">${[path].flat().map(d=>`<path d="${d}"/>`).join('')}</svg>`;
}
const copy={
  youtube:['The films. The full story.','Settle in for the complete episodes, character stories and everything from Beyond Hogwarts.'],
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
  ${feature&&id==='youtube'?'<div class="channel-milestone" data-youtube-milestone hidden><div><span>THE NEXT MILESTONE</span><strong data-milestone-label></strong></div><progress data-milestone-progress max="100" value="0" aria-label="YouTube subscriber milestone"></progress><p data-milestone-copy></p></div>':''}
  </div></article>`;
 }).join('')}</div>`;
}
export function followPage(config){return `
 <section class="follow-hero"><div class="follow-hero-art"><img src="assets/draconia/draconia-story.webp" alt="Draconia in the green light of the common room" width="1672" height="941"></div><div class="container follow-hero-content"><p class="eyebrow">BEYOND THE SCREEN</p><h1>The story continues.<br><em>Come a little closer.</em></h1><p>For the scenes you replay. The details you notice.<br class="desktop-break"> And the next chapter you can’t wait to see.</p><a class="button button-ghost" href="#channels">Follow on YouTube</a><div class="follow-brand-ribbon" aria-label="YouTube">${Object.keys(brands).map(id=>`<span title="${names[id]}">${brandLogo(id)}</span>`).join('')}<span class="ribbon-label">THE FILMS. THE FULL STORY.</span></div></div></section>
 <section class="container section follow-channels" id="channels"><div class="section-heading"><div><p class="eyebrow">BEYOND HOGWARTS ON YOUTUBE</p><h2>Find your side<br><em>of the story.</em></h2></div><p>Watch the films, revisit your favourite scenes<br class="desktop-break"> and subscribe for the next chapter.</p></div>${socialCards(config,{feature:true})}<p class="follow-count-note">The subscriber count updates automatically from YouTube and is cached for up to one hour. YouTube rounds its public subscriber count.</p></section>
 <section class="container follow-invitation"><img src="assets/draconia/common-room.webp" alt="" loading="lazy" width="1536" height="1024"><div><p class="eyebrow">SOME CONVERSATIONS DESERVE A HOME</p><h2>Stay for<br><em>the conversation.</em></h2><p>Theories, favourite scenes and people who see the story the way you do. There’s a place for you in the common room.</p><div class="button-row"><a class="button" href="community.html">Enter the common room</a><button class="button button-ghost" id="share-site">Share Draconia</button></div></div></section>
 <section class="container follow-outro"><span class="ornament" aria-hidden="true">◇</span><p>Every follow brings someone new into this world.</p><span>THANK YOU FOR BEING PART OF IT.</span></section>`;}
