import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {onRequest,visitFingerprint} from '../functions/api/visits.js';

const origin='https://draconia.example';
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-test-key'};
const request=(method='POST',headers={})=>new Request(origin+'/api/visits',{method,headers:{origin,'sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.1','user-agent':'Mozilla/5.0 browser test',...headers}});

test('daily digests stay stable across reloads, rotate daily, and exclude known bots and missing connection data',async()=>{
  const first=await visitFingerprint(request(),env.SUPABASE_SERVICE_ROLE_KEY,'2026-12-05');
  assert.match(first,/^[a-f0-9]{64}$/);
  assert.equal(first,await visitFingerprint(request(),env.SUPABASE_SERVICE_ROLE_KEY,'2026-12-05'));
  assert.notEqual(first,await visitFingerprint(request(),env.SUPABASE_SERVICE_ROLE_KEY,'2026-12-06'));
  assert.notEqual(first,await visitFingerprint(request('POST',{'cf-connecting-ip':'192.0.2.2'}),env.SUPABASE_SERVICE_ROLE_KEY,'2026-12-05'));
  assert.notEqual(first,await visitFingerprint(request('POST',{'user-agent':'Another browser'}),env.SUPABASE_SERVICE_ROLE_KEY,'2026-12-05'));
  assert.notEqual(first,await visitFingerprint(request(),'another-server-key','2026-12-05'));
  assert.equal(await visitFingerprint(request('POST',{'user-agent':'Googlebot'}),'key','2026-12-05'),null);
  assert.equal(await visitFingerprint(request('POST',{'cf-connecting-ip':''}),'key','2026-12-05'),null);
});

test('counter persists, deduplicates concurrent requests, cleans daily digests and prevents direct public writes',async()=>{
  const db=new PGlite();
  const original=globalThis.fetch;
  const calls=[];
  try{
    await db.exec('create role anon;create role authenticated;create role service_role;');
    await db.exec(await readFile('supabase/migrations/202612050011_site_visits.sql','utf8'));
    const stats=async()=>(await db.query('select public.site_visit_stats() v')).rows[0].v;
    const before=await stats();assert.equal(before.total,0);
    for(const role of ['anon','authenticated']){
      await db.exec(`set role ${role}`);
      await assert.rejects(stats(),/permission denied/);
      await assert.rejects(db.query('select * from public.site_visit_daily'),/permission denied/);
      await assert.rejects(db.query("select public.site_record_visit(current_date,repeat('a',64))"),/permission denied/);
      await db.exec('reset role');
    }
    globalThis.fetch=async(url,options)=>{
      assert.equal(options.headers.apikey,env.SUPABASE_SERVICE_ROLE_KEY);
      const method=String(url).split('/').at(-1),args=JSON.parse(options.body);calls.push({method,args});
      await db.exec('set role service_role');
      const result=method==='site_record_visit'
        ? (await db.query('select public.site_record_visit($1,$2) v',[args.p_day,args.p_fingerprint])).rows[0].v
        : await stats();
      await db.exec('reset role');
      return Response.json(result);
    };
    const invoke=req=>onRequest({request:req,env,waitUntil:()=>{}});
    const read=await invoke(request('GET'));assert.equal((await read.json()).total,0);
    const first=await invoke(request());assert.equal((await first.json()).total,1);assert.equal(first.headers.get('cache-control'),'no-store');assert.equal(first.headers.get('set-cookie'),null);
    const repetitions=await Promise.all(Array.from({length:6},()=>invoke(request())));
    for(const result of repetitions)assert.equal((await result.json()).total,1);
    assert.equal((await (await invoke(request('POST',{'cf-connecting-ip':'192.0.2.2'}))).json()).total,2);
    assert.equal((await (await invoke(request('POST',{'user-agent':'Googlebot'}))).json()).total,2);
    const count=calls.length;
    assert.equal((await invoke(request('POST',{origin:'https://elsewhere.test'}))).status,403);
    assert.equal((await invoke(request('POST',{'sec-fetch-site':'cross-site'}))).status,403);
    assert.equal((await invoke(request('DELETE'))).status,405);assert.equal(calls.length,count);
    assert.doesNotMatch(JSON.stringify(calls),/192\.0\.2|Mozilla|browser test|server-test-key/);
    await db.exec("update public.site_visit_daily set day=day-1");
    assert.equal((await (await invoke(request())).json()).total,3);
    assert.equal((await db.query('select count(*)::int n from public.site_visit_daily')).rows[0].n,1);
    assert.deepEqual(Object.keys(await stats()).sort(),['startedAt','total']);
    assert.equal((await stats()).startedAt,before.startedAt);
    await assert.rejects(db.query("select public.site_record_visit(current_date-1,repeat('a',64))"),/Invalid visit/);
    await assert.rejects(db.query("select public.site_record_visit(current_date,'raw ip')"),/Invalid visit/);
    globalThis.fetch=async()=>new Response('private failure details',{status:500});
    const failed=await invoke(request());assert.equal(failed.status,503);assert.deepEqual(await failed.json(),{error:'Visit count temporarily unavailable'});
  }finally{globalThis.fetch=original;await db.close();}
});
