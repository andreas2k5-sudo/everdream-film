import { account, ready } from './account.js';
import { escapeHTML } from './ui.js';

const byId = id => document.getElementById(id);
const roundElement = byId('daily-quiz-round');
const status = byId('daily-quiz-status');
let round = null;
let roundMember = null;
let revision = 0;

function showProgress(progress = {}) {
  byId('daily-quiz-coverage').textContent = progress.daily_distinct ?? '—';
  byId('daily-quiz-progress').value = progress.daily_distinct ?? 0;
  byId('daily-quiz-finished').textContent = progress.daily_quizzes ?? '—';
  byId('daily-quiz-perfect').textContent = progress.daily_perfect ?? '—';
}

async function requestRound(submission) {
  const { data } = await account.db.auth.getSession();
  if (!data.session) throw Error('Sign in to play.');
  const response = await fetch('/api/daily-quiz', {
    method: submission ? 'POST' : 'GET',
    headers: {
      authorization: 'Bearer '+data.session.access_token,
      ...(submission ? {'content-type':'application/json'} : {})
    },
    body: submission ? JSON.stringify(submission) : undefined,
    cache: 'no-store', signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = Error(result.error || 'The daily quiz could not connect.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function renderRound(next) {
  round = next;
  showProgress(next.progress);
  if (next.completed) {
    status.textContent = 'Your result for '+next.day+' (UTC) is saved.';
    const discoveries=next.progress.daily_new;
    const gain=Number.isInteger(discoveries)?discoveries+' new question'+(discoveries===1?'':'s')+' · ':'';
    roundElement.innerHTML = '<h3>'+next.score+' / 5 correct</h3><p class="daily-quiz-gain">'+gain+next.progress.daily_distinct+' / 500 collected</p><ol class="daily-quiz-review">'+next.questions.map(question => {
      const own = escapeHTML(question.options[question.selected]);
      const correct = escapeHTML(question.options[question.correct]);
      return '<li><strong>'+escapeHTML(question.q)+'</strong><p>'+
        (question.correct === question.selected ? 'Correct · '+own : 'Your answer: '+own+'<br>Correct answer: '+correct)+'</p>'+(question.explanation?'<p class="daily-quiz-explanation">'+escapeHTML(question.explanation)+'</p>':'')+'</li>';
    }).join('')+'</ol>';
    return;
  }
  status.textContent = 'Your set for '+next.day+' (UTC). Choose one answer per question.';
  roundElement.innerHTML = '<form id="daily-quiz-form">'+next.questions.map((question,index) =>
    '<fieldset class="daily-quiz-question"><legend><span>'+(index+1)+'.</span> '+escapeHTML(question.q)+'</legend>'+
    '<div class="daily-quiz-options">'+question.options.map((option,i) =>
      '<label><input type="radio" name="q'+index+'" value="'+i+'" required><span>'+escapeHTML(option)+'</span></label>'
    ).join('')+'</div></fieldset>'
  ).join('')+'<button type="submit" class="button">Check my answers</button><p class="small-note" role="status" data-submit-status></p></form>';
}

async function load() {
  const version = ++revision;
  round = null;
  roundMember = account.user?.id ?? null;
  roundElement.replaceChildren();
  showProgress();
  if (account.loading) { status.textContent = 'Loading your account…'; return; }
  if (account.error) {
    status.textContent = account.error;
    roundElement.innerHTML = '<button class="button" type="button" data-refresh-page>Reload page</button>';
    return;
  }
  if (!account.user || !account.profile) {
    status.textContent = 'Your member profile keeps track of which questions you have seen.';
    const destination = 'login?next=%2Fdaily-quiz%3Fintent%3Dplay';
    roundElement.innerHTML = '<a class="button" href="'+destination+'">'+(account.user?'Complete your profile':'Log in to play')+'</a>';
    return;
  }
  status.textContent = 'Opening today’s set…';
  try {
    const next = await requestRound();
    if (version === revision) {
      renderRound(next);
      if(new URLSearchParams(location.search).get('intent')==='play') {
        const first=roundElement.querySelector('input') || status;
        if(first===status)status.tabIndex=-1;
        first.focus({preventScroll:true});
        (first.closest('fieldset') || first).scrollIntoView({block:'start'});
        history.replaceState(null,'',location.pathname);
      }
    }
  } catch (error) {
    if (version !== revision) return;
    status.textContent = error.message || 'The daily quiz is temporarily unavailable.';
    roundElement.innerHTML = '<button class="button" type="button" data-load-round>Try again</button>';
  }
}

roundElement.addEventListener('click', event => {
  if (event.target.closest('[data-load-round]')) void load();
  if (event.target.closest('[data-refresh-page]')) location.reload();
});
roundElement.addEventListener('submit', async event => {
  event.preventDefault();
  const version = revision, form = event.target;
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled || !round || round.completed) return;
  const data = new FormData(form);
  const answers = round.questions.map((_,index)=>Number(data.get('q'+index)));
  const message = form.querySelector('[data-submit-status]');
  button.disabled = true;
  message.textContent = 'Saving your answers…';
  try {
    const next = await requestRound({day:round.day,answers});
    if (version === revision) {
      renderRound(next);
      status.tabIndex = -1;
      status.focus();
    }
  } catch (error) {
    if (version !== revision) return;
    if (error.status === 409) { await load(); return; }
    message.textContent = error.message || 'Your answers could not be saved. Try again.';
    button.disabled = false;
  }
});

await ready;
document.addEventListener('draconia-account', () => {
  // Revalidating the same session on focus must preserve an unfinished form.
  if (round && account.user?.id === roundMember && (account.loading || (account.profile && !account.error))) return;
  void load();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && round && round.day !== new Date().toISOString().slice(0,10)) void load();
});
await load();
