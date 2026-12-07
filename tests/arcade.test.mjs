import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {challenge,games,verifyReplay,validTape} from '../src/arcade/rules.mjs';
import {safeNext,isActionDestination} from '../src/auth-flow.js';
import {onRequest} from '../functions/api/arcade.js';

test('UTC course boundaries, 30 Hz replay results and guest login handoff',()=>{
  const jan='2027-01-03T23:59:59Z',mon='2027-01-04T00:00:00Z';
  assert.equal(challenge('curfew',jan).period,'2026-12-28');
  assert.equal(challenge('broom',mon).period,'2027-01-04');
  assert.equal(challenge('runes',jan).period,'2027-01-03');
  const seed=challenge('runes',jan).seed, state=games.runes.create(seed), tape=[];
  let last=0;
  for(let tick=0;tick<1800;tick++){
    const mask=state.phase==='repeat'&&!state.previousMask?1<<state.sequence[state.cursor]:0;
    if(mask!==last){tape.push([tick,mask]);last=mask}
    games.runes.step(state,mask,tick);
  }
  assert(games.runes.result(state).metric>=10);
  assert.deepEqual(verifyReplay('runes',seed,tape,1800),games.runes.result(state));
  assert.equal(verifyReplay('runes',seed,tape,1801),null);
  assert.equal(validTape([[0,1],[0,2]],1800),false);
  assert.equal(safeNext('/games?game=broom&score=1'),'/games?game=broom');
  assert(isActionDestination('/games?game=curfew'));
});

test('server issues challenge tickets, validates time, and saves the replayed score only',async t=>{
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const api=(method,body,token)=>onRequest({env,request:new Request('https://test.invalid/api/arcade?game=broom',{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer fixture'}:{})},...(body?{body:JSON.stringify(body)}:{})})});
  const ticket=await(await api('GET')).json(), state=games.broom.create(ticket.seed);
  let ticks=0;while(!games.broom.result(state)&&ticks<5400)games.broom.step(state,0,ticks++);
  const req={ticket:ticket.ticket,ticks,tape:[],score:1};
  assert.equal((await api('POST',req)).status,401);
  assert.equal((await api('POST',req,true)).status,422);
  now+=Math.ceil(ticks*1000/30);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(url);if(url.endsWith('arcade_identity'))return Response.json('10000000-0000-0000-0000-000000000001');
    const record=JSON.parse(opts.body);assert.equal(record.p_score,games.broom.result(state).score);assert.equal(record.p_game,'broom');return Response.json({saved:true,earned:['First Flight']});
  });
  assert.equal((await(await api('POST',req,true)).json()).saved,true);assert.equal(calls.length,2);
  assert.equal((await api('POST',{...req,tape:[[0,16]]},true)).status,422);
  now+=31*60*1000;assert.equal((await api('POST',req,true)).status,410);
});

test('real migrations, ranks, ties, ghosts, award ownership and all ten arcade achievements',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
  create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
  alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
  for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
  const alice=randomUUID(),bob=randomUUID(),day='2026-12-07';
  for(const [id,name] of [[alice,'Fixture Alice'],[bob,'Fixture Bob']]){
    await db.query('insert into auth.users values($1,$2)',[id,name+'@example.test']);
    await db.query('insert into public.forum_profiles(id,display_name) values ($1,$2)',[id,name]);
  }
  const val=async(q,args)=>(await db.query(q,args)).rows[0].v;
  const finish=(member,game,score,metric,clean,ghost=null,id=randomUUID())=>val('select arcade_finish($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()) v',[id,member,game,day,score,metric,clean,game==='broom'?'[[4,2]]':null,ghost]);
  const ghost=randomUUID(), own=randomUUID();await finish(bob,'broom',25000,2,false,null,ghost);
  await finish(bob,'curfew',30700,1,false);await finish(alice,'curfew',30100,0,true);
  await finish(alice,'broom',24900,0,true,ghost,own);await finish(alice,'runes',1600,12,true);
  assert.deepEqual(await finish(alice,'broom',24900,0,true,ghost,own),{saved:true,earned:[]});
  assert.equal(await val("select count(*)::int v from portal_badges b join portal_achievements a on a.id=b.badge where a.category='arcade' and member_id=$1",[alice]),10);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[bob]);await db.exec('set role authenticated');
  assert.equal(await val('select arcade_identity() v'),bob);
  const board=await val('select arcade_board($1,$2,0) v',['broom',day]);assert.equal(board.mine.rank,2);assert.equal(board.ahead.score,24900);assert.equal(board.rows[0].ghost,own);
  assert.deepEqual((await val('select arcade_ghost($1) v',[ghost])).tape,[[4,2]]);
  await assert.rejects(finish(alice,'broom',1,0,true),/permission denied/);
  await db.exec('reset role');await finish(bob,'broom',24900,0,true);const tied=await val('select arcade_board($1,$2,0) v',['broom',day]);assert(tied.rows.every(r=>r.rank===1));assert.equal(tied.total,2);
  await db.exec('set role anon');assert.deepEqual((await val('select arcade_board($1,$2,0) v',['runes','2026-12-08'])).rows,[]);await assert.rejects(db.query('select * from arcade_runs'),/permission denied/);
});
