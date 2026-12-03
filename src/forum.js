import {account as sharedAccount,ready,refreshAccount,rpc as portalRpc} from "./account.js";
import { escapeHTML as e } from "./ui.js";
const $ = (s) => document.querySelector(s);
const names = {
  episodes: "Episode discussions",
  theories: "Theories & lore",
  characters: "Characters & connections",
  "fan-art": "Fan creations",
};
let db,
  user,
  profile,
  isMod = false,
  category = new URLSearchParams(location.search).get("category") || "all",
  page = 0,
  generation = 0,
  currentTopic = null,
  replyPage = 0;
if(!names[category]) category="all";
document.querySelectorAll("[data-category]").forEach(b=>b.classList.toggle("active",b.dataset.category===category));
const PAGE = 20,
  REPLIES = 50;
const selectedFilm = new URLSearchParams(location.search).get("film");
const filmId = /^[a-zA-Z0-9_-]{11}$/.test(selectedFilm || "")
  ? selectedFilm
  : null;
if (filmId) {
  const banner = document.createElement("p");
  banner.className = "small-note";
  banner.textContent = "Showing conversations about this film.";
  $(".forum-toolbar").after(banner);
}
const date = (v) =>
  new Date(v).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const status = (message) => {
  $("#forum-status").textContent = message;
};
const empty = (title, copy) =>
  `<div class="empty-state"><span aria-hidden="true">✧</span><h3>${e(title)}</h3><p>${e(copy)}</p></div>`;
const errMessage = (err) =>
  err?.message && err.message.length < 180
    ? err.message
    : "Something went wrong. Please try again.";
const notice = (message) => {
  status(message);
};
function closeThread() {
  currentTopic = null;
  $("#thread-view").hidden = true;
  $("#forum-list").hidden = false;
  $(".conversation-starters").hidden = false;
  history.replaceState(
    null,
    "",
    filmId ? `community.html?film=${filmId}` : "community.html",
  );
  page = 0;
  loadTopics();
}
function account() {
  if (!db) {
    notice("The common room is being prepared. Member sign-in will open soon.");
    return;
  }
  $("#account-dialog").showModal();
}
function compose(categoryChoice) {
  if (!db) {
    notice(
      "Posting opens when the common room is connected. Please come back soon.",
    );
    return;
  }
  if (!user || !profile) {
    account();
    return;
  }
  if (filmId) $("#topic-form select").value = "episodes";
  if (categoryChoice && names[categoryChoice])
    $("#topic-form select").value = categoryChoice;
  $("#topic-form .form-status").textContent = "";
  $("#compose-dialog").showModal();
}
$("#account-button").onclick = account;
$("#new-topic").onclick = () => compose();
document
  .querySelectorAll("[data-starter]")
  .forEach((b) => (b.onclick = () => compose(b.dataset.starter)));
