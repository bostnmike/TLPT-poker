import {newestPayments} from './players.mjs';
import {paymentCanBelongTo} from './rsvp.mjs';
import {paymentMethodLabel} from './payment-methods.mjs';

// A manual scan may return zero even when the timer just imported the receipt.
// Use the ledger as the source for the selected event, regardless of note or item.
export function receiptInbox(eventId,payments){
 const rows=newestPayments(payments.filter(p=>eventId&&p.source_id.startsWith('gmail:')&&
  ['venmo','paypal'].includes(p.method)&&paymentCanBelongTo(p,eventId)&&
  ['review','confirmed','linked','ignored','void'].includes(p.status)));
 const incoming=rows.filter(p=>p.status==='review');
 return {rows,open:incoming.length,unclassified:incoming.filter(p=>p.kind==='unknown').length,
  venmo:rows.filter(p=>p.method==='venmo').length,paypal:rows.filter(p=>p.method==='paypal').length};
}

export function scanSummary(result){
 if(result.noEvents)return 'No open game to check. Refresh events.';
 const checked=new Set(result.providers||[]);
 const summary=['venmo','paypal'].map(provider=>{
  const ok=checked.has(provider)&&!result.failed?.includes(provider);
  return paymentMethodLabel(provider)+(ok?' checked.':' unavailable.');
 });
 if(result.imported)summary.push(result.imported+' imported across all games.');
 else if(checked.size)summary.push('No new imports this check.');
 if(result.existing)summary.push(result.existing+' already recorded or waiting for review.');
 if(result.unverified)summary.push(result.unverified+' unverified. Check the payment app before recording manually.');
 if(result.outside)summary.push(result.outside+' outside active games.');
 if(result.partial)summary.push('Search incomplete. The reader will retry.');
 if(result.scheduleStale)summary.push('Event schedule could not be refreshed.');
 return summary.join(' ');
}

// The Worker enforces the interval for all devices together. A response can
// be a scan result or just the end of a wait. No polling job lives on the server.
export function startReceiptChecks({fetcher=fetch,onResult,onError,refresh,setTimer=setTimeout,clearTimer=clearTimeout}){
 let stopped=false,pending=null,timer,failures=0;
 function schedule(delay){
  if(stopped)return;
  clearTimer(timer);
  timer=setTimer(()=>void check(false),delay);
 }
 function stop(){
  stopped=true;
  clearTimer(timer);
  pending?.abort();
 }
 async function check(manual){
  if(stopped)return;
  clearTimer(timer);
  const controller=new AbortController();
  pending=controller;
  const timeout=setTimer(()=>controller.abort(),28000);
  let delay=0;
  try{
   const response=await fetcher('/api/venmo-check'+(manual?'':'?auto=1'),{method:'POST',signal:controller.signal,cache:'no-store'});
   if(stopped||pending!==controller)return;
   if(response.status===401||response.status===403){
    onError('Sign in again, then use Check Payments Now to resume.');
    // Respect the register's sign-in flow for an in-progress batch.
    void refresh();
    return;
   }
   const result=await response.json();
   if(stopped||pending!==controller)return;
   if(response.ok&&result.readyForNextCheck===true){
    // The server finished waiting. Reauthenticate and compete for the slot.
    failures=0;
   }else if(response.ok){
    failures=0;
    onResult(result,manual);
    void refresh();
    // Protect a cached client against an older server during a rollback.
    if(!manual&&result.autoIntervalMs!==15000)delay=15000;
   }else if(response.status===429||response.status===409){
    if(manual||response.status===409)onError(result.error||'Another check is running.');
    void refresh();
    delay=manual?0:15000;
   }else throw Error('Check unavailable');
  }catch{
   if(stopped||pending!==controller)return;
   failures++;
   delay=Math.min(failures,4)*15000;
   onError('Payment check unavailable. Retrying in '+delay/1000+' seconds.');
  }finally{
   clearTimer(timeout);
   if(pending===controller)pending=null;
  }
  if(stopped)return;
  if(delay)schedule(delay);
  else void check(false);
 }
 void check(false);
 return {stop,checkNow(){
  if(stopped)return;
  pending?.abort();
  void check(true);
 }};
}
