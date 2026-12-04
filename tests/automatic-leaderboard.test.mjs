import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('automatic rankings include existing and new profiles, paginate all members, keep private details hidden and leave donor consent unchanged',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
  for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612030004_supporter_rewards','202612040007_forum_images','202612040008_achievements','202612040009_leaderboards'])await db.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
  const alice=randomUUID(),bob=randomUUID(),charlie=randomUUID();
  const val=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
  async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(`set role ${role}`);}
  const board=(period='all',offset=0)=>val('select public.portal_leaderboard_page($1,$2) v',[period,offset]);
  await db.query('insert into auth.users values($1,$2),($3,$4),($5,$6)',[alice,'alice-private@example.test',bob,'bob-private@example.test',charlie,'charlie-private@example.test']);
  for(const [id,name] of [[alice,'Alice'],[bob,'Bob']]){await as(id);await db.query("select public.portal_save_profile($1,'Private biography','moon',false,null)",[name]);}
  await as(alice);await db.query('select public.portal_check_in()');assert.equal((await val('select public.portal_leaderboard() v')).total,0);
  const donationsBefore=await val('select public.donation_leaderboard() v');
  await db.exec('reset role');await db.exec(await readFile('supabase/migrations/202612040010_automatic_achievement_rankings.sql','utf8'));
  await as(null,'anon');let result=await board();assert.equal(result.total,2);assert.equal(result.rows[0].name,'Alice');assert.equal(result.rows[0].points,15);assert(result.rows.every(r=>r.id===null));assert.equal(result.automatic,true);
  assert.doesNotMatch(JSON.stringify(result),/biography|email|private|visits|@/);assert.deepEqual(await val('select public.donation_leaderboard() v'),donationsBefore);
  await assert.rejects(db.query('select * from public.portal_profiles'),/permission denied/);await assert.rejects(board('invalid'),/Choose all-time/);await assert.rejects(board('all',-1),/valid leaderboard page/);
  await as(charlie);await db.query("select public.forum_set_name('Charlie')");result=await board();assert.equal(result.total,3);assert.equal(result.my_points,0);assert.equal(result.my_rank,3);assert.equal(result.rows.find(r=>r.name==='Charlie').avatar,'serpent');
  await assert.rejects(db.query('select public.portal_set_leaderboard(false)'),/automatically/);
  await db.exec('reset role');for(let i=0;i<55;i++){const id=randomUUID();await db.query('insert into auth.users values($1,$2)',[id,`private-${i}@example.test`]);await db.query('insert into public.forum_profiles(id,display_name) values($1,$2)',[id,`Member ${String(i).padStart(3,'0')}`]);}
  await as(null,'anon');const first=await board(),second=await board('all',50);assert.equal(first.total,58);assert.equal(first.rows.length,50);assert.equal(first.has_more,true);assert.equal(second.rows.length,8);assert.equal(second.has_more,false);assert.equal(new Set([...first.rows,...second.rows].map(r=>r.name)).size,58);assert(second.rows.every(r=>r.rank===3));assert.equal((await board('month',50)).rows.length,8);
  assert.deepEqual((await val('select public.portal_leaderboard() v')).rows,first.rows);
  await db.exec('reset role');await db.query('update public.forum_members set banned=true where id=$1',[alice]);await as(null,'anon');result=await board();assert.equal(result.total,57);assert(!result.rows.some(r=>r.name==='Alice'));assert.equal(result.rows[0].name,'Bob');assert.equal(result.rows[0].rank,1);assert(result.rows.slice(1).every(r=>r.rank===2));
  await db.exec('reset role');await db.query('delete from auth.users where id=$1',[bob]);await as(null,'anon');assert.equal((await board()).total,56);
 }finally{await db.close();}
});
