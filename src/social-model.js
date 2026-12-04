export const socialNames={youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',x:'X'};
const hosts={youtube:['youtube.com','www.youtube.com'],instagram:['instagram.com','www.instagram.com'],tiktok:['tiktok.com','www.tiktok.com'],x:['x.com','www.x.com','twitter.com','www.twitter.com']};
export function socialProfile(id,value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts[id]?.includes(u.hostname))return null;
 const path=u.pathname.replace(/\/$/,'');
 const patterns={youtube:/^\/(?:@[\w.-]+|channel\/UC[\w-]+)$/,instagram:/^\/[\w.]{1,30}$/,tiktok:/^\/@[\w.]{1,24}$/,x:/^\/[a-zA-Z0-9_]{1,15}$/};
 if(!patterns[id].test(path))return null;
 return `${u.origin}${path}`;
 }catch{return null;}
}
export function profileHandle(id,url){
 const safe=socialProfile(id,url);if(!safe)return '';
 const path=new URL(safe).pathname.slice(1);
 return path.startsWith('channel/')?'Beyond Hogwarts':`@${path.replace(/^@/,'')}`;
}
export function metricView(metric,linked=false){
 const valid=['connected','snapshot'].includes(metric?.status)&&Number.isSafeInteger(metric.count)&&metric.count>=0;
 const date=Date.parse(metric?.updatedAt);
 if(!valid||!Number.isFinite(date))return {count:'—',note:metric?.status==='error'?'Count temporarily unavailable':linked?'Count not connected yet':'Not connected yet',valid:false};
 const checked=new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
 return {count:new Intl.NumberFormat('en-US').format(metric.count),note:`${metric.status==='snapshot'?'Checked':'Updated'} ${checked}${metric.status==='snapshot'?' · not automatic':''}${metric.approximate?' · rounded by platform':''}`,valid:true};
}
export function subscriberMilestone(count){
 if(!Number.isSafeInteger(count)||count<0)return null;
 const target=[1000,5000,10000,25000,50000,100000,250000,500000,1000000].find(n=>n>count)||Math.ceil((count+1)/1000000)*1000000;
 return {target,remaining:target-count,percent:Math.min(100,count/target*100)};
}
