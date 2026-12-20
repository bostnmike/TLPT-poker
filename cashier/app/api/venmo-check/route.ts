import {env} from 'cloudflare:workers';
import {db,json,browserAuth} from '@/lib/api';
import {callManualReader} from '@/lib/manual-venmo-check.mjs';

export async function POST(req:Request){
 const denied=browserAuth(req,true);
 if(denied)return denied;
 try{
  const token=env.IMPORT_TOKEN;
  const automatic=new URL(req.url).searchParams.get('auto')==='1';
  const now=Date.now(),interval=automatic?15000:12000;
  // Reserve the check atomically, including across concurrent taps or devices.
  const read=await db().prepare('UPDATE manual_venmo_check SET requested_at=? WHERE id=1 AND reader_url IS NOT NULL AND requested_at<=? RETURNING reader_url')
   .bind(now,now-interval).first<{reader_url:string}>();
  if(!read){
   const connected=await db().prepare('SELECT requested_at FROM manual_venmo_check WHERE id=1 AND reader_url IS NOT NULL').first<{requested_at:number}>();
   if(automatic&&connected){
    // Pace the open desktop session here, even when background JS timers
    // are throttled. A wait never starts a scan. Only a fresh authenticated
    // request from the still-open window can reserve the next shared slot.
    const delay=Math.max(0,Math.min(interval,connected.requested_at+interval-Date.now()));
    await new Promise(resolve=>setTimeout(resolve,delay));
    return json({readyForNextCheck:true});
   }
   return connected?json({error:'A payment check just started. Give it a few seconds.'},429):json({error:'Check Payments Now is waiting for its Gmail connection. Automatic checks continue.'},409);
  }
  const result=await callManualReader(read.reader_url,token,'check');
  if(!result.ok)return json({error:'The Gmail reader is already checking. Look for receipts in a few seconds.'},409);
  return json(automatic?{...result,autoIntervalMs:interval}:result);
 }catch{
  return json({error:'Could not confirm the payment check. The reader may still finish in the background.'},503);
 }
}
