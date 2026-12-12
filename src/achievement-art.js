import {sigil} from './emblems.js';
export function achievementArt(id, extra = '') {
  const allowed = ['first-chapter','founding-member','archivist','first-words','lorekeeper','artists-mark','patron'];
  if (['arcade-curfew','arcade-broom','arcade-hex','arcade-runes'].includes(id)) return `<span class="achievement-art ${extra}"><img src="assets/arcade/${id.slice(7)}.webp" alt="" width="96" height="96" style="object-fit:cover;aspect-ratio:1" loading="lazy"></span>`;
  if (!allowed.includes(id)) return sigil(id==='secret'?'moon':'star');
  return `<span class="achievement-art ${extra}"><img src="assets/draconia/achievements/${id}.webp" alt="" width="640" height="640" loading="lazy" decoding="async"></span>`;
}
