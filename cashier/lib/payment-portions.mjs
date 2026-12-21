import {paymentItemPrice,paymentKinds,paymentSelection} from './events.mjs';
export function paymentItemAmounts(event,items,bountyChoices={}){
 const selection=paymentSelection(event,items,bountyChoices);
 return Object.fromEntries(selection.items.map(kind=>[kind,paymentItemPrice(event,kind,bountyChoices)]));
}
export function paymentPortion(payment,kind){
 if(kind==='all')return payment.cents;
 const items=paymentKinds(payment.kind);if(!items.includes(kind))return null;
 try{
  const stored=JSON.parse(payment.item_cents||'null');
  if(stored&&Object.keys(stored).length===items.length&&items.every(item=>Number.isSafeInteger(stored[item])&&stored[item]>=0)&&items.reduce((sum,item)=>sum+stored[item],0)===payment.cents)return stored[kind];
 }catch{}
 if(items.length===1)return payment.cents;
 // Existing combined records already froze food, prize pool, and bounty amounts.
 const {prize_cents:prize,bounty_cents:bounty,food_cents:food}=payment;
 if(![prize,bounty,food].every(n=>Number.isSafeInteger(n)&&n>=0)||prize+bounty+food!==payment.cents)return null;
 if(kind==='food')return food;
 if(items.includes('reload'))return null;
 if(kind==='entry'&&!items.includes('rebuy'))return prize+bounty;
 if(kind==='rebuy'&&!items.includes('entry'))return prize;
 // Older entry + rebuy bundles did not store each prize contribution separately.
 return null;
}

// Use the frozen item prices for standard bundles, even after changing formats.
// Historical custom splits without separate bounty detail are ambiguous.
export function savedItemBounty(payment,kind){
 const items=paymentKinds(payment.kind);
 if(!['entry','rebuy'].includes(kind)||!items.includes(kind)||!payment.bounty_cents)return 0;
 if(!items.includes('entry')||!items.includes('rebuy'))return payment.bounty_cents;
 const entry=paymentPortion(payment,'entry'),rebuy=paymentPortion(payment,'rebuy');
 if(entry===null||rebuy===null)return null;
 const base=(entry+rebuy-payment.bounty_cents)/2;
 if(![3000,4000].includes(base)||![entry-base,rebuy-base].every(n=>n===0||n===1000))return null;
 return (kind==='entry'?entry:rebuy)-base;
}
