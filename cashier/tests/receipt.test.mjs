import {test} from 'node:test';import assert from 'node:assert/strict';import {parseReceipt,routeReceipt,totals} from '../lib/receipt.mjs';import {normalizeSchedule,easternEpoch,allocation,checkoutUrl,stalePaymentPredicate} from '../lib/events.mjs';
const source={events:[{slot:'friday',title:'Friday',date:'Friday, October 16, 2026'},{slot:'saturday',title:'Saturday',date:'Saturday, October 17, 2026'},{slot:'mtt',title:'MTT',date:'Saturday, October 24, 2026',tables:2}]};
const events=normalizeSchedule(source,{events:{}},Date.parse('2026-10-14T17:00:00Z'));
const receipt={id:'abc123receipt',from:'Venmo <venmo@venmo.com>',authenticationResults:'mx.google.com; dkim=pass header.i=@venmo.com; spf=pass',subject:'Test Player paid you $50.00',body:'Payment received\nMTT\nThanks',internalDate:String(Date.parse('2026-10-24T17:00:00Z'))};
test('three slots take their prices from the event rules',()=>{assert.deepEqual(events.map(e=>e.rules.entry),[3000,3000,5000]);assert.deepEqual(events.map(e=>e.rules.rebuy),[3000,3000,4000]);assert.equal(events[0].rules.bounty,0);assert.equal(events[2].rules.bounty,1000);});
test('Eastern date boundaries account for daylight saving',()=>{assert.equal(new Date(easternEpoch('2026-10-16')).toISOString(),'2026-10-16T04:00:00.000Z');assert.equal(new Date(easternEpoch('2026-11-06',6)).toISOString(),'2026-11-06T11:00:00.000Z');});
test('authenticated MTT receipt routes to MTT, while legacy $30 needs a buy-in/rebuy choice',()=>{assert.equal(routeReceipt(parseReceipt(receipt),events).eventId,'mtt:2026-10-24');const regular=routeReceipt(parseReceipt({...receipt,subject:'Test Player paid you $30.00',body:'TLPT',internalDate:String(Date.parse('2026-10-16T23:00:00Z'))}),events);assert.equal(regular.eventId,'friday:2026-10-16');assert.equal(regular.kind,'unknown');});
test('old receipts cannot become payments for replacement events',()=>{const next=normalizeSchedule({events:[{slot:'friday',title:'Next Friday',date:'Friday, October 23, 2026'}]},{events:{}},Date.parse('2026-10-20T12:00:00Z'));const old=parseReceipt({...receipt,subject:'Test Player paid you $30.00',body:'TLPT',internalDate:String(Date.parse('2026-10-16T23:00:00Z'))});assert.equal(routeReceipt(old,next).rejected,'outside-active-events');});
test('dated checkout notes support an exact event and category, including early payment',()=>{const e=events[0],url=new URL(checkoutUrl(e,'rebuy'));assert.equal(url.searchParams.get('amount'),'30.00');const p=routeReceipt(parseReceipt({...receipt,subject:'Test Player paid you $30.00',body:url.searchParams.get('note'),internalDate:String(Date.parse('2026-10-14T17:00:00Z'))}),events);assert.equal(p.eventId,e.id);assert.equal(p.kind,'rebuy');});
test('same-day pizza for two events remains unassigned',()=>{const list=normalizeSchedule({events:[{slot:'saturday',title:'Saturday',date:'Saturday, October 24, 2026'},{slot:'mtt',title:'MTT',date:'Saturday, October 24, 2026'}]},{events:{}},Date.parse('2026-10-14T12:00:00Z'));const p=routeReceipt(parseReceipt({...receipt,subject:'Test Player paid you $15.00',body:'🍕'}),list);assert.equal(p.eventId,null);assert.equal(p.candidateIds.length,2);});
test('sender spoofing and nonpayment messages are rejected',()=>{for(const x of [{from:'venmo@evil.com'},{from:'venmo@venmo.com.evil.com'},{authenticationResults:'mx.google.com; dkim=fail header.i=@venmo.com'},{authenticationResults:'evil.com; dkim=pass header.i=@venmo.com'},{subject:'Your $5 is out there'},{subject:'You paid Test Player $50.00'}])assert.ok(parseReceipt({...receipt,...x}).rejected);});
test('the newest upcoming event in each slot is selected without inventing dates',()=>{const s={events:[...source.events,{slot:'friday',title:'Later Friday',date:'Friday, October 23, 2026'}]};assert.equal(normalizeSchedule(s,{events:{}},Date.parse('2026-10-14T12:00:00Z'))[0].date,'2026-10-16');assert.equal(normalizeSchedule(s,{events:{}},Date.parse('2026-10-20T12:00:00Z'))[0].date,'2026-10-23');assert.equal(normalizeSchedule({events:[]},{events:{}}).length,0);});
test('metadata edits retain identity; date replacement changes only that slot',()=>{const changed=structuredClone(source);changed.events[0].title='New title';changed.events[0].rsvps={red:'yes'};assert.deepEqual(normalizeSchedule(changed,{events:{}},Date.parse('2026-10-14T12:00:00Z')).map(e=>e.id),events.map(e=>e.id));changed.events[0].date='Friday, October 23, 2026';const ids=normalizeSchedule(changed,{events:{}},Date.parse('2026-10-14T12:00:00Z')).map(e=>e.id);assert.equal(ids[0],'friday:2026-10-23');assert.equal(ids[1],events[1].id);assert.equal(ids[2],events[2].id);});
test('confirmed totals use stored allocations so later price edits cannot alter collected money',()=>{const a=allocation(events[0],'entry');const rows=[{status:'confirmed',kind:'entry',cents:3000,prize_cents:a.prize,bounty_cents:a.bounty,food_cents:a.food},{status:'confirmed',kind:'rebuy',cents:3000,prize_cents:3000,bounty_cents:0,food_cents:0},{status:'review',kind:'entry',cents:3000},{status:'void',kind:'entry',cents:3000}];assert.deepEqual(totals(rows),{collected:6000,prizePool:6000,bounty:0,food:0,other:0,entries:1,rebuys:1,reloads:0,pizzas:0,review:1});});
test('invalid schedule cannot yield a wipe plan',()=>{assert.throws(()=>normalizeSchedule({events:[{slot:'friday',title:'Invalid',date:'Friday, February 30, 2026'}]},{events:{}}));assert.throws(()=>normalizeSchedule({},{events:{}}));});

