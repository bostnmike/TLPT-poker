'use client';
import {useEffect,useRef,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import type {Payment} from '@/lib/register-types';
import {paymentMethodLabel} from '@/lib/payment-methods.mjs';
import {nextScanDelay,receiptInbox,scanSummary,WATCH_ATTEMPTS} from '@/lib/receipt-watch.mjs';
import './receipt-watch.css';

type Props={
 eventId:string; title:string; payments:Payment[]; busy:boolean; inBatch:boolean;
 money:(cents:number)=>string; time:(date:string)=>string;
 name:(p:Payment)=>string; review:(p:Payment)=>void; refresh:()=>Promise<unknown>;
};
const states:Record<string,string>={review:'Needs review',linked:'Matched',confirmed:'Confirmed',ignored:'Excluded',void:'Voided'};
export default function ReceiptWatch({eventId,title,payments,busy,inBatch,money,time,name,review,refresh}:Props){
 const [visible,setVisible]=useState(false),[all,setAll]=useState(false);
 const [attempt,setAttempt]=useState(0),[message,setMessage]=useState(''),[checking,setChecking]=useState(false);
 const active=useRef<AbortController|null>(null);
 const timer=useRef<number|undefined>(undefined);
 const inbox=receiptInbox(eventId,payments);
 function cancel(){
  window.clearTimeout(timer.current);
  active.current?.abort();active.current=null;
 }
 function stop(){cancel();setAttempt(0);setChecking(false);}
 useEffect(()=>{
  function pause(){if(document.visibilityState==='hidden'&&active.current){stop();setMessage('Extra checks stopped when Cashier went into the background.');}}
  document.addEventListener('visibilitychange',pause);
  return ()=>{document.removeEventListener('visibilitychange',pause);cancel();};
 },[]);
 function start(){
  if(active.current||document.visibilityState!=='visible')return;
  setVisible(true);setMessage('');setAll(false);
  const task=new AbortController(),started=Date.now();
  active.current=task;
  let imported=0;
  async function scan(number:number){
   if(task.signal.aborted)return;
   if(document.visibilityState!=='visible'||Date.now()-started>=60000){stop();return;}
   const lastStart=Date.now();
   setAttempt(number);setChecking(true);
   let retry=true;
   const request=new AbortController(),abort=()=>request.abort();
   task.signal.addEventListener('abort',abort,{once:true});
   const timeout=window.setTimeout(abort,26000);
   try{
    const response=await fetch('/api/venmo-check',{method:'POST',signal:request.signal});
    const result=await response.json() as {error?:string;noEvents?:boolean;imported?:number};
    if(task.signal.aborted)return;
    if(!response.ok){
     retry=response.status===429||response.status===409||response.status>=500;
     setMessage(result.error||'Could not check payments.');
    }else{
     retry=!result.noEvents;
     imported+=result.imported||0;
     setMessage(scanSummary(result,imported));
    }
   }catch{
    if(!task.signal.aborted)setMessage('Could not verify this scan. The scheduled reader may still finish.');
   }finally{
    window.clearTimeout(timeout);task.signal.removeEventListener('abort',abort);
   }
   if(task.signal.aborted)return;
   setChecking(false);
   // The normal register refresh catches simultaneous timer or on-demand imports.
   await refresh();
   if(task.signal.aborted)return;
   const delay=retry?nextScanDelay(started,lastStart,number,Date.now()):null;
   if(delay===null){stop();return;}
   timer.current=window.setTimeout(()=>void scan(number+1),delay);
  }
  void scan(1);
 }
 return <>
  <div className="mail-actions">
   <button type="button" onClick={attempt?stop:start}><RefreshCw aria-hidden="true"/>{attempt?'Stop extra checks':'Check Payments Now'}</button>
   <button type="button" aria-expanded={visible} aria-controls={visible?"receipt-inbox":undefined} onClick={()=>setVisible(!visible)}>
    {visible?'Hide receipts':'Email receipts'} · {inbox.rows.length}{inbox.open>0?' ('+inbox.open+' open)':''}
   </button>
  </div>
  <div role="status" className="mail-status">
   {attempt>0&&<b>{checking?'Checking Gmail':'Watching for late receipts'} · {attempt} of {WATCH_ATTEMPTS} · </b>}
   {message}
  </div>
  {visible&&<section className="mail-panel" id="receipt-inbox" aria-label="Email receipts">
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
   <small>Matching an email to a manual payment adds $0. The regular minute check continues.</small>
  </section>}
 </>;
}
