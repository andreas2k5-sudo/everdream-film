import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {startVisits} from '../src/visits.js';
import {navigation} from '../scripts/design-templates.mjs';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function page(name='index.html'){
  return new JSDOM(`<body data-page="${name}">${navigation(name,'')}</body>`,{pretendToBeVisual:true}).window.document;
}
test('header shows the shared count with an accessible explanation and no account dependency',async()=>{
  const doc=page();let calls=0;
  const extra=doc.createElement('a');extra.href='privacy.html#visitor-count';extra.innerHTML='<strong data-site-visits>—</strong><span data-visit-label=" to Draconia">visits to Draconia</span>';doc.body.append(extra);
  startVisits({doc,fetcher:async(url,options)=>{
    calls++;assert.equal(url,'/api/visits');assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');
    return Response.json({total:1250,startedAt:'2026-12-05T00:00:00Z'});
  }});
  await tick();assert.equal(doc.querySelector('[data-site-visits]').textContent,'1,250');
  assert.deepEqual([...doc.querySelectorAll('[data-site-visits]')].map(n=>n.textContent),['1,250','1,250']);assert.match(extra.getAttribute('aria-label'),/1,250 estimated visits/);
  const link=doc.querySelector('.header-visit-count');assert.match(link.title,/once per UTC day/);assert.match(link.getAttribute('aria-label'),/1,250 estimated visits/);
  doc.dispatchEvent(new doc.defaultView.Event('visibilitychange'));await tick();assert.equal(calls,1);
});
test('hidden tabs wait to count; administrative and sign-in pages only read the total',async()=>{
  const doc=page();let visible=false,calls=0;
  Object.defineProperty(doc,'visibilityState',{get:()=>visible?'visible':'hidden'});
  startVisits({doc,fetcher:async()=>{calls++;return Response.json({total:1,startedAt:'2026-12-05T00:00:00Z'});}});
  await tick();assert.equal(calls,0);visible=true;doc.dispatchEvent(new doc.defaultView.Event('visibilitychange'));await tick();assert.equal(calls,1);
  for(const name of ['admin.html','login.html','studio.html']){
    startVisits({doc:page(name),fetcher:async(url,options)=>{assert.equal(options.method,'GET');return Response.json({total:1,startedAt:'2026-12-05T00:00:00Z'});}});await tick();
  }
});
test('missing and invalid counts never become a made-up zero or unsafe HTML',async()=>{
  for(const result of [{ok:false},{ok:true,json:async()=>({total:'<img src=x>',startedAt:'today'})}]){
    const doc=page();startVisits({doc,fetcher:async()=>result});await tick();
    assert.equal(doc.querySelector('[data-site-visits]').textContent,'—');assert.match(doc.querySelector('.header-visit-count').title,/unavailable/);
  }
});
