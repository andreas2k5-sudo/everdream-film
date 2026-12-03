import { getOnly } from '../../server/http.js';
import { site } from '../../server/site-data.js';
import { socialProfile } from '../../src/social-model.js';

// A separate, sandboxed document keeps the official embed script outside the
// member page and avoids inheriting that page's deliberately strict script CSP.
export async function onRequest({request}) {
 const wrong=getOnly(request);if(wrong)return wrong;
 const url=socialProfile('tiktok',site.socials.tiktok);
 if(!url)return new Response('Profile unavailable',{status:404});
 const username=new URL(url).pathname.slice(2);
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Official TikTok profile</title><style>body{margin:0;background:#fff}blockquote{margin:0 auto!important}.tiktok-embed iframe{width:100%!important;max-width:100%;height:620px!important;min-height:620px;border:0}</style></head><body><blockquote class="tiktok-embed" cite="${url}" data-unique-id="${username}" data-embed-type="creator" style="max-width:720px;min-width:288px" data-embed-from="oembed"><section><a target="_blank" rel="noopener noreferrer" href="${url}">@${username}</a></section></blockquote><script async src="https://www.tiktok.com/embed.js"></script></body></html>`;
 return new Response(html,{headers:{
  'content-type':'text/html; charset=utf-8',
  'cache-control':'public, max-age=300',
  'x-content-type-options':'nosniff',
  'referrer-policy':'strict-origin-when-cross-origin',
  'permissions-policy':'camera=(), microphone=(), geolocation=()',
  'content-security-policy':"default-src 'none'; script-src https://www.tiktok.com/embed.js https://sf16-website-login.neutral.ttwstatic.com/obj/tiktok_web_login_static/tiktok/falcon/embed/; style-src 'unsafe-inline'; frame-src https://www.tiktok.com; connect-src https://www.tiktok.com; img-src data: https://www.tiktok.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
 }});
}
