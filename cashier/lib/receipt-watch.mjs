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

export function scanSummary(result,imported=result.imported||0){
 if(result.noEvents)return 'No open game to check. Refresh events.';
 const checked=new Set(result.providers||[]);
 const summary=['venmo','paypal'].map(provider=>{
  const ok=checked.has(provider)&&!result.failed?.includes(provider);
  return paymentMethodLabel(provider)+(ok?' checked.':' unavailable.');
 });
 if(imported)summary.push(imported+' imported during this watch across all games.');
 else if(checked.size)summary.push('No new imports this check.');
 if(result.existing)summary.push(result.existing+' already recorded or waiting for review.');
 if(result.unverified)summary.push(result.unverified+' unverified. Check the payment app before recording manually.');
 if(result.outside)summary.push(result.outside+' outside active games.');
 if(result.partial)summary.push('Search incomplete. The reader will retry.');
 if(result.scheduleStale)summary.push('Event schedule could not be refreshed.');
 return summary.join(' ');
}

// Bound extra calls to one short check-in window. The service enforces a
// shared 12-second minimum across all devices. Never overlap slow scans.
export const WATCH_ATTEMPTS=4;
export function nextScanDelay(started,lastStart,attempt,now){
 if(attempt>=WATCH_ATTEMPTS||now>=started+60000)return null;
 const next=Math.max(lastStart+15000,now);
 return next<started+60000?next-now:null;
}
