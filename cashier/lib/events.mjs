import {eventAttendance} from './rsvp-attendance.mjs';
export const SLOTS=['friday','saturday','sunday','mtt'];
export function currentEventSlots(events=[]){return SLOTS.filter(slot=>slot!=='sunday'||events.some(e=>e.slot==='sunday'&&!e.savedOnly));}
export const SCHEDULE_URL='https://tlpt.org/data/events.json';
export const FINANCIALS_URL='https://tlpt.org/data/event-financials.json';
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
export function easternDay(ms=Date.now()){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms));const get=t=>p.find(x=>x.type===t).value;return `${get('year')}-${get('month')}-${get('day')}`;}
export function dateKey(value){const s=String(value||'');let y,m,d;let x=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(x){[,y,m,d]=x.map(Number);}else{x=s.match(/^(?:\w+,\s*)?(\w+)\s+(\d{1,2}),\s*(\d{4})$/);if(!x)throw Error('Invalid event date');m=months.indexOf(x[1])+1;d=+x[2];y=+x[3];}const dt=new Date(Date.UTC(y,m-1,d));if(!m||dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)throw Error('Invalid event date');return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
export function addDay(day,n=1){return new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function easternEpoch(day,hour=0,minute=0){const [y,m,d]=day.split('-').map(Number),target=Date.UTC(y,m-1,d,hour,minute);let guess=target;for(let i=0;i<3;i++){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess));const get=t=>Number(p.find(x=>x.type===t).value);const observed=Date.UTC(get('year'),get('month')-1,get('day'),get('hour'),get('minute'),get('second'));guess+=target-observed;}return guess;}
function cents(v,fallback){if(v===undefined||v===null)return fallback;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>10000||Math.abs(v*100-Math.round(v*100))>1e-7)throw Error('Invalid event payment amount');return Math.round(v*100);}
function datePending(raw){return /^(?:date\s+)?tbd$/i.test(String(raw.date||'').trim());}
export function normalizeSchedule(source,financials,now=Date.now(),previous=[]){
 if(!source||!Array.isArray(source.events)||source.events.length>500||!financials||typeof financials.events!=='object'||Array.isArray(financials.events))throw Error('Invalid schedule source');
 const today=easternDay(now),groups=Object.fromEntries(SLOTS.map(slot=>[slot,[]])),pending=new Set();
 for(const raw of source.events){if(!SLOTS.includes(raw.slot))continue;if(raw.active===false||raw.cancelled===true||/^(cancelled|canceled|inactive)$/i.test(raw.status||''))continue;if(datePending(raw)){pending.add(raw.slot);continue;}const date=dateKey(raw.date);if(typeof raw.title!=='string'||!raw.title.trim())throw Error('Missing event title');groups[raw.slot].push({...raw,key:date});}
 const selected=[];
 for(const slot of SLOTS){const list=groups[slot].sort((a,b)=>a.key.localeCompare(b.key));const e=list.find(x=>x.key>=today)||list.at(-1);if(!e){
   // A placeholder is not a dated replacement: keep that slot's ledger and
   // receipt window until a real date is published. Never invent a date.
   const saved=pending.has(slot)&&previous.find(event=>event.slot===slot);
   if(saved)selected.push({...saved,schedulePending:true});
   continue;
  }
  const f={...(financials.events[e.key]||{}),...(e.payments||{})},mtt=slot==='mtt'||Number(e.tables)>1;
  const prize=cents(f.entryAmount,mtt?4000:3000),bounty=cents(f.bounty?.amount,mtt?1000:0),rebuy=cents(f.rebuyAmount,prize),food=cents(f.foodAmount,1500);
  const rules={entry:prize+bounty,rebuy,food,entryPrize:prize,bounty};if(rules.entry<=0||rules.rebuy<=0)throw Error('Missing entry price');
  selected.push({id:`${slot}:${e.key}`,slot,date:e.key,dateLabel:e.date,title:e.title,time:e.time||'',endTime:e.endTime||'',tables:Number(e.tables)||(mtt?2:1),capacity:e.capacity||(mtt?18:9),format:typeof e.format==='string'?e.format:'',startingStack:e.startingStack,blindStructure:e.blindStructure,rules,...eventAttendance(e),receiptStart:easternEpoch(e.key),receiptEnd:easternEpoch(addDay(e.key),6),sourceUrl:SCHEDULE_URL});
 }
 return selected;
}
// Refresh RSVP metadata even when an unchanged source keeps the selected event dates pinned.
export function refreshScheduleAttendance(events,source){
 return events.map(event=>{
  const raw=source.events.find(raw=>raw.slot===event.slot&&!datePending(raw)&&dateKey(raw.date)===event.date);
  return raw?{...event,...eventAttendance(raw)}:event;
 });
}
export function allocation(event,kind){
 const r=event.rules;
 if(kind==='entry')return {prize:r.entryPrize,bounty:r.bounty,food:0};
 if(kind==='rebuy'){
  const bounty=r.rebuyBounty??0;
  return {prize:r.rebuy-bounty,bounty,food:0};
 }
 if(kind==='reload')return {prize:r.rebuy-(r.rebuyBounty??0),bounty:0,food:0};
 if(kind==='food')return {prize:0,bounty:0,food:r.food};
 throw Error('Unknown payment type');
}
export const PAYMENT_KINDS=['entry','rebuy','reload','food'];
export const CUSTOM_PAYMENT_KINDS=[...PAYMENT_KINDS,'other'];
export function paymentKinds(kind){const items=String(kind||'').split('+');return items.length<=CUSTOM_PAYMENT_KINDS.length&&new Set(items).size===items.length&&items.every(k=>CUSTOM_PAYMENT_KINDS.includes(k))?CUSTOM_PAYMENT_KINDS.filter(k=>items.includes(k)):[];}
// A flat rebuy stays flat unless the cashier opts in. Preserve scheduled
// mandatory and default-on bounties, and never offer one on a live reload.
export function optionalBounty(event,kind){
 const r=event.rules;
 if(kind==='entry')return r.bountyOptional?r.bounty:0;
 if(kind!=='rebuy')return 0;
 if(r.rebuyBounty)return r.bountyOptional?r.rebuyBounty:0;
 return r.rebuy===cashierPresetBase(event)?CASHIER_PRESET_BOUNTY:0;
}
export function itemBounty(event,kind,choices={}){
 if(kind==='rebuy'&&choices.rebuy===true&&!event.rules.rebuyBounty)return optionalBounty(event,kind);
 const bounty=kind==='entry'?event.rules.bounty:kind==='rebuy'?event.rules.rebuyBounty||0:0;
 return event.rules.bountyOptional&&choices[kind]===false?0:bounty;
}
export function paymentItemPrice(event,kind,choices={}){
 const listedPrice=kind==='reload'?allocation(event,kind).prize:event.rules[kind];
 return listedPrice-itemBounty(event,kind)+itemBounty(event,kind,choices);
}
export function paymentSelection(event,items,choices={}){
 if(!Array.isArray(items)||!items.length||items.length>PAYMENT_KINDS.length||new Set(items).size!==items.length||items.some(k=>!PAYMENT_KINDS.includes(k)))throw Error('Select at least one payment item.');
 if(!choices||typeof choices!=='object'||Array.isArray(choices)||Object.entries(choices).some(([kind,include])=>!['entry','rebuy'].includes(kind)||typeof include!=='boolean'))throw Error('Choose an available bounty option.');
 const selected=PAYMENT_KINDS.filter(k=>items.includes(k)),result={items:selected,kind:selected.join('+'),cents:0,prize:0,bounty:0,food:0};
 for(const kind of selected){
  const cents=paymentItemPrice(event,kind,choices),a=allocation(event,kind);
  if(choices[kind]===false&&!event.rules.bountyOptional&&a.bounty>0)throw Error('Choose an available bounty option.');
  a.bounty=itemBounty(event,kind,choices);
  if(!Number.isSafeInteger(cents)||cents<=0||Object.values(a).some(v=>!Number.isSafeInteger(v)||v<0)||a.prize+a.bounty+a.food!==cents)throw Error('This payment item is unavailable.');
  result.cents+=cents;result.prize+=a.prize;result.bounty+=a.bounty;result.food+=a.food;
 }
 return result;
}
// Use the receipt's tagged item when available. Suggest a split only when
// its exact amount identifies a single choice, and keep the receipt in review.
export function receiptPaymentItems(event,payment){
 const tagged=paymentKinds(payment.kind);
 const items=tagged.length?tagged:['entry'];
 const fallback={items,bountyChoices:{}};
 if(!event.rules.bountyOptional&&(!tagged.includes('rebuy')||!optionalBounty(event,'rebuy')))return fallback;
 const combos=tagged.length?[items]:[['entry'],['entry','food'],['entry','rebuy'],['entry','rebuy','food']];
 const matches=combos.flatMap(items=>{
  const options=items.filter(kind=>optionalBounty(event,kind)>0).reduce((choices,kind)=>[...choices,...choices.map(choice=>({...choice,[kind]:!itemBounty(event,kind)}))],[{}]);
  return options.map(bountyChoices=>({items,bountyChoices})).filter(choice=>{
   try{return paymentSelection(event,items,choice.bountyChoices).cents===payment.cents;}catch{return false;}
  });
 });
 return matches.length===1?matches[0]:fallback;
}
export const CASHIER_PRESET_BOUNTY = 1000;
export function cashierPresetBase(event){
 const base=event.rsvpBuyInCents??event.rules.entryPrize;
 if(event.slot==='mtt')return base===4000?base:null;
 return event.tables===1&&base===3000?base:null;
}
export function applyPaymentFormat(event,override){
 const fromRsvp=event.rsvpBountyCents!=null;
 const scheduledBounty=event.rsvpBountyCents??event.rules.bounty;
 // Older rows were intentionally ignored once RSVP became the price source.
 // Only a newly selected Cashier override can supersede those RSVP defaults.
 const explicitCashierOverride=override?.mode?.startsWith('cashier-');
 const presetBase=explicitCashierOverride?cashierPresetBase(event):null;
 const localOverride=explicitCashierOverride?(presetBase===null?null:override):fromRsvp?null:override;
 const mode=localOverride?.mode.replace(/^cashier-/,'');
 if(localOverride&&(!['standard','bounty'].includes(mode)||!Number.isSafeInteger(localOverride.bounty_cents)||localOverride.bounty_cents<1||localOverride.bounty_cents>100000))throw Error('Invalid bounty settings');
 const bounty=localOverride?(mode==='bounty'?localOverride.bounty_cents:0):scheduledBounty;
 const entryPrize=event.rsvpBuyInCents??event.rules.entryPrize;
 const rebuyBounty=fromRsvp&&presetBase===null&&event.rsvpBountyOnRebuy?bounty:0;
 const rules={...event.rules,entryPrize,entry:entryPrize+bounty,bounty,rebuy:(presetBase??event.rsvpRebuyCents??event.rules.rebuy)+rebuyBounty};
 if(fromRsvp||presetBase!==null)rules.rebuyBounty=rebuyBounty;
 if(bounty>0&&(event.rsvpBountyOptional===true||presetBase!==null&&event.slot==='mtt'))rules.bountyOptional=true;
 return {...event,rules,paymentFormat:bounty?'bounty':'standard',formatOverride:!!localOverride,scheduledBounty,...(localOverride?{bountyOption:localOverride.bounty_cents}:{})};
}
export function checkoutNote(event,kind){return `TLPT ${event.slot} ${event.date} ${kind}`;}
export function checkoutUrl(event,kind){return 'https://venmo.com/BostnMike?'+new URLSearchParams({txn:'pay',amount:(paymentItemPrice(event,kind)/100).toFixed(2),note:checkoutNote(event,kind)});}
export function reusableCheckoutUrl(slot,kind,cents){
 if(!SLOTS.includes(slot)||!PAYMENT_KINDS.includes(kind)||!Number.isSafeInteger(cents)||cents<=0||cents>1000000)throw Error('Invalid poster payment');
 return 'https://venmo.com/BostnMike?'+new URLSearchParams({txn:'pay',amount:(cents/100).toFixed(2),note:`TLPT ${slot} ${kind}`});
}
export function stalePaymentPredicate(ids,table='payments'){if(!['payments','deleted_payment_sources'].includes(table))throw Error('Unknown retention table');if(!ids.length)return {sql:'1=1',values:[]};const marks=ids.map(()=>'?').join(',');return {sql:`(event_id IS NOT NULL AND event_id NOT IN (${marks})) OR (event_id IS NULL AND NOT EXISTS (SELECT 1 FROM json_each(${table}.candidate_event_ids) WHERE value IN (${marks})))`,values:[...ids,...ids]};}
