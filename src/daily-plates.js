import {escapeHTML as escape} from './ui.js';
import {ready, rpc} from './account.js';

const root = document.querySelector('#daily-plates');
root.innerHTML = `<div class="plate-heading"><h2>The illustrated chronicle</h2><p>One hundred days in Draconia’s world, illustrated by Beyond Hogwarts. Each picture joins its week’s exhibition.</p></div>
<div id="plate-entries" role="status">Opening the chronicle…</div>
<details class="weekly-broadcast" id="weekly-roundup"><summary>This week in Draconia</summary>
<div><p id="broadcast-summary" role="status">Loading the weekly roundup…</p><a class="text-link" href="leaderboards.html">Open the community leaderboards</a></div></details>`;

function edition(plate) {
  return `<figure class="daily-plate"><img src="${escape(plate.image)}" alt="${escape(plate.alt)}" width="1440" height="960" loading="lazy"><figcaption><small>DAY ${plate.day} OF 100 · ${escape(plate.date)}</small><h3>${escape(plate.title)}</h3><p>${escape(plate.caption)}</p></figcaption></figure>`;
}
async function loadChronicle() {
  const container = root.querySelector('#plate-entries');
  try {
    await ready;
    await fetch('/api/gallery-editions').catch(() => undefined);
    const plates = await rpc('gallery_chronicle');
    if (!plates.length) { container.textContent='The first picture will appear here.'; return; }
    container.innerHTML = edition(plates[0]) + (plates.length > 1 ? `<details class="plate-archive"><summary>Earlier pictures (${plates.length-1})</summary><div>${plates.slice(1).map(edition).join('')}</div></details>` : '');
  } catch { container.textContent='The chronicle could not be loaded. Refresh to try again.'; }
}
void loadChronicle();
document.addEventListener('gallery-visibility-changed',loadChronicle);

const roundup = root.querySelector('#weekly-roundup');
roundup.addEventListener('toggle', async () => {
  if (!roundup.open || roundup.dataset.loaded) return;
  await ready;
  try {
    const lastWeek = new Date();
    lastWeek.setUTCDate(lastWeek.getUTCDate()-7);
    const [closed, current, ranks] = await Promise.all([
      rpc('gallery_recap', {p_week:lastWeek.toISOString().slice(0,10)}),
      rpc('gallery_recap'), rpc('portal_leaderboard', {p_period:'all'})
    ]);
    const winners = recap => [...new Set(recap.leaders.map(row=>row.name))].join(', ');
    const boardLeaders = ranks.rows.filter(row=>Number(row.rank)===1);
    root.querySelector('#broadcast-summary').textContent = [
      `Last exhibition, week of ${closed.week}: ${closed.entries} entries and ${closed.likes} likes.`,
      closed.leaders.length ? `First place: ${winners(closed)} (${closed.leaders[0].likes} likes per winning picture).` : 'No winning picture that week.',
      `Current exhibition, week of ${current.week}: ${current.entries} entries and ${current.likes} likes.`,
      current.leaders.length ? `Currently leading: ${winners(current)}.` : '',
      boardLeaders.length ? `All-time achievement lead: ${boardLeaders.map(row=>row.name).join(', ')} (${boardLeaders[0].points} points).` : ''
    ].filter(Boolean).join(' ');
    roundup.dataset.loaded='true';
  } catch {root.querySelector('#broadcast-summary').textContent='The weekly results are temporarily unavailable. Close and reopen to try again.';}
});
