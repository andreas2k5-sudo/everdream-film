export const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const safeURL = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
};
export const categoryName = {
  origins: "Malfoy Origins",
  draconia: "Draconia stories",
  beyond: "Beyond Hogwarts",
  shorts: "Shorts",
};
export function filmCard(film) {
  return `<article class="film-card"><button class="film-art" data-video="${escapeHTML(film.id)}" aria-label="Watch ${escapeHTML(film.title)}"><img src="${escapeHTML(film.thumbnail)}" alt="" loading="lazy" width="720" height="405"><span class="play-circle" aria-hidden="true">▷</span><span class="duration">${escapeHTML(film.duration || "Watch film")}</span></button><div class="film-meta"><span>${escapeHTML(categoryName[film.category] || "Film")}</span><button class="save-film" data-save="${escapeHTML(film.id)}" aria-label="Save ${escapeHTML(film.title)} for later" aria-pressed="false">＋</button></div><h3><button data-video="${escapeHTML(film.id)}">${escapeHTML(film.displayTitle || film.title)}</button></h3></article>`;
}
