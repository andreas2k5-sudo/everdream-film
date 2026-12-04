import { createClient } from '@supabase/supabase-js';
import {takeInvitation,verifyInvitation} from './invitations.js';
export const account = { db:null, user:null, profile:null, flags:{}, activity:null, films:[], error:null, loading:true };
let revision=0;
function announce(){ document.dispatchEvent(new CustomEvent('draconia-account')); }
export function browserFilms(){try{return JSON.parse(localStorage.getItem('draconia-saved')||'[]').filter(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(v));}catch{return [];}}
export const savedFilms=()=>account.user&&account.flags.members?account.films.filter(f=>f.saved).map(f=>f.film_id):browserFilms();
export async function refreshAccount(){
 const rev=++revision;
 account.films=[];account.profile=null;account.activity=null;account.loading=true;announce();
 try{
 const {data,error}=await account.db.auth.getUser();
 if(rev!==revision)return;
 if(error&&data?.user)throw error;
 account.user=data?.user||null;
 if(account.user){
  const {data:p,error:pe}=await account.db.from('forum_profiles').select('display_name').eq('id',account.user.id).maybeSingle();
  if(pe)throw pe;
  if(rev!==revision)return;account.profile=p;
  if(account.flags.members&&p){const {data:films,error:fe}=await account.db.from('portal_films').select('film_id,saved,watched').eq('member_id',account.user.id);if(fe)throw fe;if(rev!==revision)return;account.films=films;
   const check=await account.db.rpc('portal_check_in');if(rev!==revision)return;account.activity=check.error?null:check.data;
  }
 }
 account.error=null;
 }catch{if(rev===revision)account.error='Your account could not be loaded. Please refresh before making changes.';}
 if(rev===revision){account.loading=false;announce();}
}
export const ready=(async()=>{
 const invitation=takeInvitation(location,history);
 try{
 const r=await fetch('/api/account-config'); if(!r.ok)throw Error();const c=await r.json();
 account.flags=c.features||{};
 if(c.enabled){account.db=createClient(c.url,c.publishableKey,{auth:{flowType:'pkce',detectSessionInUrl:true}});
 const inviteError=invitation?(c.features?.members?await verifyInvitation(account.db.auth,invitation):'Member invitations are not open yet.'):null;
 await refreshAccount();if(inviteError){account.error=inviteError;announce();}
 account.db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){++revision;account.user=null;account.profile=null;account.films=[];account.activity=null;account.loading=false;announce();}else if(['SIGNED_IN','USER_UPDATED'].includes(event))setTimeout(refreshAccount,0);});}
 }catch{account.error='Account services are temporarily unavailable.';}
 account.loading=false;announce();return account;
})();
export async function rpc(name,args){if(!account.db)throw Error('Member accounts will open soon.');const {data,error}=await account.db.rpc(name,args);if(error)throw error;return data;}
export async function setFilm(id,fields){
 await ready;
 if(account.error)throw Error(account.error);
 if(account.loading)throw Error('Your account is loading. Try again in a moment.');
 if(account.user&&account.flags.members){if(!account.profile)throw Error('Create your profile in My chapter first.');await rpc('portal_set_film',{p_film:id,p_saved:fields.saved??null,p_watched:fields.watched??null});await refreshAccount();return 'account';}
 if(fields.watched!==undefined)throw Error('Sign in to track watched films.');
 const ids=browserFilms();localStorage.setItem('draconia-saved',JSON.stringify(fields.saved?[...new Set([...ids,id])]:ids.filter(v=>v!==id)));announce();return 'browser';
}
export async function signIn(email,path='members.html'){if(!account.db)throw Error('Member accounts will open soon.');const {error}=await account.db.auth.signInWithOtp({email,options:{emailRedirectTo:`${location.origin}/${path}`}});if(error)throw error;}
export async function signOut(){const {error}=await account.db.auth.signOut();if(error)throw error;account.user=null;account.profile=null;account.films=[];account.activity=null;announce();}
