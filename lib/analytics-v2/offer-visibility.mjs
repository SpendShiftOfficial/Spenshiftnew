// Existing upgrade_offer_view observation only. No storage or network access.
// Refresh the intersection observation on foreground return. Do not replay a
// stale background callback or count an offer that no longer intersects.
export function observeForegroundIntersection(target,onIntersection,{doc=globalThis.document,Observer=globalThis.IntersectionObserver}={}){
 const noop=()=>{};
 if(!target||!doc||typeof Observer!=='function'||typeof onIntersection!=='function')return noop;
 let current=null,closed=false;
 const foreground=()=>doc.visibilityState==='visible'&&!doc.prerendering;
 function stop(){const previous=current;current=null;try{previous?.disconnect();}catch{}}
 function refresh(){
  stop();if(closed||!foreground())return;
  try{
   const observer=new Observer(entries=>{
    if(closed||observer!==current||!foreground())return;
    if(entries.some(entry=>entry.target===target&&entry.isIntersecting)){
     // The caller still enforces existing measurement eligibility and dedup.
     try{onIntersection();}catch{}
    }
   });
   current=observer;observer.observe(target);
  }catch{stop();}
 }
 try{doc.addEventListener('visibilitychange',refresh);refresh();}
 catch{stop();}
 return ()=>{closed=true;try{doc.removeEventListener('visibilitychange',refresh);}catch{}stop();};
}
