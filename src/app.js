import {account,ready,savedFilms,setFilm,rpc} from './account.js';
import { escapeHTML as e, filmCard, safeURL } from "./ui.js";
const $ = (s) => document.querySelector(s);
let films = [];
let activeFilter = "all";
let toastTimer;
export function toast(message) {
  const node = $(".toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 3500);
}
const saved = savedFilms;
function syncSaved() {
  const ids = saved();
  document.querySelectorAll("[data-save]").forEach((b) => {
    const state = ids.includes(b.dataset.save);
    b.setAttribute("aria-pressed", String(state));
    b.textContent = state ? "✓" : "＋";
    b.title = state ? "Remove from saved films" : "Save for later";
  });
}
function renderFilms() {
  const grid = $("#film-grid");
  if (!grid) return;
  const q = ($("#film-search")?.value || "").trim().toLowerCase();
  const ids = saved();
  const results = films.filter(
    (v) =>
      (activeFilter === "all" ||
        (activeFilter === "saved"
          ? ids.includes(v.id)
          : v.category === activeFilter)) &&
      v.title.toLowerCase().includes(q),
  );
  grid.innerHTML = results.length
    ? results.map(filmCard).join("")
    : '<div class="empty-state"><h3>No films found.</h3><p>Try a different search, or save a film using the ＋ button.</p></div>';
  $("#film-results").textContent =
    `${results.length} ${results.length === 1 ? "film" : "films"} in this selection`;
  syncSaved();
}
function openVideo(id) {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(id)) return;
  const film = films.find((v) => v.id === id);
  $("#video-title").textContent = film?.title || "Watch the film";
  $("#youtube-link").href = `https://www.youtube.com/watch?v=${id}`;
  $("#discuss-link").href = `community.html?film=${id}`;
  const frame = $("#video-frame");
  frame.innerHTML =
    '<div class="player-consent"><p>Play this film with YouTube’s privacy-enhanced player. Loading the video connects your browser to YouTube.</p><button class="button" id="load-video">▷ Play film</button></div>';
  $("#load-video").onclick = () => {
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    iframe.title = film?.title || "Draconia film";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    frame.replaceChildren(iframe);
  };
  $("#video-dialog").showModal();
}
document.addEventListener("click", async (event) => {
  const video = event.target.closest("[data-video]");
  if (video) {
    openVideo(video.dataset.video);
    return;
  }
  const save = event.target.closest("[data-save]");
  if (save) {
    await ready;
    const id = save.dataset.save,
      ids = saved(),
      exists = ids.includes(id);
    try {
      save.disabled=true;
      const target=await setFilm(id,{saved:!exists});
      syncSaved();
      if(activeFilter==='saved')renderFilms();
      toast(exists?'Removed from saved films':target==='account'?'Saved to your member collection':'Saved for later in this browser');
    } catch(err) {toast(err.message||'This film could not be saved.');}
    finally{save.disabled=false;}
  }

  const closer = event.target.closest("[data-close-dialog]");
  if (closer) closer.closest("dialog").close();
});
document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("click", (event) => {
    if (event.target === d) {
      const r = d.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        d.close();
    }
  });
});
$("#video-dialog")?.addEventListener("close", () =>
  $("#video-frame").replaceChildren(),
);
const exploreDialog = $("#explore-dialog");
const exploreButton = $(".menu-toggle");
function openExplore() {
  if (!exploreDialog || exploreDialog.open) return;
  exploreDialog.showModal();
  exploreButton?.setAttribute("aria-expanded", "true");
}
exploreButton?.addEventListener("click", openExplore);
document.querySelectorAll("[data-explore]").forEach(button => button.addEventListener("click", openExplore));
exploreDialog?.addEventListener("close", () => {
  exploreButton?.setAttribute("aria-expanded", "false");
});
function updateHeader() {
  $(".site-header")?.classList.toggle("is-scrolled", scrollY > 50);
}
addEventListener("scroll", updateHeader, { passive: true });
updateHeader();
document.querySelectorAll("[data-filter]").forEach(
  (b) =>
    (b.onclick = () => {
      activeFilter = b.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", String(x === b));
      });
      renderFilms();
    }),
);
$("#film-search")?.addEventListener("input", renderFilms);
try {
  const r = await fetch("data/films.json");
  if (!r.ok) throw Error();
  films = (await r.json()).items;
  syncSaved();
} catch {
  toast("The film list could not be loaded. Please refresh.");
}
// Cloudflare serves fresh catalogue data when a YouTube API key is configured.
if ($("#film-grid"))
  fetch("/api/films")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.items?.length) {
        films = data.items;
        renderFilms();
      }
    })
    .catch(() => {});
