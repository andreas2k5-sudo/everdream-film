const password=(name,label,autocomplete)=>`<div class="auth-field"><label for="auth-${name}">${label}</label><div class="password-field"><input id="auth-${name}" name="${name}" type="password" autocomplete="${autocomplete}" required maxlength="128"${autocomplete==='new-password'?' minlength="10" aria-describedby="password-help"':''}><button type="button" data-show-password="auth-${name}" aria-label="Show ${label.toLowerCase()}" aria-pressed="false">Show</button></div></div>`;
export function authPage(){return ['Log in & create account','Your place in Draconia. Log in or create a free account for the forum, achievements and your film collection.',`
<section class="auth-page container">
 <aside class="auth-story"><img src="assets/draconia/common-room.webp" alt="A candlelit common room in emerald and silver" width="1536" height="1024"><div class="auth-story-shade"></div><div class="auth-story-top"><img src="assets/draconia/crest.webp" width="48" height="60" alt=""><span>THE DOOR IS ALWAYS OPEN</span></div><div class="auth-story-copy"><p class="eyebrow">YOUR PLACE IN THE STORY</p><h2>A familiar world.<br><em>A place to belong.</em></h2><p>Stay for the stories.<br>Come back for the people.</p><ul><li><span>◈</span> Join the common room</li><li><span>✧</span> Earn achievements & daily points</li><li><span>▷</span> Keep your favourite films</li></ul></div><span class="auth-story-foot">DRACONIA · BEYOND HOGWARTS</span></aside>
 <div class="auth-card" aria-busy="true">
  <div class="auth-card-brand">✧ <span>YOUR DRACONIA ACCOUNT</span></div>
  <nav class="auth-tabs" aria-label="Account options"><a href="login?mode=login" data-auth-mode="login" aria-current="page">Log in</a><a href="login?mode=signup" data-auth-mode="signup">Create account</a></nav>
  <p id="auth-notice" class="auth-notice" role="status" hidden></p>
  <div id="auth-main"><p class="eyebrow" id="auth-step">WELCOME BACK</p><h1 id="auth-title" tabindex="-1">Come on in.</h1><p id="auth-copy">Log in to pick up where you left off.</p>
   <form id="auth-form">
    <div class="auth-field" data-field="name" hidden><label for="auth-name">Display name</label><input id="auth-name" name="name" autocomplete="nickname" minlength="2" maxlength="30" aria-describedby="name-help auth-error" disabled><small id="name-help">A unique public name, 2–30 characters. Your name, emblem and achievement score appear on the public leaderboard automatically. If the name is taken, try adding a word or number.</small></div>
    <div class="auth-field" data-field="email"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com" autocapitalize="none" spellcheck="false"></div>
    <div data-field="password">${password('password','Password','current-password')}</div>
    <div data-field="confirm" hidden>${password('confirm','Confirm password','new-password')}</div>
    <p id="password-help" class="auth-help" hidden>At least 10 characters. A few unrelated words make a good password.</p>
    <label class="auth-rules" data-field="rules" hidden><input name="rules" type="checkbox" disabled> <span>I agree to the <a href="privacy.html#rules" target="_blank" rel="noopener">community rules</a> and have read the <a href="privacy.html" target="_blank" rel="noopener">privacy information</a>.</span></label>
    <p id="auth-error" class="auth-error" role="alert" hidden></p>
    <button class="button auth-submit" type="submit" disabled>Loading your account…</button>
   </form>
   <div id="auth-help-links" class="auth-help-links"><a href="login?mode=forgot" data-auth-mode="forgot">Forgot password?</a><a href="login?mode=resend" data-auth-mode="resend">Resend confirmation email</a></div>
   <div id="auth-existing" class="auth-existing"><strong>Already confirmed your email?</strong><p>If you joined with an email link and never chose a password, you can create one for your existing account.</p><a href="login?mode=forgot" data-auth-mode="forgot">Create or reset password <span aria-hidden="true">↗</span></a></div>
   <p id="auth-free" class="auth-fine-print">Free to join. No payment or subscription required.</p>
  </div>
  <div id="auth-result" hidden aria-live="polite"></div>
  <p class="auth-bottom">One account. Every chapter.<br><a href="community.html">Just looking? Explore the forum →</a></p>
  <noscript><p>Enable JavaScript to log in. You can still read the forum and watch the films.</p></noscript>
 </div>
</section>`];}
