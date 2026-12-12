import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {onRequest} from '../functions/api/daily-quiz.js';

const id='00000000-0000-0000-0000-000000000001';
const zero='00000000-0000-0000-0000-000000000002';
const migration=name=>readFile('supabase/migrations/'+name+'.sql','utf8');

test('only first correct answers count, including past plays and all 500 shuffled answer positions',async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table forum_profiles (id uuid primary key); create table forum_members(id uuid primary key,banned boolean);
    create function portal_member() returns uuid language sql stable as $$ select '${id}'::uuid $$;
    create function portal_sync_achievements(uuid) returns void language sql as $$ select $$;
    create table portal_achievements(id text primary key,metric text,description text);
    create table portal_badges(member_id uuid,badge text,earned_at timestamptz,primary key(member_id,badge));
    create table portal_achievement_firsts(like portal_badges including all);
    insert into forum_profiles values('${id}'),('${zero}');
    insert into portal_badges values('${zero}','daily-debut',now()),('${id}','daily-complete',now());
    insert into portal_achievement_firsts select * from portal_badges;`);
  await db.exec(await migration('202612060013_daily_quiz'));
  await db.exec(await migration('202612070018_quiz_discoveries'));

  // Get the correct option positions from the actual API review response.
  let questions=[];
  const answers=[];
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  t.mock.method(globalThis,'fetch',async()=>Response.json({day:'2026-12-07',score:0,progress:{},completed_at:'2026-12-07T08:00:00Z',questions,answers:[0,0,0,0,0]}));
  for(let first=1;first<=500;first+=5){
    questions=Array.from({length:5},(_,i)=>i+first);
    const response=await onRequest({env,request:new Request('https://example.test/api/daily-quiz',{headers:{authorization:'Bearer fixture'}})});
    assert.equal(response.status,200);
    for(const q of (await response.json()).questions)answers[q.id-1]=q.correct;
  }
  const played=[1,2,3,4,5];
  async function seed(member,day,correct){
    const choices=played.map((q,i)=>(answers[q-1]+Number(!correct.includes(q)))%4);
    await db.query("insert into daily_quiz_rounds(member_id,day,questions,answers,score,completed_at) values($1,(now() at time zone 'UTC')::date+$2::int,$3,$4,$5,now()+($2::int*interval '1 day'))",[member,day,played,choices,correct.length]);
  }
  await seed(id,-1,[1,2]);await seed(id,0,[1,3]);await seed(zero,0,[]);
  await db.exec(await migration('202612070019_quiz_mastery'));
  const all=Array.from({length:500},(_,i)=>i+1);
  assert.deepEqual((await db.query('select daily_quiz_correct_ids($1,$2) ids',[all,answers])).rows[0].ids,all);
  assert.deepEqual((await db.query('select daily_quiz_correct_ids($1,$2) ids',[all,answers.map(a=>(a+1)%4)])).rows[0].ids,[]);
  const metrics=async member=>(await db.query('select daily_quiz_metrics($1) value',[member])).rows[0].value;
  assert.deepEqual(await metrics(id),{daily_quizzes:2,daily_scoring_days:2,daily_perfect:0,daily_distinct:3,daily_new:1});
  assert.equal((await metrics(zero)).daily_distinct,0);
  assert.deepEqual((await db.query('select member_id,badge from portal_badges')).rows,[{member_id:id,badge:'daily-debut'}]);
  assert.deepEqual((await db.query('select member_id,badge from portal_achievement_firsts')).rows,[{member_id:id,badge:'daily-debut'}]);
  await db.exec("update daily_quiz_rounds set day=day-7");
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select daily_quiz_correct_ids($1,$2)',[played,answers.slice(0,5)]),/permission denied/);
  const draw=(await db.query('select daily_quiz_draw() value')).rows[0].value;
  assert.equal(draw.questions.filter(n=>n>5).length,3);
  assert(draw.questions.includes(4)&&draw.questions.includes(5));assert.equal(draw.correct_questions,null);
  await db.exec('reset role');
  const choices=draw.questions.map(q=>answers[q-1]);
  const finish=async()=>(await db.query('select daily_quiz_finish($1,$2,$3,$4,$5) value',[id,draw.day,draw.questions,choices,5])).rows[0].value.progress;
  const progress=await finish();
  assert.equal(progress.daily_distinct,8);assert.equal(progress.daily_new,5);assert.equal(progress.daily_perfect,1);
  assert.deepEqual(await finish(),progress);
});
