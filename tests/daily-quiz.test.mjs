import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { build } from 'esbuild';

const alice = '10000000-0000-0000-0000-000000000001';
const bob = '10000000-0000-0000-0000-000000000002';

test('daily draws, history, completion and grading privileges survive retries and exhaustion', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table forum_profiles (id uuid primary key);
    create table forum_members (id uuid primary key, banned boolean default false);
    create table sync_log (id uuid);
    create function portal_member() returns uuid language sql stable as $$
      select current_setting('request.jwt.claim.sub')::uuid $$;
    create function portal_sync_achievements(id uuid) returns void language sql as $$
      insert into public.sync_log values (id) $$;
  `);
  await db.exec(await readFile('supabase/migrations/202612060013_daily_quiz.sql','utf8'));
  await db.query('insert into forum_profiles values ($1),($2)',[alice,bob]);

  const one = async (sql, args=[]) => (await db.query(sql,args)).rows[0].value;
  const draw = () => one('select daily_quiz_draw() as value');
  const finish = (r,score) => one('select daily_quiz_finish($1,$2,$3,$4,$5) as value',
    [r.member_id,r.day,r.questions,[1,1,1,1,1],score]);
  async function as(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');
  }

  await db.exec('set role anon');
  await assert.rejects(draw(),/permission denied/);
  await as(alice);
  const first = await draw();
  assert.equal(first.member_id,alice);
  assert.equal(new Set(first.questions).size,5);
  assert.deepEqual((await draw()).questions,first.questions);
  assert.deepEqual(first.progress,{daily_quizzes:0,daily_distinct:0,daily_perfect:0});
  await assert.rejects(finish(first,5),/permission denied/);
  await assert.rejects(db.query('select * from daily_quiz_rounds'),/permission denied/);
  await assert.rejects(db.query('select daily_quiz_metrics($1)',[bob]),/permission denied/);

  await db.exec('reset role; set role service_role');
  await assert.rejects(finish({...first,questions:[0,1,2,3,4]},5),/Round unavailable/);
  const completed = await finish(first,5);
  assert.deepEqual(completed.progress,{daily_quizzes:1,daily_distinct:5,daily_perfect:1});
  assert.equal((await finish(first,0)).score,5);
  await db.exec('reset role');
  assert.equal(await one('select count(*)::int as value from sync_log'),1);

  await db.query('update daily_quiz_rounds set day=day-1 where member_id=$1',[alice]);
  await as(alice);
  const next = await draw();
  assert(next.questions.filter(id=>!first.questions.includes(id)).length>=3);
  assert.equal((await draw()).progress.daily_distinct,5);
  await as(bob);
  assert.equal((await draw()).progress.daily_distinct,0);

  // Simulate 498 seen and answered questions and two questions remaining.
  await db.exec('reset role');
  await db.query('delete from daily_quiz_rounds where member_id=$1',[alice]);
  await db.query(`insert into daily_quiz_rounds select $1,current_date-grouping,
    array_agg((n-1)%498+1 order by n),array[1,1,1,1,1],4,now()
    from (select n,((n-1)/5+1) grouping from generate_series(1,500) n) blocks
    group by grouping`,[alice]);
  await as(alice);
  const last = await draw();
  assert(last.questions.includes(499) && last.questions.includes(500));
  assert.equal(new Set(last.questions).size,5);
  assert.equal(last.progress.daily_distinct,498);
  await db.exec('reset role; set role service_role');
  assert.equal((await finish(last,2)).progress.daily_distinct,500);
  await db.exec('reset role');
  // Abandon the only draw that exposed 499 and 500, simulating a missed day.
  await db.query(`update daily_quiz_rounds set day=day-200, answers=null,score=null,completed_at=null
    where member_id=$1 and day=$2`,[alice,last.day]);
  await as(alice);
  const retake = await draw();
  assert(retake.questions.includes(499) && retake.questions.includes(500));
  assert.equal(retake.progress.daily_distinct,498);
});

test('API withholds answers and grades only the authenticated stored draw', async t => {
  const bank = Array.from({length:500},(_,i)=>({q:'Question '+i, options:['A','B','C','D'],answer:i%4}));
  // A test bank avoids binding the access-control test to editorial changes.
  const bundle = await build({entryPoints:['functions/api/daily-quiz.js'],bundle:true,format:'esm',
    write:false,platform:'node',plugins:[{name:'fixture-bank',setup(loader) {
      loader.onResolve({filter:/daily-questions\.js$/},()=>({path:'bank',namespace:'quiz-fixture'}));
      loader.onLoad({filter:/.*/,namespace:'quiz-fixture'},()=>({contents:'export default '+JSON.stringify(bank)}));
    }}]});
  const {onRequest} = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
  const env = {SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',
    SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  const make = async (payload,token='demo') => onRequest({env,request:new Request('https://example.test/api/daily-quiz',
    {method:payload?'POST':'GET',headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},
    body:payload?JSON.stringify(payload):undefined})});
  let stored = {member_id:alice,day:'2026-12-06',questions:[2,8,4,91,5],answers:null,
    completed_at:null,score:null,progress:{daily_distinct:0,daily_quizzes:0,daily_perfect:0}};
  let writes = 0;
  t.mock.method(globalThis,'fetch',async (url, opts) => {
    if(url.endsWith('/daily_quiz_draw')) {
      assert.equal(opts.headers.authorization,'Bearer demo');
      assert.equal(opts.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
      return Response.json(stored);
    }
    assert(url.endsWith('/daily_quiz_finish'));
    assert.equal(opts.headers.apikey,env.SUPABASE_SERVICE_ROLE_KEY);
    const p = JSON.parse(opts.body);
    assert.deepEqual(p.p_questions,stored.questions);
    assert.equal(p.p_member,alice);
    assert.equal(p.p_day,stored.day);
    writes++;
    stored = {...stored,answers:p.p_answers,score:p.p_score,completed_at:'now',
      progress:{daily_distinct:5,daily_quizzes:1,daily_perfect:Number(p.p_score===5)}};
    return Response.json(stored);
  });
  assert.equal((await make(null,'')).status,401);
  const fresh = await (await make()).json();
  assert.equal(fresh.completed,false);
  assert.equal(fresh.member_id,undefined);
  assert(fresh.questions.every(q=>q.correct===undefined && q.explanation===undefined && q.options.length===4));
  const answers = fresh.questions.map(q=>q.options.indexOf(bank[q.id-1].options[bank[q.id-1].answer]));
  assert.equal((await make({day:'2026-12-05',answers})).status,409);
  assert.equal((await make({day:stored.day,answers:[0,0]})).status,400);
  const reviewed = await (await make({day:stored.day,answers,score:0,member_id:bob})).json();
  assert.equal(reviewed.score,5);
  assert.deepEqual(reviewed.questions.map(q=>q.explanation),reviewed.questions.map(q=>bank[q.id-1].explanation));
  assert.deepEqual(reviewed.questions.map(q=>q.correct),answers);
  assert.deepEqual(reviewed.questions.map(q=>q.selected),answers);
  assert.deepEqual(await (await make({day:stored.day,answers:[0,0,0,0,0]})).json(),reviewed);
  assert.equal(writes,1);
});

test('quiz form can be played from login to review without losing choices on session refresh', async t => {
  const {JSDOM} = await import('jsdom');
  const {dailyQuizPage} = await import('../scripts/daily-quiz-template.mjs');
  const dom = new JSDOM(dailyQuizPage()[2],{url:'https://example.test/daily-quiz',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w = dom.window, doc = w.document;
  const account = {loading:false,user:null,profile:null,db:{auth:{
    getSession:async()=>({data:{session:{access_token:'token'}}})
  }}};
  w.accountFixture = account;
  const bundle = await build({entryPoints:['src/daily-quiz.js'],bundle:true,format:'esm',write:false,
    plugins:[{name:'account-stub',setup(loader) {
      loader.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account',namespace:'quiz-ui'}));
      loader.onLoad({filter:/.*/,namespace:'quiz-ui'},()=>({contents:
        'export const account=window.accountFixture, ready=Promise.resolve();'}));
    }}]});
  const round = {day:'2026-12-06',completed:false,score:null,progress:{daily_distinct:0,daily_quizzes:0,daily_perfect:0},
    questions:Array.from({length:5},(_,i)=>({id:i+1,q:'Quiz '+i+'?',options:['A','B','C','D']}))};
  let calls = 0;
  w.fetch = async (_,options) => {
    calls++;
    assert.equal(options.headers.authorization,'Bearer token');
    if(options.method==='GET') return Response.json(round);
    assert.deepEqual(JSON.parse(options.body),{day:round.day,answers:[0,1,2,3,0]});
    return Response.json({...round,completed:true,score:5,progress:{daily_distinct:5,daily_quizzes:1,daily_perfect:1},
      questions:round.questions.map((q,i)=>({...q,selected:i%4,correct:i%4}))});
  };
  await w.eval('(async()=>{'+bundle.outputFiles[0].text+'})()');
  assert.match(doc.querySelector('#daily-quiz-round a').textContent,/Log in/);
  const event = () => doc.dispatchEvent(new w.Event('draconia-account'));
  const flush = () => new Promise(resolve=>setTimeout(resolve,10));
  account.user = {id:alice}; account.profile = {display_name:'Alice'}; event(); await flush();
  const form = doc.querySelector('#daily-quiz-form');
  assert(form);
  for(let i=0;i<5;i++) form.querySelector('input[name=q'+i+'][value="'+(i%4)+'"]').checked = true;
  account.loading = true; event(); account.loading=false; event(); await flush();
  assert.equal(doc.querySelector('#daily-quiz-form'),form);
  assert.equal(calls,1);
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await flush();
  assert.match(doc.querySelector('#daily-quiz-round h3').textContent,/5 \/ 5/);
  assert.equal(doc.querySelector('#daily-quiz-coverage').textContent,'5');
  account.user = null; account.profile=null; event();
  assert.equal(doc.querySelector('.daily-quiz-review'),null);
  assert.match(doc.querySelector('#daily-quiz-round a').textContent,/Log in/);
});
