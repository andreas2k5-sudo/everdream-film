export function fundingNumbers(goal) {
  const raised = Number(goal.raisedMinor),
    target = Number(goal.targetMinor);
  if (
    !Number.isSafeInteger(raised) ||
    raised < 0 ||
    !Number.isSafeInteger(target) ||
    target < 100 ||
    goal.currency !== "USD"
  )
    throw Error("Invalid goal");
  return {
    raised,
    target,
    percent: Math.floor((raised / target) * 100),
    bar: Math.min(100, (raised / target) * 100),
    complete: raised >= target,
  };
}
export const money = (cents) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
export function youtubeCents(value) {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value))
    throw Error('Enter a USD total with up to two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > 100000000)
    throw Error('Enter a total between $0 and $1,000,000.');
  return cents;
}
export function fundingSources(goal) {
  const s = goal.sources;
  if (!s) return null; // Compatible with the previous server during deployment.
  if (![s.kofiMinor, s.adjustmentMinor, s.youtubeMinor].every(Number.isSafeInteger) ||
      s.kofiMinor < 0 || s.youtubeMinor < 0 || typeof s.youtubeEstimated !== 'boolean' ||
      s.kofiMinor + s.adjustmentMinor + s.youtubeMinor !== Number(goal.raisedMinor))
    throw Error('Invalid funding breakdown');
  return s;
}
export function signedCents(value) {
  if (typeof value !== "string" || !/^-?\d{1,8}(\.\d{1,2})?$/.test(value))
    throw Error("Enter a USD amount with up to two decimal places.");
  const negative = value.startsWith("-"),
    [whole, part = ""] = value.replace("-", "").split(".");
  const result =
    (Number(whole) * 100 + Number(part.padEnd(2, "0"))) * (negative ? -1 : 1);
  if (!result || Math.abs(result) > 100000000)
    throw Error("Enter a non-zero amount up to $1,000,000.");
  return result;
}

export const usdLabel = cents => money(cents).replace('$','') + ' USD';
export function fundingEquation(sources) {
  const parts = [usdLabel(sources.kofiMinor)+' from Ko-fi', (sources.youtubeEstimated && sources.youtubeMinor>0?'about ':'')+usdLabel(sources.youtubeMinor)+' from YouTube memberships'];
  let text = parts.join(' + ');
  if (sources.adjustmentMinor) text += (sources.adjustmentMinor<0?' − ':' + ')+usdLabel(Math.abs(sources.adjustmentMinor))+' in adjustments';
  return text;
}
