export function achievementArt(id, extra = '') {
  const allowed = ['first-chapter','founding-member','archivist','first-words','lorekeeper','artists-mark','patron'];
  if (!allowed.includes(id)) return '';
  return `<span class="achievement-art ${extra}"><img src="assets/draconia/achievements/${id}.webp" alt="" width="640" height="640" loading="lazy" decoding="async"></span>`;
}
