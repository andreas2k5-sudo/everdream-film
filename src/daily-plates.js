import {escapeHTML as escape} from './ui.js';
import {pictureURL} from './gallery-display.js';
import {ready, rpc} from './account.js';
import site from '../data/site.json';
import {allAchievementLeaders, offsetWeek, weeklyScript} from './weekly-broadcast.js';

const root = document.querySelector('#daily-plates');
root.innerHTML = `<div class="plate-heading"><h2>The illustrated chronicle</h2><p>An original scene starring Draconia Malfoy every day for 100 days. Each Beyond Hogwarts picture competes alongside member entries that week.</p></div>
<div id="plate-entries" role="status">Opening the chronicle…</div>
<details class="weekly-broadcast" id="weekly-roundup"><summary>This week in Draconia</summary>
<div><p>A ready-to-read YouTube script with the last completed exhibition, every tied winner, and this week’s preliminary leaders.</p>
<p class="broadcast-method">Week-on-week changes compare the last two completed Monday-to-Sunday exhibitions in UTC. Entries and likes describe those exhibitions, not visitor attendance. Current leaders are provisional.</p>
<p id="broadcast-summary" role="status">Open the roundup to prepare the latest script.</p>
<div class="broadcast-script" hidden><label for="broadcast-script">Weekly YouTube script</label><textarea id="broadcast-script" readonly rows="16" spellcheck="false"></textarea></div>
<div class="broadcast-actions"><button class="button" id="broadcast-copy" type="button" disabled>Copy weekly script</button><button class="button button-ghost" id="broadcast-refresh" type="button">Refresh results</button><a class="text-link" href="leaderboards.html">Open the community leaderboards</a></div>
<p id="broadcast-copy-status" role="status" aria-live="polite"></p></div></details>`;

function edition(plate) {
  const entry=plate.id && plate.week ? `<a class="text-link" href="${escape(pictureURL(plate,plate.closed?'':'like'))}">${plate.closed?'See this entry’s final votes':'Vote on this entry'}</a>` : '';
  return `<figure class="daily-plate"><img src="${escape(plate.image)}" alt="${escape(plate.alt)}" width="1440" height="960" loading="lazy"><figcaption><small>DAY ${plate.day} OF 100 · ${escape(plate.date)}</small><h3>${escape(plate.title)}</h3><p>${escape(plate.caption)}</p>${entry}</figcaption></figure>`;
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
document.addEventListener('gallery-visibility-changed',()=>{
  void loadChronicle();
  delete roundup.dataset.loaded;
  if(roundup.open) void loadRoundup();
});

const roundup = root.querySelector('#weekly-roundup');
const scriptField = root.querySelector('#broadcast-script');
const copy = root.querySelector('#broadcast-copy');
const refresh = root.querySelector('#broadcast-refresh');
const status = root.querySelector('#broadcast-summary');
const copyStatus = root.querySelector('#broadcast-copy-status');
let roundupRevision = 0;
async function loadRoundup() {
  const revision = ++roundupRevision;
  delete roundup.dataset.loaded;
  refresh.disabled = true;
  copy.disabled = true;
  copyStatus.textContent = '';
  scriptField.value = '';
  root.querySelector('.broadcast-script').hidden = true;
  status.textContent = 'Preparing the weekly script from public results…';
  try {
    await ready;
    // The server's exhibition week anchors both completed comparison periods.
    const current = await rpc('gallery_recap');
    const [closed, previous, achievementLeaders] = await Promise.all([
      rpc('gallery_recap', {p_week:offsetWeek(current.week,-1)}),
      rpc('gallery_recap', {p_week:offsetWeek(current.week,-2)}).catch(()=>null),
      allAchievementLeaders(rpc).catch(()=>null),
    ]);
    if(revision !== roundupRevision) return;
    const script = weeklyScript({closed,current,previous,achievementLeaders,nextPremiere:site.nextPremiere});
    scriptField.value = script.text;
    root.querySelector('.broadcast-script').hidden = false;
    copy.disabled = false;
    status.textContent = `Prepared ${script.asOf}. Refresh before recording.${previous===null?' The preceding week is unavailable, so weekly changes have been omitted.':''}${achievementLeaders===null?' Achievement rankings are unavailable and have been omitted.':''}`;
    roundup.dataset.loaded = 'true';
  } catch {
    if(revision === roundupRevision) status.textContent = 'The weekly results are temporarily unavailable. Choose Refresh results to try again.';
  } finally { if(revision === roundupRevision) refresh.disabled = false; }
}
roundup.addEventListener('toggle', () => {
  if(roundup.open && !roundup.dataset.loaded && !refresh.disabled) void loadRoundup();
});
refresh.addEventListener('click',()=>void loadRoundup());
copy.addEventListener('click',async()=>{
  const text = scriptField.value;
  const revision = roundupRevision;
  if(!text || copy.disabled) return;
  copy.disabled = true;
  try {
    if(!navigator.clipboard?.writeText) throw Error('Clipboard unavailable');
    await navigator.clipboard.writeText(text);
    if(revision === roundupRevision) copyStatus.textContent = 'Weekly script copied. Ready to paste into your recording notes.';
  } catch {
    if(revision !== roundupRevision) return;
    scriptField.focus();
    scriptField.select();
    copyStatus.textContent = 'Automatic copying is unavailable. The script is selected: use Copy from your device’s menu, or press Ctrl+C (Command+C on Mac).';
  } finally { if(revision === roundupRevision) copy.disabled = !scriptField.value; }
});