test('both observed Venmo incoming subjects retain payer, amount, ID and event routing',()=>{
 for(const subject of ['Test Player paid you $30.00','Test Player paid $30.00 to your Venmo account. Leave it in Venmo or transfer it to your bank account.','Test Player paid $30.00 to your Venmo account.']){
  const p=routeReceipt(parseReceipt({...receipt,subject,body:'TLPT friday entry',internalDate:String(Date.parse('2026-10-16T23:00:00Z'))}),events);
  assert.equal(p.payer,'Test Player');assert.equal(p.cents,3000);assert.equal(p.sourceId,'gmail:abc123receipt');assert.equal(p.eventId,'friday:2026-10-16');assert.equal(p.kind,'entry');
 }
 assert.equal(parseReceipt({...receipt,subject:'Test Player paid $1,234.56 to your Venmo account. Leave it in Venmo or transfer it to your bank account.'}).cents,123456);
});
test('the alternate incoming format retains all authentication checks and never accepts transfers or outgoing payments',()=>{
 const subject='Test Player paid $30.00 to your Venmo account. Leave it in Venmo or transfer it to your bank account.';
 for(const change of [{authenticationResults:'mx.google.com; dkim=fail header.i=@venmo.com'},{authenticationResults:'mx.google.com; dkim=pass header.i=@evil.com'},{from:'Venmo <venmo@evil.com>'},{subject:'You paid Test Player $30.00'},{subject:'Your $30.00 transfer from Visa is complete'},{subject:'Test Player requested $30.00'},{subject:'Fwd: '+subject},{subject:subject+' Click here to claim.'}])assert.ok(parseReceipt({...receipt,subject,...change}).rejected);
});

test('incoming PayPal text requires an authenticated service sender, matching USD amount and transaction ID',()=>{
 const payment={...receipt,id:'paypal-gmail-1',from:'PayPal <service@paypal.com>',authenticationResults:'mx.google.com; dkim=pass header.i=@paypal.com;',subject:'Fixture Player sent you $40.00 USD',body:'Hello, Sample Recipient\nFixture Player sent you $40.00\u00a0USD\nAmount\n$40.00\u00a0USD\nTransaction date\nOctober 16, 2026\nTransaction ID\n12AB34567CD890123\nGo to PayPal'};
 const parsed=parseReceipt(payment);
 assert.equal(parsed.method,'paypal');assert.equal(parsed.cents,4000);assert.equal(parsed.payer,'Fixture Player');
 assert.equal(parsed.sourceId,'gmail:paypal:12AB34567CD890123');
 assert.equal(parseReceipt({...payment,id:'paypal-gmail-2'}).sourceId,parsed.sourceId);
 assert.equal(parseReceipt({...payment,from:'service@paypal.com.example.org'}).rejected,'sender');
 assert.equal(parseReceipt({...payment,authenticationResults:'mx.google.com; dkim=pass header.i=@evil.example;'}).rejected,'authentication');
 assert.equal(parseReceipt({...payment,subject:'You sent a $40.00 USD payment'}).rejected,'not-receipt');
 assert.equal(parseReceipt({...payment,subject:'Fixture Player sent you $40.00 EUR'}).rejected,'not-receipt');
 assert.equal(parseReceipt({...payment,body:payment.body+'\nYour payment is pending'}).rejected,'not-receipt');
 assert.equal(parseReceipt({...payment,body:payment.body.replace('\n$40.00','\n$41.00')}).rejected,'paypal-details');
 assert.equal(parseReceipt({...payment,body:payment.body.replace('12AB34567CD890123','')}).rejected,'paypal-details');
});

test('generic PayPal subject requires one incoming line, matching amount, sender authentication and the same unique ID',()=>{
 const mail={...receipt,from:'PayPal <service@paypal.com>',authenticationResults:'mx.google.com; dkim=pass header.i=@paypal.com;',subject:"You've got money",body:'Host, you received $30.00 USD\nExample Payer sent you $30.00\u00a0USD\nTransaction ID\n12AB34567CD890123\nAmount\n$30.00 USD'};
 const parsed=parseReceipt(mail);
 assert.equal(parsed.method,'paypal');assert.equal(parsed.payer,'Example Payer');assert.equal(parsed.cents,3000);
 assert.equal(parsed.sourceId,parseReceipt({...mail,id:'other-receipt',subject:'Example Payer sent you $30.00 USD'}).sourceId);
 for(const body of [mail.body.replace('sent you','requested'),mail.body.replace('Amount\n$30','Amount\n$31'),mail.body+'\nOther sent you $30.00 USD',mail.body+'\nPayment is on hold',mail.body.replace('12AB34567CD890123','')]){
  assert.ok(parseReceipt({...mail,body}).rejected);
 }
 assert.ok(parseReceipt({...mail,authenticationResults:''}).rejected);
});
