import {canCloseOutEvent, validCloseoutRequestId} from './lib/event-closeout.mjs';
import {coffeeDrinks, canonicalDrink, coffeeCaffeine, includesOatMilk, creamers, creamerFor, steviaPacketCount, espressoShotCount} from './public/coffee-menu.mjs';
import {eventPoster,validPosterFile} from './posters.mjs';
export {eventPoster} from './posters.mjs';
import {HEADS_UP} from './public/heads-up.mjs';
import {noGameDays} from './schedule-notices.mjs';
// RSVP publishes the offered bounty. Cashier owns purchases and eligibility.
export class Rejected extends Error { constructor(message,status=400){super(message);this.status=status;} }
export function requireValue(ok,message,status=400){if(!ok)throw new Rejected(message,status);}
export const HOST='bostnmike';
export const liveEvent=e=>!e.archived&&!e.cancelled&&!e.deletedAt;
export function compareEvents(a,b){
 const x=a.metadata||a,y=b.metadata||b,date=m=>m.date==='Date TBD'?'9999-99-99':m.date;
 const minutes=m=>{const t=m.time?.match(/^(\d{1,2}):(\d{2}) ([AP])M$/);return t?(Number(t[1])%12+(t[3]==='P'?12:0))*60+Number(t[2]):0;};
 return date(x).localeCompare(date(y))||minutes(x)-minutes(y)||a.id.localeCompare(b.id);
}
// Display-only renames preserve saved responses, private links and player IDs.
const displayNames=new Map([['li-fo','ButtonMan'],['p','Piercen']]);
export const publicPlayer=p=>({slug:p.slug,name:displayNames.get(p.slug)||p.name,image:p.image,rosterStatus:p.rosterStatus});
export function comparePlayers(a,b){const rank=p=>p.slug===HOST?-1:p.rosterStatus==='alumni'?1:0;return rank(a)-rank(b)||publicPlayer(a).name.localeCompare(publicPlayer(b).name,'en',{sensitivity:'base'});}
export function eventResponses(state,event){const responses={...event.responses};if(state.players.some(p=>p.slug===HOST))responses[HOST]={...(responses[HOST]||{}),answer:'yes',order:0};return responses;}
export function publicFeed(state, now = new Date(), posters=[]){
 const players=[...state.players].sort(comparePlayers);
  return {schemaVersion:1,revision:state.revision,updatedAt:state.updatedAt,noGameDays:noGameDays([...state.events,...(state.closeouts||[]).map(receipt=>({metadata:{date:receipt.eventId.slice(-10)}}))],now),players:players.map(publicPlayer),cancelledEvents:state.events.filter(e=>e.cancelled&&!e.deletedAt).map(e=>({id:e.id,title:e.metadata.title,date:e.metadata.date})),events:state.events.filter(liveEvent).sort(compareEvents).map(e=>{
  const responses=eventResponses(state,e);
  const queue=Object.entries(responses).filter(([,r])=>r.answer==='yes').sort((a,b)=>a[0]===HOST?-1:b[0]===HOST?1:a[1].order-b[1].order||a[0].localeCompare(b[0]));
  const confirmed=new Set(queue.slice(0,e.capacity).map(([s])=>s));
  const waitlist=queue.slice(e.capacity).map(([slug],i)=>({slug,position:i+1}));
  return {...e.metadata,rsvpBountyOptional:e.metadata.rsvpBountyCents>0,poster:eventPoster(e.metadata,posters),id:e.id,capacity:e.capacity,rsvpOpen:e.open,hostLocked:state.players.some(p=>p.slug===HOST),rsvp_url:`https://tlpt-rsvp.tlpt-bostnmike.workers.dev/?event=${encodeURIComponent(e.id)}`,rsvps:Object.fromEntries(players.map(p=>[p.slug,responses[p.slug]?.answer==='yes'?(confirmed.has(p.slug)?'yes':'maybe'):(responses[p.slug]?.answer||'tbd')])),waitlist,requestedIn:queue.map(([slug])=>slug),rsvpUpdatedAt:state.updatedAt};
 })};
}
export function playerView(state,slug,posters=[]){return {player:state.players.find(p=>p.slug===slug)&&publicPlayer(state.players.find(p=>p.slug===slug)),...publicFeed(state,new Date(),posters),responses:Object.fromEntries(state.events.filter(liveEvent).map(e=>[e.id,eventResponses(state,e)[slug]?.answer||'tbd']))};}
export function validateMetadata(raw){
 const fields=['title','format','slot','day','date','time','endTime','location','address','structure'];const m={};
 for(const k of fields){requireValue(typeof raw[k]==='string'&&raw[k].length<=250,`Invalid ${k}.`);m[k]=raw[k].trim();}
 requireValue(m.title&&['friday','saturday','sunday','mtt',HEADS_UP.slot].includes(m.slot),'Choose a title and event type.');
 requireValue(m.date==='Date TBD'||/^\d{4}-\d{2}-\d{2}$/.test(m.date)&&Number.isFinite(Date.parse(m.date+'T12:00:00Z'))&&new Date(m.date+'T12:00:00Z').toISOString().slice(0,10)===m.date,'Choose a calendar date or Date TBD.');
 const validTime = value => /^(?:1[0-2]|[1-9]):[0-5]\d [AP]M$/.test(value);
 const headsUp = m.slot === HEADS_UP.slot;
 requireValue([m.time,m.endTime].every(value => validTime(value) || (headsUp && value === '')), 'Use times such as 7:00 PM.');
 const poster=raw.poster||'auto';requireValue(poster==='auto'||poster==='none'||validPosterFile(poster),'Choose a poster from the TLPT gallery.');
 for(const [key,label] of [['rsvpBuyInCents','buy-in'],['rsvpRebuyCents','rebuy']]){
  const amount=raw[key];
  if(amount===undefined)continue;
  requireValue(amount===null||(Number.isSafeInteger(amount)&&amount>=1&&amount<=100000),'Enter a '+label+' between $0.01 and $1,000.');
  m[key]=amount;
 }
 if(raw.rsvpBountyCents!==undefined){
  const bounty=raw.rsvpBountyCents;
  requireValue(bounty===null||(Number.isSafeInteger(bounty)&&bounty>=0&&bounty<=100000),'Enter a bounty between $0.01 and $1,000, or choose No bounty.');
  m.rsvpBountyCents=bounty;
  requireValue(raw.rsvpBountyOnRebuy===undefined||typeof raw.rsvpBountyOnRebuy==='boolean','Choose whether rebuys include the bounty.');
  if(raw.rsvpBountyOnRebuy!==undefined||!bounty)m.rsvpBountyOnRebuy=!!bounty&&raw.rsvpBountyOnRebuy===true;
 }
 m.poster=poster;
 if (headsUp) {
  for (const key of ['title','day','format','structure']) {
   requireValue(m[key] === HEADS_UP[key], 'Use the Heads-Up championship preset.');
  }
  requireValue(m.rsvpBuyInCents == null && m.rsvpRebuyCents == null &&
   !m.rsvpBountyCents && !raw.rsvpBountyOnRebuy && !raw.rsvpBountyOptional &&
   raw.rsvpMatchFeeCents == null && raw.rsvpPerMatchCents == null,
   'Heads-Up has no configured entry fee, match payment, bounty or rebuy.');
  return {...m, startingStack:HEADS_UP.startingStack, rsvpBuyInCents:null,
   rsvpRebuyCents:null, rsvpBountyCents:0, rsvpBountyOnRebuy:false};
 }
 m.tables=m.slot==='mtt'?2:1;if(m.slot==='sunday'){m.startingStack=50000;m.blindStructure='40k';}return m;
}
export function coffeeEvent(state, eventId, now = new Date().toISOString(), requireOpen = true) {
 const event = state.events.find(e => e.id === eventId);
 const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(now));
 requireValue(event && liveEvent(event) && event.metadata.date !== 'Date TBD' && event.metadata.date >= today, 'This game is unavailable for coffee orders.', 409);
 requireValue(!event.closeoutPending, 'This game is being closed out.', 409);
 requireValue(!requireOpen || event.open, 'Coffee pre-orders are closed for this game.', 409);
 return event;
}

