import test from 'node:test';
import assert from 'node:assert/strict';
import {safeNext,loginURL,takeAuthLink,passwordProblem,authMessage,authRequest,profileMessage,displayNameProblem} from '../src/auth-flow.js';

test('profile errors distinguish name conflicts from login problems without exposing server details',()=>{
 assert.match(profileMessage({message:'That display name is already in use.'}),/logged in.*already taken/);
 assert.doesNotMatch(profileMessage({message:'That display name is already in use.'}),/password/);
 assert.doesNotMatch(profileMessage({message:'PRIVATE_DATABASE_DETAIL'}),/PRIVATE_DATABASE_DETAIL/);
 for(const name of ['', '  ', 'a', 'a'.repeat(31)])assert.ok(displayNameProblem(name));
 assert.equal(displayNameProblem('  Another reader  '),null);
});

test('login destinations cannot become external redirects or carry credentials',()=>{
 for(const path of ['https://evil.example/','//evil.example','/\\evil.example','/login','/members?token_hash=secret','/members#access_token=secret','/members?next=https://evil.example','/community?token=secret']) {
  assert.ok(['/members','/community'].includes(safeNext(path)),path);
 }
 assert.equal(safeNext('/community?thread=1234-abcd&category=theories'),'/community?thread=1234-abcd&category=theories');
 assert.equal(safeNext('achievements.html'),'/achievements.html');
 assert.equal(safeNext('/leaderboards?board=donations&period=month&token_hash=secret'),'/leaderboards?board=donations&period=month');
 assert.equal(safeNext('/leaderboards?board=https://evil.example&period=secret'),'/leaderboards');
 assert.equal(loginURL('/admin','forgot'),'/login?mode=forgot&next=%2Fadmin');
});

test('email confirmation and recovery tokens leave the address bar before any request',()=>{
 const token='test_only_'+'a'.repeat(48);
 for(const type of ['email','signup','magiclink','recovery']){
  const calls=[];
  const result=takeAuthLink({hash:`#token_hash=${token}&type=${type}`,pathname:'/login',search:'?next=%2Fmembers'}, {replaceState:(state,title,url)=>calls.push(url)});
  assert.deepEqual(calls,['/login?next=%2Fmembers']);assert.deepEqual(result,{tokenHash:token,type});
 }
 for(const hash of ['#token_hash=bad&type=recovery',`#token_hash=${token}&token_hash=${token}&type=email`,`#token_hash=${token}&type=admin`,`#token_hash=${token}&type=email&type=recovery`]){
  let clean=false;assert.ok(takeAuthLink({hash,pathname:'/login',search:''},{replaceState:()=>clean=true}).error);assert.ok(clean);
 }
});

test('expired link errors are sanitized; legacy PKCE callbacks and ordinary anchors survive',()=>{
 let cleaned;
 const result=takeAuthLink({hash:'#error=access_denied&error_description=SECRET',search:'',pathname:'/login'},{replaceState:(a,b,url)=>cleaned=url});
 assert.equal(cleaned,'/login');assert.match(result.error,/expired/);assert.ok(!result.error.includes('SECRET'));
 assert.equal(takeAuthLink({hash:'#collection',search:'?code=legacy',pathname:'/members'},{replaceState:()=>assert.fail()}),null);
});

test('sign-up, login and recovery use the intended Supabase methods and same-origin callback',async()=>{
 const calls=[];
 const auth=Object.fromEntries(['signUp','signInWithPassword','resetPasswordForEmail','resend','updateUser','verifyOtp'].map(method=>[method,async value=>{calls.push([method,value]);return {data:{},error:null};}]));
 const values={email:' member@example.test ',password:'test-only-long-password',confirm:'test-only-long-password',name:' New member '};
 await authRequest(auth,'signup',values,'https://draconia.example');
 assert.deepEqual(calls.pop(),['signUp',{email:'member@example.test',password:values.password,options:{emailRedirectTo:'https://draconia.example/login',data:{display_name:'New member'}}}]);
 await authRequest(auth,'login',values,'https://draconia.example');assert.equal(calls.pop()[0],'signInWithPassword');
 await authRequest(auth,'forgot',values,'https://draconia.example');assert.equal(calls.pop()[0],'resetPasswordForEmail');
 await authRequest(auth,'resend',values,'https://draconia.example');assert.equal(calls.pop()[1].type,'signup');
 await authRequest(auth,'password',values,'https://draconia.example');assert.deepEqual(calls.pop(),['updateUser',{password:values.password}]);
 await authRequest(auth,'verify',{tokenHash:'test_only_'+'a'.repeat(48),type:'recovery'},'https://draconia.example');assert.equal(calls.pop()[1].type,'recovery');
});

test('invalid new passwords never reach the provider; provider failures are not swallowed',async()=>{
 for(const [password,confirm] of [['short','short'],['long-enough-one','different'],['a'.repeat(129),'a'.repeat(129)]]){
  assert.ok(passwordProblem(password,confirm));
  for(const action of ['password','signup'])await assert.rejects(authRequest({updateUser:()=>assert.fail(),signUp:()=>assert.fail()},action,{password,confirm},'https://example.test'));
 }
 assert.equal(passwordProblem('ten letters long','ten letters long'),null);
 const err={code:'email_not_confirmed'};
 await assert.rejects(authRequest({signInWithPassword:async()=>({error:err})},'login',{email:'a@example.test',password:'test'},'https://example.test'),e=>e===err);
 assert.match(authMessage(err),/confirm your email/);
 assert.match(authMessage({code:'invalid_credentials'}),/Create or reset password/);
 assert.match(authMessage({message:'SECRET_TOKEN'}),/try again/);assert.ok(!authMessage({message:'SECRET_TOKEN'}).includes('SECRET'));
});
