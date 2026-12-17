import {loadDonationQueue} from './donation-admin.js';
import {loadRewardQueue} from './rewards.js';
import {account,ready} from "./account.js";
import { escapeHTML as e } from "./ui.js";
import { money, signedCents, youtubeCents } from "./funding-model.js";
const $ = (s) => document.querySelector(s),
  PAGE = 50;
let db,
  goals = [],
  goalId = null,
  payments = [],
  paymentPage = 0,
  adjustPage = 0,
  auditPage = 0,
  generation = 0;
let youtubeVersion = 0;
const environment = () => $("#admin-environment").value;
const date = (v) =>
  new Date(v).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const notice = (message) => {
  $("#admin-status").textContent = message;
};
const failure = (err) =>
  err?.message && err.message.length < 180
    ? err.message
    : "The change could not be saved. Try again.";
async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}
async function submit(form, work) {
  const b = form.querySelector("button[type=submit]"),
    s = form.querySelector(".form-status");
  b.disabled = true;
  s.textContent = "Saving…";
  form.dataset.requestId ||= crypto.randomUUID();
  try {
    await work(new FormData(form), form.dataset.requestId);
    delete form.dataset.requestId;
    s.textContent = "Saved.";
  } catch (err) {
    s.textContent = failure(err);
  } finally {
    b.disabled = false;
  }
}
// A retry with unchanged inputs reuses its key, including after a lost response.
for (const form of document.querySelectorAll(
  "#admin-workspace form,#new-goal-form",
))
  form.addEventListener("input", () => {
    delete form.dataset.requestId;
  });
