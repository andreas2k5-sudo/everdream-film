import { fundingNumbers, fundingSources, fundingEquation, money, usdLabel } from "./funding-model.js";
const meters = [...document.querySelectorAll("[data-funding]")];
let last = null,
  busy = false;
async function refresh() {
  if (!meters.length || busy || document.hidden) return;
  busy = true;
  try {
    const r = await fetch("/api/support", {
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error();
    const data = await r.json();
    const n = fundingNumbers(data.goal);
    const sources = fundingSources(data.goal);
    const estimated = Boolean(sources?.youtubeEstimated && sources.youtubeMinor > 0);
    last = data;
    for (const m of meters) {
      m.querySelector(".funding-goal-title").textContent = data.goal.title;
      m.querySelector(".funding-raised").textContent = `${estimated ? '≈' : ''}${usdLabel(n.raised)}`;
      m.querySelector(".funding-target").textContent = usdLabel(n.target);
      const equation = m.querySelector(".funding-equation");
      equation.hidden = !sources;
      equation.textContent = sources ? fundingEquation(sources) : "";
      m.querySelector(".funding-percent").textContent = `${n.percent}%`;
      const bar = m.querySelector("progress");
      bar.value = n.bar;
      bar.textContent = `${n.percent}%`;
      bar.setAttribute(
        "aria-valuetext",
        `${estimated ? 'Approximately ' : ''}${money(n.raised)} raised of ${money(n.target)}`,
      );
      m.querySelector(".funding-complete").hidden = !n.complete;
      const breakdown = m.querySelector('.funding-sources');
      if (breakdown) {
        breakdown.hidden = !sources;
        if (sources) {
          m.querySelector('.funding-kofi-amount').textContent = money(sources.kofiMinor);
          m.querySelector('.funding-youtube-amount').textContent = `${estimated ? '≈' : ''}${money(sources.youtubeMinor)}`;
          m.querySelector('.funding-estimate-label').hidden = !estimated;
          m.querySelector('.funding-youtube-status').textContent = sources.youtubeReportedOn
            ? `YouTube income last reported on ${new Date(`${sources.youtubeReportedOn}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.`
            : 'No YouTube income recorded yet.';
          m.querySelector('.funding-adjustment-row').hidden = sources.adjustmentMinor === 0;
          m.querySelector('.funding-adjustment-amount').textContent = money(sources.adjustmentMinor);
          m.querySelector('.funding-estimate-note').hidden = !estimated;
        }
      }
      m.classList.toggle("is-funded", n.complete);
      m.classList.remove("is-unavailable");
      // Native progress exposes the exact value; only the decorative fill animates.
      requestAnimationFrame(() => { m.querySelector('.funding-fill').style.width = `${n.bar}%`; });
      const link = m.querySelector(".funding-link");
      const safe =
        typeof data.supportUrl === "string" &&
        /^https:\/\/ko-fi\.com\/[a-zA-Z0-9_-]+\/?$/.test(data.supportUrl);
      if (safe) {
        link.href = data.supportUrl;
        link.removeAttribute("aria-disabled");
        link.removeAttribute("tabindex");
      } else {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
        link.setAttribute("tabindex", "-1");
      }
      m.querySelector(".funding-opening").hidden = safe;
      document.querySelectorAll('.patron-availability').forEach(el => {
        el.textContent = safe ? 'One-time support. Request your greeting in My chapter after supporting.' : 'This reward opens when Ko-fi support is connected.';
      });
      m.querySelector(".funding-update").textContent =
        data.status === "connected"
          ? `Updated ${new Date(data.goal.updatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}${safe ? "" : " · Support opens soon"}`
          : "Support opens soon";
    }
  } catch {
    for (const m of meters) {
      if (!last) {
        m.querySelector(".funding-raised").textContent = "—";
        m.querySelector(".funding-percent").textContent = "—";
        m.querySelector("progress").removeAttribute("value");
        m.classList.add('is-unavailable');
      }
      m.querySelector(".funding-update").textContent =
        last?.status === "connected"
          ? "Showing the last update. Reconnecting…"
          : "The current total is temporarily unavailable.";
    }
  } finally {
    busy = false;
  }
}
refresh();
setInterval(refresh, 60000);
document.addEventListener("visibilitychange", refresh);
addEventListener("focus", refresh);