document.querySelectorAll("[data-category]").forEach(
  (b) =>
    (b.onclick = () => {
      category = b.dataset.category;
      page = 0;
      document
        .querySelectorAll("[data-category]")
        .forEach((x) => x.classList.toggle("active", x === b));
      if (currentTopic) closeThread();
      else loadTopics();
    }),
);
let debounce;
$("#topic-search").oninput = () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    page = 0;
    loadTopics();
  }, 250);
};
$("#more-topics").onclick = () => {
  page++;
  loadTopics(true);
};
async function loadTopics(append = false) {
  if (!db) return;
  const seq = ++generation;
  let query = db
    .from("forum_topics")
    .select(
      "id,title,category,spoiler,hidden,locked,created_at,activity_at,author:forum_profiles(display_name),forum_replies(count)",
    )
    .order("activity_at", { ascending: false })
    .order("id")
    .range(page * PAGE, (page + 1) * PAGE - 1);
  if (category !== "all") query = query.eq("category", category);
  if (filmId) query = query.eq("film_id", filmId);
  const q = $("#topic-search").value.trim().replace(/[%_]/g, "").slice(0, 100);
  if (q) query = query.ilike("title", `%${q}%`);
  const { data, error } = await query;
  if (seq !== generation) return;
  if (error) {
    status("Conversations could not be loaded.");
    $("#forum-list").innerHTML =
      '<div class="forum-error">The common room is temporarily unavailable.<br><button class="button button-ghost" id="retry-forum">Try again</button></div>';
    $("#retry-forum").onclick = () => loadTopics();
    return;
  }
  status(
    user
      ? `Welcome, ${profile?.display_name || "friend"}.`
      : "Read along, or sign in to join the conversation.",
  );
  if (!append) $("#forum-list").replaceChildren();
  if (!data.length && !append)
    $("#forum-list").innerHTML = empty(
      "Make yourself at home.",
      "There are no conversations here yet. You could start the first one.",
    );
  else
    $("#forum-list").insertAdjacentHTML(
      "beforeend",
      data
        .map(
          (t) =>
            `<button class="topic-row" data-thread="${t.id}"><span class="topic-category">${e(names[t.category])}</span>${t.spoiler ? '<span class="tag">Spoilers</span>' : ""}${t.hidden ? '<span class="tag">Hidden</span>' : ""}${t.locked ? '<span class="tag">Locked</span>' : ""}<h3>${e(t.title)}</h3><small>${e(t.author?.display_name || "Member")} · ${date(t.created_at)} · ${t.forum_replies?.[0]?.count || 0} replies</small></button>`,
        )
        .join(""),
    );
  $("#more-topics").hidden = data.length < PAGE;
}
function actions(type, id, author, hidden = false, locked = false) {
  return `<div class="post-actions">${user ? `<button data-report="${id}" data-kind="${type}">Report</button>` : ""}${isMod ? `<button data-moderate="${id}" data-kind="${type}" data-action="${hidden ? "restore" : "hide"}">${hidden ? "Restore" : "Hide"} post</button>${type === "topic" ? `<button data-moderate="${id}" data-kind="topic" data-action="${locked ? "unlock" : "lock"}">${locked ? "Unlock" : "Lock"} conversation</button>` : ""}${author !== user?.id ? `<button data-moderate="${author}" data-kind="member" data-action="ban">Restrict author</button>` : ""}` : ""}</div>`;
}
async function openThread(id) {
  if (!db || !/^[a-f0-9-]{36}$/i.test(id)) return;
  const { data: t, error } = await db
    .from("forum_topics")
    .select("*,author:forum_profiles(display_name)")
    .eq("id", id)
    .single();
  if (error) {
    notice("That conversation could not be opened.");
    return;
  }
  currentTopic = t;
  replyPage = 0;
  $("#forum-list").hidden = true;
  $("#more-topics").hidden = true;
  $(".conversation-starters").hidden = true;
  const view = $("#thread-view");
  view.hidden = false;
  view.innerHTML = `<button class="text-link" id="back-topics">All conversations</button><header class="thread-header"><span class="topic-category">${e(names[t.category])}</span>${t.spoiler ? '<span class="tag">Spoilers</span>' : ""}<h2>${e(t.title)}</h2><p class="post-author"><a href="profile.html?member=${t.author_id}">${e(t.author?.display_name || "Member")}</a> · ${date(t.created_at)}</p>${user && sharedAccount.flags.members ? '<button class="text-link" id="follow-thread">Follow conversation</button>' : ""}</header><article class="thread-post">${t.spoiler ? `<details class="spoiler-body"><summary>Show post with spoilers</summary><p class="post-body">${e(t.body)}</p></details>` : `<p class="post-body">${e(t.body)}</p>`}${actions("topic", t.id, t.author_id, t.hidden, t.locked)}</article>${t.spoiler?'<details class="spoiler-body"><summary>Show replies with spoilers</summary><div id="thread-replies"></div></details>':'<div id="thread-replies"></div>'}<button class="button button-ghost" id="more-replies" hidden>Load more replies</button>${t.locked ? '<p class="small-note">This conversation is closed for new replies.</p>' : user && profile ? '<form class="reply-form" id="reply-form"><label>Your reply<textarea name="body" required minlength="2" maxlength="10000" rows="4"></textarea></label><button class="button" type="submit">Post reply</button><p class="form-status" role="status"></p></form>' : '<p class="small-note">Sign in and choose a display name to add your reply.</p><button class="button button-ghost" id="reply-sign-in">Sign in to reply</button>'}`;
  $("#back-topics").onclick = closeThread;
  $("#reply-sign-in")?.addEventListener("click", account);
  $("#more-replies").onclick = () => {
    replyPage++;
    loadReplies();
  };
  $("#reply-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    await submit(ev.currentTarget, async (form) => {
      const { error } = await db.rpc("forum_create_reply", {
        p_topic: id,
        p_body: form.get("body"),
      });
      if (error) throw error;
      await openThread(id);
    });
  });
  history.replaceState(null, "", `community.html?thread=${id}`);
  await loadReplies();
  const follow=document.querySelector('#follow-thread');
  if(follow){
    const {data,error}=await db.from('portal_follows').select('topic_id').eq('topic_id',id).eq('member_id',user.id).maybeSingle();
    if(currentTopic?.id!==id)return;
    if(error){follow.textContent='Following is temporarily unavailable';follow.disabled=true;return;}
    let followed=!!data;
    follow.textContent=followed?'Following · stop notices':'Follow conversation';
    follow.setAttribute('aria-pressed',String(followed));
    follow.onclick=async()=>{follow.disabled=true;try{await portalRpc('portal_follow',{p_topic:id,p_follow:!followed});followed=!followed;follow.textContent=followed?'Following · stop notices':'Follow conversation';follow.setAttribute('aria-pressed',String(followed));}catch(err){notice(errMessage(err));}finally{follow.disabled=false;}};
  }
}
async function loadReplies() {
  const t = currentTopic;
  if (!t) return;
  const { data, error } = await db
    .from("forum_replies")
    .select("*,author:forum_profiles(display_name)")
    .eq("topic_id", t.id)
    .order("created_at")
    .order("id")
    .range(replyPage * REPLIES, (replyPage + 1) * REPLIES - 1);
  if (currentTopic?.id !== t.id) return;
  if (error) {
    notice(
      "Replies could not be loaded. Please try opening the conversation again.",
    );
    return;
  }
  $("#thread-replies").insertAdjacentHTML(
    "beforeend",
    data
      .map(
        (r) =>
          `<article class="thread-post"><p class="post-author"><a href="profile.html?member=${r.author_id}">${e(r.author?.display_name || "Member")}</a> · ${date(r.created_at)}${r.hidden ? " · Hidden" : ""}</p><p class="post-body">${e(r.body)}</p>${actions("reply", r.id, r.author_id, r.hidden)}</article>`,
      )
      .join(""),
  );
  $("#more-replies").hidden = data.length < REPLIES;
}
async function submit(form, operation) {
  const b = form.querySelector("button[type=submit]"),
    s = form.querySelector(".form-status");
  b.disabled = true;
  s.textContent = "Saving…";
  try {
    await operation(new FormData(form));
    if (form.isConnected) s.textContent = "Saved.";
  } catch (err) {
    s.textContent = errMessage(err);
  } finally {
    b.disabled = false;
  }
}
$("#login-form").onsubmit = async (ev) => {
  ev.preventDefault();
  const form = ev.currentTarget,
    b = form.querySelector("button"),
    s = form.querySelector(".form-status");
  b.disabled = true;
  s.textContent = "Sending your sign-in link…";
  try {
    const { error } = await db.auth.signInWithOtp({
      email: new FormData(form).get("email"),
      options: { emailRedirectTo: `${location.origin}/community.html` },
    });
    if (error) throw error;
    s.textContent =
      "Check your inbox for your sign-in link. You can close this window.";
  } catch (err) {
    s.textContent = errMessage(err);
  } finally {
    b.disabled = false;
  }
};
$("#profile-form").onsubmit = async (ev) => {
  ev.preventDefault();
  await submit(ev.currentTarget, async (form) => {
    const { error } = await db.rpc("forum_set_name", {
      p_name: form.get("displayName"),
    });
    if (error) throw error;
    await refreshAccount();
    await refreshUser();
  });
};
$("#sign-out").onclick = async () => {
  const { error } = await db.auth.signOut();
  if (error) {
    notice("Sign-out failed. Please try again.");
    return;
  }
  $("#account-dialog").close();
};
$("#topic-form").onsubmit = async (ev) => {
  ev.preventDefault();
  await submit(ev.currentTarget, async (form) => {
    const { data, error } = await db.rpc("forum_create_topic", {
      p_category: form.get("category"),
      p_title: form.get("title"),
      p_body: form.get("body"),
      p_spoiler: form.has("spoiler"),
      p_film: filmId,
    });
    if (error) throw error;
    $("#compose-dialog").close();
    ev.target.reset();
    await openThread(data);
  });
};
// All database text is escaped; posts are plain text, never interpreted as HTML.
document.addEventListener("click", async (ev) => {
  const row = ev.target.closest("[data-thread]");
  if (row) {
    openThread(row.dataset.thread);
    return;
  }
  const report = ev.target.closest("[data-report]");
  if (report) {
    const reason = prompt(
      "Tell the moderator why this post needs attention (at least 5 characters).",
    );
    if (!reason) return;
    const { error } = await db.rpc("forum_report", {
      p_type: report.dataset.kind,
      p_id: report.dataset.report,
      p_reason: reason,
    });
    notice(
      error ? errMessage(error) : "Your report has been sent to the moderator.",
    );
  }
  const mod = ev.target.closest("[data-moderate]");
  if (mod) {
    if (!confirm(`Confirm: ${mod.dataset.action} this ${mod.dataset.kind}?`))
      return;
    const { error } = await db.rpc("forum_moderate", {
      p_type: mod.dataset.kind,
      p_id: mod.dataset.moderate,
      p_action: mod.dataset.action,
    });
    if (error) {
      notice(errMessage(error));
      return;
    }
    if (currentTopic) await openThread(currentTopic.id);
    await loadReports();
  }
});
async function loadReports() {
  document.querySelector(".report-list")?.remove();
  if (!isMod) return;
  const { data, error } = await db
    .from("forum_reports")
    .select("*")
    .eq("resolved", false)
    .order("created_at")
    .limit(50);
  if (error) return;
  const panel = document.createElement("section");
  panel.className = "report-list";
  panel.innerHTML = `<h3>Moderator reports</h3>${data.length ? data.map((r) => `<div class="report-item"><p>${e(r.reason)}</p><p class="small-note">${date(r.created_at)}</p>${r.topic_id ? `<button class="text-link" data-thread="${r.topic_id}">Open conversation</button>` : `<button class="text-link" data-reported-reply="${r.reply_id}">Open reported reply</button>`}<div class="post-actions"><button data-moderate="${r.topic_id || r.reply_id}" data-kind="${r.topic_id ? "topic" : "reply"}" data-action="hide">Hide reported post</button><button data-moderate="${r.id}" data-kind="report" data-action="resolve">Resolve report</button></div></div>`).join("") : '<p class="small-note">No open reports.</p>'}`;
  $(".forum-main").append(panel);
  panel.querySelectorAll("[data-reported-reply]").forEach(
    (b) =>
      (b.onclick = async () => {
        const { data } = await db
          .from("forum_replies")
          .select("topic_id")
          .eq("id", b.dataset.reportedReply)
          .single();
        if (data) openThread(data.topic_id);
      }),
  );
}
async function refreshUser() {
  const { data } = await db.auth.getUser();
  user = data?.user || null;
  profile = null;
  isMod = false;
  if (user) {
    const [{ data: p }, { data: m }] = await Promise.all([
      db
        .from("forum_profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle(),
      db
        .from("forum_members")
        .select("role,banned")
        .eq("id", user.id)
        .maybeSingle(),
    ]);
    profile = p;
    isMod = m?.role === "moderator" && !m?.banned;
  }
  $("#account-button").textContent = user
    ? profile?.display_name || "Set your name"
    : "Sign in";
  $("#login-form").hidden = !!user;
  $("#member-panel").hidden = !user;
  $("#profile-form input").value = profile?.display_name || "";
  $("#account-title").textContent = user
    ? "Your common-room profile."
    : "Your place in the story.";
  if (user && !profile) $("#account-dialog").showModal();
  await loadTopics();
  if (currentTopic) await openThread(currentTopic.id);
  await loadReports();
}
try {
  await ready;
  const config = {enabled:sharedAccount.flags.forum};
  if (!config?.enabled) {
    status("The doors will open soon.");
    $("#forum-list").innerHTML = empty(
      "A new common room is taking shape.",
      "Member accounts and conversations will open here soon. Until then, explore the films and find your favourite moment.",
    );
    $("#account-button").textContent = "Sign-in opens soon";
  } else {
    db = sharedAccount.db;
    await refreshUser();
    const id = new URLSearchParams(location.search).get("thread");
    if (id) await openThread(id);
    db.auth.onAuthStateChange((event) => {
      if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event))
        setTimeout(() => refreshUser(), 0);
    });
  }
} catch {
  status("The common room is temporarily unavailable.");
  $("#forum-list").innerHTML = empty(
    "Please come back in a moment.",
    "We could not load the common room. Refresh the page to try again.",
  );
}
