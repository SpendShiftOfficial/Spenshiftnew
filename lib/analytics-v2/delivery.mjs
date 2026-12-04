// Isolated candidate. No identifiers, storage, background sync, or extra telemetry.
// A boolean offer result means scheduled, NOT stored. Only an explicit post-commit
// acknowledgement is evidence of acceptance. Never retry an ambiguous commit.
export const OUTCOME_HEADER='X-SS-Metric-Outcome';
export function classifyDelivery(response){
 const status=response?.status;
 const outcome=response?.headers?.get?.(OUTCOME_HEADER);
 if(status===204&&outcome==='accepted')return 'accepted';
 if(status===204&&(outcome==='disabled'||outcome==='discarded'))return outcome;
 if(status===429&&outcome==='retryable')return 'retryable'; // app explicitly refused before dispatch
 if(status===429&&outcome==='limited')return 'limited'; // daily capacity, terminal
 if([400,403,405,413,415].includes(status))return 'rejected';
 if(status===429)return 'limited'; // unknown WAF: no retry
 return 'unknown'; // old 204, 5xx, transport errors, ambiguous DB commit
}
export function createDelivery({allowed,valid,send,context=()=>null,visible=()=>true,delay=ms=>new Promise(r=>setTimeout(r,ms)),maxPending=64,ackTimeoutMs=10000}={}){
 let generation=0,disposed=false,pending=0;
 const retryWaiters=new Set(),navigationWaiters=new Set();
 const totals={offered:0,accepted:0,disabled:0,discarded:0,limited:0,rejected:0,unknown:0,cancelled:0,retried:0,backpressure:0};
 const permits=()=>{try{return !disposed&&allowed()===true;}catch{return false;}};
 function releaseNavigation(){for(const finish of [...navigationWaiters])finish();}
 function cancelRetries(){generation++;for(const stop of [...retryWaiters])stop();releaseNavigation();}
 // Give already-offered events a brief chance to finish before document unload.
 // Never queue, replay, or wait for an opted-out visitor. Fail open for product navigation.
 function navigationGrace(){
  cancelRetries();
  if(!permits()||!visible()||pending===0)return null;
  return new Promise(resolve=>{
   let timer;const finish=()=>{clearTimeout(timer);navigationWaiters.delete(finish);resolve();};
   navigationWaiters.add(finish);timer=setTimeout(finish,400);
  });
 }
 function dispose(){disposed=true;cancelRetries();}
 async function attempt(event){
  let timer;const controller=typeof AbortController==='function'?new AbortController():null;
  try{
   // A timeout cannot prove that no increment occurred. Free capacity, report
   // unknown, and never resend this event on that basis.
   const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller?.abort();resolve('unknown');},ackTimeoutMs);});
   const request=Promise.resolve(send(event,controller?.signal)).then(classifyDelivery,()=> 'unknown');
   return await Promise.race([request,deadline]);
  }catch{return 'unknown';}finally{clearTimeout(timer);}
 }
 async function waitForRetry(epoch){
  if(epoch!==generation||disposed)return false;
  let stop;
  const cancelled=new Promise(resolve=>{stop=()=>resolve(false);retryWaiters.add(stop);});
  try{return await Promise.race([Promise.resolve(delay(1000)).then(()=>true),cancelled]);}
  finally{retryWaiters.delete(stop);}
 }
 async function deliver(event,epoch,originPath){
  try{
   let outcome=await attempt(event);
   if(outcome==='retryable'){
    // Only this server-defined status guarantees increment was never attempted.
    const waited=await waitForRetry(epoch);
    if(!waited||epoch!==generation||!permits()||!visible()||context()!==originPath){totals.cancelled++;return;}
    totals.retried++;outcome=await attempt(event);
    if(outcome==='retryable')outcome='limited'; // at most two attempts
   }
   totals[outcome]++;
  }catch{totals.unknown++;}finally{pending--;if(pending===0)releaseNavigation();}
 }
 function offer(event){
  try{
   if(!permits()||!valid(event))return false;
   if(pending>=maxPending){totals.backpressure++;return false;}
   const copy=Object.freeze({...event}),originPath=context(),epoch=generation;
   totals.offered++;pending++;void deliver(copy,epoch,originPath);return true;
  }catch{return false;}
 }
 return {offer,cancelRetries,dispose,navigationGrace,health:()=>Object.freeze({...totals,pending})};
}
