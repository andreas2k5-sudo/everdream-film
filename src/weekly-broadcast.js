const DAY = 86400000;
const count = value => Number.isSafeInteger(value) && value >= 0;
const words = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const number = value => new Intl.NumberFormat('en-US').format(value);
const dateFormat = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const timeFormat = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:'UTC'});

export function validWeek(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value && date.getUTCDay() === 1;
}
export function offsetWeek(week, offset) {
  if (!validWeek(week) || !Number.isInteger(offset)) throw Error('Invalid exhibition week.');
  return new Date(Date.parse(week+'T00:00:00Z') + offset*7*DAY).toISOString().slice(0,10);
}
export function weekRange(week) {
  if (!validWeek(week)) throw Error('Invalid exhibition week.');
  const start = new Date(week+'T00:00:00Z');
  return `${dateFormat.format(start)} to ${dateFormat.format(new Date(start.getTime()+6*DAY))} (UTC)`;
}
function recap(value, week, closed) {
  if (!value || value.week !== week || !validWeek(week) || value.closed !== closed ||
      !count(value.entries) || !count(value.likes) || !Array.isArray(value.leaders) ||
      value.leaders.some(row => !words(row.name) || !count(row.likes) || row.likes === 0) ||
      value.leaders.some(row => row.likes !== value.leaders[0].likes) ||
      value.leaders.length > value.entries || (!value.leaders.length && value.likes>0) ||
      value.leaders.reduce((sum,row)=>sum+row.likes,0)>value.likes) throw Error('Exhibition results are incomplete.');
  return value;
}
const quantity = (n, singular, plural=singular+'s') => `${number(n)} ${n===1?singular:plural}`;
function credit(row) {
  const title = words(row.title);
  return title ? `“${title}” by ${words(row.name)}` : `${Number.isInteger(row.official_day)?'Day '+row.official_day:'An untitled picture'} by ${words(row.name)}`;
}
function credits(rows) {
  return spokenList(rows.map(credit));
}
const spokenList = items => items.length<3 ? items.join(' and ') : items.slice(0,-1).join(', ')+', and '+items.at(-1);
function change(label, before, after) {
  const delta = after-before;
  if (!delta) return `${label} stayed at ${number(after)}.`;
  const direction = delta>0?'rose':'fell';
  const percent = before>0 ? ` (${new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(Math.abs(delta)/before*100)}%)` : '';
  return `${label} ${direction} from ${number(before)} to ${number(after)}${before>0?`, ${delta>0?'up':'down'} by ${number(Math.abs(delta))}${percent}`:''}.`;
}

export function upcomingPremiere(value, now) {
  if (!value || !words(value.title) || typeof value.startsAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value.startsAt)) return null;
  const localDate = new Date(value.startsAt.slice(0,10)+'T00:00:00Z');
  const date = new Date(value.startsAt);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= now.getTime() ||
      !Number.isFinite(localDate.getTime()) || localDate.toISOString().slice(0,10) !== value.startsAt.slice(0,10)) return null;
  try {
    const url = new URL(value.url);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return {title:words(value.title), date, url:url.href};
  } catch { return null; }
}

export function weeklyScript({current, closed, previous, achievementLeaders=null, nextPremiere=null, now=new Date()}) {
  if (!validWeek(current?.week) || !Number.isFinite(now.getTime())) throw Error('Weekly results are incomplete.');
  recap(current,current.week,false);
  recap(closed,offsetWeek(current.week,-1),true);
  if (previous !== null) recap(previous,offsetWeek(current.week,-2),true);
  const asOf = `${dateFormat.format(now)}, ${timeFormat.format(now)} UTC`;
  const paragraphs = [
    'THIS WEEK IN DRACONIA',
    `Hello everyone, and welcome back to Draconia! Here is our community roundup, prepared on ${asOf}.`,
    `Our last completed exhibition ran from ${weekRange(closed.week)}. It finished with ${quantity(closed.entries,'picture')} and ${quantity(closed.likes,'like')}.`,
    closed.leaders.length
      ? `${closed.leaders.length>1?'Sharing first place are':'Our first-place picture is'} ${credits(closed.leaders)}. ${closed.leaders.length>1?'Each winning picture received':'The winning picture received'} ${quantity(closed.leaders[0].likes,'like')}. Congratulations!`
      : closed.entries ? 'No picture received a like, so there was no first-place winner in that exhibition.' : 'There were no entries, so no winner was awarded in that exhibition.',
  ];
  if (previous) {
    paragraphs.push(`Compared with the previous completed week, ${weekRange(previous.week)}, here is what changed. ${change('Entries',previous.entries,closed.entries)} ${change('Likes',previous.likes,closed.likes)}`);
    if (previous.leaders.length) paragraphs.push(`That earlier exhibition's first-place ${previous.leaders.length>1?'pictures were':'picture was'} ${credits(previous.leaders)}, with ${quantity(previous.leaders[0].likes,'like')} per winning picture.${closed.leaders.length?' '+change('The first-place score',previous.leaders[0].likes,closed.leaders[0].likes):''}`);
    else paragraphs.push('That earlier exhibition had no first-place winner.');
  }
  paragraphs.push(`Now to the current exhibition, running from ${weekRange(current.week)}. So far, we have ${quantity(current.entries,'picture')} and ${quantity(current.likes,'like')}.`);
  paragraphs.push(current.leaders.length
    ? `Currently ${current.leaders.length>1?'sharing the lead are':'leading is'} ${credits(current.leaders)}, with ${quantity(current.leaders[0].likes,'like')} per picture. Voting is still open.`
    : 'There is no picture with a like yet, so no current leader has been named. Voting is still open.');
  if (Array.isArray(achievementLeaders) && achievementLeaders.length && achievementLeaders.every(row=>words(row.name)&&count(row.points)&&row.points>0&&row.points===achievementLeaders[0].points)) {
    paragraphs.push(`On the all-time achievement board, ${spokenList(achievementLeaders.map(row=>words(row.name)))} ${achievementLeaders.length>1?'share':'holds'} the current lead with ${quantity(achievementLeaders[0].points,'point')}${achievementLeaders.length>1?' each':''}.`);
  }
  const premiere = upcomingPremiere(nextPremiere,now);
  if (premiere) paragraphs.push(`Our next scheduled premiere is “${premiere.title}” on ${dateFormat.format(premiere.date)} at ${timeFormat.format(premiere.date)} UTC. You can find it here: ${premiere.url}`);
  paragraphs.push('Thank you to everyone who shared a picture, voted, or joined the conversation. Explore the gallery, support your favourite entries, and we will see you in the next chapter of Draconia!');
  return {text:paragraphs.join('\n\n'), asOf};
}

// Fetch every tied first-place row; the public ranking API is paginated.
export async function allAchievementLeaders(rpc) {
  const leaders = [];
  for (let offset=0;;) {
    const page = await rpc('portal_leaderboard_page',{p_period:'all',p_offset:offset});
    if (!Array.isArray(page?.rows)) throw Error('Achievement rankings are unavailable.');
    if(offset===0 && page.rows[0]?.points===0) return [];
    leaders.push(...page.rows.filter(row=>row.rank===1));
    if (!page.has_more || page.rows.some(row=>row.rank>1)) return leaders;
    if (!page.rows.length) throw Error('Achievement rankings are incomplete.');
    offset += page.rows.length;
  }
}
