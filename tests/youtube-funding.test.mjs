import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {fundingSources,youtubeCents} from '../src/funding-model.js';

test('funding breakdown requires matching integer USD totals',()=>{
  assert.equal(youtubeCents('9.00'),900);
  assert.equal(youtubeCents('0'),0);
  for(const amount of ['91 SEK','-9','1e2','9.005','1000000.01']) assert.throws(()=>youtubeCents(amount));
  assert.equal(fundingSources({raisedMinor:0}),null);
  assert.throws(()=>fundingSources({raisedMinor:900,sources:{kofiMinor:0,adjustmentMinor:0,youtubeMinor:91,youtubeEstimated:true}}));
  assert.equal(fundingSources({raisedMinor:900,sources:{kofiMinor:0,adjustmentMinor:0,youtubeMinor:900,youtubeEstimated:true}}).youtubeMinor,900);
});

test('YouTube allocations persist, replace totals, isolate goals, reject stale writes and expose no private notes',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'draconia-youtube-'));
  let pg=new PGlite(dir);
  const owner=randomUUID(), outsider=randomUUID();
  const as=async(id,role='authenticated')=>{
    await pg.exec('reset role');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);
    await pg.exec(`set role ${role}`);
  };
  const save=(goal,{id=randomUUID(),amount=900,currency='USD',estimated=true,note='UNIT TEST ONLY: 91 SEK reported; approximate USD allocation.',version=0,day='2026-01-01'}={})=>
    pg.query('select public.fund_save_youtube_total($1,$2,$3,$4,$5,$6,$7,$8) as version',[id,goal,amount,currency,estimated,note,day,version]);
  const publicGoal=async()=>{
    await as(null,'service_role');
    const {rows}=await pg.query('select public.fund_public_goal() as goal');
    return rows[0].goal;
  };
  try{
    await pg.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;");
    for(const file of ['202612020002_support.sql','202612040006_youtube_funding.sql']) await pg.exec(await readFile(`supabase/migrations/${file}`,'utf8'));
    await pg.query('insert into auth.users(id) values($1),($2)',[owner,outsider]);
    await pg.query('insert into public.fund_admins(user_id) values($1)',[owner]);
    const goal=(await publicGoal()).id;
    await as(null,'anon');
    await assert.rejects(save(goal),/permission denied/);
    await assert.rejects(pg.query('select * from public.fund_youtube_totals'),/permission denied/);
    await as(outsider);
    await assert.rejects(save(goal),/Owner access required/);
    assert.equal((await pg.query('select * from public.fund_youtube_totals')).rows.length,0);
    await as(owner);
    await assert.rejects(save(goal,{currency:'SEK',amount:9100}),/Invalid YouTube total/);
    const request=randomUUID();
    assert.equal((await save(goal,{id:request})).rows[0].version,1);
    assert.equal((await save(goal,{id:request})).rows[0].version,1);
    await assert.rejects(save(goal,{id:request,amount:1800}),/identifier conflict/);
    let result=await publicGoal();
    assert.equal(result.raisedMinor,900);
    assert.equal(result.sources.youtubeEstimated,true);
    assert.equal(result.sources.kofiMinor,0);
    assert.doesNotMatch(JSON.stringify(result),/91 SEK|UNIT TEST|source_note|sourceNote|actor|email|memberDetails/);
    await as(owner);
    await assert.rejects(save(goal,{amount:1200}),/changed/);
    const correction=randomUUID();
    await save(goal,{id:correction,amount:1100,version:1,estimated:false});
    // Lost-response retry does not add money again.
    await save(goal,{id:correction,amount:1100,version:1,estimated:false});
    result=await publicGoal();
    assert.equal(result.raisedMinor,1100);
    assert.equal(result.sources.youtubeEstimated,false);
    await pg.close(); pg=new PGlite(dir);
    assert.equal((await publicGoal()).raisedMinor,1100);
    await as(owner);
    assert.equal((await pg.query("select * from public.fund_audit where event='youtube_total_updated'")).rows.length,2);
    const testGoal=(await pg.query("select id from public.fund_goals where environment='test'")).rows[0].id;
    await save(testGoal,{amount:99900});
    assert.equal((await publicGoal()).raisedMinor,1100);
    await as(owner);
    const next=randomUUID();
    await pg.query("select public.fund_start_goal($1,'live','UNIT TEST ONLY next episode',35000)",[next]);
    assert.equal((await publicGoal()).raisedMinor,0);
    await as(owner);
    const history=await pg.query("select * from public.fund_admin_goals('live')");
    assert.equal(Number(history.rows.find(g=>g.id===goal).raised_minor),1100);
    // A downward correction (or zero) preserves the audit trail without touching the old goal.
    await save(next,{amount:500});
    await save(next,{amount:0,version:1});
    assert.equal((await publicGoal()).raisedMinor,0);
    await as(owner);
    await assert.rejects(save(next,{amount:-1,version:2}),/Invalid YouTube total/);
    await assert.rejects(save(next,{day:'2999-01-01',version:2}),/Invalid YouTube total/);
  }finally{await pg.close();await rm(dir,{recursive:true,force:true});}
});
