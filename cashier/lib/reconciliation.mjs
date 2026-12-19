import {remainingCoverage} from './batch-payments.mjs';
import {hasEmailReceipts} from './payment-methods.mjs';
import {newestPayments} from './players.mjs';
import {buildRsvpChecklist,paymentCanBelongTo} from './rsvp.mjs';
import {resolvePaymentPlayer,payerKey} from './venmo-aliases.mjs';
import {paymentKinds} from './events.mjs';

const isManual=p=>p.source_id.startsWith('manual:');
const distance=(a,b)=>Math.abs(Date.parse(a.received_at)-Date.parse(b.received_at));
const hasEntry=p=>paymentKinds(p.kind).includes('entry');
const pairId=(a,b)=>JSON.stringify([a,b].map(p=>[p.id,p.updated_at]).sort());

// A receipt is never money owed. Only confirmed sales contribute to collections.
export function reconcile(event,payments,links,players,aliases=[]){
 const live=newestPayments(payments.filter(p=>!event.historyClearedAt&&
  (p.status==='review'?paymentCanBelongTo(p,event.id):p.status==='confirmed'&&p.event_id===event.id)));
 const receipts=live.filter(p=>p.status==='review');
 const manual=live.filter(p=>p.status==='confirmed'&&isManual(p)&&hasEmailReceipts(p.method));
 const balance=new Map(manual.map(p=>[p.id,remainingCoverage(p,links)]));
 const waiting=manual.filter(p=>balance.get(p.id)>0);
 const people=new Map(live.map(p=>{
  const profile=resolvePaymentPlayer(p,players,aliases);
  const name=payerKey(p.player||p.payer);
  return [p.id,profile?'id:'+profile.slug:name?'name:'+name:''];
 }));
 const same=(a,b)=>!!people.get(a.id)&&people.get(a.id)===people.get(b.id);
 const matches=new Map(),sources=new Map();
 for(const receipt of receipts){
  const choices=waiting.filter(p=>p.method===receipt.method);
  const score=p=>(same(receipt,p)?2:0)+(balance.get(p.id)===receipt.cents?1:0);
  choices.sort((a,b)=>score(b)-score(a)||distance(a,receipt)-distance(b,receipt));
  matches.set(receipt.id,choices);
  for(const target of choices){
   if(!sources.has(target.id))sources.set(target.id,[]);
   sources.get(target.id).push(receipt);
  }
 }
 for(const target of waiting){
  const score=p=>(same(target,p)?2:0)+(p.cents===balance.get(target.id)?1:0);
  sources.get(target.id)?.sort((a,b)=>score(b)-score(a)||distance(target,a)-distance(target,b));
 }
 // Suggest only an unambiguous, reciprocal player/provider/balance match.
 const suggestions=new Map();
 for(const receipt of receipts){
  const exact=matches.get(receipt.id).filter(t=>same(receipt,t)&&balance.get(t.id)===receipt.cents);
  if(exact.length!==1||!receipt.event_id||!people.get(receipt.id)?.startsWith('id:'))continue;
  const [target]=exact;
  if(receipt.kind!=='unknown'&&receipt.kind!==target.kind&&balance.get(target.id)===target.cents)continue;
  if(sources.get(target.id).filter(r=>same(r,target)&&r.cents===receipt.cents).length===1)
   suggestions.set(receipt.id,target);
 }
 const coveredBy=new Map();
 for(const link of links){
  if(!coveredBy.has(link.payment_id))coveredBy.set(link.payment_id,new Set());
  coveredBy.get(link.payment_id).add(link.receipt_id);
 }
 const duplicates=[],groups=new Map();
 for(const row of live){
  const id=people.get(row.id);
  if(!id)continue;
  if(!groups.has(id))groups.set(id,[]);
  const group=groups.get(id);
  for(const other of group){
   // Allocations of a single email are separate shares, not duplicate sales.
   if([...coveredBy.get(row.id)||[]].some(r=>coveredBy.get(other.id)?.has(r)))continue;
   const confirmed=row.status==='confirmed'&&other.status==='confirmed';
   const sameAmount=row.cents===other.cents;
   const near=distance(row,other)<=10*60*1000;
   const repeatedEntry=hasEntry(row)&&hasEntry(other);
   const sameKind=row.kind===other.kind||[row.kind,other.kind].includes('unknown');
   const email=row.status==='review'?row:other.status==='review'?other:null;
   const recorded=email===row?other:row;
   const canLink=email&&recorded.status==='confirmed'&&balance.get(recorded.id)>0&&email.method===recorded.method;
   // An open email matching an uncovered entry belongs in the match queue.
   if(canLink)continue;
   const mixed=isManual(row)!==isManual(other);
   if(!repeatedEntry&&!(sameAmount&&sameKind&&(near||mixed)))continue;
   const reason=repeatedEntry?'Two buy-ins for one player':
    row.method!==other.method?'Same amount, different methods':
    mixed?'Same amount on an email and a manual entry':'Same amount within 10 minutes';
   duplicates.push({id:pairId(row,other),a:other,b:row,reason,confirmed});
  }
  group.push(row);
 }
 const due=event.savedOnly||event.historyClearedAt?[]:buildRsvpChecklist(event,live,players,aliases).rows.filter(r=>!r.entryPaid);
 return {receipts,waiting,balance,matches,sources,suggestions,duplicates,due,same,
  pendingCents:receipts.reduce((n,p)=>n+p.cents,0),
  waitingCents:waiting.reduce((n,p)=>n+balance.get(p.id),0)};
}