async function session() {
  const { data } = await db.auth.getUser();
  $("#admin-signout").hidden = !data?.user;
  $("#admin-login").hidden = !!data?.user;
  $("#admin-workspace").hidden = true;
  if (!data?.user) {
    notice("Sign in with the account authorised to manage episode funding.");
    return;
  }
  try {
    if (!(await rpc("fund_is_admin"))) {
      notice(
        "This account does not have creator access. Sign out to use your creator account.",
      );
      return;
    }
    $("#admin-workspace").hidden = false;
    await loadGoals();
    await loadRewardQueue();
    await loadDonationQueue();
  } catch {
    notice("Creator access could not be checked. Please try again.");
  }
}
let goalsRequest = 0;
async function loadGoals(preferred = goalId) {
  const ticket = ++goalsRequest;
  const selectedEnvironment = environment();
  const data = await rpc("fund_admin_goals", { p_environment: selectedEnvironment });
  if (ticket !== goalsRequest || environment() !== selectedEnvironment) return;
  goals = data;
  goalId = goals.some((g) => g.id === preferred) ? preferred : goals[0]?.id;
  $("#admin-goal").innerHTML = goals
    .map(
      (g) =>
        `<option value="${g.id}"${g.id === goalId ? " selected" : ""}>${e(g.title)}${g.ends_at ? " · Archived" : " · Active"}</option>`,
    )
    .join("");
  $("#admin-mode").textContent =
    environment() === "test" ? "TEST — not included in live totals" : "LIVE";
  notice(
    environment() === "test"
      ? "Sandbox ledger. These amounts never appear on the public meter."
      : "Live ledger. Changes affect the public funding meter.",
  );
  await showGoal();
}
async function showGoal() {
  generation++;
  const g = goals.find((g) => g.id === goalId);
  if (!g) return;
  $("#admin-summary").textContent =
    `${money(Number(g.raised_minor))} raised of ${money(Number(g.target_minor))}`;
  $("#admin-goal-state").textContent =
    `${g.ends_at ? "Archived" : "Active"} · ${date(g.starts_at)}${g.ends_at ? ` to ${date(g.ends_at)}` : ""}`;
  $("#edit-goal [name=title]").value = g.title;
  $("#edit-goal [name=target]").value = (Number(g.target_minor) / 100).toFixed(
    2,
  );
  payments = [];
  paymentPage = adjustPage = auditPage = 0;
  $("#admin-payments").replaceChildren();
  $("#admin-adjustments").replaceChildren();
  $("#admin-audit").replaceChildren();
  await Promise.all([loadPayments(), loadAdjustments(), loadAudit(), loadYoutubeTotal()]);
}
async function loadYoutubeTotal() {
  const seq = generation;
  const form = $('#youtube-total-form');
  form.querySelector('button').disabled = true;
  const {data, error} = await db.from('fund_youtube_totals')
    .select('amount_minor,estimated,source_note,reported_on,version').eq('goal_id', goalId).maybeSingle();
  if (seq !== generation) return;
  if (error) {
    form.querySelector('.form-status').textContent = 'YouTube income recording is temporarily unavailable.';
    return;
  }
  youtubeVersion = data?.version || 0;
  delete form.dataset.requestId;
  form.elements.amount.value = (Number(data?.amount_minor || 0) / 100).toFixed(2);
  form.elements.estimated.checked = data?.estimated ?? true;
  form.elements.source_note.value = data?.source_note || '';
  form.elements.reported_on.value = data?.reported_on || new Date().toISOString().slice(0, 10);
  form.elements.reported_on.max = new Date().toISOString().slice(0, 10);
  form.querySelector('button').disabled = false;
  form.querySelector('.form-status').textContent = '';
}
function table(headers, rows) {
  return `<div class="table-scroll"><table><thead><tr>${headers.map((h) => `<th scope="col">${e(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}
async function loadPayments() {
  const seq = generation;
  let q = db
    .from("fund_payments")
    .select(
      "id,transaction_id,goal_id,paid_at,currency,original_amount,amount_minor,status",
    )
    .eq("environment", environment())
    .or(`goal_id.eq.${goalId},goal_id.is.null`)
    .order("paid_at", { ascending: false })
    .order("id")
    .range(paymentPage * PAGE, (paymentPage + 1) * PAGE - 1);
  const { data, error } = await q;
  if (seq !== generation) return;
  if (error) throw error;
  payments.push(...data);
  $("#admin-payments").innerHTML = payments.length
    ? table(
        ["Date", "Payment reference", "Amount", "Treatment"],
        payments.map(
          (p) =>
            `<tr><td>${e(date(p.paid_at))}</td><td class="payment-reference">${e(p.transaction_id)}</td><td>${e(p.original_amount)} ${e(p.currency)}</td><td><span class="tag">${e(p.status.replaceAll("_", " "))}</span></td></tr>`,
        ),
      )
    : '<p class="small-note">No payments recorded for this goal.</p>';
  $("#more-payments").hidden = data.length < PAGE;
  $("#refund-select").innerHTML =
    '<option value="">Choose a recorded USD payment</option>' +
    payments
      .filter((p) => p.status === "counted" && p.goal_id === goalId)
      .map(
        (p) =>
          `<option value="${p.id}">${e(date(p.paid_at))} · ${money(Number(p.amount_minor))} · ${e(p.transaction_id)}</option>`,
      )
      .join("");
}
async function loadAdjustments() {
  const seq = generation;
  const { data, error } = await db
    .from("fund_adjustments")
    .select("id,created_at,kind,amount_minor,reason,payment_id")
    .eq("goal_id", goalId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(adjustPage * PAGE, (adjustPage + 1) * PAGE - 1);
  if (seq !== generation) return;
  if (error) throw error;
  $("#admin-adjustments").insertAdjacentHTML(
    "beforeend",
    data.length
      ? table(
          ["Date", "Type", "Amount", "Private reason"],
          data.map(
            (a) =>
              `<tr><td>${e(date(a.created_at))}</td><td>${e(a.kind)}</td><td>${money(Number(a.amount_minor))}</td><td>${e(a.reason)}</td></tr>`,
          ),
        )
      : adjustPage === 0
        ? '<p class="small-note">No corrections recorded.</p>'
        : "",
  );
  $("#more-adjustments").hidden = data.length < PAGE;
}
async function loadAudit() {
  const seq = generation;
  const { data, error } = await db
    .from("fund_audit")
    .select("created_at,event,details")
    .eq("goal_id", goalId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(auditPage * PAGE, (auditPage + 1) * PAGE - 1);
  if (seq !== generation) return;
  if (error) throw error;
  $("#admin-audit").insertAdjacentHTML(
    "beforeend",
    data.length
      ? table(
          ["Date", "Change", "Record"],
          data.map(
            (a) =>
              `<tr><td>${e(date(a.created_at))}</td><td>${e(a.event.replaceAll("_", " "))}</td><td>${a.event === 'youtube_total_updated' ? `${money(Number(a.details.previousAmountMinor))} → ${money(Number(a.details.amountMinor))}${a.details.input.estimated ? ' · Estimated' : ''}<br>${e(a.details.input.sourceNote)}` : `${e(a.details.oldTitle ? `${a.details.oldTitle} (${money(Number(a.details.oldTargetMinor))}) → ` : "")}${e(a.details.title)} (${money(Number(a.details.targetMinor))})`}</td></tr>`,
          ),
        )
      : auditPage === 0
        ? '<p class="small-note">Initial goal. No later changes recorded.</p>'
        : "",
  );
  $("#more-audit").hidden = data.length < PAGE;
}
async function guarded(work) {
  try {
    await work();
  } catch (err) {
    notice(failure(err));
  }
}
$("#admin-environment").onchange = () => guarded(() => loadGoals(null));
$("#admin-goal").onchange = () => {
  goalId = $("#admin-goal").value;
  guarded(showGoal);
};
$("#refresh-ledger").onclick = () => guarded(() => loadGoals());
$("#more-payments").onclick = () =>
  guarded(async () => {
    paymentPage++;
    await loadPayments();
  });
$("#more-adjustments").onclick = () =>
  guarded(async () => {
    adjustPage++;
    await loadAdjustments();
  });
$("#more-audit").onclick = () =>
  guarded(async () => {
    auditPage++;
    await loadAudit();
  });
$("#edit-goal").onsubmit = (ev) => {
  ev.preventDefault();
  submit(ev.currentTarget, async (f) => {
    const target = signedCents(f.get("target"));
    if (target < 100) throw Error("The goal must be at least $1.");
    await rpc("fund_edit_goal", {
      p_id: goalId,
      p_title: f.get("title"),
      p_target: target,
    });
    await guarded(() => loadGoals());
  });
};
$("#adjust-goal").onsubmit = (ev) => {
  ev.preventDefault();
  submit(ev.currentTarget, async (f, key) => {
    await rpc("fund_adjust", {
      p_id: key,
      p_goal: goalId,
      p_amount: signedCents(f.get("amount")),
      p_reason: f.get("reason"),
    });
    ev.target.reset();
    await guarded(() => loadGoals());
  });
};
$('#youtube-total-form').onsubmit = (ev) => {
  ev.preventDefault();
  const selectedGoal = goalId, expectedVersion = youtubeVersion;
  submit(ev.currentTarget, async (f, key) => {
    await rpc('fund_save_youtube_total', {
      p_request: key, p_goal: selectedGoal, p_amount: youtubeCents(f.get('amount')),
      p_currency: 'USD', p_estimated: f.get('estimated') === 'on',
      p_source_note: f.get('source_note'), p_reported_on: f.get('reported_on'),
      p_expected_version: expectedVersion,
    });
    await guarded(() => loadGoals(selectedGoal));
  });
};
$("#refund-payment").onsubmit = (ev) => {
  ev.preventDefault();
  submit(ev.currentTarget, async (f, key) => {
    const amount = signedCents(f.get("amount"));
    if (amount <= 0) throw Error("Enter a positive refund amount.");
    await rpc("fund_adjust", {
      p_id: key,
      p_goal: goalId,
      p_amount: -amount,
      p_reason: f.get("reason"),
      p_payment: f.get("payment"),
    });
    ev.target.reset();
    await guarded(() => loadGoals());
  });
};
$("#open-new-goal").onclick = () => {
  $("#new-goal-form .form-status").textContent = "";
  $("#new-goal-dialog").showModal();
};
$("#new-goal-form").onsubmit = (ev) => {
  ev.preventDefault();
  submit(ev.currentTarget, async (f, key) => {
    const target = signedCents(f.get("target"));
    if (target < 100) throw Error("The goal must be at least $1.");
    const id = await rpc("fund_start_goal", {
      p_id: key,
      p_environment: environment(),
      p_title: f.get("title"),
      p_target: target,
    });
    $("#new-goal-dialog").close();
    ev.target.reset();
    await guarded(() => loadGoals(id));
  });
};
$("#admin-login").onsubmit = async (ev) => {
  ev.preventDefault();
  const f = ev.currentTarget,
    b = f.querySelector("button"),
    s = f.querySelector(".form-status");
  b.disabled = true;
  s.textContent = "Signing in…";
  try {
    const fields = new FormData(f);
    const { error } = await db.auth.signInWithPassword({
      email: fields.get("email"),
      password: fields.get("password"),
    });
    if (error) throw error;
    f.reset();
    s.textContent = "";
    await session();
  } catch {
    s.textContent = "Sign-in failed. Check your email and password.";
  } finally {
    b.disabled = false;
  }
};
$("#admin-signout").onclick = () =>
  guarded(async () => {
    const { error } = await db.auth.signOut();
    if (error) throw error;
    await session();
  });
try {
  await ready;
  const config = {enabled:account.flags.funding};
  if (!config.enabled) {
    notice(
      "The creator’s desk is ready to connect. Set up the database and owner account before managing live goals.",
    );
  } else {
    db = account.db;
    await session();
    db.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setTimeout(() => session(), 0);
    });
  }
} catch {
  notice(
    "The creator’s desk is temporarily unavailable. Please refresh to try again.",
  );
}
