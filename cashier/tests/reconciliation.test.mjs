import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcile} from '../lib/reconciliation.mjs';
import {batchPlan} from '../lib/batch-payments.mjs';

const id=()=>crypto.randomUUID();
const players=[{slug:'blue',name:'Blue'},{slug:'green',name:'Green'}];
const aliases=[{player_slug:'blue',payer_key:'blue sender'}];
const event={id:'friday:2026-12-18',rules:{entry:4000,entryPrize:3000,bounty:1000,rebuy:3000},
 rsvps:[{player:'blue',answer:'yes'},{player:'green',answer:'yes'},{player:'other',answer:'no'}]};
const email=(overrides={})=>({id:id(),source_id:'gmail:'+id(),payer:'Blue Sender',player:'',event_id:event.id,
 method:'venmo',status:'review',cents:4000,kind:'entry',received_at:'2026-12-18T22:00:00Z',updated_at:'v1',...overrides});
const manual=(overrides={})=>email({source_id:'manual:'+id(),player:'Blue',status:'confirmed',...overrides});
const queue=(payments,links=[],game=event)=>reconcile(game,payments,links,players,aliases);

test('a Venmo balance buy-in counts for check-in without entering receipt matching',()=>{
 const recorded=manual({method:'venmo-balance'}),incoming=email();
 const model=queue([recorded,incoming]);
 assert.deepEqual(model.due.map(row=>row.name),['Green']);
 assert.deepEqual(model.waiting,[]);
 assert.deepEqual(model.matches.get(incoming.id),[]);
 const plan=batchPlan({input:{requestId:id(),checked:true,groups:[{
  id:id(),action:'manual',method:'venmo-balance',allocations:[{id:id(),player:'Blue',items:['entry'],cents:4000}],
 }]},event,payments:[],links:[],players,actor:'test-owner',now:'saved'});
 assert.equal(plan.result.addedCents,4000);
 assert.equal(plan.result.linkedReceipts,0);
 assert.ok(plan.steps.some(step=>step.values.includes('venmo-balance')));
});

test('event and provider scoped, unpaid RSVPs keep open receipts, and voids, covered entries and offline methods need no email',()=>{
 const a=manual(),b=manual({player:'Green',method:'paypal',kind:'food'}),c=email({payer:'Green',method:'paypal',kind:'unknown'});
 const open=email({event_id:null,candidate_event_ids:JSON.stringify([event.id]),received_at:'2026-12-18T23:00:00Z'});
 const rows=[a,b,c,open,manual({method:'apple-cash'}),manual({method:'cash'}),email({status:'ignored'}),
  email({event_id:'different'}),email({status:'linked'}),manual({status:'void'}),email({event_id:null,candidate_event_ids:'[]'})];
 const q=queue(rows,[{receipt_id:id(),payment_id:a.id,cents:4000}]);
 assert.deepEqual(q.receipts,[open,c]);assert.deepEqual(q.waiting,[b]);
 assert.equal(q.pendingCents,8000);assert.equal(q.waitingCents,4000);
 assert.deepEqual(q.matches.get(open.id),[]);assert.equal(q.suggestions.get(c.id),b);
 assert.deepEqual(q.due.map(r=>[r.name,r.pending.length]),[['Green',1]]);
 assert.equal(queue(rows,[],{...event,savedOnly:true}).due.length,0);
 const closed=queue(rows,[],{...event,historyClearedAt:'now'});
 assert.deepEqual([closed.due,closed.waiting,closed.receipts,closed.duplicates],[[],[],[],[]]);
});

test('suggest only a mutual, identified, same-provider match with an assigned event',()=>{
 const a=manual(),b=email(),other=manual({player:'Green'}),q=queue([other,a,b]);
 assert.equal(q.suggestions.get(b.id),a);assert.equal(q.matches.get(b.id)[0],a);
 assert.equal(q.sources.get(a.id)[0],b);assert.equal(q.duplicates.length,0);
 for(const rows of [[a,b,manual()],[a,b,email()],[a,email({event_id:null,candidate_event_ids:JSON.stringify([event.id])})],
   [a,email({method:'paypal'})],[a,email({method:'paypal'}),manual({method:'paypal'})],
   [a,email({kind:'rebuy'})],[a,email({payer:'Blue S'})],[manual({player:'Guest'}),email({payer:'Guest'})],[a,email({player:'Green'})]]){
  assert.equal(queue(rows).suggestions.size,0);
 }
});

test('partially covered manual payment matches remaining balance with no new money and stale changes fail closed',()=>{
 const a=manual(),b=email({cents:1000}),links=[{payment_id:a.id,receipt_id:id(),cents:3000}];
 const q=queue([a,b],links),match=q.suggestions.get(b.id);
 assert.equal(q.waitingCents,1000);assert.equal(match,a);
 const groups=[{id:id(),paymentId:b.id,expectedUpdatedAt:b.updated_at,action:'link',
  targets:[{paymentId:match.id,expectedUpdatedAt:match.updated_at,cents:1000}]}];
 const plan=(rows,coverage=links)=>batchPlan({event,payments:rows,links:coverage,players,input:{checked:true,requestId:id(),groups},actor:'test',now:'now'});
 const result=plan([a,b]).result;
 assert.deepEqual([result.addedCents,result.linkedReceipts,result.removedCents],[0,1,0]);
 assert.throws(()=>plan([{...a,updated_at:'v2'},b]),/changed/);
 assert.throws(()=>plan([a,b],[...links,{payment_id:a.id,receipt_id:id(),cents:1000}]),/covered/);
});

test('flags repeated buy-ins and close repeats, excludes unrelated players, routine later rebuys and split receipts',()=>{
 const a=manual({kind:'rebuy'}),b=manual({kind:'rebuy'}),later='2026-12-18T23:00:00Z';
 assert.equal(queue([a,b]).duplicates.length,1);
 assert.equal(queue([a,{...b,received_at:later}]).duplicates.length,0);
 assert.equal(queue([a,{...b,player:'Green'}]).duplicates.length,0);
 const receipt_id=id();
 assert.equal(queue([a,b],[a,b].map(p=>({payment_id:p.id,receipt_id,cents:p.cents}))).duplicates.length,0);
 assert.equal(queue([manual(),manual({cents:3000,received_at:later})]).duplicates.length,1);
 assert.equal(queue([manual({method:'cash'}),email()]).duplicates.length,1);
 const c=email(),d=email();
 assert.notEqual(queue([c,d]).duplicates[0].id,queue([c,{...d,updated_at:'v2'}]).duplicates[0].id);
 assert.equal(queue([c,d]).duplicates[0].id,queue([d,c]).duplicates[0].id);
});