export function publicCoffeeOrder(order) {
 if (!order) return null;
 const {drink, temperature, milk, status, version, createdAt, updatedAt} = order;
 const steviaPackets = steviaPacketCount(order);
 const extraShots = espressoShotCount(order);
 return {drink: canonicalDrink(drink), temperature, caffeine: order.caffeine ?? 'high-octane', milk, creamer: creamerFor(order), stevia: steviaPackets > 0, steviaPackets, extraShot: extraShots > 0, extraShots, status, version, createdAt, updatedAt};
}

export function coffeeOrderEntries(event) {
 return Object.entries(event.coffeeOrders || {}).flatMap(([slug, orders]) =>
  Object.entries(orders).map(([orderId, order]) => ({slug, orderId, order})));
}

function manageCoffeeOrders(state, actor, op, now) {
 requireValue(actor.role === 'admin', 'Commish only.', 403);
 const event = state.events.find(event => event.id === op.eventId && !event.archived && !event.deletedAt);
 requireValue(event && event.metadata.date === op.date && !event.closeoutPending, 'This game changed. Refresh the coffee queue.', 409);
 const active = coffeeOrderEntries(event).filter(({order}) => order.status === 'active');
 let selected;
 if (op.type === 'coffee-complete') {
  selected = active.filter(({slug, orderId, order}) =>
   slug === op.slug && orderId === op.orderId && order.version === op.expectedVersion);
  requireValue(selected.length === 1, 'This order changed. Refresh the coffee queue.', 409);
 } else {
  const reviewed = Array.isArray(op.orders) ? new Set(op.orders.map(row => JSON.stringify(row))) : new Set();
  requireValue(active.length > 0 && active.length === reviewed.size && active.every(({slug, orderId, order}) =>
   reviewed.has(JSON.stringify([slug, orderId, order.version]))), 'Pending orders changed. Review the refreshed queue before clearing.', 409);
  selected = active;
 }
 const status = op.type === 'coffee-complete' ? 'completed' : 'cancelled';
 for (const {order} of selected) {
  order.status = status;
  order.version++;
  order.updatedAt = now;
  delete order.requestId;
 }
}

