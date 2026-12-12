import {account,ready,refreshAccount,rpc,signOut} from './account.js';
import {safeNext,isActionDestination,loginURL,authRequest,authMessage,passwordProblem,displayNameProblem,profileMessage} from './auth-flow.js';
import {escapeHTML as e} from './ui.js';
const $=s=>document.querySelector(s),form=$('#auth-form'),params=new URLSearchParams(location.search);
let next=safeNext(params.get('next'));
const pendingKey='draconia-return-after-email';
function rememberEmailDestination() {
 try {
  if(isActionDestination(next)) localStorage.setItem(pendingKey,JSON.stringify({next,expires:Date.now()+3600000}));
  else localStorage.removeItem(pendingKey);
 }catch{}
}
function recoverEmailDestination() {
 if(params.has('next'))return;
 try {
  const saved=JSON.parse(localStorage.getItem(pendingKey));
  if(saved?.expires>Date.now() && isActionDestination(saved.next))next=safeNext(saved.next);
 }catch{}
}

let mode=['signup','forgot','resend','password'].includes(params.get('mode'))?params.get('mode'):'login',busy=false,sentEmail='',sentMode='',lastSent=0;
const definitions={
 login:['WELCOME BACK','Come on in.','Log in to pick up where you left off.','Log in',['email','password']],
 signup:['YOUR FIRST CHAPTER','Make yourself at home.','Create your free account. Choose a password now, then confirm your email.','Create free account',['name','email','password','confirm','rules']],
 forgot:['A FRESH START','Let’s get you back in.','Forgot your password, or joined with an email link? Set a password for your existing account here.','Send password email',['email']],
 resend:['ONE MORE STEP','Confirm your email.','We’ll send a fresh confirmation link. After confirming, you can use your email and password to log in.','Resend confirmation',['email']],
 password:['YOUR ACCOUNT, YOUR KEY','Choose your password.','Use this password with your email address whenever you come back.','Save password',['password','confirm']],
 profile:['YOU’RE LOGGED IN','Choose your public name.','One last step: choose a unique name for your posts and achievements. Your sign-in was successful.','Save name & continue',['name']]
};
function notice(text){$('#auth-notice').textContent=text||'';$('#auth-notice').hidden=!text;}
function error(text){$('#auth-error').textContent=text||'';$('#auth-error').hidden=!text;form.elements.name.setAttribute('aria-invalid',String(!!text&&mode==='profile'));}
function setBusy(value){busy=value;account.authBusy=value;$('.auth-card').setAttribute('aria-busy',String(value));form.querySelector('button[type=submit]').disabled=value||!account.db;document.querySelectorAll('#auth-result button').forEach(b=>b.disabled=value);}
function showMode(value,focus=true){
 mode=definitions[value]?value:'login';if(mode==='password'&&!account.user)mode='forgot';
 $('#auth-main').hidden=false;$('#auth-result').hidden=true;$('.auth-tabs').hidden=!!account.user;error('');
 const [step,title,copy,button,fields]=definitions[mode];$('#auth-step').textContent=step;$('#auth-title').textContent=title;$('#auth-copy').textContent=copy;
 for(const field of document.querySelectorAll('[data-field]')){const active=fields.includes(field.dataset.field);field.hidden=!active;field.querySelectorAll('input').forEach(i=>{i.disabled=!active;i.required=active;});}
 const pw=form.elements.password;pw.autocomplete=mode==='login'?'current-password':'new-password';pw.minLength=mode==='login'?1:10;pw.value='';form.elements.confirm.value='';for(const name of ['password','confirm']){form.elements[name].type='password';const toggle=document.querySelector('[data-show-password="auth-'+name+'"]');toggle.textContent='Show';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-label',name==='confirm'?'Show confirm password':'Show password');}
 form.querySelector('button[type=submit]').textContent=button;
 $('#password-help').hidden=!['signup','password'].includes(mode);$('#auth-existing').hidden=mode!=='login';$('#auth-free').hidden=!['login','signup'].includes(mode);
 $('#auth-help-links').innerHTML=account.user?'<button type="button" class="text-link" data-sign-out>Log out / use another account</button>':mode==='login'?'<a href="login?mode=forgot" data-auth-mode="forgot">Forgot password?</a><a href="login?mode=resend" data-auth-mode="resend">Resend confirmation email</a>':`<a href="${loginURL(next)}" data-auth-mode="login">Back to log in</a>${mode==='signup'?'<a href="login?mode=resend" data-auth-mode="resend">Already waiting for an email?</a>':''}`;
 document.querySelectorAll('.auth-tabs a').forEach(a=>{if(a.dataset.authMode===mode)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(mode==='profile'){form.elements.name.value=account.user?.user_metadata?.display_name||'';notice(`Logged in as ${account.user.email}. Choose your public name to finish setting up your profile.`);}
 setBusy(false);if(!account.db)notice('Account services are temporarily unavailable. Please refresh in a moment.');if(focus)$('#auth-title').focus();
}
function result(title,copy,body,icon='✓'){
 $('#auth-main').hidden=true;$('.auth-tabs').hidden=true;$('#auth-result').hidden=false;
 $('#auth-result').innerHTML=`<div class="auth-result-icon" aria-hidden="true">${icon}</div><h1 tabindex="-1">${title}</h1><p>${copy}</p>${body}`;
 $('#auth-result h1').focus();setBusy(false);
}
function sent(action,email){
 sentEmail=email;sentMode=action;lastSent=Date.now();
 result('Check your inbox.',`If this address can receive the requested email, it will arrive at <strong class="auth-email">${e(email)}</strong>.`,
 `<ol class="auth-result-steps"><li>Open the latest email from Draconia. Check spam if it is missing.</li><li>${action==='forgot'?'Follow the link and choose a new password.':'Follow the link and confirm your email.'}</li><li>${action==='forgot'?'You can then log in with your email and password.':'Your account opens with a clear next step.'}</li></ol><div class="auth-result-actions"><button class="button button-ghost" data-resend>Send another email</button><a class="text-link" href="${loginURL(next)}" data-auth-mode="login">Back to log in</a><button class="text-link" data-change-email>Use a different email</button></div><p>Already have an account? Log in or use “Create or reset password”.</p>`,'✉');
}
async function welcome(){
 if(!account.user){showMode('login');return;}
 if(account.recovery){showMode('password');return;}
 if(!account.profile){showMode('profile');return;}
 if(isActionDestination(next)) {
  try{localStorage.removeItem(pendingKey);}catch{}
  location.replace(next);
  return;
 }
 result(`Welcome, ${e(account.profile.display_name)}.`,`You’re logged in. Your films, conversations and achievements are ready.`,
 `<div class="auth-result-actions"><a class="button" href="${e(next)}">${next.startsWith('/community')?'Back to the conversation':'Continue to your chapter'}</a><a class="button button-ghost" href="community.html">Explore the common room</a><a class="text-link" href="login?mode=password" data-auth-mode="password">Set or change password</a><button class="text-link" data-sign-out>Log out</button></div>`);
}
async function run(action,values){
 const data=await authRequest(account.db.auth,action,{...values,next},location.origin);
 if(action==='forgot'||action==='resend'||action==='signup'&&!data?.session){rememberEmailDestination();sent(action,values.email);return;}
 if(action==='password'){account.recovery=false;try{sessionStorage.removeItem('draconia-recovery');}catch{}notice('Your password has been saved. Next time, log in with your email and password.');}
 await refreshAccount();if(account.error){notice(account.error);showMode('login');return;}await welcome();
}
form.addEventListener('submit',async ev=>{
 ev.preventDefault();if(busy||!account.db)return;error('');const values=Object.fromEntries(new FormData(form));
 if(['signup','password'].includes(mode)){const problem=passwordProblem(values.password,values.confirm);if(problem){error(problem);form.elements.confirm.focus();return;}}
 if(mode==='profile'||mode==='signup'){const problem=displayNameProblem(values.name);if(problem){error(problem);form.elements.name.focus();return;}}
 setBusy(true);
 try{if(mode==='profile'){await rpc('forum_set_name',{p_name:values.name.trim()});await refreshAccount();if(account.error)throw Error();notice('Your profile is ready.');await welcome();}else await run(mode,values);}
 catch(err){error(mode==='profile'?profileMessage(err):authMessage(err));if(mode==='profile')form.elements.name.focus();}finally{setBusy(false);}
});
document.addEventListener('click',async ev=>{
 const link=ev.target.closest('[data-auth-mode]');if(link){if(ev.ctrlKey||ev.metaKey||ev.shiftKey)return;ev.preventDefault();if(busy)return;notice('');if(account.user&&link.dataset.authMode==='login'){await welcome();return;}showMode(link.dataset.authMode);history.replaceState(null,'',loginURL(next,link.dataset.authMode));return;}
 const toggle=ev.target.closest('[data-show-password]');if(toggle){const input=document.getElementById(toggle.dataset.showPassword),show=input.type==='password';input.type=show?'text':'password';toggle.textContent=show?'Hide':'Show';toggle.setAttribute('aria-pressed',String(show));toggle.setAttribute('aria-label',(show?'Hide ':'Show ')+(input.name==='confirm'?'confirm password':'password'));return;}
 if(busy)return;
 if(ev.target.closest('[data-change-email]')){showMode(sentMode==='signup'?'signup':sentMode);form.elements.email.focus();return;}
 if(ev.target.closest('[data-resend]')){if(Date.now()-lastSent<60000){notice('Please wait a minute before requesting another email. You can also check your spam folder.');return;}setBusy(true);try{await run(sentMode==='signup'?'resend':sentMode,{email:sentEmail});notice('A new email has been requested. Use the most recent link.');}catch(err){notice(authMessage(err));}finally{setBusy(false);}return;}
 if(ev.target.closest('[data-sign-out]')){setBusy(true);try{await signOut();showMode('login');notice('You have been logged out.');}catch(err){notice(authMessage(err));}finally{setBusy(false);}return;}
 if(ev.target.closest('[data-verify]')){setBusy(true);try{const link=account.link;await authRequest(account.db.auth,'verify',link,location.origin);account.link=null;if(link.type==='recovery'){account.recovery=true;}await refreshAccount();if(!isActionDestination(next)&&['email','signup'].includes(link.type)&&isActionDestination(account.user?.user_metadata?.signup_destination))next=safeNext(account.user.user_metadata.signup_destination);if(account.recovery&&account.user)try{sessionStorage.setItem('draconia-recovery',account.user.id);}catch{}notice(link.type==='recovery'?'Email verified. You can now choose your password.':'Your email is confirmed. Welcome to Draconia.');await welcome();}catch(err){account.link=null;showMode('login');notice(authMessage(err));}finally{setBusy(false);}}
});
await ready;
if(account.link||account.recovery||params.has('code'))recoverEmailDestination();
if(!account.db){showMode('login',false);notice('Account services are temporarily unavailable. Please refresh in a moment.');}
else if(account.link?.error){showMode('login',false);notice(account.link.error);account.link=null;}
else if(account.link){const recovery=account.link.type==='recovery';result(recovery?'A fresh start.':'Your invitation is here.',recovery?'Confirm this email link to choose a password for your account.':'Confirm your email to step inside Draconia.',`<div class="auth-result-actions"><button class="button" data-verify>${recovery?'Continue to set password':'Confirm email & continue'}</button></div><p>This link works on the device where you open it. Only continue if you requested this email.</p>`,'✧');}
else if(account.error){showMode('login',false);notice(account.error);}
else if(account.user){if(account.recovery||mode==='password')showMode('password',false);else await welcome();}
else {showMode(mode,false);if(params.has('link_error'))notice('This email link could not be completed. Log in with your password or request a new email below.');}
document.addEventListener('draconia-account',()=>{if(!busy&&!account.loading&&!account.user&&['password','profile'].includes(mode)){showMode('login');notice('Your session has ended. Please log in again.');}});
