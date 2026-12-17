import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {safeNext,isActionDestination,authRequest} from '../src/auth-flow.js';
import {fundingEquation} from '../src/funding-model.js';

test('return destinations keep only the chosen picture, week and action',async()=>{
 const picture='12345678-0000-0000-0000-000000000001';
 const next='/gallery?week=2026-12-07&picture='+picture+'&intent=like';
 assert.equal(safeNext(next+'&redirect=//example.test'),next);
 assert.equal(safeNext('/gallery?picture=invalid&intent=like'),'/gallery');
 assert.equal(safeNext('/community?thread='+picture+'&intent=reply'),'/community?thread='+picture+'&intent=reply');
 assert.equal(safeNext('/daily-quiz?intent=play'),'/daily-quiz?intent=play');
 assert.equal(isActionDestination(next),true);
 assert.equal(isActionDestination('https://outside.example'),false);
 let captured;
 await authRequest({signUp:async v=>{captured=v;return {data:{}}}},'signup',
  {email:'user@example.org',name:'Reader',password:'test-password',confirm:'test-password',next},'https://example.test');
 assert.equal(captured.options.data.signup_destination,next);
 assert.equal(new URL(captured.options.emailRedirectTo).searchParams.get('next'),next);
});

test('one-line funding breakdown includes the USD unit and reconciles signed adjustments',()=>{
 assert.equal(fundingEquation({kofiMinor:500,youtubeMinor:900,youtubeEstimated:true,adjustmentMinor:0}),'5 USD from Ko-fi + about 9 USD from YouTube memberships');
 assert.match(fundingEquation({kofiMinor:1000,youtubeMinor:0,youtubeEstimated:false,adjustmentMinor:-150}),/ − 1.50 USD in adjustments$/);
});

test('quiz discoveries are stable on review and count questions first answered today',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec("create table daily_quiz_rounds(member_id uuid,day date,score int,questions int[],completed_at timestamptz)");
 await db.exec(await readFile('supabase/migrations/202612070018_quiz_discoveries.sql','utf8'));
 const id='00000000-0000-0000-0000-000000000001';
 const insert=(day,questions,done)=>db.query("insert into daily_quiz_rounds values($1,(now() at time zone 'UTC')::date+$2::int,4,$3,$4)",[id,day,questions,done?'2026-12-01T10:00:00Z':null]);
 await insert(-2,[1,2,3,4,5],true);await insert(-1,[6,7,8,9,10],false);
 await insert(0,[5,6,7,11,12],true);
 for(let i=0;i<2;i++)assert.deepEqual((await db.query('select daily_quiz_metrics($1) v',[id])).rows[0].v,{daily_quizzes:2,daily_perfect:0,daily_distinct:9,daily_new:4});
});

test('all 500 permanent question IDs have individual explanations that match the built grading bank',async()=>{
 const source=JSON.parse(await readFile('server/daily-questions.json','utf8'));
 const compiled=(await import('../server/daily-questions.js')).default;
 assert.deepEqual(compiled,source);
 assert.equal(new Set(source.map(q=>q.explanation)).size,500);
 assert.ok(source.every(q=>typeof q.explanation==='string' && q.explanation.trim().length>24 && q.explanation!==q.options[q.answer]));
});
