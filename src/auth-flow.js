// Only known pages can be a post-login destination. Never redirect to user-supplied hosts.
export function safeNext(value) {
 try {
  if (!value || /[\\\x00-\x20]/.test(value) || value.startsWith('//')) return '/members';
  const url = new URL(value, 'https://draconia.invalid/');
  if (url.origin !== 'https://draconia.invalid' || !/^\/(?:members|community|achievements|leaderboards|films|lore|journal|studio|admin|support|gallery|daily-quiz|games)(?:\.html)?$/.test(url.pathname)) return '/members';
  // Keep only recognised navigation parameters. Credentials never survive here.
  const query = new URLSearchParams();
  if (/^\/games/.test(url.pathname) && ['curfew','broom','hex','runes'].includes(url.searchParams.get('game'))) query.set('game',url.searchParams.get('game')==='broom'?'hex':url.searchParams.get('game'));
  if (/^\/community/.test(url.pathname)) for (const key of ['thread','category','film']) {
   const v=url.searchParams.get(key); if(v&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)) query.set(key,v);
  }
  if (/^\/community/.test(url.pathname) && query.has('thread') && url.searchParams.get('intent') === 'reply') query.set('intent','reply');
  if (/^\/daily-quiz/.test(url.pathname) && url.searchParams.get('intent') === 'play') query.set('intent','play');
  if (/^\/gallery/.test(url.pathname)) {
   const picture=url.searchParams.get('picture'), week=url.searchParams.get('week');
   if (/^\d{4}-\d{2}-\d{2}$/.test(week||'')) query.set('week',week);
   if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(picture||'')) {
    query.set('picture',picture);
    if (['like','save'].includes(url.searchParams.get('intent'))) query.set('intent',url.searchParams.get('intent'));
   }
  }
  if (/^\/leaderboards/.test(url.pathname)) {
   if (['achievements','donations'].includes(url.searchParams.get('board'))) query.set('board',url.searchParams.get('board'));
   if (['all','month'].includes(url.searchParams.get('period'))) query.set('period',url.searchParams.get('period'));
  }
  return url.pathname+(query.size?'?'+query:'');
 } catch { return '/members'; }
}
export const loginURL=(next='/members',mode='login')=>`/login?mode=${['login','signup','forgot','resend','password'].includes(mode)?mode:'login'}&next=${encodeURIComponent(safeNext(next))}`;

export function isActionDestination(next) {
 const url=new URL(safeNext(next),'https://draconia.invalid');
 const p=url.searchParams;
 return (/^\/gallery/.test(url.pathname) && p.has('picture')) ||
   (/^\/community/.test(url.pathname) && p.get('intent')==='reply') ||
   /^\/(?:daily-quiz|games)/.test(url.pathname);
}

export function takeAuthLink(location,history) {
 const hash=new URLSearchParams(location.hash.slice(1)),query=new URLSearchParams(location.search);
 if(hash.has('error')||query.has('error')) {
  for(const key of ['error','error_code','error_description','code'])query.delete(key);
  history.replaceState(null,'',location.pathname+(query.size?'?'+query:''));
  return {error:'This email link has expired or has already been used. Log in with your password, or request a new email below.'};
 }
 if(!hash.has('token_hash'))return null;
 history.replaceState(null,'',location.pathname+location.search);
 const tokens=hash.getAll('token_hash'),types=hash.getAll('type');
 if(tokens.length!==1||types.length!==1||!/^[a-zA-Z0-9_-]{20,256}$/.test(tokens[0])||!['email','signup','magiclink','recovery'].includes(types[0]))return {error:'This email link is invalid. Request a new email below.'};
 return {tokenHash:tokens[0],type:types[0]};
}
export function passwordProblem(password,confirmation) {
 if(password.length<10)return 'Use at least 10 characters for your password.';
 if(password.length>128)return 'Use no more than 128 characters for your password.';
 if(password!==confirmation)return 'The passwords do not match.';
 return null;
}
export function displayNameProblem(name) {
 const length=(name||'').trim().length;
 return length<2||length>30?'Choose a display name of 2–30 characters.':null;
}
export function profileMessage(error) {
 if(/already in use/i.test(error?.message||''))return 'You’re logged in, but this display name is already taken. Choose another name and try again.';
 if(/cannot post|restricted/i.test(error?.message||''))return 'This account is restricted from posting. Please contact the moderator.';
 if(/between 2 and 30/i.test(error?.message||''))return 'Choose a display name of 2–30 characters.';
 return 'You’re logged in, but we could not save your profile. Your name is still here. Please try again.';
}
export function authMessage(error) {
 const code=error?.code||'';
 if(code==='invalid_credentials')return 'The email or password is not correct. If you previously used an email link, choose “Create or reset password” below.';
 if(code==='email_not_confirmed')return 'Please confirm your email first. You can resend the confirmation below.';
 if(code==='weak_password')return 'Choose a stronger password with at least 10 characters. A few unrelated words work well.';
 if(code==='same_password')return 'Choose a different password from your current one.';
 if(code==='otp_expired')return 'This email link has expired or has already been used. Request a new email below.';
 if(error?.status===429||/rate_limit|over_email_send/.test(code))return 'Too many attempts. Please wait a minute before trying again.';
 return 'That did not work. Please try again in a moment. If you cannot log in, use “Create or reset password”.';
}
export async function authRequest(auth,action,values,origin) {
 const destination=safeNext(values.next);
 const resume=isActionDestination(destination);
 const redirectTo=origin+'/login'+(resume?'?next='+encodeURIComponent(destination):'');
 let result;
 if(action==='login')result=await auth.signInWithPassword({email:values.email.trim(),password:values.password});
 else if(action==='signup') {
  const problem=passwordProblem(values.password,values.confirm);if(problem)throw new Error(problem);
  result=await auth.signUp({email:values.email.trim(),password:values.password,options:{emailRedirectTo:redirectTo,data:{display_name:values.name.trim(),...(resume?{signup_destination:destination}:{})}}});
 } else if(action==='forgot')result=await auth.resetPasswordForEmail(values.email.trim(),{redirectTo});
 else if(action==='resend')result=await auth.resend({type:'signup',email:values.email.trim(),options:{emailRedirectTo:redirectTo}});
 else if(action==='password') {
  const problem=passwordProblem(values.password,values.confirm);if(problem)throw new Error(problem);
  result=await auth.updateUser({password:values.password});
 } else if(action==='verify') {
  if(!values.tokenHash||!['email','signup','magiclink','recovery'].includes(values.type))throw new Error('Invalid email link');
  result=await auth.verifyOtp({token_hash:values.tokenHash,type:values.type});
 } else throw new Error('Unknown account action');
 if(result.error)throw result.error;
 return result.data;
}
