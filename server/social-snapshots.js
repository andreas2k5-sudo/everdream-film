import {socialProfile} from '../src/social-model.js';
// Optional owner-entered counts. Never treat a snapshot as an automatic result.
export function readSnapshots(raw,now=Date.now()){
 let entries;try{entries=JSON.parse(raw||'{}');}catch{return {};}
 const valid={};
 for(const id of ['instagram','tiktok','x']){
  const item=entries?.[id];if(!item||!Number.isSafeInteger(item.count)||item.count<0)continue;
  const date=Date.parse(item.checkedAt),profile=socialProfile(id,item.profileUrl);
  if(!profile||!Number.isFinite(date)||date>now||now-date>30*86400000)continue;
  valid[id]={profile,metric:{count:item.count,status:'snapshot',updatedAt:new Date(date).toISOString(),approximate:item.approximate===true}};
 }
 return valid;
}
