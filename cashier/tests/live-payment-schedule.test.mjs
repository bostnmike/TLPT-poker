import {test} from 'node:test';
import assert from 'node:assert/strict';
import {livePaymentSchedule,receiptSchedule} from '../lib/live-payment-schedule.mjs';
import {applyPaymentFormat,normalizeSchedule,paymentSelection,receiptPaymentItems} from '../lib/events.mjs';
import {applyOperation,publicFeed} from '../../rsvp/model.mjs';
import {routeReceipt} from '../lib/receipt.mjs';
import {paymentItemAmounts,paymentPortion} from '../lib/payment-portions.mjs';
const now=Date.parse('2026-10-31T17:00:00Z'),financials={events:{}};
const game=(id,slot,date,extra={})=>({id,slot,date,title:id,rsvpOpen:true,rsvps:{bostnmike:'yes'},waitlist:[],...extra});
const feed={schemaVersion:1,revision:140,cancelledEvents:[{id:'friday-2026-10-30',date:'2026-10-30'}],events:[game('fri-new','friday','2026-11-06'),game('sat-new','saturday','2026-11-07'),game('later','friday','2026-11-13',{rsvpOpen:false}),game('saturday-2026-10-31','friday','2026-12-11',{rsvpOpen:false}),game('mtt-pending','mtt','Date TBD',{rsvpOpen:false})]};
const previous=normalizeSchedule({events:[{slot:'friday',date:'2026-10-30',title:'Past Friday'},{slot:'saturday',date:'2026-10-31',title:'Removed Saturday'},{slot:'mtt',date:'2026-10-24',title:'Past MTT'}]},financials,now);
test('live open dates replace the static schedule, ignoring closed, canceled, moved and undated games',()=>{
 const events=livePaymentSchedule(feed,financials,previous,[],now);
 assert.deepEqual(events.map(e=>e.id),['friday:2026-11-06','saturday:2026-11-07']);
 assert.deepEqual(events.map(e=>e.rules.entry),[3000,3000]);assert.equal(events[0].liveEventId,'fri-new');
});
test('schedule changes retain dated ledgers separately without moving their identities, rules or receipts',()=>{
 const events=livePaymentSchedule(feed,financials,previous,previous.map(e=>e.id),now);
 assert.equal(events.length,5);const old=events.find(e=>e.id===previous[2].id);assert.ok(old.savedOnly);assert.deepEqual(old.rules,previous[2].rules);assert.equal(old.receiptStart,previous[2].receiptStart);
 const intake=receiptSchedule(events,now).map(e=>e.id);
 assert.ok(!intake.includes('saturday:2026-10-31'));assert.ok(!intake.includes('friday:2026-10-30'));assert.ok(intake.includes('mtt:2026-10-24'));
 assert.ok(!receiptSchedule(events.map(e=>({...e,historyClearedAt:'cleared'})),now).length);
});
test('RSVP-only edits keep payment identity and prices; published financials and same-event format choices remain scoped',()=>{
 const changed=structuredClone(feed);changed.events[0].rsvps.red='yes';changed.events[0].title='Edited title';
 const priced=livePaymentSchedule(changed,{events:{'2026-11-06':{entryAmount:30,bounty:{amount:5},foodAmount:10}}},[],[],now);
 assert.equal(priced[0].id,'friday:2026-11-06');assert.equal(priced[0].title,'Edited title');assert.equal(priced[0].rules.entry,3500);assert.equal(priced[0].rules.food,1000);
});
test('an unavailable or invalid live feed cannot fall back to old static active dates',()=>{
 assert.throws(()=>livePaymentSchedule({},financials,previous,[],now));
 const empty=livePaymentSchedule({...feed,events:[]},financials,previous,[previous[2].id],now);assert.equal(empty.length,1);assert.ok(empty[0].savedOnly);
});
test('Commish bounty controls first entry for this event, including zero and returning control to Cashier',()=>{
 const metadata={slot:'saturday',date:'2026-11-07',title:'Fixture Saturday',format:'500K',day:'Saturday',time:'7:00 PM',endTime:'11:30 PM',location:'Room',address:'Cary',structure:'Test'};
 const state={revision:1,sequence:1,audit:[],players:[{slug:'bostnmike',name:'Host'},{slug:'red',name:'Red'}],events:[{
  id:'sat-new',metadata,capacity:9,open:true,responses:{red:{answer:'yes',order:1}}
 }]};
 const oldOverride={mode:'bounty',bounty_cents:500};
 const edit = (value,includeRebuy=false) => applyOperation(state,{role:'admin'},{type:'event',eventId:'sat-new',capacity:9,open:true,metadata:{...metadata,rsvpBountyCents:value,rsvpBountyOnRebuy:includeRebuy}});
 const getEvent = () => livePaymentSchedule(publicFeed(state,new Date(now)),financials,[],[],now)[0];
 const priced = () => applyPaymentFormat(getEvent(),oldOverride);
 assert.equal(priced().rules.entry,3500);
 assert.throws(()=>edit(1000.5),/Enter a bounty/);
 assert.throws(()=>edit(-1),/Enter a bounty/);
 assert.throws(()=>edit(100001),/Enter a bounty/);
 edit(1000);
 assert.deepEqual(paymentSelection(priced(),['entry']),{items:['entry'],kind:'entry',cents:4000,prize:3000,bounty:1000,food:0});
 assert.deepEqual(paymentSelection(priced(),['rebuy']),{items:['rebuy'],kind:'rebuy',cents:3000,prize:3000,bounty:0,food:0});
 edit(1000,true);
 const bountyEvent=priced();
 assert.deepEqual(paymentSelection(bountyEvent,['rebuy']),{items:['rebuy'],kind:'rebuy',cents:4000,prize:3000,bounty:1000,food:0});
 const combo=paymentSelection(bountyEvent,['rebuy','food']);
 assert.equal(combo.cents,5500);
 assert.equal(combo.bounty,1000);
 assert.equal(paymentPortion({kind:combo.kind,cents:combo.cents,item_cents:JSON.stringify(paymentItemAmounts(bountyEvent,combo.items))},'rebuy'),4000);
 const receipt={note:'TLPT saturday 2026-11-07 rebuy',receivedAt:'2026-11-08T01:00:00Z',cents:4000};
 assert.equal(routeReceipt(receipt,[bountyEvent]).kind,'rebuy');
 assert.equal(routeReceipt({...receipt,cents:3000},[bountyEvent]).kind,bountyEvent.rules.bountyOptional?'rebuy':'unknown');
 assert.equal(priced().id,'saturday:2026-11-07');
 assert.equal(state.events[0].responses.red.answer,'yes');
 const active=getEvent();
 edit(0);
 assert.equal(priced().rules.entry,3000);
 assert.equal(priced().paymentFormat,'standard');
 const later={schemaVersion:1,revision:state.revision,events:[]};
 const retained=livePaymentSchedule(later,financials,[active],[active.id],now)[0];
 assert.equal(applyPaymentFormat(retained,oldOverride).rules.entry,4000);
 assert.equal(applyPaymentFormat(retained,oldOverride).rules.rebuy,4000);
 edit(null);
 assert.equal(priced().rules.entry,3500);
});


