import {useRef,useState} from 'react';
import PlayerPicker from './player-picker';
import type {Event,Payment} from '@/lib/register-types';
import type {PlayerProfile} from '@/lib/player-directory';
import {paymentKinds} from '@/lib/events.mjs';
import {paymentPortion} from '@/lib/payment-portions.mjs';
import {correctionAllocation} from '@/lib/payment-corrections.mjs';
const labels:Record<string,string>={entry:'Buy-in',rebuy:'Rebuy',food:'Food'};
const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const parse=(value:string)=>/^\d+(\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):NaN;
type Row={kind:string;amount:string;bounty:string};
export default function PaymentCorrection({event,payment,players,names,initialPlayer,initialItems,initialMethod,history,onClose,onSaved,onOptions}:{event:Event;payment:Payment|'manual';players:PlayerProfile[];names:string[];initialPlayer:string;initialItems:string[];initialMethod:string;history:{details:string;at:string}[];onClose:()=>void;onSaved:(newSale:boolean,key:string)=>Promise<void>;onOptions:()=>void}){
 const original=payment==='manual'?null:payment;
 const [player,setPlayer]=useState(initialPlayer),[method,setMethod]=useState(original?.method||initialMethod),[reason,setReason]=useState(''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(crypto.randomUUID());
 const [rows,setRows]=useState<Row[]>(()=>{
  let bounty=original?.bounty_cents??event.rules.bounty;
  const items=initialItems.length?initialItems:original?paymentKinds(original.kind):['entry'];
  return (items.length?items:['entry']).map((kind:string)=>{
   const cents=original?paymentPortion(original,kind)??event.rules[kind as keyof Event['rules']]??0:event.rules[kind as keyof Event['rules']]||0;
   const part=kind==='food'?0:original?Math.min(cents,bounty):kind==='entry'?event.rules.bounty:event.rules.rebuyBounty||0;bounty-=part;
   return {kind,amount:(cents/100).toFixed(2),bounty:(part/100).toFixed(2)};
  });
 });
 const allocations=rows.map(row=>({kind:row.kind,cents:parse(row.amount),bountyCents:parse(row.bounty)}));
 const total=(()=>{try{return correctionAllocation(allocations);}catch{return null;}})();
 function edit(){setChecked(false);setError('');requestId.current=crypto.randomUUID();}
 function toggle(kind:string){edit();setRows(current=>current.some(row=>row.kind===kind)?current.filter(row=>row.kind!==kind):[...current,{kind,amount:((event.rules[kind as keyof Event['rules']]||0)/100).toFixed(2),bounty:((kind==='entry'?event.rules.bounty:kind==='rebuy'?event.rules.rebuyBounty||0:0)/100).toFixed(2)}]);}
 async function save(){
  if(busy||!total||!checked)return;setBusy(true);setError('');
  try{
   const response=await fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'correct',eventId:event.id,id:original?.id,expectedUpdatedAt:original?.updated_at,requestId:requestId.current,player,method,reason,checked,allocations})});
   const result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error||'Could not save this override.');
   await onSaved(!original||original.status==='review',original?.id||requestId.current);
  }catch(error){setError(error instanceof Error?error.message:'Could not save this override.');}finally{setBusy(false);}
 }
 return <div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="correction-title"><button className="close" disabled={busy} onClick={onClose} aria-label="Close">×</button><p className="eyebrow">CASHIER OVERRIDE</p><h2 id="correction-title">{original?.status==='review'?'Approve with changes':original?'Correct this payment':'Record custom payment'}</h2>
 {original&&<p className="receiptinfo">Recorded: {money(original.cents)} · {original.payer}<br/>{original.note||'No payment note'}</p>}
 <PlayerPicker value={player} onChange={value=>{edit();setPlayer(value);}} names={names} players={players} preferredNames={event.roster} disabled={busy}/>
 <fieldset className="payment-items"><legend>Payment items <span>Select all that apply</span></legend><div>{['entry','rebuy','food'].map(kind=><button type="button" disabled={busy} key={kind} aria-pressed={rows.some(row=>row.kind===kind)} onClick={()=>toggle(kind)}>{labels[kind]}</button>)}</div></fieldset>
 {rows.map(row=><div className="form-fields" key={row.kind}><label>{labels[row.kind]} amount ($){row.kind!=='food'&&<small> · including bounty</small>}<input type="text" inputMode="decimal" autoComplete="off" value={row.amount} disabled={busy} onChange={e=>{edit();setRows(current=>current.map(r=>r.kind===row.kind?{...r,amount:e.target.value}:r));}}/></label>{row.kind!=='food'&&<label>Of that, bounty ($)<input type="text" inputMode="decimal" autoComplete="off" value={row.bounty} disabled={busy} onChange={e=>{edit();setRows(current=>current.map(r=>r.kind===row.kind?{...r,bounty:e.target.value}:r));}}/></label>}</div>)}
 <section className="payment-breakdown" aria-live="polite"><div><span>Corrected payment total</span><strong>{total?money(total.cents):'Check amounts'}</strong></div>{total&&<small>{money(total.prize)} prize pool · {money(total.bounty)} bounties · {money(total.food)} food</small>}</section>
 <label>Payment method<select value={method} disabled={busy||!!original?.source_id.startsWith('gmail:')} onChange={e=>{edit();setMethod(e.target.value);}}><option value="venmo">Venmo</option><option value="cash">Cash</option></select></label>
 <label>Reason for override<input type="text" autoComplete="off" maxLength={300} value={reason} disabled={busy} placeholder="For example: changed to a $30 game" onChange={e=>{edit();setReason(e.target.value);}}/></label>
 <p className="sound-help">This updates the ledger only. It does not send money or issue a refund. The previous record and reason are retained.</p>
 {original?.source_id.startsWith('gmail:')&&total&&total.cents!==original.cents&&<p className="banner">The ledger will use {money(total.cents)}. The original email amount remains in the correction history.</p>}
 {history.length>0&&<details><summary>Correction history ({history.length})</summary>{history.map((entry,index)=>{try{const record=JSON.parse(entry.details);return <p key={index}>{record.before?money(record.before.cents):'New custom entry'} → {money(record.after.cents)} · {record.reason}</p>;}catch{return null;}})}</details>}
 <label className="check"><input type="checkbox" disabled={busy} checked={checked} onChange={e=>setChecked(e.target.checked)}/><span>I verified the received payment and these corrected amounts.</span></label>
 {error&&<p role="alert" className="banner error">{error}</p>}
 <div className="modalbuttons"><button className="primary" disabled={busy||!checked||!total||!player.trim()||reason.trim().length<3} onClick={()=>void save()}>{busy?'Saving…':original?.status==='review'?'Approve override':'Save override'}</button>{original&&<button disabled={busy} onClick={onOptions}>Void or delete options</button>}</div>
 </section></div>;
}