if ($(".social-grid"))
  fetch("/api/social")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      for (const [id, metric] of Object.entries(data.metrics || {})) {
        const count = $(`[data-count="${id}"]`),
          note = $(`[data-metric-note="${id}"]`);
        if (!count) continue;
        if (Number.isFinite(metric.count) && metric.count >= 0) {
          count.textContent = new Intl.NumberFormat("en", {
            notation: "compact",
            maximumFractionDigits: 2,
          }).format(metric.count);
          note.textContent = `Updated ${new Date(metric.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${metric.approximate ? " · rounded by platform" : ""}`;
        } else if (metric.status === "error")
          note.textContent = "Count temporarily unavailable";
      }
    })
    .catch(() => {});
$("#share-site")?.addEventListener("click", async () => {
  const data = {
    title: "Draconia — Beyond Hogwarts",
    text: "Every story has another side.",
    url: "https://everdreamfilm.com/",
  };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(data.url);
      toast("Link copied. Thank you for sharing.");
    }
  } catch (err) {
    if (err.name !== "AbortError")
      toast("Share this address: everdreamfilm.com");
  }
});
$("#contact-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector("button[type=submit]"),
    status = form.querySelector(".form-status");
  button.disabled = true;
  status.textContent = "Sending your message…";
  try {
    const r = await fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
      signal: AbortSignal.timeout(20000),
    });
    const result = await r.json();
    if (!r.ok || result.success !== true) throw Error();
    status.textContent = "Your message has been sent. Thank you!";
    form.reset();
  } catch {
    status.textContent =
      "Your message could not be sent. Please try again or email everdreamfilm@hotmail.com.";
  } finally {
    button.disabled = false;
  }
});
const observer = new IntersectionObserver(
  (entries) =>
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    }),
  { threshold: 0.08 },
);
document
  .querySelectorAll(
    ".section-heading,.story-copy,.community-feature-copy,.themes-grid article,.creator-panel",
  )
  .forEach((node) => {
    node.classList.add("reveal");
    observer.observe(node);
  });
function progress() {
  const total = document.documentElement.scrollHeight - innerHeight;
  $(".reading-progress").style.width =
    `${total > 0 ? (scrollY / total) * 100 : 0}%`;
}
addEventListener("scroll", progress, { passive: true });
addEventListener("resize", progress);
progress();

document.addEventListener('draconia-account',()=>{syncSaved();if(activeFilter==='saved')renderFilms();document.querySelectorAll('[data-member-link]').forEach(n=>{n.textContent=account.user?'My chapter':'Join the story';});});
await ready;
syncSaved();
if(document.querySelector('.social-grid')&&account.db&&account.flags.members){
 try{const content=await rpc('portal_public');for(const [id,url] of Object.entries(content?.socials||{})){
 const card=document.querySelector(`[data-platform="${id}"]`);if(!card||!safeURL(url))continue;
 const old=card.querySelector('a,.unavailable-link');const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';link.textContent=`Follow on ${id==='x'?'X':id==='youtube'?'YouTube':id==='tiktok'?'TikTok':'Instagram'}`;old?.replaceWith(link);
 const note=card.querySelector('.metric-note');if(note?.textContent==='Profile coming soon')note.textContent='Count not connected yet';
 }}catch{ /* Existing verified links remain usable. */ }
}
