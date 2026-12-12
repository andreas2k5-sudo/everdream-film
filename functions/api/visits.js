import { json, cached } from '../../server/http.js';
import { databaseReady, serverRPC } from '../../server/fundraising.js';

// Cloudflare supplies the IP header. Raw connection data is not stored. The keyed
// digest changes every UTC day and is never linked to accounts or page history.
export async function visitFingerprint(request, secret, day) {
  const ip = request.headers.get('cf-connecting-ip');
  const agent = request.headers.get('user-agent') || '';
  if (!ip || !agent || /bot|crawler|spider|headless|preview|facebookexternalhit|curl|wget/i.test(agent)) return null;
  if (request.cf?.botManagement?.verifiedBot) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(JSON.stringify(['draconia-visit-v1', day, ip, agent.slice(0,512)])));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}

export function validVisitStats(value) {
  return value && Number.isSafeInteger(value.total) && value.total >= 0
    && typeof value.startedAt === 'string' && Number.isFinite(Date.parse(value.startedAt));
}

export async function onRequest(context) {
  const {request,env} = context;
  if (!['GET','POST'].includes(request.method)) return new Response('Method not allowed',{status:405,headers:{allow:'GET, POST'}});
  if (request.method === 'POST' && (request.headers.get('origin') !== new URL(request.url).origin
      || (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin'))) {
    return json({error:'Same-origin visits only'},403);
  }
  if (!databaseReady(env)) return json({error:'Visit count temporarily unavailable'},503);
  const read = async () => {
    try {
      const stats = await serverRPC(env,'site_visit_stats');
      if (!validVisitStats(stats)) throw Error();
      return json(stats,200,'public, max-age=30');
    } catch { return json({error:'Visit count temporarily unavailable'},503); }
  };
  if (request.method === 'GET') return cached(context,'site-visits-v1',read);
  try {
    const day = new Date().toISOString().slice(0,10);
    const fingerprint = await visitFingerprint(request,env.SUPABASE_SERVICE_ROLE_KEY,day);
    const stats = fingerprint
      ? await serverRPC(env,'site_record_visit',{p_day:day,p_fingerprint:fingerprint})
      : await serverRPC(env,'site_visit_stats');
    if (!validVisitStats(stats)) throw Error();
    return json(stats);
  } catch { return json({error:'Visit count temporarily unavailable'},503); }
}
