import { fundingSection, adminContent } from "./funding-templates.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";
import { filmCard, escapeHTML as e } from "../src/ui.js";
const config = JSON.parse(await readFile("data/site.json"));
const catalog = JSON.parse(await readFile("data/films.json"));
const films = catalog.items;
const nav = [
  ["index.html", "Discover"],
  ["films.html", "The films"],
  ["story.html", "Her story"],
  ["community.html", "Common room"],
  ["follow.html", "Follow the journey"],
];
const crest =
  '<img src="assets/draconia/crest.webp" alt="" class="crest" width="48" height="60">';
const emblem = '<span class="ornament" aria-hidden="true">◇</span>';
const button = (href, label, ghost = false) =>
  `<a class="button${ghost ? " button-ghost" : ""}" href="${href}">${label}</a>`;
const eyebrow = (text) => `<p class="eyebrow">${text}</p>`;
function shell(page, title, description, content) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#071412"><title>${title} | Draconia</title><meta name="description" content="${e(description)}"><link rel="canonical" href="https://everdreamfilm.com/${page === "index.html" ? "" : page}"><meta property="og:title" content="${e(title)} | Draconia"><meta property="og:description" content="${e(description)}"><meta property="og:image" content="https://everdreamfilm.com/assets/draconia/hero.webp"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="assets/draconia/favicon.svg"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="css/draconia.css"><script type="module" src="js/app.js"></script>${page === "community.html" ? '<script type="module" src="js/forum.js"></script>' : ""}${["index.html", "support.html"].includes(page) ? '<script type="module" src="js/funding.js"></script>' : ""}${page === "admin.html" ? '<meta name="robots" content="noindex,nofollow"><script type="module" src="js/admin.js"></script>' : ""}</head><body data-page="${page}"><a class="skip-link" href="#main">Skip to content</a><div class="reading-progress" aria-hidden="true"></div><header class="site-header"><a class="brand" href="index.html">${crest}<span>DRACONIA<small>A BEYOND HOGWARTS STORY</small></span></a><button class="menu-toggle" aria-label="Open navigation" aria-expanded="false" aria-controls="main-nav"><span></span><span></span></button><nav id="main-nav" aria-label="Main navigation">${nav.map(([href, label]) => `<a href="${href}"${page === href ? ' aria-current="page"' : ""}>${label}</a>`).join("")}<a class="nav-support" href="support.html">Support the next episode <span aria-hidden="true">♡</span></a></nav></header><main id="main">${content}</main><footer><div class="footer-main"><div><a class="brand footer-brand" href="index.html">${crest}<span>DRACONIA<small>EVERY STORY HAS ANOTHER SIDE.</small></span></a><p>A cinematic fan series by Beyond Hogwarts.<br>A different perspective. A familiar world.</p></div><div class="footer-links"><a href="films.html">Watch the films</a><a href="story.html">Explore her story</a><a href="community.html">Join the common room</a><a href="support.html">Support the next episode</a><a href="contact.html">Contact</a><a href="privacy.html">Privacy & community rules</a></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Beyond Hogwarts · Everdream Film</span><p>An independent, AI-assisted fan project. Not affiliated with or endorsed by Warner Bros. or J.K. Rowling.</p></div></footer><dialog id="video-dialog" aria-labelledby="video-title"><div class="player-top"><h2 id="video-title">Watch the film</h2><button class="icon-button" data-close-dialog aria-label="Close video">×</button></div><div id="video-frame"></div><div class="player-bottom"><a id="youtube-link" target="_blank" rel="noopener">Watch on YouTube</a><a id="discuss-link" href="community.html">Discuss this film</a></div></dialog><div class="toast" role="status" aria-live="polite"></div></body></html>`;
}
const heading = (tag, title, copy, background = "castle") =>
  `<section class="page-hero ${background}"><div class="container">${eyebrow(tag)}<h1>${title}</h1><p>${copy}</p></div></section>`;
