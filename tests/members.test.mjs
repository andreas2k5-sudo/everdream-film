import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {onRequest as quizAPI} from '../functions/api/quiz.js';
import {onRequest as accountAPI} from '../functions/api/account-config.js';

test('member data persists, stays private, and server awards cannot be forged',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'draconia-members-'));let pg=new PGlite(dir);
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
 for(const name of ['202612020001_forum','202612020002_support','202612030003_members'])await pg.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
 const alice='10000000-0000-0000-0000-000000000001',bob='10000000-0000-0000-0000-000000000002',owner='10000000-0000-0000-0000-000000000003';
 await pg.query('insert into auth.users(id) values($1),($2),($3)',[alice,bob,owner]);await pg.query('insert into public.fund_admins(user_id) values($1)',[owner]);
 async function as(id,role='authenticated'){await pg.exec('reset role');await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await pg.exec(`set role ${role}`);}
 async function scalar(sql,args=[]){return (await pg.query(sql,args)).rows[0].value;}
 await as(null,'anon');
 const quiz=await scalar("select public.portal_quiz('draconia-beginnings') as value");assert.equal(quiz.questions.length,5);assert(!JSON.stringify(quiz).includes('"answer"'));assert(!JSON.stringify(quiz).includes('explanation'));
 await assert.rejects(pg.query('select * from public.portal_quizzes'),/permission denied/);
 await assert.rejects(pg.query("select public.portal_save_profile('Guest','','moon',true,null)"),/permission denied/);
 await as(alice);await pg.query("select public.portal_save_profile('Alice','A private bio','moon',false,null)");
 await assert.rejects(pg.query("insert into public.portal_badges(member_id,badge) values($1,'artists-mark')",[alice]),/permission denied/);
 await assert.rejects(pg.query("select public.portal_feature_artist($1,true)",[alice]),/Owner access/);
 await assert.rejects(pg.query("select public.portal_save_profile('Alice','','moon',true,'lorekeeper')"),/earned/);
 await assert.rejects(pg.query("select public.portal_set_film('fakefilm001',true,null)"),/not in the member catalogue/);
 await assert.rejects(pg.query("select public.portal_sync_catalog(array['fakefilm001'])"),/permission denied/);
 await pg.query('select public.portal_refresh_badges()');await pg.query('select public.portal_refresh_badges()');assert.equal(await scalar('select count(*)::int as value from public.portal_badges'),1);
 for(const id of ['DrXwW86dpkw','mSdJRK6xrNc','iYahxiK1WHo','dza5zpnVZLE','M1KMY-APxq4'])await pg.query('select public.portal_set_film($1,true,null)',[id]);
 await pg.query("select public.portal_set_film('DrXwW86dpkw',true,true)");assert.equal(await scalar('select count(*)::int as value from public.portal_films'),5);assert.equal(await scalar("select count(*)::int as value from public.portal_badges where badge='archivist'"),1);
 await as(bob);await pg.query("select public.portal_save_profile('Bob','','book',true,null)");assert.equal(await scalar('select count(*)::int as value from public.portal_films'),0);assert.equal(await scalar('select public.portal_public_profile($1) as value',[alice]),null);
 await assert.rejects(pg.query("select public.portal_edit_settings(null,'{}')"),/Owner access/);
 await assert.rejects(pg.query("select public.portal_edit_update(null,'A title','A meaningful production note',null,true)"),/Owner access/);
 await assert.rejects(pg.query('select public.portal_studio()'),/Owner access/);
 await as(alice);await pg.query("select public.portal_save_profile('Alice','Now shared','moon',true,'archivist')");
 const topic=await scalar("select public.forum_create_topic('theories','A spoiler title','Secret plot details stay in the thread.',true) as value");await pg.query('select public.portal_follow($1,true)',[topic]);
 await as(bob);await pg.query("select public.forum_create_reply($1,'Secret reply text')",[topic]);
 await as(alice);let inbox=await scalar('select public.portal_inbox() as value');assert.equal(inbox.length,1);assert(!JSON.stringify(inbox).includes('spoiler title'));assert(!JSON.stringify(inbox).includes('Secret'));assert(!JSON.stringify(inbox).includes('Bob'));
 await pg.exec('reset role');await pg.query('update public.forum_topics set hidden=true where id=$1',[topic]);await as(alice);assert.deepEqual(await scalar('select public.portal_inbox() as value'),[]);
 await pg.exec('reset role');await pg.query('update public.forum_topics set hidden=false where id=$1',[topic]);await as(alice);await pg.query('select public.portal_read_inbox(now())');assert.deepEqual(await scalar('select public.portal_inbox() as value'),[]);
 await pg.query('select public.portal_refresh_badges()');assert.equal(await scalar("select count(*)::int as value from public.portal_badges where badge='first-words'"),1);
 await as(owner);
 await assert.rejects(pg.query(`select public.portal_edit_settings(null,'{"x":"https://evil.example/x.com/andy"}')`),/correct platform/);
 await pg.query(`select public.portal_edit_settings(now()+interval '1 day','{"youtube":"https://www.youtube.com/@BeyondHogwartsAI1","x":null}')`);
 const draft=await scalar("select public.portal_edit_update(null,'A draft note','A private draft not ready to publish',null,false) as value");
 const note=await scalar("select public.portal_edit_update(null,'New chapter','The next chapter is now ready to watch.','DrXwW86dpkw',true) as value");
 const poll=await scalar(`select public.portal_edit_poll(null,'Which chapter should we revisit?','["One","Two"]',now()+interval '1 day',true) as value`);
 const draftPoll=await scalar(`select public.portal_edit_poll(null,'A private question?','["Yes","No"]',now()+interval '1 day',false) as value`);
 await as(alice);await pg.query('select public.portal_refresh_badges()');assert.equal(await scalar("select count(*)::int as value from public.portal_badges where badge='founding-member'"),1);
 await pg.query('select public.portal_vote($1,0)',[poll]);await pg.query('select public.portal_vote($1,0)',[poll]);await pg.query('select public.portal_vote($1,1)',[poll]);
 await assert.rejects(pg.query('select public.portal_vote($1,9)',[poll]),/Choose one/);await assert.rejects(pg.query('select public.portal_vote($1,0)',[draftPoll]),/closed/);
 const pub=await scalar('select public.portal_public() as value');assert.equal(pub.updates.length,1);assert.equal(pub.updates[0].id,note);assert.equal(pub.polls.length,1);assert.deepEqual(pub.polls[0].counts,[0,1]);assert.equal(pub.polls[0].my_choice,1);assert(!JSON.stringify(pub).includes(draft));
 await assert.rejects(pg.query("select public.portal_submit_quiz('draconia-beginnings',2,'[0,1,2,1,2]')"),/reload/);
 await assert.rejects(pg.query("select public.portal_submit_quiz('draconia-beginnings',1,'[0,1,2]')"),/every question/);
 await assert.rejects(pg.query("select public.portal_submit_quiz('draconia-beginnings',1,'[0,1,2,1,-1]')"),/Invalid answer/);
 const result=await scalar("select public.portal_submit_quiz('draconia-beginnings',1,'[0,1,2,1,2]') as value");assert.equal(result.percent,100);assert.equal(result.awarded,true);
 await assert.rejects(pg.query("select public.portal_submit_quiz('draconia-beginnings',1,'[0,1,2,1,2]')"),/moment/);
 await as(owner);await assert.rejects(pg.query(`select public.portal_edit_poll($1,'Changed question now?','["One","Two"]',now()+interval '1 day',true)`,[poll]),/keeps its question/);
 await pg.query(`select public.portal_edit_poll($1,'Which chapter should we revisit?','["One","Two"]',now()-interval '1 day',true)`,[poll]);await pg.query('select public.portal_feature_artist($1,true)',[alice]);await pg.query('select public.portal_feature_artist($1,true)',[alice]);
 await as(bob);await assert.rejects(pg.query('select public.portal_vote($1,0)',[poll]),/closed/);
 await as(null,'anon');const publicProfile=await scalar('select public.portal_public_profile($1) as value',[alice]);assert.equal(publicProfile.bio,'Now shared');assert.equal(publicProfile.badges.filter(b=>b.badge==='artists-mark').length,1);assert(!JSON.stringify(publicProfile).includes('saved'));assert(!JSON.stringify(publicProfile).includes('email'));assert(!JSON.stringify(publicProfile).includes('watched'));
 await assert.rejects(pg.query('select * from public.portal_votes'),/permission denied/);await assert.rejects(pg.query('select public.portal_inbox()'),/permission denied/);
 await pg.exec('reset role');await pg.query('update public.forum_members set banned=true where id=$1',[bob]);await as(bob);await assert.rejects(pg.query("select public.portal_set_film('DrXwW86dpkw',true,null)"),/restricted/);
 await as(null,'service_role');await pg.query("select public.portal_sync_catalog(array['testfilm001'])");await as(alice);await pg.query("select public.portal_set_film('testfilm001',true,null)");assert.equal(await scalar('select count(*)::int as value from public.portal_films'),6);await pg.query("select public.portal_set_film('testfilm001',false,false)");
 await pg.close();pg=new PGlite(dir);await as(alice);assert.equal(await scalar('select count(*)::int as value from public.portal_films'),5);assert.equal(await scalar("select best_percent as value from public.portal_quiz_scores where quiz_id='draconia-beginnings'"),100);
 }finally{await pg.close();await rm(dir,{recursive:true,force:true});}
});
test('practice quiz strips answers before submission and never awards member data',async()=>{
 const req=(method,body)=>new Request('https://example.test/api/quiz',{method,headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const q=await (await quizAPI({request:req('GET')})).json();assert(!JSON.stringify(q).includes('"answer"'));
 const r=await (await quizAPI({request:req('POST',{version:1,answers:[0,1,2,1,2]})})).json();assert.equal(r.percent,100);assert.equal(r.mode,'practice');assert.equal(r.awarded,false);
 assert.equal((await quizAPI({request:req('POST',{version:1,answers:[0]})})).status,400);
 assert.equal((await quizAPI({request:req('POST',{version:1,answers:['0',1,2,1,2]})})).status,400);
 assert.equal((await quizAPI({request:req('POST',{version:0,answers:[0,1,2,1,2]})})).status,409);
 assert.equal((await quizAPI({request:req('POST',{version:1,answers:'x'.repeat(5000)})})).status,413);
});
test('account config stays disconnected without credentials and never accepts secret keys',async()=>{
 const request=new Request('https://example.test/api/account-config');
 for(const env of [{},{MEMBERS_ENABLED:'true',SUPABASE_URL:'https://abc.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_secret_not_public'}]){const r=await(await accountAPI({request,env})).json();assert.equal(r.enabled,false);assert.equal(r.publishableKey,undefined);}
});

test('website blocks internal sources while leaving public requests to the router',async()=>{
 const {onRequest}=await import('../functions/_middleware.js');
 for(const path of ['/server/quiz-data.js','/supabase/migrations/202612030003_members.sql','/src/portal.js','/tests/members.test.mjs']){
 const r=await onRequest({request:new Request(`https://example.test${path}`),next:()=>{throw Error('Internal source escaped the guard');}});assert.equal(r.status,404);
 }
 const r=await onRequest({request:new Request('https://example.test/api/quiz'),next:()=>Response.json({routed:true})});assert.deepEqual(await r.json(),{routed:true});
});
