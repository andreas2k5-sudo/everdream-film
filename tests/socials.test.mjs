import test from 'node:test';
import assert from 'node:assert/strict';
import {socialProfile,metricView,subscriberMilestone} from '../src/social-model.js';
import {collectMetrics,numberOrNull,onRequest} from '../functions/api/social.js';

test('only YouTube profile destinations are accepted, including when old settings contain removed channels',()=>{
 assert.equal(socialProfile('youtube','https://www.youtube.com/@BeyondHogwartsAI1/?tracking=abc'),'https://www.youtube.com/@BeyondHogwartsAI1');
 for(const [id,url] of [['instagram','https://www.instagram.com/draconiafilms'],['tiktok','https://www.tiktok.com/@beyondhogwarts89'],['x','https://x.com/anondody']])assert.equal(socialProfile(id,url),null);
 for(const url of ['javascript:alert(1)','https://youtube.com.evil.test/@draconia','https://token@youtube.com/@draconia','https://youtube.com/watch?v=abc'])assert.equal(socialProfile('youtube',url),null);
});
test('unavailable, manual and invalid counts never become a valid zero or milestone',()=>{
 for(const value of [false,true,[],{},' ',null,undefined,'-1','1.5',Infinity])assert.equal(numberOrNull(value),null);
 assert.equal(numberOrNull('0'),0);
 assert.equal(metricView({status:'error',count:6110,updatedAt:new Date().toISOString()}).count,'—');
 assert.equal(metricView({status:'connected',count:6110,updatedAt:'bad'}).valid,false);
 assert.equal(metricView({status:'snapshot',count:120,updatedAt:new Date().toISOString()}).valid,false);
 const view=metricView({status:'connected',count:0,updatedAt:'2026-12-03T12:00:00Z'});
 assert.equal(view.count,'0');assert.match(view.note,/Updated 3 Dec 2026/);
 assert.deepEqual(subscriberMilestone(6110),{target:10000,remaining:3890,percent:61.1});
 assert.equal(subscriberMilestone(10000).target,25000);assert.equal(subscriberMilestone(null),null);
});
test('removed providers and stale snapshots never trigger requests or reappear in public statistics',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;throw Error('Removed providers must never be called');};
 try{
 const data=await collectMetrics({X_PAID_API_ENABLED:'true',X_BEARER_TOKEN:'private-test-token',X_USERNAME:'anondody',TIKTOK_ACCESS_TOKEN:'private-test-token',INSTAGRAM_ACCESS_TOKEN:'private-test-token',SOCIAL_SNAPSHOTS_JSON:JSON.stringify({tiktok:{count:120,checkedAt:new Date().toISOString(),profileUrl:'https://www.tiktok.com/@beyondhogwarts89'},x:{count:42,checkedAt:new Date().toISOString(),profileUrl:'https://x.com/anondody'}})});
 assert.equal(calls,0);assert.deepEqual(Object.keys(data.metrics),['youtube']);assert.deepEqual(Object.keys(data.profiles),['youtube']);assert.equal(data.metrics.youtube.count,null);assert(!JSON.stringify(data).includes('private-test-token'));
 }finally{globalThis.fetch=original;}
});
test('YouTube still reports real rounded counts; failures and hidden counts never expose tokens or invented totals',async()=>{
 const original=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url)=>{calls.push(String(url));return Response.json({items:[{statistics:{subscriberCount:'6110'}}]});};
 try{
 const data=await collectMetrics({YOUTUBE_API_KEY:'youtube_private_token'});
 assert.equal(calls.length,1);assert.match(calls[0],/^https:\/\/www.googleapis.com\/youtube\/v3\/channels\?/);
 assert.equal(data.metrics.youtube.count,6110);assert.equal(data.metrics.youtube.approximate,true);assert(!JSON.stringify(data).includes('private_token'));
 globalThis.fetch=async()=>Response.json({items:[{statistics:{subscriberCount:'6110',hiddenSubscriberCount:true}}]});
 assert.equal((await collectMetrics({YOUTUBE_API_KEY:'private_token'})).metrics.youtube.count,null);
 globalThis.fetch=async()=>{throw Error('private_token upstream failure');};
 const response=await onRequest({request:new Request('https://example.test/api/social?v=7'),env:{YOUTUBE_API_KEY:'private_token'},waitUntil:()=>{}});
 assert.equal(response.headers.get('cache-control'),'public, max-age=60');
 const failed=await response.json();assert.equal(failed.metrics.youtube.status,'error');assert.equal(failed.metrics.youtube.count,null);assert(!JSON.stringify(failed).includes('private_token'));
 assert.equal((await onRequest({request:new Request('https://example.test/api/social',{method:'POST'}),env:{}})).status,405);
 }finally{globalThis.fetch=original;}
});
