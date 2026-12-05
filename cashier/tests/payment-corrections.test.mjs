import {test} from 'node:test';
import assert from 'node:assert/strict';
import {correctionAllocation,paymentCorrectionPlan} from '../lib/payment-corrections.mjs';
const event={id:'friday:2026-12-04'},payment={id:'paid',event_id:event.id,source_id:'manual:paid',cents:4000,kind:'entry',status:'confirmed',method:'venmo',updated_at:'2026-12-05T00:00:00.000Z'};
const input={requestId:'11111111-1111-4111-8111-111111111111',player:'Test',method:'venmo',reason:'Changed to no bounty',checked:true,expectedUpdatedAt:payment.updated_at,allocations:[{kind:'entry',cents:3000,bountyCents:0}]};
const plan=(changes={},p=payment)=>paymentCorrectionPlan({input:{...input,...changes},payment:p,event,actor:'owner',now:payment.updated_at});
test('custom item amounts preserve exact prize, bounty, food and filter portions',()=>{
 assert.deepEqual(correctionAllocation([{kind:'food',cents:1500,bountyCents:0},{kind:'entry',cents:4000,bountyCents:1000}]),{cents:5500,prize:3000,bounty:1000,food:1500,itemCents:{food:1500,entry:4000},items:['entry','food'],kind:'entry+food'});
 for(const rows of [[],[{kind:'bogus',cents:30,bountyCents:0}],[{kind:'entry',cents:3000.1,bountyCents:0}],[{kind:'entry',cents:0,bountyCents:0}],[{kind:'food',cents:1500,bountyCents:10}],[{kind:'entry',cents:3000,bountyCents:3001}],[{kind:'entry',cents:3000,bountyCents:0},{kind:'entry',cents:3000,bountyCents:0}]])assert.throws(()=>correctionAllocation(rows));
});
test('corrections retain original record, explicit reason, exact submitted request and a new version',()=>{
 const result=plan();assert.equal(result.steps.length,2);
 const audit=JSON.parse(result.steps[0].values[3]);
 assert.deepEqual(audit.before,payment);assert.deepEqual(audit.input,input);assert.equal(audit.reason,input.reason);assert.equal(audit.after.cents,3000);
 assert.ok(result.steps[1].values.includes('2026-12-05T00:00:00.001Z'));
 assert.match(result.steps[0].sql,/event_history_clears/);assert.match(result.steps[1].sql,/updated_at=\? AND status=\?/);
});
test('stale, cross-event, unverified, invalid and under-covered corrections are rejected',()=>{
 for(const changes of [{checked:false},{reason:''},{expectedUpdatedAt:'older'},{requestId:'bad'}])assert.throws(()=>plan(changes));
 assert.throws(()=>plan({}, {...payment,status:'void'}));assert.throws(()=>plan({}, {...payment,event_id:'another'}));
 assert.throws(()=>plan({method:'cash'},{...payment,source_id:'gmail:receipt'}));
 assert.throws(()=>paymentCorrectionPlan({input,payment,event,matchedCents:4000,actor:'owner',now:payment.updated_at}));
 assert.throws(()=>paymentCorrectionPlan({input,payment:null,event:{...event,savedOnly:true},actor:'owner',now:payment.updated_at}));
});
