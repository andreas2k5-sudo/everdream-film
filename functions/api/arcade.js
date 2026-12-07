import {json} from '../../server/http.js';
import {databaseReady,serverRPC} from '../../server/fundraising.js';
import {validGame,challenge,verifyReplay,hz,maxTicks} from '../../src/arcade/rules.mjs';

const encoder=new TextEncoder();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxAge=30*60*1000;

async function signingKey(secret) {
  return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
function bytesToHex(bytes) { return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''); }
async function openTicket(env,game,ghost) {
  const start=Date.now(), run=crypto.randomUUID();
  const data=['arcade1',game,run,start,ghost||'-'].join('.');
  const mac=await crypto.subtle.sign('HMAC',await signingKey(env.SUPABASE_SERVICE_ROLE_KEY),encoder.encode(data));
  return {ticket:data+'.'+bytesToHex(mac),...challenge(game,start)};
}
async function checkTicket(env,ticket) {
  if (typeof ticket!=='string' || ticket.length>240) return null;
  const parts=ticket.split('.');
  if (parts.length!==6) return null;
  const [version,game,run,stamp,ghost,mac]=parts;
  const start=Number(stamp);
  if(version!=='arcade1'||!validGame(game)||!uuid.test(run)||!Number.isSafeInteger(start)||
    start>Date.now()+1000 || Date.now()-start>maxAge || (ghost!=='-'&&!uuid.test(ghost)) || !/^[a-f0-9]{64}$/.test(mac)) return null;
  const sig=Uint8Array.from(mac.match(/../g),h=>parseInt(h,16));
  const ok=await crypto.subtle.verify('HMAC',await signingKey(env.SUPABASE_SERVICE_ROLE_KEY),sig,encoder.encode(parts.slice(0,5).join('.')));
  return ok ? {game,run,start,ghost:ghost==='-'?null:ghost,...challenge(game,start)} : null;
}
async function readRun(request){
  const reader=request.body?.getReader();
  if(!reader) throw Error();
  const decoder=new TextDecoder();let size=0,text='';
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
    if(size>65536){await reader.cancel();throw Error();}text+=decoder.decode(value,{stream:true});}
  return JSON.parse(text+decoder.decode());
}
export async function onRequest({request,env}) {
  if(!databaseReady(env))return json({error:'Ranked play is temporarily unavailable.'},503);
  const url=new URL(request.url);
  try{
    if(request.method==='GET'){
      const id=url.searchParams.get('game'), ghost=url.searchParams.get('ghost');
      if(!validGame(id)||(ghost&&(!uuid.test(ghost)||id!=='broom')))return json({error:'Unknown challenge.'},400);
      return json(await openTicket(env,id,ghost));
    }
    if(request.method!=='POST')return json({error:'Use GET or POST.'},405);
    const authorization=request.headers.get('authorization');
    if(!/^Bearer [^\s]+$/i.test(authorization||''))return json({error:'Log in to save this run.'},401);
    if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Send JSON.'},415);
    let play;try{play=await readRun(request);}catch{return json({error:'Invalid replay.'},400);}
    const run=await checkTicket(env,play?.ticket);
    if(!run)return json({error:'This run expired. Start a new challenge.'},410);
    if(!Number.isInteger(play.ticks)||play.ticks<1||play.ticks>maxTicks||play.ticks*1000/hz>Date.now()-run.start+1200)
      return json({error:'The run timing could not be verified.'},422);
    const profile=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/arcade_identity',{method:'POST',
      headers:{authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)});
    if(!profile.ok)return json({error:profile.status===401?'Log in again to save this run.':'An active member profile is required.'},profile.status===401?401:profile.status>=500?503:403);
    const member=await profile.json();
    if(!uuid.test(member||''))return json({error:'An active member profile is required.'},403);
    const result=verifyReplay(run.game,run.seed,play.tape,play.ticks);
    if(!result || (run.game==='runes'&&result.score===0))return json({error:'Complete the challenge successfully to rank.'},422);
    const saved=await serverRPC(env,'arcade_finish',{p_id:run.run,p_member:member,p_game:run.game,p_period:run.period,p_score:result.score,
      p_metric:result.metric,p_clean:result.clean,p_tape:play.tape,p_ghost:run.ghost,p_start:new Date(run.start).toISOString()});
    return json({...saved,score:result.score,period:run.period});
  }catch{return json({error:'The arcade could not save or load this run. Try again.'},503);}
}
