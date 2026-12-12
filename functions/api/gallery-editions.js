import { cached, getOnly, json } from '../../server/http.js';
import { databaseReady, serverRPC } from '../../server/fundraising.js';

// Use only the manifest shipped with this deployment. Callers cannot supply entries.
export async function onRequest(context) {
  const {request, env} = context;
  const rejected = getOnly(request);
  if (rejected) return rejected;
  if (!databaseReady(env)) return json({error: 'Gallery publishing is unavailable.'}, 503);
  try {
    const manifestURL = new URL('/data/daily-plates.json', request.url);
    const response = await env.ASSETS.fetch(new Request(manifestURL));
    if (!response.ok) throw Error();
    const plates = await response.json();
    if (!Array.isArray(plates) || plates.length > 100) throw Error();
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Stockholm'}).format(new Date());
    const released = plates.filter(plate => plate.date <= today);
    const valid = released.every(p => Number.isInteger(p.day) && p.day >= 1 && p.day <= 100 &&
      /^\d{4}-\d{2}-\d{2}$/.test(p.date) &&
      p.image === `assets/chronicle/day-${String(p.day).padStart(3, '0')}.webp` &&
      [p.title,p.caption,p.alt].every(value => typeof value === 'string' && value.trim()));
    if (!valid || new Set(released.map(p => p.day)).size !== released.length) throw Error();
    const last = released.at(-1)?.day || 0;
    return await cached(context, `gallery-editions-${last}-${released.length}`, async () => {
      await serverRPC(env, 'gallery_publish_plates', {p_editions: released});
      return json({published: released.length}, 200, 'public,max-age=120');
    });
  } catch {
    return json({error: 'The daily collection could not be synchronised. Try again shortly.'}, 503);
  }
}
