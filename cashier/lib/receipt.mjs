import {optionalBounty,paymentItemPrice,paymentKinds} from './events.mjs';
import {paymentPortion} from './payment-portions.mjs';
export function classify(cents,note,event){
 const n=String(note).trim();
 const priced=event||{rules:{entry:5000,rebuy:4000,food:1500,bounty:1000}};
 const r=priced.rules;
 const matchesPrice=kind=>paymentItemPrice(priced,kind)===cents||
  (optionalBounty(priced,kind)>0&&[true,false].some(include=>paymentItemPrice(priced,kind,{[kind]:include})===cents));
 const tag=n.match(/^TLPT\s+(?:friday|saturday|sunday|mtt)\s+(?:\d{4}-\d{2}-\d{2}\s+)?(entry|rebuy|reload|food)$/i);
 if(tag){
  const kind=tag[1].toLowerCase();
  return matchesPrice(kind)?kind:'unknown';
 }
 if(cents===paymentItemPrice(priced,'reload')&&/^reload$/i.test(n))return 'reload';
 if(/try\s+again|\brebuy\b/i.test(n))return matchesPrice('rebuy')?'rebuy':'unknown';
 if(cents===r.entry&&/\bMTT\b/i.test(n)&&r.bounty>0)return 'entry';
 if(cents===r.food&&/🍕|\bpizza\b/i.test(n))return 'food';
 return 'unknown';
}
export function parseReceipt(mail){
 const from=String(mail.from||'');
 const paypal=/(?:<|\s|^)service@paypal\.com>?$/i.test(from);
 if(!paypal&&!/(?:<|\s|^)[\w.+-]+@(?:[\w-]+\.)*venmo\.com>?$/i.test(from))return {rejected:'sender'};
 const auth=String(mail.authenticationResults||'').trim();
 const signature=paypal?/dkim=pass[^;]*header\.(?:i|d)=@?paypal\.com(?:\s|;|$)/i:/dkim=pass[^;]*header\.(?:i|d)=@?(?:[\w-]+\.)*venmo\.com(?:\s|;|$)/i;
 if(!/^mx\.google\.com;/i.test(auth)||!signature.test(auth))return {rejected:'authentication'};
 const at=Number(mail.internalDate);if(!Number.isFinite(at)||at<=0)return {rejected:'timestamp'};
 const subject=String(mail.subject||'').trim();
 if(/^(?:fwd?|re):/i.test(subject))return {rejected:'not-receipt'};
 const body=String(mail.body||'').slice(0,30000);
 // PayPal sometimes leaves the sender and amount out of the subject.
 // Require a single incoming line, plus the independent amount and ID below.
 const generic=paypal&&/^You['’]ve got money[!.]?$/i.test(subject);
 const incoming=generic?Array.from(body.matchAll(/^([^\r\n]{1,100}?)\s+sent you[ \t\u00a0]+\$([\d,]+\.\d{2})[ \t\u00a0]+USD[ \t\r]*$/gim)):[];
 const m=generic?(incoming.length===1?incoming[0]:null):paypal?
  subject.match(/^(.{1,100}?)\s+sent you\s+\$([\d,]+\.\d{2})\s+USD$/i):
  subject.match(/^(.{1,100}?)\s+paid you\s+\$([\d,]+\.\d{2})[.!]?$/i)||subject.match(/^(.{1,100}?)\s+paid\s+\$([\d,]+\.\d{2})\s+to your Venmo account(?:\.\s+Leave it in Venmo or transfer it to your bank account)?[.!]?$/i);
 if(!m)return {rejected:'not-receipt'};
 const toCents=value=>Math.round(Number(value.replaceAll(',',''))*100);
 const cents=toCents(m[2]);
 if(!Number.isSafeInteger(cents)||cents<=0||cents>1000000)return {rejected:'amount'};
 if(!/^[a-zA-Z0-9_-]{5,100}$/.test(String(mail.id)))return {rejected:'id'};
 if(generic&&/^you$/i.test(m[1].trim()))return {rejected:'not-receipt'};
 let sourceId='gmail:'+mail.id,method='venmo';
 if(paypal){
  const blocks=body.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).join('\n');
  if(/\b(?:payment is (?:pending|on hold)|claim (?:the|your) payment|money request|payment (?:was )?reversed)\b/i.test(blocks))return {rejected:'not-receipt'};
  const amounts=[...blocks.matchAll(/^Amount\s*:?\s*\n?\s*\$([\d,]+\.\d{2})[\t \u00a0]+USD$/gim)];
  const transactions=[...blocks.matchAll(/^Transaction ID\s*:?\s*\n?\s*([A-Z0-9]{17})$/gim)];
  if(amounts.length!==1||toCents(amounts[0][1])!==cents||transactions.length!==1)return {rejected:'paypal-details'};
  sourceId='gmail:paypal:'+transactions[0][1].toUpperCase();
  method='paypal';
 }
 const candidates=[String(mail.note||''),...body.split(/\r?\n/).map(x=>x.trim().replace(/^Note:\s*/i,'').replace(/^['"]|['"]$/g,''))];
 const note=candidates.find(x=>/^(?:MTT|Try Again|Reload|🍕|pizza|TLPT|TLPT\s+(?:friday|saturday|sunday|mtt)\s+(?:\d{4}-\d{2}-\d{2}\s+)?(?:entry|rebuy|reload|food))$/i.test(x))||'';
 return {sourceId,method,payer:m[1],cents,kind:classify(cents,note),note,receivedAt:new Date(at).toISOString()};
}
export function routeReceipt(p,events){
 if(p.rejected)return p;
 const tag=p.note.match(/^TLPT\s+(friday|saturday|sunday|mtt)\s+(\d{4}-\d{2}-\d{2})\s+(entry|rebuy|reload|food)$/i);
 const reusable=p.note.match(/^TLPT\s+(friday|saturday|sunday|mtt)\s+(entry|rebuy|reload|food)$/i);
 const at=Date.parse(p.receivedAt);
 let candidates=tag?events.filter(e=>e.slot===tag[1].toLowerCase()&&e.date===tag[2]):events.filter(e=>at>=e.receiptStart&&at<e.receiptEnd);
 // Undated poster notes use the receipt's event window, so old payments cannot move to a replacement date.
 if(reusable)candidates=candidates.filter(e=>e.slot===reusable[1].toLowerCase());
 if(!tag&&/^MTT$/i.test(p.note))candidates=candidates.filter(e=>e.slot==='mtt');
 if(!candidates.length)return {rejected:'outside-active-events'};
 const e=candidates.length===1?candidates[0]:null;
 return {...p,eventId:e?.id||null,candidateIds:candidates.map(e=>e.id),kind:e?classify(p.cents,p.note,e):'unknown'};
}
export function totals(rows){
 const t={collected:0,prizePool:0,bounty:0,food:0,other:0,entries:0,rebuys:0,reloads:0,pizzas:0,review:0};
 for(const p of rows){
  if(p.status==='review'){t.review++;continue;}
  if(p.status!=='confirmed')continue;
  t.collected+=p.cents;
  const legacy=p.prize_cents===null||p.prize_cents===undefined;
  t.prizePool+=legacy?(p.kind==='entry'||p.kind==='rebuy'?4000:p.kind==='reload'?p.cents:0):p.prize_cents;
  t.bounty+=legacy?(p.kind==='entry'?1000:0):p.bounty_cents;
  t.food+=legacy?(p.kind==='food'?1500:0):p.food_cents;
  const items=paymentKinds(p.kind);
  if(items.includes('entry'))t.entries++;
  if(items.includes('rebuy'))t.rebuys++;
  if(items.includes('reload'))t.reloads++;
  if(items.includes('food'))t.pizzas++;
  if(items.includes('other'))t.other+=paymentPortion(p,'other')||0;
 }
 return t;
}
