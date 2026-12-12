// The server deduplicates visits. No cookies, local storage or member IDs needed.
export function startVisits({doc=document, fetcher=fetch}={}) {
  const counters=[...doc.querySelectorAll('[data-site-visits]')];
  if (!counters.length) return;
  let started=false;
  const update=async()=>{
    if (started || doc.visibilityState==='hidden') return;
    started=true;
    doc.removeEventListener('visibilitychange',update);
    try {
      const readOnly=['admin.html','login.html','studio.html'].includes(doc.body.dataset.page);
      const response=await fetcher('/api/visits',{method:readOnly?'GET':'POST',credentials:'omit',signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw Error();
      const stats=await response.json();
      if (!Number.isSafeInteger(stats.total) || stats.total<0 || !Number.isFinite(Date.parse(stats.startedAt))) throw Error();
      const since=new Date(stats.startedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
      const label=stats.total===1?'visit':'visits';
      const note=`${stats.total.toLocaleString('en-GB')} estimated ${label} since ${since} (UTC). Repeat visits from the same browser and network count once per UTC day. Read how visits are counted.`;
      for (const counter of counters) {
        counter.textContent=stats.total.toLocaleString('en-GB');
        const link=counter.closest('a');
        link.title=note;
        link.setAttribute('aria-label',note);
        const caption=link.querySelector('[data-visit-label]');
        if(caption) caption.textContent=`${label}${caption.dataset.visitLabel||''}`;
      }
    } catch {
      for (const counter of counters) {
        counter.textContent='—';
        const link=counter.closest('a');
        link.title='The visit count is temporarily unavailable.';
        link.setAttribute('aria-label','Visit count temporarily unavailable. Read how visits are counted.');
      }
    }
  };
  doc.addEventListener('visibilitychange',update);
  void update();
}
