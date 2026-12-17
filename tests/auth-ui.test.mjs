import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {PGlite} from '@electric-sql/pglite';
import {authPage} from '../scripts/auth-template.mjs';

// Run the actual page controller and generated form. Profile RPCs use the real
// migration, so the duplicate-name regression crosses UI and database boundaries.
const compiled=await build({entryPoints:['src/auth.js'],bundle:true,write:false,format:'esm',define:{'location.replace':'fixture.navigate'},plugins:[{
 name:'account-fixture',setup(b){b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`const f=globalThis.fixture;export const account=f.account,ready=Promise.resolve(),refreshAccount=f.refreshAccount,rpc=f.rpc,signOut=f.signOut;`}));}
}]});
async function fixture(t,{link=null,initialUser=false,next='/community'}={}){
 const pg=new PGlite();t.after(()=>pg.close());
 await pg.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
 await pg.exec(await readFile('supabase/migrations/202612020001_forum.sql','utf8'));
 const owner='10000000-0000-0000-0000-000000000001',id='10000000-0000-0000-0000-000000000002';
 await pg.query('insert into auth.users values($1),($2)',[owner,id]);
 await pg.query('insert into forum_profiles(id,display_name) values($1,$2)',[owner,'Beyond Hogwarts']);
 await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await pg.exec('set role authenticated');
 const dom=new JSDOM(authPage()[2],{url:'https://draconia.example/login?next='+encodeURIComponent(next),runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,doc=w.document,user={id,email:'test@example.test',user_metadata:{display_name:'Beyond Hogwarts'}};
 const account={user:initialUser?user:null,profile:null,error:null,loading:false,recovery:false,link,db:{auth:{}}};let calls=[];
 const f={account,navigate:target=>calls.push(['resume',target]),async rpc(name,args){assert.equal(name,'forum_set_name');await pg.query('select public.forum_set_name($1)',[args.p_name]);},async refreshAccount(){if(account.user)account.profile=(await pg.query('select display_name from forum_profiles where id=$1',[id])).rows[0]||null;},async signOut(){account.user=null;account.profile=null;account.recovery=false;}};
 account.db.auth.signInWithPassword=async values=>{calls.push(['login',values.email]);account.user=user;return {data:{user,session:{}}};};
 account.db.auth.signUp=async values=>{calls.push(['signup',values.email]);return {data:{user,session:null}};};
 account.db.auth.verifyOtp=async()=>{calls.push(['verify']);account.user=user;return {data:{user,session:{}}};};
 account.db.auth.updateUser=async()=>{calls.push(['password']);return {data:{user}};};
 w.fixture=f;await w.eval('(async()=>{'+compiled.outputFiles[0].text+'})()');
 async function settle(){for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,5));if(!account.authBusy)return;}assert.fail('Page remained busy');}
 async function submit(values){const form=doc.querySelector('form');for(const[k,v]of Object.entries(values))form.elements[k].value=v;form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle();}
 async function click(selector){doc.querySelector(selector).click();await settle();}
 return {account,doc,submit,click,calls};
}

test('login → real duplicate-name rejection → rename → welcome → logout → login',async t=>{
 const f=await fixture(t);await f.submit({email:'test@example.test',password:'test-password-only'});
 assert.equal(f.doc.querySelector('#auth-step').textContent,'YOU’RE LOGGED IN');
 assert.match(f.doc.querySelector('#auth-notice').textContent,/test@example.test/);
 await f.submit({name:'Beyond Hogwarts'});
 assert.match(f.doc.querySelector('#auth-error').textContent,/display name is already taken/);
 assert.doesNotMatch(f.doc.querySelector('#auth-error').textContent,/reset password/);
 assert.equal(f.doc.activeElement.id,'auth-name');assert.equal(f.doc.querySelector('#auth-name').value,'Beyond Hogwarts');
 assert.equal(f.doc.querySelector('#auth-name').getAttribute('aria-invalid'),'true');
 await f.submit({name:'Another reader'});
 assert.match(f.doc.querySelector('#auth-result').textContent,/Welcome, Another reader/);
 assert.doesNotMatch(f.doc.querySelector('#auth-notice').textContent,/finish setting up/);
 assert.equal(f.doc.querySelector('#auth-result a.button').getAttribute('href'),'/community');
 await f.click('[data-sign-out]');assert.equal(f.account.user,null);
 await f.submit({email:'test@example.test',password:'test-password-only'});
 assert.match(f.doc.querySelector('#auth-result').textContent,/Welcome, Another reader/);
});

test('confirmation link enters profile setup and offers a working way to switch accounts',async t=>{
 const f=await fixture(t,{link:{tokenHash:'test-only-confirmation',type:'email'}});
 await f.click('[data-verify]');assert.deepEqual(f.calls,[['verify']]);
 assert.match(f.doc.querySelector('#auth-step').textContent,/LOGGED IN/);
 await f.click('[data-sign-out]');assert.equal(f.account.user,null);
 assert.equal(f.doc.querySelector('#auth-title').textContent,'Come on in.');
 assert.equal(f.doc.querySelector('#auth-email').disabled,false);
});

test('registration shows inbox instructions; recovery asks for password before profile',async t=>{
 const f=await fixture(t);await f.click('[data-auth-mode="signup"]');
 await f.submit({name:'Another reader',email:'test@example.test',password:'test-password-only',confirm:'test-password-only'});
 assert.match(f.doc.querySelector('#auth-result').textContent,/Check your inbox/);assert.equal(f.account.user,null);
 const recovery=await fixture(t,{link:{tokenHash:'test-only-recovery',type:'recovery'}});
 await recovery.click('[data-verify]');assert.equal(recovery.doc.querySelector('#auth-title').textContent,'Choose your password.');
 await recovery.submit({password:'a-new-test-password',confirm:'a-new-test-password'});
 assert.equal(recovery.account.recovery,false);assert.deepEqual(recovery.calls,[['verify'],['password']]);
 assert.match(recovery.doc.querySelector('#auth-step').textContent,/LOGGED IN/);
});

test('signing in from an exact picture resumes that action after profile setup',async t=>{
 const next='/gallery?week=2026-12-07&picture=10000000-0000-0000-0000-000000000022&intent=like';
 const f=await fixture(t,{next});
 await f.submit({email:'test@example.test',password:'test-password-only'});
 assert.equal(f.calls.some(([event])=>event==='resume'),false);
 await f.submit({name:'Gallery reader'});
 assert.deepEqual(f.calls.at(-1),['resume',next]);
});
