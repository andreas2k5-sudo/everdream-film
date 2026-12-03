const paths = {
  youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3Z"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".75" fill="currentColor"/>',
  tiktok: '<path d="M14 3v12.5a4.5 4.5 0 1 1-4-4.47M14 3c1 4 3 6 7 6M14 3h3"/>',
  x: '<path d="M4 3h5l11 18h-5ZM20 3l-7 9M4 21l7-9"/>',
  discover: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><circle cx="12" cy="12" r="2"/>',
  films: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4m-11-6 4 3-4 3Z"/>',
  story: '<path d="M3 5c4-2 6-1 9 1 3-2 5-3 9-1v15c-4-2-6-1-9 1-3-2-5-3-9-1Zm9 1v15M6 9h3M6 13h3M15 9h3M15 13h3"/>',
  community: '<path d="M4 20V10l8-7 8 7v10M8 20v-6a4 4 0 0 1 8 0v6M2 20h20"/><path d="M10 8h4"/>',
  follow: '<circle cx="5" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8 11 7-5M8 13l7 5"/>',
  support: '<path d="M12 21S2 15 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 7-10 13-10 13Z"/><path d="m12 7-2 5h4l-2 5"/>',
  menu: '<path d="M3 5h18M3 12h13M3 19h18"/><path d="m19 10 2 2-2 2"/>',
  play: '<path d="m9 5 11 7-11 7Z"/>',
};
export const icon = (name) => `<svg class="sigil-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.discover}</svg>`;
export const divider = '<div class="silver-divider" aria-hidden="true"><span></span><i>◇</i><b>✧</b><i>◇</i><span></span></div>';
const links = [
  ['index.html', 'Discover', 'The beginning', 'discover'],
  ['films.html', 'The films', 'Choose a chapter', 'films'],
  ['story.html', 'Her story', 'Behind the name', 'story'],
  ['community.html', 'Common room', 'Find your people', 'community'],
  ['lore.html', 'The story atlas', 'Between the lines', 'story'],
  ['follow.html', 'Follow the journey', 'Beyond the screen', 'follow'],
  ['support.html', 'Support', 'Make the next chapter', 'support'],
];
export function navigation(page, crest) {
  return `<header class="site-header"><div class="header-masthead"><a class="brand" href="index.html"><span class="brand-seal">${crest}</span><span>DRACONIA<small>A BEYOND HOGWARTS STORY</small></span></a><p class="header-motto">Behind the pride. <em>Beyond the name.</em></p><a class="header-member" href="members.html" aria-label="Your member chapter"><svg class="member-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg><span data-member-link>Join the story</span></a><button class="menu-toggle" aria-label="Explore Draconia" aria-haspopup="dialog" aria-controls="explore-dialog" aria-expanded="false">${icon('menu')}<span>Explore</span></button></div><nav id="main-nav" aria-label="Main navigation">${links.map(([href,label,caption,sigil])=>`<a href="${href}"${href===page?' aria-current="page"':''}>${icon(sigil)}<span>${label}<small>${caption}</small></span></a>`).join('')}</nav></header>`;
}
export function exploreDialog(crest, featuredId) {
  return `<dialog id="explore-dialog" class="explore-dialog" aria-labelledby="explore-title"><div class="explore-top"><a class="brand" href="index.html">${crest}<span>DRACONIA<small>EVERY STORY HAS ANOTHER SIDE</small></span></a><button class="explore-close" data-close-dialog aria-label="Close navigation"><span>Close</span> ×</button></div><div class="explore-heading"><div><p class="eyebrow">STEP INSIDE THE STORY</p><h2 id="explore-title">Where will you go?</h2></div><p>A familiar world.<br> A different way to see it.</p></div><nav class="explore-member-links" aria-label="Your Draconia chapter"><a href="members.html">My chapter & achievements</a><a href="lore.html#lore-quiz">Play the lore quiz</a><a href="journal.html">The noticeboard</a></nav><div class="explore-grid"><a href="films.html" class="explore-portal portal-films"><img src="assets/draconia/castle.webp" alt="" width="1915" height="821"><span class="portal-copy">${icon('films')}<small>THE FILM COLLECTION</small><strong>Choose your<br> next chapter.</strong><span>Watch the films</span></span></a><a href="story.html" class="explore-portal portal-story"><img src="assets/draconia/draconia-story.webp" alt="" width="1672" height="941"><span class="portal-copy">${icon('story')}<small>DRACONIA MALFOY</small><strong>Meet the girl<br> behind the name.</strong><span>Explore her story</span></span></a><a href="community.html" class="explore-portal portal-community"><img src="assets/draconia/common-room.webp" alt="" width="1536" height="1024"><span class="portal-copy">${icon('community')}<small>THE COMMON ROOM</small><strong>Find your place<br> in this world.</strong><span>Join the conversation</span></span></a></div><div class="explore-footer"><a href="index.html">${icon('discover')} Discover Draconia</a><a href="follow.html">${icon('follow')} Follow the journey</a><a href="support.html">${icon('support')} Support the next episode</a><a href="contact.html">Contact the creator</a></div></dialog>`;
}
export function chapterRail(first, second) {
  return `<section class="chapter-rail container" aria-label="Start watching Malfoy Origins"><div class="rail-intro"><span class="mini-seal">${icon('films')}</span><div><p class="eyebrow">MALFOY ORIGINS</p><h2>Every story<br> starts somewhere.</h2></div></div><button class="rail-chapter" data-video="${first}"><img src="assets/draconia/${first}.webp" alt="" width="720" height="405"><span><small>EPISODE ONE</small><strong>She Was Taught to Hate</strong><span>Begin her story</span></span><b class="rail-play">${icon('play')}</b></button><button class="rail-chapter" data-video="${second}"><img src="assets/draconia/${second}.webp" alt="" width="720" height="405"><span><small>EPISODE TWO</small><strong>Welcome to Hogwarts</strong><span>Continue the story</span></span><b class="rail-play">${icon('play')}</b></button></section>`;
}
export function worldSection() {
  return `<section class="world-section section"><div class="container"><div class="section-heading"><div><p class="eyebrow">BETWEEN THE CHAPTERS</p><h2>Step into <em>her world.</em></h2></div><p>Behind every guarded look,<br> there is a story waiting to be told.</p></div><div class="world-composition"><a class="world-panel world-castle" href="story.html"><img src="assets/draconia/castle.webp" alt="A moonlit castle above a mist-covered lake" loading="lazy" width="1536" height="1024"><span class="world-frame" aria-hidden="true"></span><span class="world-copy"><small>A FAMILIAR WORLD</small><strong>Everything she knows.<br> Everything she questions.</strong><span>Discover her story</span></span><span class="world-symbol" aria-hidden="true">✧</span></a><div class="world-side"><div class="world-note">${icon('story')}<p>She was taught<br> to carry a name.<br> <em>Now she has to<br> find her own voice.</em></p><span>THE HEART OF DRACONIA</span></div><a class="world-panel world-room" href="community.html"><img src="assets/draconia/common-room.webp" alt="An emerald common room with warm candlelight" loading="lazy" width="1536" height="1024"><span class="world-copy"><small>THE DOOR IS ALWAYS OPEN</small><strong>Stay for the conversation.</strong><span>Enter the common room</span></span></a></div></div></div></section>`;
}
