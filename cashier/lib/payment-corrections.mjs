import {CUSTOM_PAYMENT_KINDS} from './events.mjs';
import {isPaymentMethod} from './payment-methods.mjs';
export function correctionAllocation(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>CUSTOM_PAYMENT_KINDS.length)throw Error('Select at least one payment item.');
 const seen=new Set(),result={cents:0,prize:0,bounty:0,food:0,itemCents:{},items:[]};
 for(const row of rows){
  if(!row||!CUSTOM_PAYMENT_KINDS.includes(row.kind)||seen.has(row.kind))throw Error('Choose each payment item once.');
  seen.add(row.kind);
  if(!Number.isSafeInteger(row.cents)||row.cents<1||row.cents>1000000||!Number.isSafeInteger(row.bountyCents)||row.bountyCents<0||row.bountyCents>row.cents||['reload','food','other'].includes(row.kind)&&row.bountyCents!==0)throw Error('Enter valid item amounts and a bounty no larger than its item amount.');
  result.cents+=row.cents;result.bounty+=row.bountyCents;
  if(row.kind==='food')result.food+=row.cents;
  if(row.kind==='entry'||row.kind==='rebuy'||row.kind==='reload')result.prize+=row.cents-row.bountyCents;
  result.itemCents[row.kind]=row.cents;
 }
 result.items=CUSTOM_PAYMENT_KINDS.filter(kind=>seen.has(kind));
 return {...result,kind:result.items.join('+')};
}
export function paymentCorrectionPlan({input,event,payment,matchedCents=0,actor,now}){
 if(input.checked!==true||!/^[\w-]{20,80}$/.test(input.requestId||''))throw Error('Verify the payment before saving.');
 const player=String(input.player||'').trim(),reason=String(input.reason||'').trim();
 if(!player||player.length>100||reason.length<3||reason.length>300)throw Error('Choose a player and enter a short reason for this override.');
 if(!isPaymentMethod(input.method))throw Error('Choose a payment method.');
 const a=correctionAllocation(input.allocations);
 if(payment){
  if(!['confirmed','review'].includes(payment.status)||payment.updated_at!==input.expectedUpdatedAt)throw Error('This payment changed. Reopen its latest record.');
  if(payment.event_id?payment.event_id!==event.id:!JSON.parse(payment.candidate_event_ids||'[]').includes(event.id))throw Error('This payment belongs to another event.');
  if(payment.source_id.startsWith('gmail:')&&input.method!==payment.method)throw Error('An email receipt must keep its payment provider.');
  if(matchedCents>a.cents||matchedCents>0&&input.method!==payment.method)throw Error('The correction must keep the provider and cover the matched email receipts.');
 }else if(event.savedOnly)throw Error('Choose a current game to record a new payment.');
 const id=payment?.id||input.requestId,auditId='correction:'+input.requestId,sourceId='manual:'+input.requestId;
 const after={event_id:event.id,player,cents:a.cents,kind:a.kind,status:'confirmed',method:input.method,prize_cents:a.prize,bounty_cents:a.bounty,food_cents:a.food,item_cents:JSON.stringify(a.itemCents)};
 const details={reason,before:payment||null,after,input};
 const step=(sql,...values)=>({sql,values});
 const guard=payment?'EXISTS(SELECT 1 FROM payments WHERE id=? AND updated_at=? AND status=?) AND COALESCE((SELECT SUM(cents) FROM receipt_links WHERE payment_id=?),0)=?':'NOT EXISTS(SELECT 1 FROM payments WHERE source_id=?) AND NOT EXISTS(SELECT 1 FROM deleted_payment_sources WHERE source_id=?)';
 const guardValues=payment?[id,payment.updated_at,payment.status,id,matchedCents]:[sourceId,sourceId];
 const steps=[step(`INSERT INTO audit (id,payment_id,action,actor,details,at) SELECT ?,?,'corrected',?,?,? WHERE NOT EXISTS(SELECT 1 FROM event_history_clears WHERE event_id=?) AND (${guard})`,auditId,id,actor,JSON.stringify(details),now,event.id,...guardValues)];
 if(payment){
  // Both statements run in one D1 transaction. An audit snapshot must be written
  // before the corresponding update; a stale/closed record writes neither.
  const updatedAt=now===payment.updated_at?new Date(Date.parse(now)+1).toISOString():now;
  steps.push(step('UPDATE payments SET event_id=?,player=?,cents=?,kind=?,status=?,method=?,prize_cents=?,bounty_cents=?,food_cents=?,item_cents=?,updated_at=? WHERE id=? AND updated_at=? AND status=? AND EXISTS(SELECT 1 FROM audit WHERE id=? AND details=?)',...Object.values(after),updatedAt,id,payment.updated_at,payment.status,auditId,JSON.stringify(details)));
 }else{
  steps.push(step("INSERT INTO payments (id,source_id,event_id,candidate_event_ids,payer,player,cents,kind,status,method,note,received_at,created_at,updated_at,prize_cents,bounty_cents,food_cents,item_cents) SELECT ?,?,?,'[]',?,?,?,?,'confirmed',?,'Cashier custom amount verified',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit WHERE id=?)",id,sourceId,event.id,player,player,a.cents,a.kind,input.method,now,now,now,a.prize,a.bounty,a.food,JSON.stringify(a.itemCents),auditId));
 }
 return {steps,auditId,result:{ok:true,eventId:event.id,corrected:true}};
}
