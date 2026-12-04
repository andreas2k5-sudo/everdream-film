import test from 'node:test';
import assert from 'node:assert/strict';
import {socialProfile,metricView,subscriberMilestone} from '../src/social-model.js';
import {readSnapshots} from '../server/social-snapshots.js';
import {collectMetrics,numberOrNull,onRequest} from '../functions/api/social.js';
import {onRequest as tiktokProfile} from '../functions/api/tiktok-profile.js';
import {readFile} from 'node:fs/promises';

test('official TikTok embed runs in a separately sandboxed document, outside the member page CSP',async()=>{
 const response=await tiktokProfile({request:new Request('https://example.test/api/tiktok-profile?profile=evil'),env:{SUPABASE_SERVICE_ROLE_KEY:'never-public'}});
 assert.equal(response.status,200);
 const html=await response.text(),csp=response.headers.get('content-security-policy');
 assert.match(html,/data-unique-id="beyondhogwarts89"/);
 assert.match(html,/https:\/\/www.tiktok.com\/embed.js/);
 assert(!html.includes('never-public'));assert(!html.includes('evil'));
 assert.match(csp,/sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox/);
 assert(!csp.includes('allow-same-origin'));assert.match(csp,/frame-ancestors 'self'/);
 const parent=await readFile(new URL('../_headers',import.meta.url),'utf8');
 assert.match(parent,/script-src 'self';/);assert.match(parent,/frame-src 'self' https:\/\/www.youtube-nocookie.com;/);
 const client=await readFile(new URL('../src/socials.js',import.meta.url),'utf8');
 assert.match(client,/frame.src='\/api\/tiktok-profile\?v=2'/);assert(!client.includes('srcdoc'));
 assert.equal((await tiktokProfile({request:new Request('https://example.test/api/tiktok-profile',{method:'POST'})})).status,405);
});

test('social destinations only accept the correct platform profile, not credentials or tracking URLs',()=>{
 assert.equal(socialProfile('tiktok','https://www.tiktok.com/@draconia/?tracking=abc'),'https://www.tiktok.com/@draconia');
 assert.equal(socialProfile('instagram','https://www.instagram.com/draconiafilms'),null);
 for(const url of ['javascript:alert(1)','https://tiktok.com.evil.test/@draconia','https://token@tiktok.com/@draconia','https://tiktok.com/@draconia/video/123','https://youtube.com/@draconia'])assert.equal(socialProfile('tiktok',url),null);
 assert.equal(socialProfile('tiktok','https://www.tiktok.com/@draconia'),'https://www.tiktok.com/@draconia');
 assert.equal(socialProfile('x','https://x.com/Draconia'),'https://x.com/Draconia');
});
test('unavailable, stale and invalid counts never become a valid zero or milestone',()=>{
 for(const value of [false,true,[],{},' ',null,undefined,'-1','1.5',Infinity])assert.equal(numberOrNull(value),null);
 assert.equal(numberOrNull('0'),0);
 assert.equal(metricView({status:'error',count:6110,updatedAt:new Date().toISOString()}).count,'—');
 assert.equal(metricView({status:'connected',count:6110,updatedAt:'bad'}).valid,false);
 const view=metricView({status:'snapshot',count:0,updatedAt:'2026-12-03T12:00:00Z'});
 assert.equal(view.count,'0');assert.match(view.note,/Checked 3 Dec 2026 · not automatic/);
 assert.deepEqual(subscriberMilestone(6110),{target:10000,remaining:3890,percent:61.1});
 assert.equal(subscriberMilestone(10000).target,25000);assert.equal(subscriberMilestone(null),null);
});
test('manual snapshots need a recent date and matching profile and cannot override YouTube',()=>{
 const now=Date.parse('2026-12-03T12:00:00Z'),base={count:42,checkedAt:'2026-12-02T12:00:00Z',profileUrl:'https://x.com/Draconia'};
 assert.equal(readSnapshots(JSON.stringify({x:base}),now).x.metric.status,'snapshot');
 for(const change of [{checkedAt:'2026-10-01'},{checkedAt:'2026-12-04'},{checkedAt:'bad'},{count:-1},{count:'42'},{profileUrl:'https://evil.test'}])assert.deepEqual(readSnapshots(JSON.stringify({x:{...base,...change}}),now),{});
 assert.deepEqual(readSnapshots('not JSON',now),{});
 assert.deepEqual(readSnapshots(JSON.stringify({youtube:base}),now),{});
});
test('free-only configuration never calls paid X API; dated snapshots are public statistics only',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No paid requests permitted');};
 try{
 const data=await collectMetrics({X_BEARER_TOKEN:'private-test-token',X_USERNAME:'Draconia',SOCIAL_SNAPSHOTS_JSON:JSON.stringify({x:{count:42,checkedAt:new Date(Date.now()-1000).toISOString(),profileUrl:'https://x.com/Draconia',private:'do-not-publish'}})});
 assert.equal(data.metrics.x.count,42);assert.equal(data.metrics.x.status,'snapshot');assert.equal(data.profiles.x,'https://x.com/Draconia');assert(!JSON.stringify(data).includes('private'));
 }finally{globalThis.fetch=original;}
});
test('provider failures are isolated and never expose access tokens',async()=>{
 const original=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});if(String(url).includes('googleapis'))return Response.json({items:[{statistics:{subscriberCount:'6110'}}]});return Response.json({error:{code:'access_token_invalid',message:'private_token'}});};
 try{
 const data=await collectMetrics({YOUTUBE_API_KEY:'youtube_private_token',INSTAGRAM_ACCESS_TOKEN:'instagram_private_token',INSTAGRAM_USER_ID:'123',INSTAGRAM_API_VERSION:'v27.0',TIKTOK_ACCESS_TOKEN:'tiktok_private_token'});
 assert.equal(data.metrics.youtube.count,6110);assert.equal(data.metrics.youtube.approximate,true);assert.equal(data.metrics.instagram,undefined);assert.equal(data.profiles.instagram,undefined);assert(!calls.some(c=>c.url.includes('instagram')));assert.equal(data.metrics.tiktok.status,'error');assert.equal(data.metrics.tiktok.count,null);assert(!JSON.stringify(data).includes('private_token'));
 assert.equal(calls.find(c=>c.url.includes('tiktok')).options.headers.authorization,'Bearer tiktok_private_token');
 const response=await onRequest({request:new Request('https://example.test/api/social'),env:{TIKTOK_ACCESS_TOKEN:'private_token'},waitUntil:()=>{}});assert.equal(response.headers.get('cache-control'),'public, max-age=60');
 }finally{globalThis.fetch=original;}
});