test('optional bounty is an item-level choice and tagged receipts recognize either price',()=>{
 const live=game('optional','friday','2026-11-06',{rsvpBuyInCents:3000,rsvpRebuyCents:3000,rsvpBountyCents:1000,rsvpBountyOnRebuy:false,rsvpBountyOptional:true});
 const [event]=livePaymentSchedule({...feed,events:[live]},financials,[],[],now);
 const priced=applyPaymentFormat(event);
 assert.equal(priced.rules.bountyOptional,true);
 assert.equal(paymentSelection(priced,['entry']).cents,4000);
 assert.deepEqual(paymentSelection(priced,['entry','rebuy','food'],{entry:false}),{items:['entry','rebuy','food'],kind:'entry+rebuy+food',cents:7500,prize:6000,bounty:0,food:1500});
 assert.deepEqual(paymentItemAmounts(priced,['entry','food'],{entry:false}),{entry:3000,food:1500});
 const tagged={note:'TLPT friday entry',receivedAt:'2026-11-07T01:00:00Z'};
 for(const cents of [3000,4000]){
  const receipt=routeReceipt({...tagged,cents},[priced]);
  assert.equal(receipt.kind,'entry');
  const choice=receiptPaymentItems(priced,receipt);
  assert.equal(paymentSelection(priced,choice.items,choice.bountyChoices).cents,cents);
 }
 const combined=receiptPaymentItems(priced,{kind:'unknown',cents:4500});
 assert.deepEqual(combined,{items:['entry','food'],bountyChoices:{entry:false}});
 const rebuyBounty=applyPaymentFormat({...event,rsvpBountyOnRebuy:true});
 assert.equal(paymentSelection(rebuyBounty,['entry','rebuy'],{rebuy:false}).bounty,1000);
 const plainRebuy=routeReceipt({...tagged,note:'TLPT friday rebuy',cents:3000},[rebuyBounty]);
 assert.deepEqual(receiptPaymentItems(rebuyBounty,plainRebuy),{items:['rebuy'],bountyChoices:{rebuy:false}});
 assert.throws(()=>paymentSelection(applyPaymentFormat({...event,rsvpBountyOptional:undefined}),['entry'],{entry:false}),/bounty option/);
 assert.throws(()=>paymentSelection(priced,['entry'],{entry:'false'}),/bounty option/);
 assert.throws(()=>livePaymentSchedule({...feed,events:[{...live,rsvpBountyOptional:'true'}]},financials,[],[],now),/optional RSVP bounty/);
});
