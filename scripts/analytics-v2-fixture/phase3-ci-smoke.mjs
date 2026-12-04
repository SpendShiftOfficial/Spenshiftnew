import test from 'node:test';
import assert from 'node:assert/strict';
import {createDelivery,OUTCOME_HEADER} from '../../lib/analytics-v2/delivery.mjs';
import {makeRecorder,validEvent,browserCategory} from '../../lib/analytics-v2/core.mjs';
import {createIngestion} from '../../lib/analytics-v2/ingest.mjs';
import {observeForegroundIntersection} from '../../lib/analytics-v2/offer-visibility.mjs';
const event={v:2,event:'audit_start'},origin='https://example.invalid';
const req=e=>new Request(origin+'/api/analytics-v2',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(e)});
async function settle(d){for(let i=0;i<200&&d.health().pending;i++)await new Promise(r=>setTimeout(r,5));assert.equal(d.health().pending,0);}
test('accepted only after increment; duplicate scheduling stays at one',async()=>{
 let n=0;const ingest=createIngestion({enabled:true,origin,increment:()=>{n++;return 'accepted';}});
 const d=createDelivery({allowed:()=>true,valid:validEvent,send:e=>ingest(req(e))});
 const r=makeRecorder({allowed:()=>true,send:d.offer});
 assert.equal(r.record(event),true);assert.equal(r.record(event),false);await settle(d);
 assert.equal(n,1);assert.equal(d.health().accepted,1);
});
test('commit acknowledgement lost: never replay ambiguous event',async()=>{
 let n=0;const d=createDelivery({allowed:()=>true,valid:validEvent,send:()=>{n++;throw Error('synthetic network disconnect');}});
 assert.equal(d.offer(event),true);await settle(d);assert.equal(n,1);assert.equal(d.health().unknown,1);assert.equal(d.health().retried,0);
});
test('privacy withdrawal cancels retry',async()=>{
 let n=0,allowed=true;const d=createDelivery({allowed:()=>allowed,valid:validEvent,send:()=>{n++;return new Response(null,{status:429,headers:{[OUTCOME_HEADER]:'retryable'}});},delay:async()=>{allowed=false;}});
 d.offer(event);await settle(d);assert.equal(n,1);assert.equal(d.health().cancelled,1);
});
test('browser classification remains coarse',()=>{assert.equal(browserCategory('Mozilla Instagram Safari/1'),'other_or_unknown');assert.equal(browserCategory('Mozilla CriOS/1 Safari/1'),'chrome');});
test('foreground offer ignores background and stale callback',()=>{
 let count=0,cb;const target={},listeners=new Set(),doc={visibilityState:'hidden',addEventListener:(_,f)=>listeners.add(f),removeEventListener:(_,f)=>listeners.delete(f)};
 class Observer{constructor(f){cb=f;}observe(){}disconnect(){}}
 const end=observeForegroundIntersection(target,()=>count++,{doc,Observer});assert.equal(cb,undefined);
 doc.visibilityState='visible';for(const f of listeners)f();cb([{target,isIntersecting:true}]);assert.equal(count,1);
 doc.visibilityState='hidden';for(const f of listeners)f();cb([{target,isIntersecting:true}]);assert.equal(count,1);end();assert.equal(listeners.size,0);
});
