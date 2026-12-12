import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('whole-board neighbours cross page boundaries, preserve ties and protect donor choices',async()=>{
 const db=new PGlite(),ids=Array.from({length:120},()=>randomUUID());
 const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
 async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(`set role ${role}`);}
 const board=(period='all',offset=0)=>value('select public.portal_leaderboard_page($1,$2) v',[period,offset]);
 const donor=(period='all')=>value('select public.donation_leaderboard($1) v',[period]);
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
  for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612030004_supporter_rewards','202612040007_forum_images','202612040008_achievements','202612040009_leaderboards','202612040010_automatic_achievement_rankings','202612070017_rank_neighbors'])await db.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
  await db.query("insert into auth.users select id,'PRIVATE-EMAIL' from unnest($1::uuid[]) id",[ids]);
  await db.query("insert into public.forum_profiles(id,display_name) select id,'Member '||lpad((ord-1)::text,3,'0') from unnest($1::uuid[]) with ordinality t(id,ord)",[ids]);
  await db.query("insert into public.portal_profiles(id,bio) select id,'PRIVATE-BIO' from unnest($1::uuid[]) id",[ids]);
  await as(ids[50]);
  for(const period of ['all','month']){
   const first=await board(period),second=await board(period,50),last=await board(period,100);
   assert.equal(first.my_position,51);assert.equal(first.my_rank,1);assert(!first.rows.some(r=>r.self));
   assert.deepEqual(first.neighbors.map(r=>r.name),['Member 049','Member 050','Member 051']);
   assert.deepEqual(first.neighbors.map(r=>r.rank),[1,1,1]);assert.equal(first.neighbors.filter(r=>r.self).length,1);
   assert.deepEqual(second.neighbors,first.neighbors);assert.deepEqual(last.neighbors,first.neighbors);
   assert.equal(second.rows[0].self,true);assert.equal(last.has_more,false);
   assert.equal(new Set([...first.rows,...second.rows,...last.rows].map(r=>r.position)).size,120);
   assert(first.neighbors.every(r=>r.id===null));assert.doesNotMatch(JSON.stringify(first),/PRIVATE|email|bio|earned_at|visit/);
  }
  await as(ids[0]);assert.deepEqual((await board()).neighbors.map(r=>r.position),[1,2]);
  await as(ids[119]);assert.deepEqual((await board()).neighbors.map(r=>r.position),[119,120]);
  await db.exec('reset role');await db.query("insert into public.portal_visits(member_id,day) values($1,(now() at time zone 'UTC')::date),($2,date_trunc('month',now() at time zone 'UTC')::date-1)",[ids[0],ids[119]]);
  await as(ids[119]);let result=await board();assert.equal(result.my_rank,1);assert.equal(result.my_position,2);assert.deepEqual(result.neighbors.map(r=>r.rank),[1,1,2]);
  result=await board('month');assert.equal(result.my_points,0);assert.equal(result.my_position,120);assert.equal(result.neighbors.length,2);
  await as(null,'anon');assert.deepEqual((await board()).neighbors,[]);assert.equal((await board()).my_position,null);
  await assert.rejects(board('invalid'),/Choose all-time/);await assert.rejects(board('all',-1),/valid leaderboard page/);
  await db.exec('reset role');await db.query('insert into public.forum_members(id,banned) values($1,true)',[ids[50]]);
  await as(ids[50]);assert.deepEqual((await board()).neighbors,[]);assert.equal((await board()).total,119);

  // 120 real-ledger fixtures, kept entirely in this disposable database.
  await db.exec('reset role');await db.query('update public.forum_members set banned=false where id=$1',[ids[50]]);
  await db.query('update public.portal_profiles set donation_public=true where id<>$1',[ids[55]]);
  await db.query(`with inserted as (
   insert into public.fund_payments(environment,message_id,transaction_id,goal_id,paid_at,currency,original_amount,amount_minor,status)
   select 'live',id::text,id::text,(select id from public.fund_goals where environment='live' and ends_at is null),
    case when id=$2::uuid then date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'-interval '1 day' else now() end,'USD','5.00',500,'counted'
   from unnest($1::uuid[]) id returning id,transaction_id
  ) insert into public.donation_claims(id,member_id,reference,status,payment_id)
  select gen_random_uuid(),transaction_id::uuid,'PRIVATE-RECEIPT','approved',id from inserted`,[ids,ids[119]]);
  await as(ids[50]);result=await donor();assert.equal(result.total,119);assert.equal(result.my_position,51);
  assert(!result.rows.some(r=>r.self));assert.deepEqual(result.neighbors.map(r=>r.name),['Member 049','Member 050','Member 051']);
  assert.deepEqual(result.neighbors.map(r=>r.rank),[1,1,1]);assert(result.neighbors.every(r=>r.id===null));assert.doesNotMatch(JSON.stringify(result),/PRIVATE|reference|payment_id|member_id|@/);
  await as(ids[56]);assert.deepEqual((await donor()).neighbors.map(r=>r.name),['Member 054','Member 056','Member 057']);
  await as(ids[55]);result=await donor();assert.equal(result.my_rank,null);assert.equal(result.my_amount,null);assert.deepEqual(result.neighbors,[]);
  await as(ids[0]);assert.equal((await donor()).neighbors.length,2);
  await as(ids[119]);assert.equal((await donor()).neighbors.length,2);assert.deepEqual((await donor('month')).neighbors,[]);
  await as(null,'anon');assert.deepEqual((await donor()).neighbors,[]);
  await db.exec('reset role');await db.query('update public.forum_members set banned=true where id=$1',[ids[50]]);
  await as(ids[50]);assert.deepEqual((await donor()).neighbors,[]);
  // Only self remains eligible: a one-row neighbourhood, not fabricated rivals.
  await db.exec('reset role');await db.query('update public.portal_profiles set donation_public=(id=$1)',[ids[0]]);
  await as(ids[0]);result=await donor();assert.equal(result.total,1);assert.equal(result.neighbors.length,1);assert.equal(result.neighbors[0].self,true);
 }finally{await db.close();}
});