function applyCoffeeOrder(state, actor, op, now) {
 const slug = actor.role === 'admin' ? op.slug : actor.slug;
 requireValue(!op.slug || op.slug === slug, 'Choose your player name.', 403);
 requireValue(slug !== HOST && state.players.some(p => p.slug === slug), 'Choose your player name.');
 requireValue(['save', 'cancel'].includes(op.action), 'Choose save or cancel.');
 requireValue(typeof op.requestId === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(op.requestId), 'Reopen the coffee form and try again.');
 requireValue(Number.isSafeInteger(op.expectedVersion) && op.expectedVersion >= 0, 'Reload your coffee order.');
 const event = coffeeEvent(state, op.eventId, now, op.action !== 'cancel');
 requireValue(typeof op.orderId === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(op.orderId), 'Reopen the coffee form and try again.');
 const old = event.coffeeOrders?.[slug]?.[op.orderId];
 requireValue(!Object.values(event.coffeeOrders?.[slug] || {}).some(order => order.status === 'completed'),
  'The Commish has already completed your coffee order for this game.', 409);
 let options;
 if (op.action === 'save') {
  const raw = op.order;
  const drink = canonicalDrink(raw?.drink);
  requireValue(typeof drink === 'string' && Object.hasOwn(coffeeDrinks, drink) && ['hot', 'iced'].includes(raw.temperature), 'Choose your drink and Hot or Iced.');
  requireValue(typeof raw.milk === 'boolean', 'Choose your coffee extras.');
  requireValue(raw.creamer === undefined || (typeof raw.creamer === 'string' && Object.hasOwn(creamers, raw.creamer)), 'Choose a creamer option.');
  // Older forms send only a milk checkbox. Preserve an existing foam selection on unrelated edits.
  const creamer = raw.creamer === undefined && raw.milk && canonicalDrink(old?.drink) === drink && old.milk
   ? creamerFor(old) : creamerFor(raw);
  // Cached forms still send a checkbox. Keep any saved count if it stays checked.
  const packets = raw.steviaPackets !== undefined ? raw.steviaPackets :
   typeof raw.stevia === 'boolean' ? (raw.stevia ? Math.max(1, steviaPacketCount(old)) : 0) : NaN;
  requireValue(Number.isSafeInteger(packets) && packets >= 0, 'Enter a whole number of Stevia packets, or 0 for none.');
  const shots = raw.extraShots !== undefined ? raw.extraShots :
   typeof raw.extraShot === 'boolean' ? (raw.extraShot ? Math.max(1, espressoShotCount(old)) : 0) : NaN;
  requireValue(Number.isSafeInteger(shots) && shots >= 0, 'Enter a whole number of extra espresso shots, or 0 for none.');
  requireValue(raw.caffeine === undefined || Object.hasOwn(coffeeCaffeine, raw.caffeine), 'Choose DeCaf or Regular.');
  options = {drink, temperature: raw.temperature, caffeine: raw.caffeine ?? old?.caffeine ?? 'high-octane', milk: includesOatMilk(drink) || creamer !== 'none', creamer, stevia: packets > 0, steviaPackets: packets, extraShot: shots > 0, extraShots: shots};
 } else {
  requireValue(old, 'There is no coffee order to cancel.', 409);
  const packets = steviaPacketCount(old);
  const shots = espressoShotCount(old);
  options = {drink: canonicalDrink(old.drink), temperature: old.temperature, caffeine: old.caffeine ?? 'high-octane', milk: old.milk, creamer: creamerFor(old), stevia: packets > 0, steviaPackets: packets, extraShot: shots > 0, extraShots: shots};
 }
 const status = op.action === 'cancel' ? 'cancelled' : 'active';
 const previous = publicCoffeeOrder(old);
 const same = previous?.status === status && Object.keys(options).every(key => previous[key] === options[key]);
 if (old?.requestId === op.requestId) {
  requireValue(same, 'This request was already used for a different coffee order.', 409);
  return false;
 }
 requireValue((old?.version || 0) === op.expectedVersion, 'Your coffee order changed on another device. Reopen the form to review it.', 409);
 if (same) return false;
 requireValue(status !== 'active' || old?.status === 'active' || !Object.entries(event.coffeeOrders?.[slug] || {}).some(([id, order]) => id !== op.orderId && order.status === 'active'), 'Your coffee pre-order was saved on another device. Reopen the form to make changes.', 409);
 event.coffeeOrders ||= {};
 event.coffeeOrders[slug] ||= {};
 event.coffeeOrders[slug][op.orderId] = {...options, status, version: (old?.version || 0) + 1, requestId: op.requestId, createdAt: old?.createdAt || now, updatedAt: now};
 return true;
}

