import test from 'node:test';
import assert from 'node:assert/strict';
import {takeInvitation,verifyInvitation} from '../src/invitations.js';

test('invitation credentials are removed before verification; server determines validity',async()=>{
 const token='test_invitation_hash_'+'a'.repeat(44);
 const calls=[];
 const invite=takeInvitation({hash:'#invite_token='+token,pathname:'/members',search:'?view=profile'},
  {replaceState:(state,title,url)=>calls.push(['clean',url])});
 assert.deepEqual(calls,[['clean','/members?view=profile']]);
 const result=await verifyInvitation({verifyOtp:async args=>{calls.push(['verify',args]);return {error:null};}},invite);
 assert.equal(result,null);
 assert.deepEqual(calls[1],['verify',{token_hash:token,type:'invite'}]);
});

test('ordinary anchors and PKCE callbacks are untouched',()=>{
 for(const hash of ['', '#collection']) {
  assert.equal(takeInvitation({hash,pathname:'/members',search:'?code=test'},
   {replaceState:()=>assert.fail('ordinary links must not change')}),null);
 }
});

test('malformed or duplicate invitation tokens are cleared and never sent',async()=>{
 for(const hash of ['#invite_token=', '#invite_token=bad', '#invite_token=%3Cscript%3E',
  '#invite_token='+'a'.repeat(64)+'&invite_token='+'b'.repeat(64)]) {
  let cleared=false;
  const invite=takeInvitation({hash,pathname:'/members',search:''},{replaceState:()=>cleared=true});
  assert.equal(cleared,true);
  assert.match(await verifyInvitation({verifyOtp:()=>assert.fail('invalid token sent')},invite),/invalid/);
 }
});

test('expired invitations and network errors do not expose credentials or raw errors',async()=>{
 const invite={token:'TEST_ONLY_'+'c'.repeat(64)};
 assert.match(await verifyInvitation({verifyOtp:async()=>({error:{message:invite.token}})},invite),/expired/);
 const message=await verifyInvitation({verifyOtp:async()=>{throw Error(invite.token);}},invite);
 assert.match(message,/could not be verified/);
 assert.ok(!message.includes(invite.token));
});
