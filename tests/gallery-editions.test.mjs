import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {onRequest} from '../functions/api/gallery-editions.js';
import questions from '../server/daily-questions.js';

test('daily bank ships 500 distinct four-choice questions with valid answers', () => {
  assert.equal(questions.length, 500);
  assert.equal(new Set(questions.map(x=>x.q.trim().toLowerCase())).size,500);
  for (const q of questions) {
    assert.equal(q.options.length,4);
    assert.equal(new Set(q.options.map(x=>x.trim().toLowerCase())).size,4);
    assert.ok(Number.isInteger(q.answer) && q.answer>=0 && q.answer<=3);
  }
});

test('daily editions come solely from this deployment and publish only released pictures', async t => {
  const editions=JSON.parse(await readFile('data/daily-plates.json','utf8'));
  const published=[];
  const asset={...editions[0],date:'2000-01-01'};
  const future={...asset,day:2,image:'assets/chronicle/day-002.webp',date:'2099-12-01'};
  const env={SUPABASE_URL:'https://abc.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'secret',
    ASSETS:{fetch:async r=>{
      assert.equal(new URL(r.url).pathname,'/data/daily-plates.json');
      return Response.json([asset,future]);
    }}};
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.match(url,/\/rpc\/gallery_publish_plates$/);
    published.push(...JSON.parse(request.body).p_editions);
    return Response.json(1);
  });
  const result=await onRequest({request:new Request('https://example.test/api/gallery-editions?title=override'),env});
  assert.equal(result.status,200);
  assert.equal((await result.json()).published,1);
  assert.deepEqual(published,[asset]);
});
