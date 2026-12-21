import type {Event} from '@/lib/register-types';
import {itemBounty,optionalBounty,paymentItemPrice} from '@/lib/events.mjs';

export type BountySelections=Record<string,boolean>;
const dollars=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:0}).format(cents/100);

export default function BountyChoices({event,items,choices,disabled,onChange}:{event:Event;items:string[];choices:BountySelections;disabled:boolean;onChange:(choices:BountySelections)=>void}){
 return <>{items.filter(kind=>optionalBounty(event,kind)>0).map(kind=>{
  const label=kind==='entry'?'buy-in':'rebuy';
  return <label className="check bounty-choice" key={kind}>
   <input type="checkbox" checked={itemBounty(event,kind,choices)>0} disabled={disabled} onChange={e=>onChange({...choices,[kind]:e.target.checked})}/>
   <span>Include {dollars(optionalBounty(event,kind))} bounty with {label}{kind==='entry'&&<small> · {dollars(paymentItemPrice(event,kind,{[kind]:false}))} {label} only</small>}</span>
  </label>;
 })}</>;
}
