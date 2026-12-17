import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {achievementCard,leaderboardRows,levelFor} from '../src/achievement-ui.js';

test('achievement rendering escapes content, keeps secrets masked and levels have exact boundaries',()=>{
 assert.equal(levelFor(99).level,1);assert.equal(levelFor(100).level,2);assert.equal(levelFor(250).level,3);assert.equal(levelFor(2000).level,6);assert.equal(levelFor(999999).progress,1);
 const html=achievementCard({id:'secret-1',name:'Hidden achievement',secret:true,category:'secrets',description:'<img onerror="x">',points:40,target:1});
 assert(!html.includes('<img onerror'));assert(html.includes('Undiscovered'));assert(!html.includes('0 / 1'));
 assert(!leaderboardRows([{rank:1,name:'<script>',points:10,badges:1,avatar:'moon'}]).includes('<script>'));
});
test('daily points, achievements, secret visibility, moderation and opt-in rankings are enforced by the database',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
 for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612030004_supporter_rewards','202612040007_forum_images','202612040008_achievements'])await db.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
 const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002',c='10000000-0000-0000-0000-000000000003';
 await db.query('insert into auth.users values($1),($2),($3)',[a,b,c]);
 async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(`set role ${role}`);}
 const val=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
 const summary=()=>val('select public.portal_achievement_summary() v');
 const board=period=>val('select public.portal_leaderboard($1) v',[period||'all']);
 await as(null,'anon');const publicCatalog=await val('select public.portal_achievement_catalog() v');assert.equal(publicCatalog.length,29);assert.equal(publicCatalog.filter(a=>a.name==='Hidden achievement').length,4);assert(!JSON.stringify(publicCatalog).includes('Nothing Escapes'));
 await assert.rejects(db.query('select public.portal_check_in()'),/permission denied/);
 await assert.rejects(db.query('select * from public.portal_achievements'),/permission denied/);
 await as(a);await assert.rejects(db.query('select public.portal_check_in()'),/profile first/);
 for(const [id,name]of[[a,'Alice'],[b,'Bob'],[c,'Cara']]){await as(id);await db.query('select public.portal_save_profile($1,$2,$3,false,null)',[name,'Private biography','moon']);}
 await as(a);let first=await val('select public.portal_check_in() v');assert.equal(first.awarded,true);assert.equal(first.points,5);
 const before=(await summary()).points;
 for(let i=0;i<5;i++){const again=await val('select public.portal_check_in() v');assert.equal(again.awarded,false);assert.equal(again.points,0);}
 assert.equal((await summary()).points,before);assert.equal((await summary()).visits,1);assert.equal((await summary()).streak,1);
 await assert.rejects(db.query('insert into public.portal_visits values($1,current_date+1,now())',[a]),/permission denied/);
 await assert.rejects(db.query('select public.portal_sync_achievements($1)',[b]),/permission denied/);
 await assert.rejects(db.query('select public.portal_achievement_metrics($1)',[b]),/permission denied/);
 await assert.rejects(db.query("insert into public.portal_badges values($1,'secret-1',now())",[a]),/permission denied/);
 assert.equal((await board()).total,0);assert.equal((await summary()).leaderboard_public,false);
 await db.query('select public.portal_set_leaderboard(true)');let leaders=await board();assert.equal(leaders.total,1);assert.equal(leaders.rows[0].name,'Alice');assert.equal(leaders.rows[0].id,null);assert.equal(leaders.my_rank,1);assert(!JSON.stringify(leaders).includes('biography'));assert(!JSON.stringify(leaders).includes('email'));assert(!JSON.stringify(leaders).includes('visits'));
 // A second member with equal points shares rank 1, never receives the first member's progress.
 await as(b);await db.query('select public.portal_check_in()');await db.query('select public.portal_set_leaderboard(true)');leaders=await board();assert.deepEqual(leaders.rows.map(r=>r.rank),[1,1]);assert.equal((await summary()).visits,1);
 // Historical daily records exercise continuity, missed-day reset and month boundaries.
 await db.exec('reset role');await db.query("insert into public.portal_visits(member_id,day) select $1,(now() at time zone 'UTC')::date-n from generate_series(1,6)n",[a]);
 await as(a);let s=await summary();assert.equal(s.streak,7);assert.equal(s.best_streak,7);assert.equal(s.visits,7);assert.equal(s.progress['seven-day-flame'],7);
 await db.exec('reset role');await db.query("delete from public.portal_visits where member_id=$1 and day=(now() at time zone 'UTC')::date-1",[a]);await as(a);s=await summary();assert.equal(s.streak,1);
 // Self-marked collection awards cannot be farmed by toggling or duplicate calls.
 for(const id of ['DrXwW86dpkw','mSdJRK6xrNc','iYahxiK1WHo','dza5zpnVZLE','M1KMY-APxq4'])await db.query('select public.portal_set_film($1,true,true)',[id]);
 s=await summary();const collected=s.points;await db.query("select public.portal_set_film('DrXwW86dpkw',false,false)");await db.query("select public.portal_set_film('DrXwW86dpkw',true,true)");assert.equal((await summary()).points,collected);
 // Secret quiz achievement is revealed only to the member or a deliberately public profile.
 await db.query("select public.portal_submit_quiz('draconia-beginnings',1,'[0,1,2,1,2]')");let cat=await val('select public.portal_achievement_catalog() v');assert.equal(cat.find(x=>x.id==='secret-1').name,'Nothing Escapes You');
 await as(b);cat=await val('select public.portal_achievement_catalog($1) v',[a]);assert.equal(cat.find(x=>x.id==='secret-1').name,'Hidden achievement');
 await as(a);await db.query("select public.portal_save_profile('Alice','Public now','moon',true,'secret-1')");await as(null,'anon');cat=await val('select public.portal_achievement_catalog($1) v',[a]);assert.equal(cat.find(x=>x.id==='secret-1').name,'Nothing Escapes You');
 await as(a);const topic=await val("select public.forum_create_topic('theories','A useful theory','A thoughtful discussion about the story.',false) v");s=await summary();assert.equal(s.progress['first-words'],1);assert.equal(s.progress['secret-3'],1);const withTopic=s.points;
 // Own-thread replies do not count as replying across the community.
 await db.exec('reset role');await db.query('update public.forum_members set last_post_at=null where id=$1',[a]);await as(a);await db.query('select public.forum_create_reply($1,$2)',[topic,'Adding another detail.']);s=await summary();assert.equal(s.progress['room-regular'],0);
 await db.exec('reset role');await db.query('update public.forum_topics set hidden=true where id=$1',[topic]);await as(a);s=await summary();assert.equal(s.progress['first-words'],0);assert.equal(s.progress['secret-3'],0);assert(s.points<withTopic);
 // Money badges stay separate and do not alter points.
 const withoutPatron=s.points;await db.exec('reset role');await db.query("insert into public.portal_badges values($1,'patron',now())",[a]);await as(a);assert.equal((await summary()).points,withoutPatron);
 // Old points are absent from this month's ranking, with no reset of all-time points.
 await db.exec('reset role');await db.query("update public.portal_badges set earned_at=date_trunc('month',now())-interval '1 day' where member_id=$1",[a]);await as(a);assert((await summary()).month_points<(await summary()).points);
 await db.query('select public.portal_set_leaderboard(false)');assert.equal((await board()).rows.some(x=>x.name==='Alice'),false);
 await as(b);await db.exec('reset role');await db.query('update public.forum_members set banned=true where id=$1',[b]);await as(b);await assert.rejects(db.query('select public.portal_check_in()'),/restricted/);await as(null,'anon');assert.equal((await board()).total,0);
 await assert.rejects(board('invalid'),/Choose all-time/);
 }finally{await db.close();}
});
