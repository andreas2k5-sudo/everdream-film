import {json} from '../../server/http.js';
import {databaseReady,serverRPC} from '../../server/fundraising.js';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const errors={
  expired:[410,'This run has expired.'],early:[422,'The pattern is still playing.'],
  invalid:[400,'Invalid rune.'],claimed:[409,'This run was already saved by another member.'],
  unfinished:[409,'Finish this run first.'],unranked:[422,'This run has no eligible score.']
};
async function readAction(request){
  const reader=request.body?.getReader();
  if(!reader)throw Error();
  const chunks=[];let size=0;
  while(true){
    const {value,done}=await reader.read();if(done)break;
    size+=value.length;if(size>1024){await reader.cancel();throw Error()}
    chunks.push(...value);
  }
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(chunks)));
}
export async function onRequest({request,env}){
  if(request.method!=='POST')return json({error:'Use POST.'},405);
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return json({error:'Open the game to play.'},403);
  if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Send JSON.'},415);
  if(!databaseReady(env))return json({error:'Ranked play is temporarily unavailable.'},503);
  let move;
  try{move=await readAction(request)}catch{return json({error:'Invalid action.'},400)}
  const arrived=Date.now();
  try{
    if(move?.action==='open')return json(await serverRPC(env,'rune_open'));
    if(!uuid.test(move?.token||''))return json({error:'Invalid run.'},400);
    let response;
    if(move.action==='tap'||move.action==='stop'){
      const stop=move.action==='stop';
      if(!stop&&(!Number.isInteger(move.level)||move.level<1||move.level>10||
        !Number.isInteger(move.index)||move.index<0||move.index>=move.level||
        !Number.isInteger(move.key)||move.key<0||move.key>3))return json({error:'Invalid rune.'},400);
      response=await serverRPC(env,'rune_input',{p_token:move.token,p_level:stop?0:move.level,
        p_index:stop?0:move.index,p_key:stop?0:move.key,p_arrived:arrived,p_stop:stop});
    }else if(move.action==='claim'){
      const authorization=request.headers.get('authorization');
      if(!/^Bearer [^\s]+$/i.test(authorization||''))return json({error:'Log in to save this run.'},401);
      const profile=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/arcade_identity',{method:'POST',
        headers:{authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)});
      if(!profile.ok)return json({error:'An active member profile is required.'},profile.status===401?401:profile.status>=500?503:403);
      const member=await profile.json();
      if(!uuid.test(member||''))return json({error:'An active member profile is required.'},403);
      response=await serverRPC(env,'rune_claim',{p_token:move.token,p_member:member});
    }else return json({error:'Unknown action.'},400);
    if(response.error){
      const [code,message]=errors[response.error]||[503,'Try again.'];return json({error:message},code);
    }
    return json(response);
  }catch{return json({error:'The ranked service could not be reached.'},503)}
}
