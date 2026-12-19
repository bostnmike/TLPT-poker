'use client';
import {useState} from 'react';
import {ArrowRightLeft,CheckCheck,ChevronDown,Copy,Inbox,MailClock,Users} from 'lucide-react';
import type {Payment} from '@/lib/register-types';
import type {reconcile} from '@/lib/reconciliation.mjs';
import {paymentMethodLabel} from '@/lib/payment-methods.mjs';
import {MAX_BATCH_GROUPS} from '@/lib/batch-payments.mjs';
import PlayerAvatar from './player-avatar';
import './reconciliation.css';

type Model=ReturnType<typeof reconcile>;
type Props={
 model:Model; eventId:string; busy:boolean;
 money:(n:number)=>string; time:(s:string)=>string; label:(p:Payment)=>string;
 identity:(p:Payment)=>{name:string;image?:string};
 onReview:(p:Payment,player?:string)=>void;
 onRecord:(player:string)=>void;
 onBatch:(payments:Payment[],target?:Payment|null)=>void;
};
type Tab='inbox'|'manual'|'duplicates'|'due';
const total=(rows:Payment[])=>rows.reduce((sum,row)=>sum+row.cents,0);
function dismissed(key:string):string[]{
 try{const ids=JSON.parse(sessionStorage.getItem(key)||'[]');return Array.isArray(ids)?ids:[];}catch{return [];}
}
export default function Reconciliation({model,eventId,busy,money,time,label,identity,onReview,onRecord,onBatch}:Props){
 const {receipts,waiting,balance,matches,sources,suggestions,duplicates,due}=model;
 const key='tlpt:separate:'+eventId;
 const [separate,setSeparate]=useState(()=>dismissed(key));
 const [choice,setChoice]=useState<Tab|'closed'|null>(null);
 const [expanded,setExpanded]=useState(false);
 const [showAll,setShowAll]=useState(false);
 const flagged=duplicates.filter(pair=>!separate.includes(pair.id));
 const marked=duplicates.length-flagged.length;
 const alerts=new Set(flagged.flatMap(pair=>[pair.a.id,pair.b.id]));
 const active=choice??(receipts.length?'inbox':flagged.length?'duplicates':waiting.length?'manual':'closed');
 const tabs=[
  {id:'inbox',title:'Open receipts',amount:money(model.pendingCents)+' to review',count:receipts.length,Icon:Inbox},
  {id:'manual',title:'Awaiting email',amount:money(model.waitingCents)+' unmatched',count:waiting.length,Icon:MailClock},
  {id:'duplicates',title:'Duplicates',amount:flagged.length?'Possible pairs':'No flags',count:flagged.length,Icon:Copy},
  {id:'due',title:'Buy-ins due',amount:'RSVP check-in',count:due.length,Icon:Users},
 ] as const;
 function select(id:Tab){setChoice(id===active?'closed':id);setExpanded(false);setShowAll(false);}
 function togglePair(id:string){
  const next=separate.includes(id)?separate.filter(s=>s!==id):[...separate,id];
  setChoice('duplicates');setSeparate(next);
  try{sessionStorage.setItem(key,JSON.stringify(next));}catch{/* Keep the current view usable without storage. */}
 }
 const limit=expanded?Infinity:4;
 const pairs=showAll?duplicates:flagged;
 const count=active==='duplicates'?pairs.length:tabs.find(t=>t.id===active)?.count||0;
 function summary(p:Payment){
  const who=identity(p),review=p.status==='review',manual=p.source_id.startsWith('manual:');
  return <div className="rec-person">
   <PlayerAvatar {...who}/>
   <div><strong>{who.name}</strong>
    <small>{paymentMethodLabel(p.method)} · {time(p.received_at)} · {review?'Email':manual?'Manual':'Confirmed email'}</small>
    {p.payer&&who.name!==p.payer&&<small>From {p.payer}</small>}
    <small>{!p.event_id?'Choose event':p.kind==='unknown'?'Unclassified':label(p)}</small>
    {review&&p.note&&<small className="rec-note">{p.note}</small>}
   </div>
   <div className="rec-money"><b>{money(p.cents)}</b><small>{review?'Not counted':'Counted'}</small></div>
  </div>;
 }
 function queueRow(row:Payment,manual:boolean){
  const options:Payment[]=(manual?sources:matches).get(row.id)||[];
  const suggested:Payment|undefined=manual?options.find(r=>suggestions.get(r.id)?.id===row.id):suggestions.get(row.id);
  const target=manual?row:suggested;
  const receipt=manual?suggested:row;
  const outstanding=balance.get(row.id)??0;
  return <article key={row.id} className="rec-line" aria-label={identity(row).name+' · '+money(row.cents)+' · '+time(row.received_at)}>
   {summary(row)}
   <div className="rec-context">
    {alerts.has(row.id)&&<button className="rec-alert" onClick={()=>select('duplicates')}>Possible duplicate</button>}
    {manual&&outstanding<row.cents&&<b>{money(outstanding)} still unmatched</b>}
    {suggested&&target&&receipt?<><b className="rec-suggestion">Suggested match</b>
     <small>{manual?receipt.payer:identity(target).name} · {manual?'Email':label(target)} · {time(suggested.received_at)}</small>
     <small>{money(receipt.cents)} matches the {(balance.get(target.id)??target.cents)<target.cents?'remaining balance':'amount'}</small></>:
     options.length?<><b>{options.length} {manual?(options.length===1?'open receipt':'open receipts'):(options.length===1?'manual entry':'manual entries')}</b>
     <small>{options.length===1?<>{identity(options[0]).name} · {money(manual?options[0].cents:balance.get(options[0].id)??0)} · {time(options[0].received_at)}</>:'Check the payer, time and amount.'}</small></>:<small>{manual?'No open '+paymentMethodLabel(row.method)+' email.':'No unmatched manual entry for this provider.'}</small>}
   </div>
   <div className="rec-actions">
    {suggested&&target&&receipt?<button disabled={busy} className="primary" onClick={()=>onBatch([receipt],target)}><ArrowRightLeft/>Match</button>:
     !manual&&options.length>0?<button disabled={busy} onClick={()=>onBatch([row],null)}>Find match</button>:null}
    <button className={!manual&&!options.length?'primary':''} disabled={busy} onClick={()=>onReview(row)}>{manual?'Correct':'Review'}</button>
   </div>
   {manual&&options.length>0&&<details className="rec-picker"><summary>Choose receipt ({options.length})</summary>
    {options.map(r=><button key={r.id} disabled={busy} onClick={()=>onBatch([r],row)}>
     {r.payer} · {money(r.cents)} · {time(r.received_at)}{!r.event_id?' · Choose event':''}{r.cents>outstanding?' · Split':''}
    </button>)}
   </details>}
  </article>;
 }
 return <section className="reconciliation" aria-label="Reconciliation">
  <header><h2>Reconciliation</h2>
   {receipts.length>0&&<button disabled={busy} onClick={()=>onBatch(receipts.slice(0,MAX_BATCH_GROUPS))}>{receipts.length===1?"Split or match":"Review multiple · "+Math.min(receipts.length,MAX_BATCH_GROUPS)}</button>}
  </header>
  <div className="rec-tabs" role="group" aria-label="Reconciliation queues">
   {tabs.map(({id,title,count,amount,Icon})=><button key={id} className={'rec-tab '+id+(count?' has-flags':'')} aria-expanded={active===id} aria-controls="rec-panel" onClick={()=>select(id)}>
    <span><Icon aria-hidden="true"/>{title}</span><b>{count}</b><small>{amount}</small>
   </button>)}
  </div>
  <div id="rec-panel" hidden={active==='closed'}>
   {active==='inbox'&&<>
    <p className="rec-guide">{receipts.length?'Newest first. Match a recorded payment to avoid counting it twice. Review a new payment to count it.':'No receipts waiting for review.'}</p>
    {receipts.slice(0,limit).map((p:Payment)=>queueRow(p,false))}
   </>}
   {active==='manual'&&<>
    <p className="rec-guide">{waiting.length?'These payments already count. Match only the remaining amount. Cash and Apple Cash need no email.':'All manual Venmo and PayPal payments have receipts.'}</p>
    {waiting.slice(0,limit).map((p:Payment)=>queueRow(p,true))}
   </>}
   {active==='duplicates'&&<>
    <div className="rec-guide">{flagged.length?'Compare both records before making a correction. Marking a pair separate hides the warning for this session only.':'No possible duplicates waiting for review.'}
     {marked>0&&<button onClick={()=>{setShowAll(!showAll);setExpanded(false);}}>{showAll?'Hide separate':'Show separate'} ({marked})</button>}
    </div>
    {pairs.slice(0,limit).map(pair=><article key={pair.id} className="rec-pair">
      <div className="rec-reason"><b>{pair.reason}</b><span>{money(total([pair.a,pair.b].filter(p=>p.status==='confirmed')))} counted</span></div>
      {[pair.a,pair.b].map(p=><div className="rec-side" key={p.id}>{summary(p)}
       <button disabled={busy} onClick={()=>onReview(p)}>{p.status==='review'?'Review':'Correct'}</button>
      </div>)}
      <button className="rec-separate" onClick={()=>togglePair(pair.id)}><CheckCheck/>{separate.includes(pair.id)?'Restore warning':'Separate payments'}</button>
    </article>)}
   </>}
   {active==='due'&&<>
    <p className="rec-guide">{due.length?'Players who RSVP’d yes and have no confirmed buy-in. Check any open receipts before recording a payment.':'No outstanding RSVP buy-ins listed.'}</p>
    {due.slice(0,limit).map(r=><article key={r.id} className="rec-due"><PlayerAvatar name={r.name} image={r.image}/><strong>{r.name}</strong>
     {r.pending.length>0&&<button disabled={busy} onClick={()=>r.pending.length===1?onReview(r.pending[0],r.name):onBatch(r.pending)}>Review {r.pending.length}</button>}
     <button disabled={busy} onClick={()=>onRecord(r.name)}>Record buy-in</button>
    </article>)}
   </>}
   {count>4&&<button className="rec-more" onClick={()=>setExpanded(!expanded)}><ChevronDown/>{expanded?'Show fewer':'Show all '+count}</button>}
  </div>
 </section>;
}
