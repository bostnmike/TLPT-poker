import {useRef,useState} from 'react';
import PlayerPicker from './player-picker';
import type {Event,Payment} from '@/lib/register-types';
import type {PlayerProfile} from '@/lib/player-directory';
import {CUSTOM_PAYMENT_KINDS,itemBounty,paymentItemPrice,paymentKinds} from '@/lib/events.mjs';
import {paymentPortion,savedItemBounty} from '@/lib/payment-portions.mjs';
import {PAYMENT_METHODS} from '@/lib/payment-methods.mjs';
import {correctionAllocation} from '@/lib/payment-corrections.mjs';
const labels:Record<string,string>={entry:'Buy-in',rebuy:'Rebuy',reload:'Reload',food:'Food',other:'Other'};
const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const parse=(value:string)=>/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value.trim())?Math.round(Number(value)*100):NaN;
const hasBounty=(kind:string)=>kind==='entry'||kind==='rebuy';
type Row={kind:string;amount:string;bounty:string};
export default function PaymentCorrection({event,payment,players,names,initialPlayer,initialItems,initialMethod,bountyChoices,history,onClose,onSaved,onOptions}:{event:Event;payment:Payment|'manual';players:PlayerProfile[];names:string[];initialPlayer:string;initialItems:string[];initialMethod:string;bountyChoices:Record<string,boolean>;history:{details:string;at:string}[];onClose:()=>void;onSaved:(newSale:boolean,key:string)=>Promise<void>;onOptions:()=>void}){
 const original=payment==='manual'?null:payment;
 const [player,setPlayer]=useState(initialPlayer),[method,setMethod]=useState(original?.method||initialMethod),[reason,setReason]=useState(''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(crypto.randomUUID());
 function defaultRow(kind:string):Row{
  const cents=paymentItemPrice(event,kind,bountyChoices)||0;
  const bounty=itemBounty(event,kind,bountyChoices);
  return {kind,amount:cents?(cents/100).toFixed(2):'',bounty:(bounty/100).toFixed(2)};
 }
 const [rows,setRows]=useState<Row[]>(()=>{
  const items=initialItems.length?initialItems:original?paymentKinds(original.kind):['entry'];
  let remainingBounty=original?.bounty_cents||0;
  return (items.length?items:['entry']).map((kind:string)=>{
   const row=defaultRow(kind);
   if(!original||original.status==='review')return row;
   const cents=paymentPortion(original,kind);
   if(cents===null)return row;
   const bounty=savedItemBounty(original,kind)??Math.min(cents,remainingBounty);
   remainingBounty-=bounty;
   return {kind,amount:(cents/100).toFixed(2),bounty:(bounty/100).toFixed(2)};
  });
 });
 const allocations=rows.map(row=>({kind:row.kind,cents:parse(row.amount),bountyCents:parse(row.bounty)}));
 const total=(()=>{try{return correctionAllocation(allocations);}catch{return null;}})();
 const other=allocations.find(row=>row.kind==='other');
 function edit(){setChecked(false);setError('');requestId.current=crypto.randomUUID();}
 function toggle(kind:string){
  edit();
  setRows(current=>current.some(row=>row.kind===kind)?current.filter(row=>row.kind!==kind):[...current,defaultRow(kind)]);
 }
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
 <fieldset className="payment-items custom-payment-items"><legend>Payment items <span>Select all that apply</span></legend><div>{CUSTOM_PAYMENT_KINDS.map(kind=><button type="button" disabled={busy} key={kind} aria-pressed={rows.some(row=>row.kind===kind)} onClick={()=>toggle(kind)}>{labels[kind]}</button>)}</div></fieldset>
 {rows.map(row=><div className="form-fields" key={row.kind}><label>{labels[row.kind]} amount ($){hasBounty(row.kind)&&<small> · including bounty</small>}<input type="text" inputMode="decimal" autoComplete="off" value={row.amount} disabled={busy} onChange={e=>{edit();setRows(current=>current.map(r=>r.kind===row.kind?{...r,amount:e.target.value}:r));}}/></label>{hasBounty(row.kind)&&<label>Of that, bounty ($)<input type="text" inputMode="decimal" autoComplete="off" value={row.bounty} disabled={busy} onChange={e=>{edit();setRows(current=>current.map(r=>r.kind===row.kind?{...r,bounty:e.target.value}:r));}}/></label>}</div>)}
 <section className="payment-breakdown" aria-live="polite"><div><span>Corrected payment total</span><strong>{total?money(total.cents):'Check amounts'}</strong></div>{total&&<small>{money(total.prize)} prize pool · {money(total.bounty)} bounties · {money(total.food)} food{other&&<> · {money(other.cents)} other</>}</small>}</section>
 <label>Payment method<select value={method} disabled={busy||!!original?.source_id.startsWith('gmail:')} onChange={e=>{edit();setMethod(e.target.value);}}>{PAYMENT_METHODS.map(({id,label})=><option value={id} key={id}>{label}</option>)}</select></label>
 <label>{original?'Reason for correction':'What was this payment for?'}<input type="text" autoComplete="off" maxLength={300} value={reason} disabled={busy} placeholder={original?"For example: corrected the amount":"For example: extra game supplies"} onChange={e=>{edit();setReason(e.target.value);}}/></label>
 <p className="sound-help">This updates the ledger only. It does not send money or issue a refund. The previous record and reason are retained.</p>
 {original?.source_id.startsWith('gmail:')&&total&&total.cents!==original.cents&&<p className="banner">The ledger will use {money(total.cents)}. The original email amount remains in the correction history.</p>}
 {history.length>0&&<details><summary>Correction history ({history.length})</summary>{history.map((entry,index)=>{try{const record=JSON.parse(entry.details);return <p key={index}>{record.before?money(record.before.cents):'New custom entry'} → {money(record.after.cents)} · {record.reason}</p>;}catch{return null;}})}</details>}
 <label className="check"><input type="checkbox" disabled={busy} checked={checked} onChange={e=>setChecked(e.target.checked)}/><span>{method==='apple-cash'?'I verified the Apple Cash payment in Wallet and checked these amounts.':method==='venmo-balance'?'I verified the Venmo balance allocation and these amounts.':'I verified the received payment and these corrected amounts.'}</span></label>
 {error&&<p role="alert" className="banner error">{error}</p>}
 <div className="modalbuttons"><button className="primary" disabled={busy||!checked||!total||!player.trim()||reason.trim().length<3} onClick={()=>void save()}>{busy?'Saving…':original?.status==='review'?'Approve with changes':original?'Save correction':'Record custom payment'}</button>{original&&<button disabled={busy} onClick={onOptions}>{original.status==='review'?'Back to receipt':'Void or delete options'}</button>}</div>
 </section></div>;
}
