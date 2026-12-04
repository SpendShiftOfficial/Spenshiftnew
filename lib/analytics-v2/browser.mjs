// First-party browser collector. No persistent visitor identifier.
import {basicAllowed,campaignCategory,sourceCategory,pages,makeRecorder,makeAuditRun,validEvent,browserCategory} from './core.mjs';
import {decodePreference,privacyBlocked,stopPrivacyDocument,clearPrivacyFailureAfterSave} from './privacy-runtime.mjs';
import {createDelivery} from './delivery.mjs';
const preferenceKey='spendshift_privacy_v2',legacyKey='spendshift_cookie_consent';
export function browserCollector({enabled=false,noticeVisible=()=>false}={}){
 let blocked=false;
 function state(){try{
  const storage=window.localStorage,decoded=decodePreference(storage.getItem(preferenceKey)),legacy=storage.getItem(legacyKey);
  return {enabled:enabled&&!blocked&&!privacyBlocked(),noticeVisible:noticeVisible()===true,readable:true,storageOK:decoded.ok&&[null,'granted','denied'].includes(legacy),legacy,pref:decoded.pref};
 }catch{return {enabled:false,noticeVisible:false,readable:false,storageOK:false,legacy:null,pref:null};}}
 const allowed=()=>basicAllowed(state());
 const eligibleAfterNotice=()=>basicAllowed({...state(),noticeVisible:true});
 const send=(event,signal)=>fetch('/api/analytics-v2',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',keepalive:true,redirect:'error',signal});
 const visible=()=>document.visibilityState==='visible'&&!document.prerendering;
 const delivery=createDelivery({allowed,valid:validEvent,send,context:()=>location.pathname,visible});
 const recorder=makeRecorder({allowed,send:delivery.offer});
 // Cancelling a pending retry does not retract an already transmitted event.
 const cancel=()=>delivery.cancelRetries();
 window.addEventListener?.('storage',cancel);
 window.addEventListener?.('pagehide',cancel);
 document.addEventListener?.('visibilitychange',cancel);
 function dispose(){delivery.dispose();window.removeEventListener?.('storage',cancel);window.removeEventListener?.('pagehide',cancel);document.removeEventListener?.('visibilitychange',cancel);}
 function withdraw(){blocked=true;cancel();recorder.withdraw();}
 // A disabled-stage choice must never silently become permission for basic statistics.
 // Failure of any preference write stops both first-party categories in this document.
 function fail(){withdraw();stopPrivacyDocument();return false;}
 function choose({analytics,ads,basicOff,transition=false}){
  cancel();
  try{
   const prior=state();
   if(!['unset','granted','denied'].includes(analytics)||!['unset','granted','denied'].includes(ads)||(basicOff!==undefined&&typeof basicOff!=='boolean'))return fail();
   // Repair a malformed choice only by an explicit restrictive all-off action.
   if(!prior.storageOK){
    if(!prior.readable||analytics!=='denied'||basicOff!==true)return fail();
    if(![null,'granted','denied'].includes(prior.legacy)){
     localStorage.setItem(legacyKey,'denied');if(localStorage.getItem(legacyKey)!=='denied')return fail();
    }
   }
   const presented=enabled&&noticeVisible()===true;
   if(basicOff===false&&(!presented||transition!==true))return fail();
   const off=!enabled||basicOff===true?true:basicOff===false?false:privacyBlocked()?true:prior.pref?.basicOff??!presented;
   const pref={version:'2026-11-v2',basicOff:off,legacyTransition:prior.pref?.legacyTransition===true||(presented&&transition===true&&basicOff===false),analytics,ads};
   if(off)withdraw();
   const saved=JSON.stringify(pref);
   localStorage.setItem(preferenceKey,saved);
   if(localStorage.getItem(preferenceKey)!==saved||!clearPrivacyFailureAfterSave())return fail();
   blocked=off;
   return true;
  }catch{return fail();}
 }
 function entry(){if(document.visibilityState!=='visible'||document.prerendering)return;const page=Object.entries(pages).find(([,path])=>path===location.pathname)?.[0];if(!page||!allowed())return;const source=sourceCategory(document.referrer,location.origin,location.search);const device=innerWidth<600?'mobile':innerWidth<1024?'tablet':'desktop';const ua=navigator.userAgent;const browser=browserCategory(ua);if(source!==null)recorder.record({v:2,event:'site_entry',page,source,campaign:campaignCategory(location.search),device,browser},'site_entry');recorder.record({v:2,event:'public_page_view',page});}
 function audit(){const scoped=makeRecorder({allowed,send:delivery.offer});const run=makeAuditRun(e=>scoped.record(e));return {...run,reset(){run.reset();scoped.reset();}};}
 function emit(event){return delivery.offer(event);}
 return {allowed,eligibleAfterNotice,state,choose,withdraw,entry,record:recorder.record,audit,emit,cancelRetries:cancel,dispose,navigationGrace:delivery.navigationGrace,health:delivery.health};
}
