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
  assert.equal(challenge('hex',mon).period,'2027-01-04');
  assert.equal(challenge('runes',jan).period,'2027-01-03');
  const seed=challenge('hex',jan).seed,state=games.hex.create(seed);
  let ticks=0;
  while(!games.hex.result(state))games.hex.step(state,ticks===0?1:0,ticks++);
  assert(games.hex.result(state).score>0);
  assert.deepEqual(verifyReplay('hex',seed,[[0,1],[1,0]],ticks),games.hex.result(state));
  assert.equal(verifyReplay('hex',seed,[[0,1],[1,0]],ticks-1),null);
  assert.equal(verifyReplay('runes',seed,[],12),null);
  assert.equal(validTape([[0,1],[0,2]],1800),false);
  assert.equal(safeNext('/games?game=broom&score=1'),'/games?game=hex');
  assert(isActionDestination('/games?game=curfew'));
});

test('server issues challenge tickets, validates time, and saves the replayed score only',async t=>{
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const api=(method,body,token)=>onRequest({env,request:new Request('https://test.invalid/api/arcade?game=hex',{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer fixture'}:{})},...(body?{body:JSON.stringify(body)}:{})})});
  const ticket=await(await api('GET')).json(), state=games.hex.create(ticket.seed);
  let ticks=0;while(!games.hex.result(state)&&ticks<5400)games.hex.step(state,ticks===0?1:0,ticks++);
  const req={ticket:ticket.ticket,ticks,tape:[[0,1],[1,0]],score:1};
  assert.equal((await api('POST',req)).status,401);
  assert.equal((await api('POST',req,true)).status,422);
  now+=Math.ceil(ticks*1000/30);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(url);if(url.endsWith('arcade_identity'))return Response.json('10000000-0000-0000-0000-000000000001');
    const record=JSON.parse(opts.body);assert.equal(record.p_score,games.hex.result(state).score);assert.equal(record.p_game,'hex');return Response.json({saved:true,earned:['First Fracture']});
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
  for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&f<'202612070022').sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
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
  await db.exec('reset role');
  await db.exec(await readFile('supabase/migrations/202612070022_arcade_trials.sql','utf8'));
  const open=()=>val('select rune_open() v');
  const input=(token,level,i,key,ms,stop=false)=>val('select rune_input($1,$2,$3,$4,$5,$6) v',[token,level,i,key,ms,stop]);
  const claim=(token,user)=>val('select rune_claim($1,$2) v',[token,user]);
  async function ladder(user,limit,interval){
    let r=await open();const token=r.token;
    for(let n=1;n<=limit;n++){
      const {sequence,readyAt}=r;assert.equal(sequence.length,n);
      assert.equal((await input(token,n,0,sequence[0],readyAt-1)).error,'early');
      for(const i of Array.from({length:n},(_,i)=>i).reverse())
        r=await input(token,n,i,sequence[i],readyAt+250+i*interval);
      assert.equal(r.cleared,n);assert.equal(r.totalMs,n*(n-1)*interval/2);
      if(n<10){assert.deepEqual(r.sequence.slice(0,-1),sequence);assert.equal(r.level,n+1)}
    }
    if(limit<10)r=await input(token,r.level,0,(r.sequence[0]+1)%4,r.readyAt+100);
    assert.equal(r.reason,limit===10?'complete':'wrong');
    const saved=await claim(token,user);assert.equal(saved.saved,true);
    assert.deepEqual((await claim(token,user)).earned,[]);return {...r,token,saved};
  }
  const short=await ladder(alice,3,200),long=await ladder(bob,4,300);
  const rankings=async game=>(await val('select arcade_board($1,$2,0) v',[game,short.period])).rows;
  assert.equal((await rankings('rune-ladder'))[0].name,'Fixture Bob');
  await ladder(alice,4,200);assert.equal((await rankings('rune-ladder'))[0].name,'Fixture Alice');
  await ladder(bob,4,200);assert((await rankings('rune-ladder')).every(x=>x.rank===1));
  assert.equal((await claim(long.token,alice)).error,'claimed');
  const winner=await ladder(alice,10,110);
  assert.equal((await rankings('rune-ladder'))[0].level,10);
  assert.equal((await rankings('rune-ladder'))[0].score,4950);
  const zero=await open();let stage=await input(zero.token,1,0,zero.sequence[0],zero.readyAt);
  assert.equal(stage.totalMs,0);stage=await input(zero.token,2,0,stage.sequence[0],stage.readyAt+8001);
  assert.equal(stage.reason,'timeout');assert.equal((await claim(zero.token,bob)).level,1);
  const rushed=await open();stage=await input(rushed.token,1,0,rushed.sequence[0],rushed.readyAt);
  const first=await input(rushed.token,2,0,stage.sequence[0],stage.readyAt+1);
  assert.equal((await input(rushed.token,2,0,stage.sequence[0],stage.readyAt+2)).level,first.level);
  assert.equal((await input(rushed.token,2,1,stage.sequence[1],stage.readyAt+3)).reason,'timing');
  assert.equal((await claim(rushed.token,bob)).error,'unranked');
  const hex=await finish(alice,'hex',3200,3,true);assert(hex.earned.includes('Flawless Reflection'));
  await finish(bob,'hex',1200,1,false);
  assert.equal((await val('select arcade_board($1,$2,0) v',['hex',day])).rows[0].score,3200);
  assert.equal(await val("select count(*)::int v from portal_badges b join portal_achievements a on a.id=b.badge where a.category='legacy' and member_id=$1",[alice]),3);
  assert.equal(winner.saved.saved,true);
  await db.exec('set role authenticated');
  await assert.rejects(claim(winner.token,bob),/permission denied/);
  await assert.rejects(open(),/permission denied/);
  await db.exec('reset role');
  const extra=randomUUID(),period='2027-01-04';
  await db.query('insert into auth.users values($1,$2)',[extra,'third@example.test']);
  await db.query('insert into forum_profiles(id,display_name) values($1,$2)',[extra,'Fixture Third']);
  for(const [game,top,second,worse] of [
    ['curfew',[25000,0],[27000,1],[31000,1]],
    ['hex',[3200,2],[2400,1],[800,0]],
    ['rune-ladder',[2500,5],[2510,5],[350,4]]
  ]){
    const submit=(user,[score,metric])=>val('select arcade_finish($1,$2,$3,$4,$5,$6,false,null,null,clock_timestamp()) v',
      [randomUUID(),user,game,period,score,metric]);
    const readBoard=(offset=0)=>val('select arcade_board($1,$2,$3) v',[game,period,offset]);
    await submit(alice,second);await submit(bob,top);await submit(extra,top);await submit(alice,worse);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[alice]);
    const board=await readBoard();
    assert.equal(board.total,3,game);assert.deepEqual(board.rows.map(r=>r.rank),[1,1,3],game);
    assert.deepEqual([board.mine.rank,board.mine.score,board.mine.level],[3,...second],game);
    assert.equal(board.ahead.score,top[0],game);assert.equal((await readBoard(20)).mine.rank,3,game);
    assert.equal((await val('select arcade_board($1,$2,0) v',[game,'2027-01-11'])).mine,null,game);
    await submit(alice,top);const updated=await readBoard();
    assert.deepEqual(updated.rows.map(r=>r.rank),[1,1,1],game);assert.equal(updated.mine.rank,1,game);
  }
});