const socialIcons = { youtube: "▶", instagram: "◎", tiktok: "♪", x: "𝕏" };
const socialNames = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
};
function socialCards() {
  return `<div class="social-grid">${Object.entries(config.socials)
    .map(
      ([id, url]) =>
        `<article class="social-card" data-platform="${id}"><div class="social-top"><span class="social-symbol" aria-hidden="true">${socialIcons[id]}</span><h3>${socialNames[id]}</h3></div><p class="social-count" data-count="${id}">—</p><p class="social-unit">${id === "youtube" ? "subscribers" : "followers"}</p><p class="metric-note" data-metric-note="${id}">${url ? "Count not connected yet" : "Profile coming soon"}</p>${url ? `<a href="${url}" target="_blank" rel="noopener">Follow on ${socialNames[id]}</a>` : '<span class="unavailable-link">Link coming soon</span>'}</article>`,
    )
    .join("")}</div>`;
}
const categories = [
  [
    "episodes",
    "Episode discussions",
    "The moments, the choices, the scenes you keep thinking about.",
    "◈",
  ],
  [
    "theories",
    "Theories & lore",
    "Read between the lines. Share what you think comes next.",
    "✧",
  ],
  [
    "characters",
    "Characters & connections",
    "Draconia, Harry, and the people who change their story.",
    "♧",
  ],
  [
    "fan-art",
    "Fan creations",
    "Your artwork, edits, and inspiration from this world.",
    "✎",
  ],
];
const pages = {
  "index.html": [
    "Every story has another side",
    "Enter the world of Draconia. Watch the films, discover her story and find your place in the common room.",
    `
 <section class="hero"><div class="hero-image" role="img" aria-label="Draconia in green and silver against a moonlit castle"></div><div class="hero-shade"></div><div class="hero-content container">${eyebrow("BEYOND HOGWARTS PRESENTS")}<h1>DRACONIA</h1><p class="hero-subtitle">Every story has<br> <em>another side.</em></p><p class="hero-description">A name she inherited. A life she has to choose.<br>Enter the world of Draconia Malfoy.</p><div class="button-row"><button class="button" data-video="${config.firstEpisodeId}"><span aria-hidden="true">▷</span> Begin her story</button>${button("story.html", "Discover Draconia", true)}</div><div class="hero-tags"><span>A CINEMATIC FAN SERIES</span><i></i><span>MAGIC · FAMILY · BELONGING</span></div></div><div class="hero-bottom container"><span class="vertical-note">THE GIRL BEHIND THE NAME</span><a class="latest-teaser" href="films.html"><img src="assets/draconia/${config.featuredVideoId}.webp" alt="" width="120" height="68"><span><small>MALFOY ORIGINS · EPISODE 2</small><strong>Welcome to Hogwarts</strong><span>Continue the story</span></span><b aria-hidden="true">▷</b></a></div><a class="scroll-cue" href="#watch" aria-label="Explore the films"><span></span></a></section>
 <div class="world-ribbon"><span>BEHIND THE PRIDE</span>${emblem}<span>BENEATH THE MAGIC</span>${emblem}<span>BEYOND THE NAME</span></div>
 <section class="section container" id="watch"><div class="section-heading"><div>${eyebrow("THE FILM COLLECTION")}<h2>A world worth getting lost in.</h2></div><a class="text-link" href="films.html">Explore all films</a></div><div class="film-grid featured-films">${[films.find((v) => v.id === config.featuredVideoId), films.find((v) => v.id === config.firstEpisodeId), films.find((v) => v.id === "iYahxiK1WHo")].filter(Boolean).map(filmCard).join("")}</div></section>
 <section class="story-split"><div class="story-portrait"><img src="assets/draconia/draconia-story.webp" alt="Draconia holding back tears in the common room" loading="lazy" width="1672" height="941"><span class="portrait-caption">DRACONIA MALFOY</span></div><div class="story-copy">${eyebrow("THE GIRL BEHIND THE NAME")}<h2>She was taught<br>to be perfect.<br><em>Not to be herself.</em></h2><p>A childhood shaped by expectation. A family name that opens doors and builds walls. At Hogwarts, Draconia begins to discover how much of her life was chosen for her.</p><p>Follow her side of the story — from the silence of Malfoy Manor to the friendships she never expected.</p>${button("story.html", "Discover her story", true)}</div></section>
 <section class="community-feature"><div class="container"><div class="community-feature-copy">${eyebrow("THERE’S A PLACE FOR YOU HERE")}<h2>The story continues<br><em>in the common room.</em></h2><p>Stay for the theories. The conversations. The people who noticed that same little moment you did.</p>${button("community.html", "Enter the common room")}</div></div></section>
 <section class="section container journey"><div class="section-heading"><div>${eyebrow("A WORLD WE BUILD TOGETHER")}<h2>Follow the journey.</h2></div><p>New chapters. Behind the scenes.<br>A little more of this world.</p></div>${socialCards()}<p class="small-note">More places to follow the story. Channel updates are coming soon.</p></section>
 ${fundingSection()}`,
  ],
  "films.html": [
    "The film collection",
    "Watch Draconia, Malfoy Origins and films from Beyond Hogwarts.",
    `${heading("THE FILM COLLECTION", "Choose your next chapter.", "Malfoy Origins, intimate character stories, and more from Beyond Hogwarts.")}<section class="container section"><div class="film-toolbar"><div class="filter-tabs" role="group" aria-label="Filter films"><button class="active" data-filter="all" aria-pressed="true">All films</button><button data-filter="origins" aria-pressed="false">Malfoy Origins</button><button data-filter="draconia" aria-pressed="false">Draconia stories</button><button data-filter="beyond" aria-pressed="false">Beyond Hogwarts</button><button data-filter="saved" aria-pressed="false">Saved for later</button></div><label class="search-box"><span class="sr-only">Search films</span><input id="film-search" type="search" placeholder="Find a film…"></label></div><p id="film-results" class="small-note" aria-live="polite">${films.length} films in the collection</p><div id="film-grid" class="film-grid">${films.map(filmCard).join("")}</div><div class="archive-end"><p>The stories keep growing.</p><a class="text-link" href="${config.socials.youtube}/videos" target="_blank" rel="noopener">Visit the full YouTube channel</a></div></section>`,
  ],
  "story.html": [
    "Her story",
    "Discover Draconia Malfoy and the cinematic stories created by Beyond Hogwarts.",
    `${heading("MALFOY ORIGINS", "Behind the name.<br><em>Beyond the expectation.</em>", "A familiar world, seen through the eyes of someone who was taught to hide what she feels.")}<section class="container section lore-intro"><span class="large-initial" aria-hidden="true">D</span><div>${eyebrow("DRACONIA MALFOY")}<h2>A story of becoming.</h2><p class="lead">What if the Malfoy story belonged to a girl who had to unlearn everything she had been taught?</p><p>Draconia reimagines Draco Malfoy as a girl, growing up under the weight of the Malfoy name. Her story follows the things a polished exterior can hide: loneliness, pride, the need to be loved, and the fear of letting anyone see it.</p><p>Through cinematic, AI-assisted fan films, Beyond Hogwarts explores her childhood, her arrival at Hogwarts, and the connections that begin to challenge her view of the world.</p></div></section><section class="story-split"><div class="story-portrait"><img src="assets/draconia/draconia-hero.webp" alt="Draconia in the green and silver of Slytherin" loading="lazy"></div><div class="story-copy">${eyebrow("WHERE TO BEGIN")}<h2>Before the castle.<br><em>Before the walls.</em></h2><p>Start with Malfoy Origins. Follow Draconia from a childhood shaped by her father’s expectations to the unfamiliar possibilities of Hogwarts.</p><ol class="chapter-list"><li><span>EPISODE 1</span><button data-video="${config.firstEpisodeId}">She Was Taught to Hate <b>▷</b></button></li><li><span>EPISODE 2</span><button data-video="${config.featuredVideoId}">Welcome to Hogwarts <b>▷</b></button></li></ol></div></section><section class="container section"><div class="section-heading"><div>${eyebrow("THE HEART OF HER STORY")}<h2>What lies beneath.</h2></div></div><div class="themes-grid"><article><span>◈</span><h3>The family name</h3><p>Expectations follow her long after she leaves the manor. Being a Malfoy is something she knows. Being herself is something she is still learning.</p></article><article><span>✧</span><h3>The other side</h3><p>Harry and the people around him challenge the boundaries she grew up accepting. Curiosity begins where certainty ends.</p></article><article><span>♡</span><h3>The courage to stay</h3><p>Under the sharp words and guarded looks is a wish to be understood. The smallest moment can change what comes next.</p></article></div></section><section class="creator-panel container">${eyebrow("BEHIND THE FILMS")}<h2>Made by Andy.<br><em>For the love of the story.</em></h2><p>Beyond Hogwarts is Andreas “Andy” Karlsson’s cinematic fan project. Original storytelling and AI-assisted visuals bring imagined moments, alternate perspectives and character stories to the screen.</p><div class="button-row">${button("films.html", "Explore the films")}${button("support.html", "Support the next episode", true)}</div></section>`,
  ],
  "community.html": [
    "The common room",
    "A place for Draconia fans to talk about the films, share theories and create together.",
    `${heading("THE DRACONIA COMMUNITY", "Welcome to<br><em>the common room.</em>", "Pull up a chair. The best stories give us something to talk about.", "common-room")}<section class="container section forum-layout"><aside class="forum-sidebar"><h2>Find your corner</h2><button class="category-button active" data-category="all">All conversations</button>${categories.map(([id, label, , icon]) => `<button class="category-button" data-category="${id}"><span aria-hidden="true">${icon}</span>${label}</button>`).join("")}<div class="forum-guidelines"><span>✧</span><h3>A little common-room courtesy.</h3><p>Be kind. Mark spoilers. Credit the artists. Leave room for a different point of view.</p><a href="privacy.html#rules">Read the community rules</a></div></aside><div class="forum-main"><div class="forum-toolbar"><div><h2>Conversations</h2><p id="forum-status" class="small-note" role="status">Opening the common room…</p></div><div class="button-row"><button class="button button-ghost" id="account-button">Sign in</button><button class="button" id="new-topic">＋ New conversation</button></div></div><label class="search-box forum-search"><span class="sr-only">Search conversations</span><input id="topic-search" type="search" placeholder="Search conversations…"></label><div id="forum-list" aria-live="polite"></div><button id="more-topics" class="button button-ghost" hidden>Load more conversations</button><div id="thread-view" hidden></div><div class="conversation-starters"><h3>A few places to begin</h3><p>Conversation ideas for when the doors open.</p>${categories.map(([id, label, description, icon]) => `<button class="starter" data-starter="${id}"><span>${icon}</span><div><strong>${label}</strong><p>${description}</p></div><b>＋</b></button>`).join("")}</div></div></section><dialog id="account-dialog" aria-labelledby="account-title"><button class="icon-button modal-close" data-close-dialog aria-label="Close">×</button>${crest}<h2 id="account-title">Your place in the story.</h2><p>Sign in with a link sent to your email. No password to remember.</p><form id="login-form"><label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label><button class="button" type="submit">Send sign-in link</button><p class="form-status" role="status"></p></form><div id="member-panel" hidden><form id="profile-form"><label>Your display name<input name="displayName" required minlength="2" maxlength="30" autocomplete="nickname"></label><button class="button" type="submit">Save display name</button><p class="form-status" role="status"></p></form><button id="sign-out" class="text-link">Sign out</button></div><p class="small-note">Your email stays private. Your display name appears with your posts.</p></dialog><dialog id="compose-dialog" aria-labelledby="compose-title"><button class="icon-button modal-close" data-close-dialog aria-label="Close">×</button>${eyebrow("THE COMMON ROOM")}<h2 id="compose-title">Start a conversation.</h2><form id="topic-form"><label>Category<select name="category">${categories.map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}</select></label><label>Title<input name="title" required minlength="5" maxlength="140" placeholder="What’s on your mind?"></label><label>Your post<textarea name="body" required minlength="10" maxlength="10000" rows="7" placeholder="Share your thoughts…"></textarea></label><label class="checkbox-label"><input type="checkbox" name="spoiler"> This conversation contains spoilers</label><button class="button" type="submit">Post conversation</button><p class="form-status" role="status"></p></form></dialog>`,
  ],
  "follow.html": [
    "Follow the journey",
    "Find Beyond Hogwarts across social platforms and follow the growth of the community.",
    `${heading("THE WORLD BEYOND THE FILMS", "Stay a little longer.", "Follow the stories, the moments between releases, and the people making this world their own.")}<section class="container section"><div class="section-heading"><div>${eyebrow("FIND US AROUND THE WORLD")}<h2>One story. Many places to meet.</h2></div></div>${socialCards()}<div class="data-note"><span>✧</span><p>Discover more of the story across our channels. Follow your favourites for new films and moments behind the scenes.</p></div></section><section class="container channel-feature"><div>${eyebrow("BEYOND HOGWARTS ON YOUTUBE")}<h2>The films live here.</h2><p>Watch the complete collection, subscribe for new releases, and join the conversation below every film.</p>${button(config.socials.youtube, "Visit Beyond Hogwarts")}</div><img src="assets/draconia/${config.featuredVideoId}.webp" alt="Welcome to Hogwarts, episode 2" loading="lazy"></section><section class="container support-strip"><div><h2>Be part of the conversation.</h2><p>The common room is a home for the thoughts that don’t fit in a comment.</p></div>${button("community.html", "Enter the common room", true)}</section>`,
  ],
  "support.html": [
    "Support the next episode",
    "Help bring the next Draconia episode to life with optional one-time support.",
    `${heading("THE STORY IS STILL BEING WRITTEN", "Another chapter.<br><em>Made possible together.</em>", "For everyone who wants to see where her story goes next.")}${fundingSection()}<section class="container section themes-grid support-ways"><article><span>▷</span><h3>Watch & subscribe</h3><p>Make yourself at home. Return to a favourite film, or discover a story you haven’t seen.</p><a class="text-link" href="films.html">Find your next film</a></article><article><span>♡</span><h3>Share a favourite</h3><p>Know someone who would love this world? Send them an invitation.</p><button class="text-link" id="share-site">Share Draconia</button></article><article><span>◈</span><h3>Join the conversation</h3><p>Your support is always optional. Watching, sharing and joining the conversation matter too.</p><a class="text-link" href="community.html">Visit the common room</a></article></section>`,
  ],
  "admin.html": [
    "Creator’s desk",
    "Private episode funding administration.",
    adminContent(),
  ],
  "contact.html": [
    "Contact",
    "Get in touch with Andy at Beyond Hogwarts.",
    `${heading("BEHIND THE STORIES", "Let’s talk.", "For collaborations, questions and notes from the other side of the screen.")}<section class="container section contact-layout"><div>${eyebrow("GET IN TOUCH")}<h2>A message to Andy.</h2><p>Have an idea, a collaboration in mind, or something you’d like to share? Send a note.</p><a class="text-link" href="mailto:everdreamfilm@hotmail.com">everdreamfilm@hotmail.com</a></div><form id="contact-form"><label>Your name<input name="name" required maxlength="100" autocomplete="name"></label><label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email"></label><label>Subject<input name="subject" required maxlength="160"></label><label>Message<textarea name="message" required minlength="10" maxlength="5000" rows="6"></textarea></label><div class="honey" aria-hidden="true"><label>Company<input name="company" tabindex="-1" autocomplete="off"></label></div><button class="button" type="submit">Send message</button><p class="form-status" role="status"></p></form></section>`,
  ],
  "privacy.html": [
    "Privacy & community rules",
    "How the Draconia website handles your data and keeps the common room welcoming.",
    `${heading("A LITTLE HOUSEKEEPING", "A welcoming place.<br>A little respect.", "The essentials for spending time in our corner of the world.")}<article class="container section prose"><h2>Your privacy</h2><p>The films and stories can be browsed without an account. When you choose to play an embedded film, your browser connects to YouTube’s privacy-enhanced player. You can also choose to watch directly on YouTube.</p><h3>Forum accounts</h3><p>When the forum is connected, Supabase manages email sign-in and stores your account, profile and forum content. Your email is not displayed publicly. Your chosen display name, posts and replies are public. A session is stored in your browser to keep you signed in. Signing out clears that session.</p><h3>Saved films and external services</h3><p>Films you save for later are stored only in this browser. You can remove them with the save button or by clearing your browser’s site data. Fonts load from Google Fonts. Hosting is provided by Cloudflare. Social and support links open the relevant providers, where their own policies apply.</p><h3>Episode support</h3><p>Optional one-time payments are handled by Ko-fi and PayPal. The website stores payment references, dates, currency and amounts to keep the funding total accurate. Donor names, email addresses and messages are not saved by this integration or displayed here. Public funding information contains only the goal and its totals.</p><h3>Messages and removal requests</h3><p>Messages sent through the contact form are delivered to Andy’s inbox. To request account or content removal, contact <a href="mailto:everdreamfilm@hotmail.com">everdreamfilm@hotmail.com</a> using the email associated with your account. Do not include passwords or private credentials in posts or messages.</p><h2 id="rules">Common-room rules</h2><ol><li>Be kind to each other. Disagree with an idea without attacking the person.</li><li>Use the spoiler option for plot details. Keep spoilers out of titles.</li><li>Share only work you are allowed to share, and credit its creator.</li><li>No harassment, hate, explicit sexual content, spam or personal information about other people.</li><li>Use the report option if a post needs moderator attention.</li></ol><p>Moderators may hide content and restrict accounts that break these rules.</p></article>`,
  ],
};
for (const [page, [title, description, content]] of Object.entries(pages))
  await writeFile(page, shell(page, title, description, content));
// Old links remain useful after the redesign, including visitors with bookmarks.
for (const [old, target] of Object.entries({
  "film.html": "story.html",
  "trailer.html": "films.html",
  "projects.html": "films.html",
  "roadmap.html": "follow.html",
  "about.html": "story.html",
}))
  await writeFile(
    old,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><meta name="robots" content="noindex"><title>Draconia</title><a href="${target}">Continue to Draconia</a></html>`,
  );
await build({
  entryPoints: ["src/app.js", "src/forum.js", "src/funding.js", "src/admin.js"],
  outdir: "js",
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2022",
  legalComments: "eof",
});
await mkdir("assets/draconia", { recursive: true });
await writeFile(
  "assets/draconia/favicon.svg",
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#071412"/><path d="M19 11h13c27 0 27 42 0 42H19v-3h5V14h-5zm13 3v36c18 0 18-36 0-36" fill="#bdd0bd"/></svg>',
);
console.log(
  `Built ${Object.keys(pages).length} Draconia pages, legacy redirects and browser bundles.`,
);
