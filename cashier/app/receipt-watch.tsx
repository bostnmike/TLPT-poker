'use client';
import {useEffect,useRef,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import type {Payment} from '@/lib/register-types';
import {paymentMethodLabel} from '@/lib/payment-methods.mjs';
import {startReceiptChecks,receiptInbox,scanSummary} from '@/lib/receipt-watch.mjs';
import './receipt-watch.css';

type Props={
 eventId:string; title:string; payments:Payment[]; busy:boolean; inBatch:boolean;
 inboxWorkspace:boolean; onShowInbox:()=>void;
 money:(cents:number)=>string; time:(date:string)=>string;
 name:(p:Payment)=>string; review:(p:Payment)=>void; refresh:()=>Promise<unknown>;
};
const states:Record<string,string>={review:'Needs review',linked:'Matched',confirmed:'Confirmed',ignored:'Excluded',void:'Voided'};
export default function ReceiptWatch({eventId,title,payments,busy,inBatch,money,time,name,review,refresh,inboxWorkspace,onShowInbox}:Props){
 const [visible,setVisible]=useState(false),[all,setAll]=useState(false);
 const [message,setMessage]=useState(''),[checking,setChecking]=useState(false);
 const [warning,setWarning]=useState(''),[lastSuccess,setLastSuccess]=useState('');
 const checks=useRef<ReturnType<typeof startReceiptChecks>|null>(null);
 const latestRefresh=useRef(refresh);
 useEffect(()=>{latestRefresh.current=refresh;},[refresh]);
 const inbox=receiptInbox(eventId,payments);
 useEffect(()=>{
  const watcher=startReceiptChecks({
   refresh:()=>latestRefresh.current(),
   onResult:(result:any,manual:boolean)=>{
    setChecking(false);
    const problem=result.noEvents||result.failed?.length||result.partial||result.scheduleStale||result.unverified||
     !result.providers?.includes('venmo')||!result.providers?.includes('paypal');
    setWarning(problem?scanSummary(result):'');
    if(!problem)setLastSuccess(new Date().toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',second:'2-digit'}));
    setMessage(!problem&&(manual||result.imported)?scanSummary(result):'');
   },
   onError:(error:string)=>{setChecking(false);setWarning(error);setMessage('');}
  });
  checks.current=watcher;
  return ()=>{watcher.stop();checks.current=null;};
 },[eventId]);
 function checkNow(){
  if(inboxWorkspace)setVisible(true);
  setMessage('');setAll(false);setChecking(true);
  checks.current?.checkNow();
 }
 const inboxVisible=inboxWorkspace&&visible;
 function toggleInbox(){
  if(inboxVisible){setVisible(false);return;}
  setVisible(true);
  onShowInbox();
 }
 return <>
  <div className="mail-actions">
   <button type="button" onClick={checkNow} disabled={checking}><RefreshCw aria-hidden="true"/>{checking?'Checking Gmail…':'Check Payments Now'}</button>
   <button type="button" aria-expanded={inboxVisible} aria-controls={inboxVisible?"receipt-inbox":undefined} onClick={toggleInbox}>
    {inboxVisible?'Hide receipts':'Email receipts'} · {inbox.rows.length}
   </button>
  </div>
  <div className="mail-status">
   <b>Venmo + PayPal · Auto-check every 15 seconds</b>
   {lastSuccess&&<span> · Last successful check {lastSuccess} ET</span>}
   <div role="status">{warning||message}</div>
  </div>
  {inboxVisible&&<section className="mail-panel" id="receipt-inbox" aria-label="Email receipts">
   <header><h2>{title}</h2><strong>{inbox.open} to review</strong></header>
   <p>Venmo {inbox.venmo} · PayPal {inbox.paypal} · Newest first · Includes payments without a QR note.{inbox.unclassified>0?' Choose an item for '+inbox.unclassified+' unclassified receipt'+(inbox.unclassified===1?'.':'s.'):''}</p>
   {inBatch&&inbox.open>0&&<p>Use Open receipts in the batch below. Your selections are preserved.</p>}
   {!inbox.rows.length&&<p>No imported emails for this game yet. Check the game tab and verify funds in the payment app before entering anything manually.</p>}
   {inbox.rows.slice(0,all?undefined:4).map((p:Payment)=>{
    const display=name(p);
    return <div key={p.id} className="mail-row">
     <div><b>{display}</b>{p.payer!==display&&<small>From {p.payer}</small>}
      <small>{paymentMethodLabel(p.method)} · {time(p.received_at)}{!p.event_id?' · Choose event':''}</small>
     </div>
     <b>{money(p.cents)}</b>
     {p.status==='review'&&!inBatch?<button disabled={busy} onClick={()=>review(p)}>Review</button>:<span>{states[p.status]}</span>}
    </div>;
   })}
   {inbox.rows.length>4&&<button onClick={()=>setAll(!all)}>{all?'Show fewer':'Show all '+inbox.rows.length+' receipts'}</button>}
   <small>Matching an email to a manual payment adds $0. The one-minute reader stays on as backup.</small>
  </section>}
 </>;
}
