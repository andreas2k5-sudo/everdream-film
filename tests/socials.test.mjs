import test from 'node:test';
import assert from 'node:assert/strict';
import {socialProfile,metricView,subscriberMilestone} from '../src/social-model.js';
import {readSnapshots} from '../server/social-snapshots.js';
import {collectMetrics,numberOrNull,onRequest} from '../functions/api/social.js';

test('social destinations only accept the correct platform profile, not credentials or tracking URLs',()=>{
 assert.equal(socialProfile('instagram','https://www.instagram.com/draconia/?igsh=abc'),'https://www.instagram.com/draconia');
 for(const url of ['javascript:alert(1)','https://instagram.com.evil.test/draconia','https://token@instagram.com/draconia','https://instagram.com/p/post','https://tiktok.com/@draconia'])assert.equal(socialProfile('instagram',url),null);
 assert.equal(socialProfile('tiktok','https://www.tiktok.com/@draconia'),'https://www.tiktok.com/@draconia');
 assert.equal(socialProfile('x','https://x.com/Draconia'),'https://x.com/Draconia');
});
test('unavailable, stale and invalid counts never become a valid zero or milestone',()=>{
 for(const value of [false,true,[],{},' ',null,undefined,'-1','1.5',Infinity])assert.equal(numberOrNull(value),null);
 assert.equal(numberOrNull('0'),0);
 assert.equal(metricView({status:'error',count:6110,updatedAt:new Date().toISOString()}).count,'—');
 assert.equal(metricView({status:'connected',count:6110,updatedAt:'bad'}).valid,false);
 const view=metricView({status:'snapshot',count:0,updatedAt:'2026-12-03T12:00:00Z'});
 assert.equal(view.count,'0');assert.match(view.note,/Snapshot/);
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
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});if(String(url).includes('googleapis'))return Response.json({items:[{statistics:{subscriberCount:'6110'}}]});if(String(url).includes('graph.instagram'))return Response.json({followers_count:125});return Response.json({error:{code:'access_token_invalid',message:'private_token'}});};
 try{
 const data=await collectMetrics({YOUTUBE_API_KEY:'youtube_private_token',INSTAGRAM_ACCESS_TOKEN:'instagram_private_token',INSTAGRAM_USER_ID:'123',INSTAGRAM_API_VERSION:'v27.0',TIKTOK_ACCESS_TOKEN:'tiktok_private_token'});
 assert.equal(data.metrics.youtube.count,6110);assert.equal(data.metrics.youtube.approximate,true);assert.equal(data.metrics.instagram.count,125);assert.equal(data.metrics.tiktok.status,'error');assert.equal(data.metrics.tiktok.count,null);assert(!JSON.stringify(data).includes('private_token'));
 assert.equal(calls.find(c=>c.url.includes('tiktok')).options.headers.authorization,'Bearer tiktok_private_token');
 const response=await onRequest({request:new Request('https://example.test/api/social'),env:{TIKTOK_ACCESS_TOKEN:'private_token'},waitUntil:()=>{}});assert.equal(response.headers.get('cache-control'),'public, max-age=60');
 }finally{globalThis.fetch=original;}
});
