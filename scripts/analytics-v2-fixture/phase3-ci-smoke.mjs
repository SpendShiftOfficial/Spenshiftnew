import test from 'node:test';
import assert from 'node:assert/strict';
import {createDelivery,OUTCOME_HEADER} from '../../lib/analytics-v2/delivery.mjs';
import {makeRecorder,validEvent,browserCategory} from '../../lib/analytics-v2/core.mjs';
import {createIngestion} from '../../lib/analytics-v2/ingest.mjs';
import {observeForegroundIntersection} from '../../lib/analytics-v2/offer-visibility.mjs';
import {campaignCategory,sourceCategory} from '../../lib/analytics-v2/core.mjs';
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
test('navigation waits for acceptance, without a second send',async()=>{
 let complete,n=0;const d=createDelivery({allowed:()=>true,valid:validEvent,send:()=>{n++;return new Promise(r=>{complete=r;});}});
 assert.equal(d.navigationGrace(),null);d.offer(event);const grace=d.navigationGrace();assert.ok(grace);let ended=false;grace.then(()=>{ended=true;});await Promise.resolve();assert.equal(ended,false);complete(new Response(null,{status:204,headers:{[OUTCOME_HEADER]:'accepted'}}));await grace;assert.equal(n,1);assert.equal(d.health().accepted,1);
});
test('navigation grace is bounded even when the network never acknowledges',async()=>{
 const d=createDelivery({allowed:()=>true,valid:validEvent,send:()=>new Promise(()=>{}),ackTimeoutMs:500});d.offer(event);const t=Date.now();await d.navigationGrace();assert.ok(Date.now()-t<1000);assert.equal(d.health().offered,1);await settle(d);assert.equal(d.health().retried,0);
});
test('withdrawal releases navigation grace and prevents retries',async()=>{
 let allowed=true,complete,n=0;const d=createDelivery({allowed:()=>allowed,valid:validEvent,send:()=>{n++;return new Promise(r=>{complete=r;});}});d.offer(event);const grace=d.navigationGrace();allowed=false;d.cancelRetries();await grace;assert.equal(d.navigationGrace(),null);complete(new Response(null,{status:429,headers:{[OUTCOME_HEADER]:'retryable'}}));await settle(d);assert.equal(n,1);
});
test('approved marketing labels stay coarse and do not infer paid conversions',()=>{
 for(const label of ['instagram','facebook','tiktok','google'])assert.equal(sourceCategory('',origin,'?utm_source='+label+'&utm_campaign=organic_social'),label);
 assert.equal(sourceCategory('https://www.google.com.au/',origin,''),'google');assert.equal(sourceCategory('',origin,''),'direct_or_unknown');assert.equal(campaignCategory('?utm_campaign=organic_social'),'none_or_unknown');assert.equal(campaignCategory('?utm_campaign=meta_founder_v2'),'none_or_unknown');
});
