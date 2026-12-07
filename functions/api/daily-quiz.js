import questions from '../../server/daily-questions.js';
import { json, validPublishableKey } from '../../server/http.js';
import { databaseReady, serverRPC } from '../../server/fundraising.js';

// Stable option order per question across refreshes and retries. The order
// is independent of which answer is correct and is preserved for past rounds.
function item(id) {
  const entry = questions[id - 1];
  if (!entry || !Array.isArray(entry.options) || entry.options.length !== 4 ||
      !Number.isInteger(entry.answer) || entry.answer < 0 || entry.answer > 3) {
    throw Error('Invalid question');
  }
  const order = [0, 1, 2, 3];
  let seed = Math.imul(id, 2654435761) >>> 0;
  for (let i = 3; i > 0; i--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const j = (seed >>> 0) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { id, q: entry.q, options: order.map(i => entry.options[i]), correct: order.indexOf(entry.answer) };
}

function publicRound(round) {
  const completed = Boolean(round.completed_at);
  return {
    day: round.day, completed, score: round.score, progress: round.progress,
    questions: round.questions.map((id, i) => {
      const { correct, ...publicItem } = item(id);
      return completed ? { ...publicItem, correct, selected: round.answers[i], explanation: questions[id - 1].explanation } : publicItem;
    })
  };
}

async function readSubmission(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  let length = 0, text = '';
  const decoder = new TextDecoder();
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 1024) { await reader.cancel(); throw Error(); }
    text += decoder.decode(value, {stream:true});
  }
  const result = JSON.parse(text + decoder.decode());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result.day) || !Array.isArray(result.answers) ||
      result.answers.length !== 5 || result.answers.some(i => !Number.isInteger(i) || i < 0 || i > 3)) {
    throw Error();
  }
  return result;
}

export async function onRequest({request, env}) {
  if (!['GET','POST'].includes(request.method)) return new Response('Method not allowed',{status:405,headers:{allow:'GET, POST'}});
  if (!databaseReady(env) || !validPublishableKey(env.SUPABASE_PUBLISHABLE_KEY) || questions.length !== 500)
    return json({error:'The daily quiz is temporarily unavailable.'},503);
  const authorization = request.headers.get('authorization');
  if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) return json({error:'Sign in to play the daily quiz.'},401);
  let submission;
  if (request.method === 'POST') {
    if (!request.headers.get('content-type')?.includes('application/json')) return json({error:'Send JSON.'},415);
    try { submission = await readSubmission(request); }
    catch { return json({error:'Choose an answer for each of the five questions.'},400); }
  }
  try {
    // Supabase validates the member's session; identity comes solely from the RPC.
    const response = await fetch(env.SUPABASE_URL+'/rest/v1/rpc/daily_quiz_draw',{
      method:'POST', headers:{authorization, apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},
      body:'{}', signal:AbortSignal.timeout(8000)
    });
    if (response.status === 401) return json({error:'Sign in again to play.'},401);
    if (!response.ok) {
      const detail=await response.json().catch(()=>({}));
      if (detail.code==='P0001' || response.status===403) return json({error:'An active member profile is required to play.'},403);
      throw Error();
    }
    let round = await response.json();
    if (submission) {
      if (submission.day !== round.day) return json({error:'A new daily quiz has opened. Reload to play today’s questions.'},409);
      if (!round.completed_at) {
        const score=round.questions.reduce((total,id,i)=>total+Number(item(id).correct===submission.answers[i]),0);
        round=await serverRPC(env,'daily_quiz_finish',{p_member:round.member_id,p_day:round.day,
          p_questions:round.questions,p_answers:submission.answers,p_score:score});
      }
    }
    return json(publicRound(round));
  } catch { return json({error:'The daily quiz could not connect. Please try again.'},503); }
}