export function applyOperation(state,actor,op,now=new Date().toISOString()){
 const admin=actor.role==='admin';
 if(op.type==='coffee'){
  if (!applyCoffeeOrder(state, actor, op, now)) return state;
 }else if(op.type==='coffee-complete'||op.type==='coffee-clear'){
  manageCoffeeOrders(state, actor, op, now);
 }else if(op.type==='respond'){
  const slug=admin?op.slug:actor.slug;
  requireValue(admin||!op.slug||op.slug===actor.slug,'This link belongs to another player.',403);
  requireValue(state.players.some(p=>p.slug===slug),'Unknown player.');
  const e=state.events.find(e=>e.id===op.eventId);requireValue(e&&liveEvent(e),'Event unavailable.',404);
  requireValue(!e.closeoutPending,'This game is being closed out.',409);
  requireValue(admin||e.open,'RSVPs are closed. Contact The Commish.',409);
  requireValue(['yes','maybe','no','tbd'].includes(op.answer),'Choose In, Maybe or Out.');
  requireValue(slug!==HOST||op.answer==='yes','The host’s response stays In.',409);
  const old=e.responses[slug];e.responses[slug]={answer:op.answer,order:op.answer==='yes'&&old?.answer==='yes'?old.order:++state.sequence,updatedAt:now};
 }else{
  requireValue(admin,'Commish sign-in required.',403);
  if(op.type==='closeout-prepare'){
   const e=state.events.find(e=>e.id===op.eventId);
   if(!e&&state.closeouts?.some(receipt=>receipt.rsvpEventId===op.eventId&&receipt.requestId===op.requestId))return state;
   requireValue(e&&canCloseOutEvent(e,now),'Event cannot be closed out.',409);
   requireValue(e.metadata.date===op.confirmationDate&&e.metadata.slot===op.slot&&e.metadata.title===op.title,'Event details changed. Review the preview again.',409);
   requireValue(validCloseoutRequestId(op.requestId)&&op.payoutsConfirmed===true&&op.receiptsReviewed===true&&op.resultsConfirmed===true&&/^[a-f0-9]{40}$/.test(op.resultsRevision||'')&&Number.isSafeInteger(op.historyRevision)&&op.historyRevision>=0,'Invalid close-out preparation.');
   requireValue(e.closeoutPending?e.closeoutPending.requestId===op.requestId:state.revision===op.expectedStateRevision,'Event changed or another close-out is pending. Review the preview again.',409);
   if(e.closeoutPending?.requestId===op.requestId&&e.closeoutPending.historyRevision===op.historyRevision&&e.closeoutPending.resultsRevision===op.resultsRevision)return state;
   e.closeoutPending={requestId:op.requestId,historyRevision:op.historyRevision,resultsRevision:op.resultsRevision,evidence:op.evidence,startedAt:e.closeoutPending?.startedAt||now,payoutsConfirmed:true,receiptsReviewed:true,resultsConfirmed:true};e.open=false;
  }else if(op.type==='closeout-finalize'){
   if(state.closeouts?.some(receipt=>receipt.rsvpEventId===op.eventId&&receipt.requestId===op.requestId))return state;
   const e=state.events.find(e=>e.id===op.eventId),pending=e?.closeoutPending,r=op.receipt;
   requireValue(e&&pending&&pending.requestId===op.requestId&&r?.protocol===1&&r.closed===true&&r.eventId===e.metadata.slot+':'+e.metadata.date&&r.rsvpEventId===e.id&&r.requestId===pending.requestId&&r.receiptId===pending.requestId&&r.resultsRevision===pending.resultsRevision&&typeof r.closedAt==='string'&&Number.isFinite(Date.parse(r.closedAt)),'Cashier completion receipt did not match the pending game.',409);
   const receipt={protocol:1,eventId:r.eventId,rsvpEventId:r.rsvpEventId,requestId:r.requestId,closed:true,receiptId:r.receiptId,closedAt:r.closedAt,resultsRevision:r.resultsRevision};
   state.closeouts=[...(state.closeouts||[]),receipt].slice(-500);state.events=state.events.filter(item=>item.id!==e.id);
  }else if(op.type==='link'){
   const p=state.players.find(p=>p.slug===op.slug);requireValue(p,'Unknown player.');p.linkHash=op.hash;p.generation++;
  }else if(op.type==='event'){
   requireValue(Number.isInteger(op.capacity)&&op.capacity>=1&&op.capacity<=90,'Capacity must be 1–90.');
   requireValue(typeof op.open==='boolean','Choose open or closed.');
   const metadata=validateMetadata(op.metadata);
   requireValue(!(state.closeouts||[]).some(receipt=>receipt.eventId===metadata.slot+':'+metadata.date),'This dated game was permanently closed out. Choose a new date.',409);
   requireValue(metadata.slot!=='sunday'||op.capacity<=9,'Sunday is a single table with up to 9 seats.');
   requireValue(metadata.date!=='Date TBD'||!op.open,'Keep undated events closed until a date is confirmed.');
   let e=state.events.find(e=>e.id===op.eventId);
   const headsUp = metadata.slot === HEADS_UP.slot;
   if (headsUp) {
    requireValue(op.capacity === HEADS_UP.capacity, 'Heads-Up requires exactly 16 seats.');
    requireValue(!op.open || !!e, 'Create Heads-Up events with RSVPs closed.');
    requireValue(!op.open || metadata.time, 'Choose a start time before opening Heads-Up RSVPs.');
   }
   if(e){
    requireValue((e.metadata.slot === HEADS_UP.slot) === headsUp, 'Keep the championship separate from other games.',409);
    requireValue(liveEvent(e),'Restore this event before editing it.',409);requireValue(!e.closeoutPending,'Resume this event’s pending close-out first.',409);
    requireValue(!state.events.some(other=>other!==e&&liveEvent(other)&&other.metadata.slot===metadata.slot&&other.metadata.date===metadata.date),'This event type and date already exist.',409);
    e.metadata={...e.metadata,...metadata};if(metadata.slot!=='sunday'&&!headsUp){delete e.metadata.startingStack;delete e.metadata.blindStructure;}e.capacity=op.capacity;e.open=op.open;
   }else{
    requireValue(!op.eventId,'Unknown event.');requireValue(state.events.length<100,'Event archive is full. Export a backup and contact maintenance.');
    requireValue(!state.events.some(e=>liveEvent(e)&&e.metadata.slot===metadata.slot&&e.metadata.date===metadata.date),'This event type and date already exist.');
    if (!headsUp) {
     const baseCents=metadata.slot==='mtt'?4000:3000;
     const defaultBountyOnRebuy=metadata.slot==='mtt'||op.capacity>9;
     metadata.rsvpBuyInCents??=baseCents;
     metadata.rsvpRebuyCents??=baseCents;
     if(metadata.rsvpBountyCents==null){
      metadata.rsvpBountyCents=1000;
      metadata.rsvpBountyOnRebuy=defaultBountyOnRebuy;
     }else if(metadata.rsvpBountyOnRebuy===undefined){
      metadata.rsvpBountyOnRebuy=metadata.rsvpBountyCents>0&&defaultBountyOnRebuy;
     }
    }
    state.events.push({id:op.newId,metadata,responses:{},capacity:op.capacity,open:op.open,archived:false});
   }
  }else if(['archive','cancel','delete','restore'].includes(op.type)){
   const e=state.events.find(e=>e.id===op.eventId);requireValue(e,'Unknown event.');requireValue(!e.closeoutPending,'Resume this event’s pending close-out first.',409);
   const restoring=op.type==='restore'||op.type==='archive'&&e.archived;
   requireValue(!restoring||!(state.closeouts||[]).some(receipt=>receipt.eventId===e.metadata.slot+':'+e.metadata.date),'This dated game was permanently closed out.',409);
   requireValue(!restoring||!state.events.some(other=>other!==e&&liveEvent(other)&&other.metadata.slot===e.metadata.slot&&other.metadata.date===e.metadata.date),'Another event already uses this date and type.',409);
   if(restoring){e.archived=false;e.cancelled=false;e.deletedAt=null;}
   else if(op.type==='cancel'){requireValue(!e.deletedAt,'Restore this event first.',409);e.cancelled=true;e.cancelledAt=now;}
   else if(op.type==='delete')e.deletedAt=now;
   else e.archived=true;
   e.open=false;
  }else if(op.type==='promote'){
   const e=state.events.find(e=>e.id===op.eventId);requireValue(e&&liveEvent(e)&&!e.closeoutPending&&e.responses[op.slug]?.answer==='yes','Player must request In.');
   const orders=Object.values(e.responses).filter(r=>r.answer==='yes').map(r=>r.order);e.responses[op.slug].order=Math.min(0,...orders)-1;
  }else throw new Rejected('Unknown operation.');
 }
 // Host reservation is enforced on every successful save, including legacy records.
 if(state.players.some(p=>p.slug===HOST))for(const e of state.events.filter(e=>liveEvent(e)&&!e.closeoutPending))e.responses[HOST]={...(e.responses[HOST]||{}),answer:'yes',order:0,updatedAt:e.responses[HOST]?.answer==='yes'?e.responses[HOST].updatedAt:now};
 state.revision++;state.updatedAt=now;
 state.audit.push({at:now,actor:admin?'commish':actor.role==='shared'?'shared:'+actor.slug:actor.slug,type:op.type,eventId:op.eventId||null,slug:op.slug||actor.slug||null});state.audit=state.audit.slice(-500);
 return state;
}
