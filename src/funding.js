import { fundingNumbers, money } from "./funding-model.js";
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
    last = data;
    for (const m of meters) {
      m.querySelector(".funding-goal-title").textContent = data.goal.title;
      m.querySelector(".funding-raised").textContent = money(n.raised);
      m.querySelector(".funding-target").textContent = money(n.target);
      m.querySelector(".funding-percent").textContent = `${n.percent}%`;
      const bar = m.querySelector("progress");
      bar.value = n.bar;
      bar.textContent = `${n.percent}%`;
      bar.setAttribute(
        "aria-valuetext",
        `${money(n.raised)} raised of ${money(n.target)}`,
      );
      m.querySelector(".funding-complete").hidden = !n.complete;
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
