import type {Event} from '@/lib/register-types';
import {itemBounty,paymentItemPrice} from '@/lib/events.mjs';

export type BountySelections=Record<string,boolean>;
const dollars=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:0}).format(cents/100);

export default function BountyChoices({event,items,choices,disabled,onChange}:{event:Event;items:string[];choices:BountySelections;disabled:boolean;onChange:(choices:BountySelections)=>void}){
 if(!event.rules.bountyOptional)return null;
 return <>{items.filter(kind=>itemBounty(event,kind)>0).map(kind=>{
  const label=kind==='entry'?'buy-in':'rebuy';
  return <label className="check bounty-choice" key={kind}>
   <input type="checkbox" checked={choices[kind]!==false} disabled={disabled} onChange={e=>onChange({...choices,[kind]:e.target.checked})}/>
   <span>Include {dollars(itemBounty(event,kind))} bounty with {label} <small>· {dollars(paymentItemPrice(event,kind,{[kind]:false}))} {label} only</small></span>
  </label>;
 })}</>;
}
