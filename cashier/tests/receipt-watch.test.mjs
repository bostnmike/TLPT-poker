import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextScanDelay,receiptInbox,scanSummary} from '../lib/receipt-watch.mjs';
import {parseReceipt,routeReceipt,totals} from '../lib/receipt.mjs';

const game={slot:'friday',id:'friday:2026-01-02',date:'2026-01-02',receiptStart:Date.parse('2026-01-02T05:00Z'),receiptEnd:Date.parse('2026-01-03T11:00Z'),rules:{entry:4000,rebuy:3000,entryPrize:3000,bounty:1000,food:1500}};
const email=(i,provider,subject,body='')=>({id:'sample'+i,internalDate:game.receiptStart+3600000+i*1000,from:'service@'+provider+'.com',subject,body,authenticationResults:'mx.google.com; dkim=pass header.d='+provider+'.com;'});
const toRow=p=>({id:p.sourceId,source_id:p.sourceId,method:p.method,event_id:p.eventId,candidate_event_ids:JSON.stringify(p.candidateIds),received_at:p.receivedAt,kind:p.kind,cents:p.cents,status:'review'});

test('incoming templates need neither a QR code nor a known note and each genuine example enters review once',()=>{
 const mails=[email(0,'venmo','Guest paid you $20.00','Thanks'),
  email(1,'venmo','Visitor paid $15.00 to your Venmo account. Leave it in Venmo or transfer it to your bank account.',''),
  email(2,'paypal','Sample sent you $30.00 USD','Amount\n$30.00 USD\nTransaction ID\n1234567890ABCDE12'),
  email(3,'paypal',"You've got money",'Another Guest sent you $35.00 USD\nAmount\n$35.00 USD\nTransaction ID\nABCDE123456789012')];
 const rows=new Map();
 for(const mail of [...mails,...mails]){
  const p=routeReceipt(parseReceipt(mail),[game]);
  assert.equal(p.eventId,game.id);assert.equal(p.kind,'unknown');
  rows.set(p.sourceId,toRow(p));
 }
 const inbox=receiptInbox(game.id,[...rows.values()]);
 assert.deepEqual([inbox.open,inbox.unclassified,inbox.venmo,inbox.paypal],[4,4,2,2]);
 assert.equal(inbox.rows[0].cents,3500);
 assert.equal(totals(inbox.rows).collected,0);
 for(const subject of ['You paid Example $40.00','Spend $20, get $20 for the holidays'])assert.equal(parseReceipt(email(4,'venmo',subject)).rejected,'not-receipt');
});

test('selected event inbox includes linked and resolved email independently of item filters, never manual rows',()=>{
 const row={source_id:'gmail:sample',event_id:game.id,method:'venmo',status:'review',kind:'unknown'};
 const payments=[row,{...row,status:'linked'},{...row,status:'void'},{...row,status:'confirmed'},{...row,status:'ignored'},
  {...row,source_id:'manual:sample'},{...row,event_id:'other'},{...row,event_id:null,candidate_event_ids:'["other"]'},
  {...row,event_id:null,candidate_event_ids:JSON.stringify([game.id,'other']),method:'paypal'}];
 const inbox=receiptInbox(game.id,payments);
 assert.deepEqual([inbox.rows.length,inbox.open,inbox.paypal],[6,2,1]);
 assert.equal(receiptInbox('',payments).rows.length,0);
});

test('manual checks stop after four starts, take account of slow responses, and never catch up after a long pause',()=>{
 assert.equal(nextScanDelay(0,0,1,2000),13000);
 assert.equal(nextScanDelay(0,15000,2,35000),0);
 assert.equal(nextScanDelay(0,30000,3,34000),11000);
 assert.equal(nextScanDelay(0,45000,4,49000),null);
 assert.equal(nextScanDelay(0,47000,3,49000),null);
 assert.equal(nextScanDelay(0,0,1,61000),null);
});

test('zero new imports does not imply an empty inbox or a healthy provider',()=>{
 const s=scanSummary({providers:['venmo'],failed:['paypal'],imported:0,existing:2,unverified:1,partial:true});
 for(const part of ['Venmo checked','PayPal unavailable','already recorded','unverified','incomplete'])assert.ok(s.includes(part));
 assert.doesNotMatch(s,/PayPal checked/);
 assert.match(scanSummary({providers:['venmo','paypal'],imported:0},2),/2 imported during this watch/);
 assert.match(scanSummary({noEvents:true}),/No open game/);
});
