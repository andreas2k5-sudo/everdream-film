import {socialNames,socialProfile,profileHandle,metricView,subscriberMilestone} from './social-model.js';
const all=s=>document.querySelectorAll(s);
const one=s=>document.querySelector(s);
let lastMetrics={};
export function updateSocialLink(id,value){
 const url=socialProfile(id,value);if(!url)return;
 all(`[data-platform="${id}"]`).forEach(card=>{
  card.dataset.linked='true';
  const handle=card.querySelector('[data-handle]');if(handle)handle.textContent=profileHandle(id,url);
  const action=card.querySelector('[data-social-action]');if(!action)return;
  const link=document.createElement('a');link.className='channel-link';link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  link.textContent=id==='youtube'?'Subscribe on YouTube':`Follow on ${socialNames[id]}`;
  action.replaceChildren(link);
 });
 paintMetric(id,lastMetrics[id]);
}
function paintMetric(id,metric){
 if(!Object.hasOwn(socialNames,id))return;
 const linked=one(`[data-platform="${id}"]`)?.dataset.linked==='true';
 const view=metricView(metric,linked);
 all(`[data-count="${id}"]`).forEach(n=>{n.textContent=view.count;});
 all(`[data-metric-note="${id}"]`).forEach(n=>{n.textContent=view.note;});
 if(id!=='youtube')return;
 const top=one('[data-header-subs]'),note=one('[data-header-subs-note]'),link=one('.header-social');
 if(top){top.textContent=view.valid?`${view.count} subscribers`:'Follow the story';note.textContent=view.valid?'YouTube · rounded public count':metric?.status==='error'?'YouTube · count unavailable':'YouTube · Beyond Hogwarts';
  link.title=view.valid?`YouTube subscriber count, rounded by YouTube. Cached for up to one hour. Last retrieved ${new Date(metric.updatedAt).toLocaleString('en-GB')}.`:'Follow Beyond Hogwarts on YouTube.';}
 const block=one('[data-youtube-milestone]');if(!block)return;
 const milestone=view.valid?subscriberMilestone(metric.count):null;block.hidden=!milestone;
 if(milestone){const f=n=>new Intl.NumberFormat('en-US').format(n);one('[data-milestone-label]').textContent=`${f(milestone.target)} subscribers`;const p=one('[data-milestone-progress]');p.value=milestone.percent;p.setAttribute('aria-valuetext',`${view.count} of ${f(milestone.target)} subscribers`);one('[data-milestone-copy]').textContent=`${f(milestone.remaining)} more subscribers to the next chapter of our community.`;}
}
let busy=false;
export async function refreshSocials(){
 if(busy||document.hidden)return;busy=true;
 try{const response=await fetch('/api/social?v=7',{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error();const data=await response.json();
  if(!data.metrics||typeof data.metrics!=='object')throw Error();
  lastMetrics=data.metrics;
  for(const [id,url] of Object.entries(data.profiles||{}))updateSocialLink(id,url);
  for(const id of Object.keys(socialNames))paintMetric(id,data.metrics[id]);
 }catch{lastMetrics={};for(const id of Object.keys(socialNames))paintMetric(id,{status:'error'});}
 finally{busy=false;}
}
export function startSocials(){refreshSocials();setInterval(refreshSocials,600000);document.addEventListener('visibilitychange',refreshSocials);}
