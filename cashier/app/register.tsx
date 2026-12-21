'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Plus,Download,Volume2,VolumeX,Trash2,Layers,RefreshCw} from 'lucide-react';
import ReceiptWatch from './receipt-watch';
import Reconciliation from './reconciliation';
import PrivatePayerSettings from './private-payer-settings';
import './game-day.css';
import {reconcile} from '@/lib/reconciliation.mjs';
import BrandHeader from './brand-header';
import BatchWorkspace,{type ReceiptLink} from './batch-workspace';
import {remainingCoverage} from '@/lib/batch-payments.mjs';
import ScreenControls from './screen-controls';
import DeletePayment from './delete-payment';
import PaymentCorrection from './payment-correction';
import BountyChoices,{type BountySelections} from './bounty-choices';
import PlayerAvatar from './player-avatar';
import PlayerPicker from './player-picker';
import RsvpChecklist from './rsvp-checklist';
import type {Event,Payment,PrivatePayerMapping,VenmoAlias} from '@/lib/register-types';
import type {PlayerProfile} from '@/lib/player-directory';
import playerDirectory from '@/lib/player-directory.json';
import {resolvePlayer,newestPayments} from '@/lib/players.mjs';
import {registerViewKey} from '@/lib/fullscreen.mjs';
import {CASHIER_PRESET_BOUNTY,PAYMENT_KINDS,cashierPresetBase,reusableCheckoutUrl,itemBounty,optionalBounty,paymentItemPrice,paymentKinds,paymentSelection,receiptPaymentItems,currentEventSlots} from '@/lib/events.mjs';
import {createPaymentSound} from '@/lib/payment-sound.mjs';
import {PAYMENT_METHODS,hasEmailReceipts,paymentMethodLabel} from '@/lib/payment-methods.mjs';
import {paymentPortion,savedItemBounty} from '@/lib/payment-portions.mjs';
import {paymentCanBelongTo} from '@/lib/rsvp.mjs';
import {resolvePaymentPlayer,rememberedPayer,resolveDirectoryVenmoPlayer} from '@/lib/venmo-aliases.mjs';
type CashierWorkspace='check-in'|'receipts'|'activity'|'settings';
type Data={corrections:{payment_id:string;details:string;at:string}[];clearHistory:{eligible:boolean;revision:number;records:number};receiptLinks:ReceiptLink[];environment?:string;venmoAliases:VenmoAlias[];payerMappings?:PrivatePayerMapping[];events:Event[];selectedEventId:string|null;payments:Payment[];totals:{collected:number;prizePool:number;bounty:number;food:number;other:number;entries:number;rebuys:number;reloads:number;pizzas:number;review:number};sync:null|{last_check:string;configured_at?:string;armed_at?:string;format_verified?:number;reader_mode?:string;active_event_id?:string};scheduleCheckedAt:string;scheduleError:string;serverAt:string};
const money=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:n%100?2:0}).format(n/100);
const labels:Record<string,string>={entry:'Buy-in',rebuy:'Rebuy',reload:'Reload',food:'Food',other:'Other',unknown:'Choose payment type'};
const savedLabel=(p:Payment,k:string)=>labels[k]+(savedItemBounty(p,k)?' + bounty':'');
const paymentLabel=(p:Payment)=>paymentKinds(p.kind).map((k:string)=>savedLabel(p,k)).join(' + ')||labels.unknown;
const slots:Record<string,string>={friday:'Friday',saturday:'Saturday',sunday:'Sunday',mtt:'MTT'};
const playerName=(s:string)=>({'bostnmike':'BostnMike','providencemike':'ProvidenceMike','ai-dave':'AI Dave','nasa-al':'NASA Al','li-fo':'ButtonMan'}[s]||s.split('-').map(x=>x[0]?.toUpperCase()+x.slice(1)).join(' '));
const time=(s:string)=>new Date(s).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
function PosterLinks({event}:{event:Event}){
 const bounty=event.rules.bounty||event.bountyOption||event.scheduledBounty||500;
 const options:[string,string,number][]=[['Buy-in only','entry',event.rules.entryPrize],['Buy-in + bounty','entry',event.rules.entryPrize+bounty],[event.rules.rebuyBounty?'Rebuy + bounty':'Rebuy','rebuy',event.rules.rebuy],['Food','food',event.rules.food]];
 if(optionalBounty(event,'rebuy'))options.splice(2,1,
  ['Rebuy only','rebuy',paymentItemPrice(event,'rebuy',{rebuy:false})],
  ['Rebuy + bounty','rebuy',paymentItemPrice(event,'rebuy',{rebuy:true})]);
 options.splice(options.length-1,0,['Reload','reload',paymentItemPrice(event,'reload')]);
 return <details className="poster-links"><summary>Reusable poster links</summary><p>Print once for payments on the event day, through 6 AM the next morning (Eastern). The note identifies {slots[event.slot]}; the receipt time identifies the scheduled date. Match the poster’s amount to this event’s payment format.</p><div className="poster-link-list">{options.map(([label,kind,cents])=><div key={label}><a href={reusableCheckoutUrl(event.slot,kind,cents)} target="_blank" rel="noreferrer">{label} · {money(cents)} ↗</a><code>TLPT {event.slot} {kind}</code></div>)}</div><p>These links go directly to Venmo. Players do not need a register login.</p></details>;
}
function PaymentFormat({event,busy,onSave}:{event:Event;busy:boolean;onSave:(event:Event,mode:string)=>Promise<void>}){
 const {entry,entryPrize,bounty,rebuy,rebuyBounty}=event.rules;
 const presetBase=cashierPresetBase(event);
 const presetRebuy=rebuy===presetBase&&!rebuyBounty;
 return <section className="payment-format" aria-label="Payment format">
  <h2>Payment format</h2>
  {presetBase!==null&&<div className="format-options" role="group" aria-label={event.slot==='mtt'?'MTT payment format':'Single-table payment format'}>
   <button type="button" aria-pressed={presetRebuy&&bounty===0} disabled={busy} onClick={()=>onSave(event,'standard')}>
    Buy-in only <b>{money(presetBase)}</b>
   </button>
   <button type="button" aria-pressed={presetRebuy&&bounty===CASHIER_PRESET_BOUNTY} disabled={busy} onClick={()=>onSave(event,'bounty')}>
    {money(presetBase)} + {money(CASHIER_PRESET_BOUNTY)} bounty <b>{money(presetBase+CASHIER_PRESET_BOUNTY)}</b>
   </button>
  </div>}
  {event.formatOverride&&<button type="button" disabled={busy} onClick={()=>onSave(event,'scheduled')}>Use Commish prices</button>}
  <p>Buy-in <b>{money(entry)}</b>{bounty>0&&<> ({money(entryPrize)} + {money(bounty)} {event.rules.bountyOptional?'optional bounty':'bounty'})</>}</p>
  <p>Rebuy <b>{money(rebuy)}</b>{!rebuyBounty&&optionalBounty(event,'rebuy')>0&&<> + {money(optionalBounty(event,'rebuy'))} optional bounty</>}{!!rebuyBounty&&<> ({money(rebuy-rebuyBounty)} + {money(rebuyBounty)} {event.rules.bountyOptional?'optional bounty':'bounty'})</>}</p>
  <p>Reload <b>{money(paymentItemPrice(event,'reload'))}</b> · keeps the current bounty</p>
  {presetBase!==null&&<p className="format-note">Applies to new payments for this game. Recorded payments keep their saved amounts.</p>}
  <p className="format-note">{event.formatOverride?'Cashier price override for this game.':'Using Commish prices.'} Change the default in the Commish RSVP event editor. <a href="https://tlpt-rsvp.tlpt-bostnmike.workers.dev/?commish=1&amp;activity=event" target="_blank" rel="noopener">Open Commish RSVP ↗</a></p>
  <PosterLinks event={event}/>
 </section>;
}
function pendingBatchEvent(){try{return JSON.parse(sessionStorage.getItem('tlpt:pending-batch')||'null')?.eventId||'';}catch{return '';}}
export default function Register(){
 const [bountyChoices,setBountyChoices]=useState<BountySelections>({});
 const [correction,setCorrection]=useState<Payment|'manual'|null>(null),[correctionPlayer,setCorrectionPlayer]=useState(''),[correctionItems,setCorrectionItems]=useState<string[]>(['entry']);
 const [matchSeed,setMatchSeed]=useState<Payment|null|undefined>(undefined);
 const [batchOpen,setBatchOpen]=useState(()=>!!pendingBatchEvent()),[batchSeed,setBatchSeed]=useState<Payment[]>([]);
 const batchActive=useRef(batchOpen);useEffect(()=>{batchActive.current=batchOpen;},[batchOpen]);
 const [players,setPlayers]=useState<PlayerProfile[]>(playerDirectory);
 useEffect(()=>{
  let active=true,pending=false;
  const refreshPlayers=async()=>{if(pending||document.visibilityState!=='visible')return;pending=true;try{const r=await fetch('/api/players',{cache:'no-store'});const data:any=r.ok?await r.json():null;if(active&&Array.isArray(data?.players)&&data.players.length)setPlayers(current=>JSON.stringify(current)===JSON.stringify(data.players)?current:data.players);}catch{/* Keep the last known directory. */}finally{pending=false;}};
  void refreshPlayers();const timer=setInterval(()=>void refreshPlayers(),60000);
  const visible=()=>{if(document.visibilityState==='visible')void refreshPlayers();};document.addEventListener('visibilitychange',visible);
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[]);
 const [workspace,setWorkspace]=useState<CashierWorkspace>('check-in');
 const deskTop=useRef<HTMLDivElement>(null);
 const settings=workspace==='settings';
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[loadedAt,setLoadedAt]=useState(0),[clock,setClock]=useState(Date.now()),[form,setForm]=useState<Payment|'manual'|null>(null),[formEventId,setFormEventId]=useState(''),[player,setPlayer]=useState(''),[items,setItems]=useState<string[]>(['entry']),[method,setMethod]=useState('venmo'),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[filter,setFilter]=useState('all'),[setup,setSetup]=useState(false),[linkId,setLinkId]=useState('');
 const payerAliases=useMemo(()=>[...(data?.venmoAliases||[]),...(data?.payerMappings||[])],[data?.venmoAliases,data?.payerMappings]);
 const identity=(p:Payment)=>{const profile=resolvePaymentPlayer(p,players,payerAliases);return {name:profile?.name||p.player||p.payer,image:profile?.image};};
 const [rememberName,setRememberName]=useState(true);
 const [refreshingEvents,setRefreshingEvents]=useState(false);
 const [eventRefreshMessage,setEventRefreshMessage]=useState('');
 const [deleting,setDeleting]=useState<Payment|null>(null),[deletingEventId,setDeletingEventId]=useState(''),[deleteError,setDeleteError]=useState('');
 const deletingNow=useRef(false);
 const [soundEnabled,setSoundEnabled]=useState(true),[soundPlaying,setSoundPlaying]=useState(false),[soundError,setSoundError]=useState('');
 const saleSound=useRef<ReturnType<typeof createPaymentSound>|null>(null);
 useEffect(()=>{
  const player=createPaymentSound({createContext:()=>{const Audio=window.AudioContext||(window as any).webkitAudioContext;if(!Audio)throw Error('Audio unavailable');return new Audio();},onError:setSoundError,onPlaying:setSoundPlaying});
  saleSound.current=player;let enabled=true;try{enabled=localStorage.getItem('tlpt:confirmation-sound')!=='off';}catch{}player.setEnabled(enabled);setSoundEnabled(enabled);
  return()=>{saleSound.current=null;player.dispose();};
 },[]);
 function toggleSound(){const enabled=!soundEnabled;setSoundEnabled(enabled);saleSound.current?.setEnabled(enabled);try{localStorage.setItem('tlpt:confirmation-sound',enabled?'on':'off');}catch{}if(enabled)saleSound.current?.prepare();}
 const requestId=useRef(''),registerETag=useRef(''),viewKey=useRef(''),selection=useRef('');
 const activeRefresh=useRef<AbortController|null>(null);
 async function refresh(chosen?:string,force=false,refreshSchedule=false){
  if(activeRefresh.current&&!force)return;
  activeRefresh.current?.abort();
  const controller=new AbortController();
  activeRefresh.current=controller;
  let timedOut=false;
  const timeout=window.setTimeout(()=>{timedOut=true;controller.abort();},12000);
  const id=chosen??selection.current;
  try{
   const q=new URLSearchParams();
   if(id)q.set('eventId',id);
   if(refreshSchedule)q.set('refresh','events');
   const response=await fetch('/api/register?'+q,{
    cache:'no-store',
    signal:controller.signal,
    headers:!force&&registerETag.current?{'If-None-Match':registerETag.current}:{}
   });
   if(activeRefresh.current!==controller)return;
   if(response.status===401){
    if(batchActive.current)setError('Session expired. Keep this batch open and sign in in another tab.');
    else location.assign('/auth/login');
    return;
   }
   if(response.status===304){
    setLoadedAt(Date.now());
    setError('');
    return;
   }
   const next=await response.json() as Data & {error?:string};
   if(!response.ok)throw Error(next.error||'Connection lost');
   if(activeRefresh.current!==controller)return;
   registerETag.current=response.headers.get('ETag')||'';
   selection.current=next.selectedEventId||'';
   const nextKey=registerViewKey(next);
   if(nextKey!==viewKey.current){
    viewKey.current=nextKey;
    setData(next);
   }
   setLoadedAt(Date.now());
   setError('');
   return next;
  }catch(error){
   if(activeRefresh.current===controller)setError(timedOut?'Register update timed out. Retrying…':error instanceof Error?error.message:'Connection lost');
  }finally{
   window.clearTimeout(timeout);
   if(activeRefresh.current===controller)activeRefresh.current=null;
  }
 }
 useEffect(()=>{
  const pendingEvent=pendingBatchEvent();
  selection.current=pendingEvent||new URLSearchParams(location.search).get('eventId')||'';
  void refresh(undefined,true,!pendingEvent);
  const timer=window.setInterval(()=>{setClock(Date.now());if(document.visibilityState==='visible')void refresh();},3000);
  const resume=()=>{if(document.visibilityState==='visible'){setClock(Date.now());void refresh(undefined,true);}};
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',resume);
  return()=>{
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange',resume);
   window.removeEventListener('online',resume);
   const controller=activeRefresh.current;
   activeRefresh.current=null;
   controller?.abort();
  };
 },[]);
 async function refreshEvents(){
  if(busy||batchOpen||form||correction||deleting)return;
  setBusy(true);
  setRefreshingEvents(true);
  setEventRefreshMessage('');
  try{
   const next=await refresh(undefined,true,true);
   if(next&&!next.scheduleError)setEventRefreshMessage('Events refreshed.');
  }finally{
   setRefreshingEvents(false);
   setBusy(false);
  }
 }
 async function select(event:Event){if(busy)return;setForm(null);setDeleting(null);selection.current=event.id;setFilter('all');viewKey.current='';setData(null);setNotice('');setWorkspace(event.savedOnly||event.historyClearedAt?'activity':'check-in');setSetup(false);history.replaceState(null,'','/?eventId='+encodeURIComponent(event.id));await refresh(event.id,true);}


 async function saveFormat(chosen:Event,mode:string){
  if(busy)return;
  setBusy(true);
  setNotice('');
  try{
   const response=await fetch('/api/register',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'format',eventId:chosen.id,mode,bountyCents:CASHIER_PRESET_BOUNTY})
   });
   const result=await response.json() as {error?:string};
   if(!response.ok)throw Error(result.error||'Could not save payment format.');
   await refresh(chosen.id,true);
   setNotice('Payment format saved for '+slots[chosen.slot]+'.');
  }catch(error){
   setNotice(error instanceof Error?error.message:'Could not save payment format.');
  }finally{setBusy(false);}
 }

 const event=data?.events.find(e=>e.id===data.selectedEventId)||null;
 const formEvent=data?.events.find(e=>e.id===formEventId)||null;
 useEffect(()=>{if(event?.historyClearedAt){setForm(null);setCorrection(null);setBatchOpen(false);setBatchSeed([]);try{if(pendingBatchEvent()===event.id)sessionStorage.removeItem('tlpt:pending-batch');}catch{}}},[event?.id,event?.historyClearedAt]);
 const selectedPayment=(()=>{try{return formEvent?paymentSelection(formEvent,items,bountyChoices):null;}catch{return null;}})();
 const correcting=!!form&&form!=='manual'&&form.status!=='review';
 function toggleItem(kind:string){setItems(current=>current.includes(kind)?current.filter(k=>k!==kind):[...current,kind]);setChecked(false);}
 function setReceiptItems(payment:Payment,selected:Event){
  const suggested=receiptPaymentItems(selected,payment);
  setItems(suggested.items);setBountyChoices(suggested.bountyChoices);
 }
 function open(p:Payment|'manual',selectedPlayer?:string,initialItems:string[]=['entry'],options=false){
  if(!event||event.historyClearedAt)return;
  const chosen=p==='manual'?event:data?.events.find(e=>e.id===p.event_id)||event;
  const name=selectedPlayer??(p==='manual'?'':resolvePaymentPlayer(p,players,payerAliases)?.name||p.player||p.payer);
  setFormEventId(chosen.id);setNotice('');
  if(p!=='manual'&&p.status==='confirmed'&&!options){
   setCorrectionPlayer(name);setCorrectionItems(paymentKinds(p.kind));setBountyChoices({});setCorrection(p);setForm(null);return;
  }
  setForm(p);setRememberName(true);setPlayer(name);
  if(p==='manual'){setItems(initialItems);setBountyChoices({});}else setReceiptItems(p,chosen);
  setMethod(p==='manual'?'venmo':p.method);setChecked(false);setLinkId('');requestId.current=crypto.randomUUID();
 }
 const itemLabel=(chosen:Event,kind:string,choices:BountySelections)=>labels[kind]+(itemBounty(chosen,kind,choices)>0?' + bounty':'');
 const entryPrice=(chosen:Event)=>chosen.rules.bountyOptional?money(chosen.rules.entryPrize)+' + '+money(chosen.rules.bounty)+' optional bounty':money(chosen.rules.entry)+' buy-in';
 async function save(action:string){if(busy||!formEvent)return;const soundKey=action==='manual'?requestId.current:typeof form==='object'?form?.id:'';if(['manual','confirm'].includes(action))saleSound.current?.prepare();setBusy(true);try{const r=await fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:typeof form==='object'?form?.id:undefined,eventId:formEvent.id,player,items,bountyChoices,cents:selectedPayment?.cents||0,method,checked,requestId:requestId.current,linkId,rememberPayer:rememberName&&!!rememberProfile})});const j:any=await r.json();if(!r.ok)throw new Error(j.error||'Save failed');void saleSound.current?.confirmed(action,soundKey);setForm(null);setNotice(action==='void'?'Record voided. No refund was sent.':'Saved to '+slots[formEvent.slot]+' · '+formEvent.date+(j.remembered?' · Venmo name remembered.':''));await refresh(undefined,true);}catch(e){setNotice(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}}
 function startDelete(p:Payment,eventId=event?.id||''){if(busy||!eventId)return;setForm(null);setDeleting(p);setDeletingEventId(eventId);setDeleteError('');setNotice('');}
 async function deleteTransaction(){
  if(!deleting||busy||deletingNow.current)return;deletingNow.current=true;setBusy(true);setDeleteError('');
  try{const r=await fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:deleting.id,eventId:deletingEventId,expectedUpdatedAt:deleting.updated_at,checked:true})});const j:any=await r.json();if(!r.ok)throw Error(j.error||'Could not delete this transaction.');setDeleting(null);setNotice('Transaction deleted. No refund was sent.');await refresh(undefined,true);}catch(e){setDeleteError(e instanceof Error?e.message:'Could not delete this transaction.');}finally{deletingNow.current=false;setBusy(false);}
 }
 function download(){if(!data||!event)return;const fields=['event_id','id','source_id','payer','player','cents','prize_cents','bounty_cents','food_cents','other_cents','item_cents','receipt_matched_cents','receipt_ids','kind','status','method','note','received_at','correction_history'];const escape=(s:unknown)=>{let v=String(s??'');if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';};const text=[fields.join(','),...data.payments.filter(p=>p.event_id===event.id).map(p=>{const links=(data.receiptLinks||[]).filter(l=>l.payment_id===p.id),row={...p,other_cents:paymentPortion(p,'other')||0,correction_history:JSON.stringify((data.corrections||[]).filter(c=>c.payment_id===p.id).map(c=>({at:c.at,...JSON.parse(c.details)}))),receipt_matched_cents:p.source_id.startsWith('gmail:')&&p.status==='confirmed'?p.cents:links.reduce((sum,l)=>sum+l.cents,0),receipt_ids:JSON.stringify(links.map(l=>l.receipt_id))};return fields.map(f=>escape((row as any)[f])).join(',');})].join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='tlpt-'+event.slot+'-'+event.date+'.csv';a.click();URL.revokeObjectURL(url);}
 const stale=!!error||!loadedAt||clock-loadedAt>15000,lastCheck=data?.sync?.last_check?Date.parse(data.sync.last_check):0;
 const importerActive=lastCheck>0&&clock-lastCheck<150000,rolling=data?.sync?.reader_mode==='rolling',armed=!!data?.sync?.armed_at;
 const ordered:Payment[]=newestPayments((data?.payments||[]).filter(p=>!event||paymentCanBelongTo(p,event.id)));
 const reconciliation=useMemo(()=>event&&data&&!event.historyClearedAt?reconcile(event,data.payments,data.receiptLinks||[],players,payerAliases):null,[event,data,players,payerAliases]);
 const pending=ordered.filter(p=>p.status==='review'),confirmed=ordered.filter(p=>p.status==='confirmed');
 const bountyByPlayer=new Map<string,number>();
 for(const p of confirmed){const key=identity(p).name.toLowerCase();bountyByPlayer.set(key,(bountyByPlayer.get(key)||0)+(p.bounty_cents||0));}
 function bountyStatus(p:Payment){
  if(!event?.rules.bountyOptional||p.status!=='confirmed'||!paymentKinds(p.kind).includes('entry'))return '';
  const paid=bountyByPlayer.get(identity(p).name.toLowerCase())||0;
  return paid>=event.rules.bounty?'Bounty paid':paid>0?'Partial bounty':'No bounty';
 }
 function otherPurpose(p:Payment){
  if(!paymentKinds(p.kind).includes('other'))return '';
  const correction=data?.corrections?.find(row=>row.payment_id===p.id);
  try{return correction?String(JSON.parse(correction.details).reason||''):'';}catch{return '';}
 }
 const feed=ordered.filter(p=>!['ignored','linked'].includes(p.status)&&(filter==='all'||paymentKinds(p.kind).includes(filter)));
 const receiptMatchLabel=(p:Payment)=>{if(p.status!=='confirmed'||!hasEmailReceipts(p.method)||!p.source_id.startsWith('manual:'))return '';const remaining=remainingCoverage(p,data?.receiptLinks||[]);return remaining===p.cents?'Awaiting email receipt':remaining>0?money(p.cents-remaining)+' of '+money(p.cents)+' matched to email':'Email receipt matched';};
 const filteredLabel=(p:Payment)=>filter==='all'?paymentLabel(p):savedLabel(p,filter);
 const candidates=typeof form==='object'&&form&&form.status==='review'?confirmed.filter(p=>p.event_id===formEventId&&p.source_id.startsWith('manual:')&&p.method===form.method&&hasEmailReceipts(form.method)&&p.cents===form.cents&&remainingCoverage(p,data?.receiptLinks||[])===p.cents):[];
 const rememberPlayer=linkId?candidates.find(p=>p.id===linkId)?.player||player:player;
 const selectedProfile=resolvePlayer({player:rememberPlayer},players);
 const directoryMatch=form&&form!=='manual'&&form.status==='review'?resolveDirectoryVenmoPlayer(form,players):null;
 const centrallyMatched=!!directoryMatch&&directoryMatch.slug===selectedProfile?.slug;
 const rememberProfile=form&&form!=='manual'&&form.status==='review'&&form.method==='venmo'&&form.source_id.startsWith('gmail:')&&!centrallyMatched?selectedProfile:null;
 const previousAlias=form&&form!=='manual'?rememberedPayer(form.payer,data?.venmoAliases||[]):null;
 async function forgetAlias(alias:VenmoAlias){if(busy||!event)return;setBusy(true);try{const r=await fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'forget-alias',eventId:event.id,payerKey:alias.payer_key})});if(!r.ok)throw Error('Could not forget this name.');await refresh(undefined,true);setNotice('Forgot '+alias.payer_name+'. Existing payments keep their player.');}catch(e){setNotice(e instanceof Error?e.message:'Could not forget this name.');}finally{setBusy(false);}}
 const names=Array.from(new Set([...players.map(p=>p.name),...(formEvent||event)?.roster.map(playerName)||[],...confirmed.map(p=>identity(p).name)])).filter(Boolean).sort();
 function openBatch(payments:Payment[]=[],target?:Payment|null){if(!event||event.historyClearedAt||busy)return;deskTop.current?.scrollIntoView({block:'start'});setForm(null);setDeleting(null);setMatchSeed(target);setBatchSeed(payments);setBatchOpen(true);setNotice('');}
 async function batchSaved(result:any,id:string){void saleSound.current?.confirmed('batch',id);setBatchOpen(false);setBatchSeed([]);setNotice('Batch saved · '+money(result.addedCents)+' added · '+result.linkedReceipts+' receipt matches · '+money(result.removedCents)+' removed.');await refresh(undefined,true);}
 const amount=(kind:string)=>event?paymentItemPrice(event,kind):0;
 function chooseWorkspace(next:CashierWorkspace){
  setWorkspace(next);
  const anchor=deskTop.current;
  if(anchor&&anchor.getBoundingClientRect().top<0)anchor.scrollIntoView({block:'start'});
 }
 function releaseEditingFocus(event:React.TouchEvent<HTMLElement>){
  if(event.touches.length!==1)return;const active=document.activeElement,target=event.target;
  if(active instanceof HTMLElement&&active.matches('input,select,textarea,[contenteditable=true]')&&target instanceof Element&&!target.closest('input,select,textarea,[contenteditable=true]'))active.blur();
 }
 return <main id="main-content" className="cashier-app game-day-layout" onTouchMove={releaseEditingFocus}>
 <BrandHeader stale={stale} sunday={currentEventSlots(data?.events).includes('sunday')}/>
 {data?.environment==='staging'&&<p className="banner" role="status"><b>Test register.</b> Use the <a href="https://tlpt.org/cashier.html">original cashier</a> for real payments until the migration is complete.</p>}

 {error&&<div role="alert" className="banner error">{error} {data?'Showing the last saved view.':''} <button onClick={()=>refresh(undefined,true)}>Reconnect</button></div>}
 <div ref={deskTop} className="desk-top"/>
 <section className="desk-toolbar" aria-label="Game day controls">
  <div className="desk-context">
   <div>
    <h1>{event?.title||'Cash Register'}</h1>
    {event&&<p>{slots[event.slot]} · {event.dateLabel} · {event.time} · {event.capacity}-max{event.slot==='sunday'&&event.format?' · '+event.format:''}</p>}
   </div>
   {!batchOpen&&<div className="desk-actions">
    <button type="button" className="primary" disabled={busy||!event||!!event.historyClearedAt||!!event.savedOnly} onClick={()=>open('manual')}><Plus aria-hidden="true"/>Record payment</button>
    <button type="button" disabled={busy||!event||!!event.historyClearedAt||!!event.savedOnly} onClick={()=>openBatch()}><Layers aria-hidden="true"/>Batch payments</button>
   </div>}
  </div>
  {!batchOpen&&<nav className="desk-workspaces" aria-label="Cashier workspaces">
   <button type="button" aria-pressed={workspace==='check-in'} aria-controls="workspace-check-in" onClick={()=>chooseWorkspace('check-in')}>
    Check-in{reconciliation?.due.length?<span aria-label={reconciliation.due.length+' buy-ins due'}>{reconciliation.due.length}</span>:null}
   </button>
   <button type="button" aria-pressed={workspace==='receipts'} aria-controls="workspace-receipts" onClick={()=>chooseWorkspace('receipts')}>
    Receipts{reconciliation?.receipts.length?<span aria-label={reconciliation.receipts.length+' receipts to review'}>{reconciliation.receipts.length}</span>:null}
   </button>
   <button type="button" aria-pressed={workspace==='activity'} aria-controls="workspace-activity" onClick={()=>chooseWorkspace('activity')}>Activity</button>
   <button type="button" aria-pressed={settings} aria-controls="workspace-settings" onClick={()=>chooseWorkspace('settings')}>Settings</button>
  </nav>}
 </section>
 {event?.savedOnly&&<p className="banner" role="status">Saved payment history · This game is no longer active on the live schedule. Review, export or clear its records here; choose a current game for new payments.</p>}
 {data?.scheduleError&&<p className="banner error" role="status">{data.scheduleError}</p>}
 {event?.historyClearedAt&&<p className="banner" role="status">This event’s history has been cleared. The event is closed; choose a current game for new payments.</p>}
 {event?.schedulePending&&!event.historyClearedAt&&<p className="banner" role="status">The next {slots[event.slot]} date is TBD. Showing the previous event and its saved payments until a new date is published.</p>}
 <section className="statusbar desk-mail" hidden={settings||batchOpen} aria-label="Payment checks">
  <div className="desk-mail-connection">
   <span className={importerActive?'connected':''}><i/>
    {importerActive?'Email reader connected':rolling&&armed?'Default reader armed':armed?'Reader awaiting default-process update':'Email reader not connected'}
   </span>
   {lastCheck&&<span>Mailbox checked {time(data!.sync!.last_check)}</span>}
  </div>
  {event&&!event.historyClearedAt&&<ReceiptWatch key={event.id} eventId={event.id} title={event.title} payments={ordered} busy={busy||!!form||!!correction||!!deleting} inBatch={batchOpen} inboxWorkspace={workspace==='receipts'} onShowInbox={()=>chooseWorkspace('receipts')} money={money} time={time} name={p=>identity(p).name} review={p=>open(p)} refresh={()=>refresh()}/>}
 </section>
 {notice&&!form&&!batchOpen&&<p className="banner" role="status">{notice}</p>}
 {soundError&&!settings&&<p className="banner error" role="status">{soundError} <button onClick={()=>chooseWorkspace('settings')}>Sound settings</button></p>}
 <section id="workspace-settings" className="desk-workspace desk-settings" aria-label="Cashier settings" hidden={!settings||batchOpen}>
  <section className="desk-settings-group" aria-labelledby="choose-game-title">
   <h2 id="choose-game-title">Choose game</h2>
 <section className={'event-tabs'+(currentEventSlots(data?.events).includes('sunday')?' has-sunday':'')} role="tablist" aria-label="Current scheduled events">{currentEventSlots(data?.events).map(slot=>{const e=data?.events.find(e=>e.slot===slot&&!e.savedOnly);return <button key={slot} data-slot={slot} role="tab" aria-selected={!!e&&e.id===data?.selectedEventId} className={e&&e.id===data?.selectedEventId?'selected':''} onClick={()=>e&&select(e)} disabled={!e||busy||batchOpen}><span>{slots[slot]}</span><strong>{e?new Date(e.date+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'}):data?'Not scheduled':'Loading…'}</strong><small>{e?.historyClearedAt?'History cleared · event closed':e?.schedulePending?'Next date TBD · saved event':e?entryPrice(e)+' · '+e.tables+' '+(e.tables===1?'table':'tables'):'Waiting for event JSON'}</small></button>;})}</section>
 {data?.events.some(e=>e.savedOnly)&&<section className="saved-event-picker"><label>Saved payment history<select aria-label="Saved payment event" value={event?.savedOnly?event.id:''} disabled={busy||batchOpen} onChange={e=>{const saved=data.events.find(saved=>saved.id===e.target.value);if(saved)void select(saved);}}><option value="">Choose a past or removed game</option>{data.events.filter(e=>e.savedOnly).sort((a,b)=>b.date.localeCompare(a.date)).map(e=><option key={e.id} value={e.id}>{slots[e.slot]} · {e.date} · {e.title}</option>)}</select></label></section>}
   <button type="button" disabled={busy||batchOpen||!!form||!!correction||!!deleting} onClick={()=>void refreshEvents()}><RefreshCw aria-hidden="true"/>{refreshingEvents?'Refreshing events…':'Refresh events'}</button>
   <span className="event-refresh-message" role="status">{eventRefreshMessage}</span>
  </section>
  <section className="desk-settings-group" aria-labelledby="screen-mode-title">
   <h2 id="screen-mode-title">Screen & session</h2>
   <ScreenControls/>
  </section>
 {event&&<section className="event-settings" id="event-settings-panel" aria-label="Event settings">{!event.historyClearedAt&&!event.savedOnly&&<PaymentFormat event={event} busy={busy} onSave={saveFormat}/>}<section className="sound-settings" aria-label="Confirmation sound"><div><h2>Confirmation sound</h2><p>“Pay that man his money.” · Rounders</p></div><button aria-pressed={soundEnabled} onClick={toggleSound}>{soundEnabled?<Volume2 aria-hidden="true"/>:<VolumeX aria-hidden="true"/>}{soundEnabled?'Sound on':'Sound off'}</button><button disabled={!soundEnabled} onClick={()=>void saleSound.current?.test()}>Test sound</button><p className="sound-help" role="status">{soundPlaying?'Playing confirmation sound…':soundEnabled?'Plays once after a payment or batch is confirmed. This iPad remembers your sound setting.':'Confirmation sound is muted on this iPad.'}</p>{soundError&&<p role="alert" className="banner error">{soundError}</p>}</section><section className="remembered-names" aria-label="Remembered Venmo names"><h2>Remembered Venmo names</h2><p>{players.filter(p=>p.venmoNames?.length||p.venmoUsername).length} players linked in the <a href="https://github.com/bostnmike/TLPT-poker/blob/main/data/player-metadata.json" target="_blank" rel="noreferrer">TLPT player directory</a>. These matches apply across events.</p><p>Additional private matches appear below. Forgetting a name leaves existing payments intact.</p>{data?.venmoAliases?.length?<div>{data.venmoAliases.map(alias=><div className="remembered-name" key={alias.payer_key}><span><b>{alias.payer_name}</b><small>→ {players.find(p=>p.slug===alias.player_slug)?.name||alias.player_name}</small></span><button disabled={busy} aria-label={'Forget Venmo name '+alias.payer_name} onClick={()=>void forgetAlias(alias)}>Forget</button></div>)}</div>:<p>No additional private matches. New names can be remembered when you confirm a receipt.</p>}</section>
 <PrivatePayerSettings players={players} mappings={data?.payerMappings||[]} busy={busy} onSaved={()=>refresh(undefined,true)}/>
 <div className="settings-tools"><button onClick={download}><Download aria-hidden="true"/>Export this event</button><button aria-expanded={setup} onClick={()=>setSetup(!setup)}>Process details</button><span>Export before replacing the event if you want to keep its records.</span></div>
 <section className="clear-history-settings" aria-label="Event close-out"><h2>Close out event</h2><p>{event.historyClearedAt?'This event is closed and its working ledger has been cleared.':'After the game and payouts are finished, close it out in Commish. Published results are verified before its RSVP and Cashier working records are cleared.'}</p>{!event.historyClearedAt&&<a className="danger-outline" href={'https://tlpt-rsvp.tlpt-bostnmike.workers.dev/?commish=1&closeout='+encodeURIComponent(event.id)}>Close out in Commish ↗</a>}</section>
 {setup&&<section className="setup"><h2>Default payment process</h2><p>The tabs follow the next games open in the live TLPT schedule. Canceled, closed, moved and undated games are excluded. Existing ledgers stay under Saved payment history until you explicitly clear them. Set default buy-in, rebuy, and bounty prices in the Commish RSVP event editor. Payment format offers a $30 single-table buy-in or a $40 MTT buy-in, with or without the $10 bounty. Both options keep rebuys at the base price. Games without RSVP prices use their existing scheduled amounts. A failed schedule refresh preserves the last verified data.</p><p>Use the printed codes at checkout. The $30 legacy “TLPT” code can cover a buy-in or rebuy, so the cashier chooses the type. Dated links identify the event and category. Ambiguous receipts require an event selection.</p><p>{data?.sync?.format_verified?'A payment receipt format has been tested.':'Receipt format still awaits a genuine payment email.'} Every imported receipt requires confirmation in Venmo before it enters totals.</p><a href="/connect-reader">Reader connection settings ↗</a></section>}
 </section>}
 </section>
 <section id="workspace-check-in" className="desk-workspace" aria-label="Game check-in" hidden={workspace!=='check-in'||batchOpen}>
 {event&&!event.historyClearedAt&&!event.savedOnly&&<RsvpChecklist key={event.id} event={event} payments={data?.payments||[]} players={players} aliases={payerAliases} busy={busy} onRecord={(name,paid)=>open('manual',name,paid?['rebuy']:['entry'])} onReview={(payment,name)=>open(payment,name)}/>}
  {!event&&<p className="banner">{data?'Choose a game in Settings.':'Loading the live schedule…'}</p>}
  {event&&(event.historyClearedAt||event.savedOnly)&&<button type="button" onClick={()=>chooseWorkspace('activity')}>View payment activity</button>}
 </section>
 <section id="workspace-receipts" className="desk-workspace" aria-label="Receipt review" hidden={workspace!=='receipts'||batchOpen}>
 {event&&reconciliation&&<Reconciliation key={'rec-'+event.id} model={reconciliation} eventId={event.id} busy={busy} money={money} time={time} label={paymentLabel} identity={identity} onReview={(p,name)=>open(p,name)} onRecord={name=>open('manual',name)} onBatch={openBatch}/>}
  {!reconciliation&&<p className="banner">{data?'No open receipt queue for this game.':'Loading payment receipts…'}</p>}
 </section>
 <section id="workspace-activity" className="desk-workspace" aria-label="Activity and totals" hidden={workspace!=='activity'||batchOpen}>
 <section className="stats"><article className="total"><p>CONFIRMED COLLECTIONS</p><strong>{data?money(data.totals.collected):'—'}</strong><span>{data?.totals.entries||0} entries · {data?.totals.rebuys||0} rebuys · {data?.totals.reloads||0} reloads · {data?.totals.pizzas||0} food payments{(data?.totals.other||0)>0&&<> · {money(data!.totals.other)} other</>}</span></article><article><p>PRIZE POOL</p><strong>{data?money(data.totals.prizePool):'—'}</strong><span>{event?money(event.rules.entryPrize)+' per entry · '+money(event.rules.rebuy)+' per rebuy':'Choose an event'}</span></article><article><p>BOUNTIES</p><strong>{data?money(data.totals.bounty):'—'}</strong><span>{event?.rules.bounty?money(event.rules.bounty)+(event.rules.bountyOptional?' optional with buy-in':' on initial entry'):'No bounty for this event'}</span></article><article><p>FOOD</p><strong>{data?money(data.totals.food):'—'}</strong><span>{event?money(event.rules.food)+' per payment':'Choose an event'}</span></article></section>
 {filter!=='all'&&pending.some(p=>p.kind==='unknown')&&<p className="banner">Receipts without an item are hidden by this filter. <button onClick={()=>setFilter('all')}>Show all payments</button></p>}
 <div className="activity-wide"><section className="feed"><div className="sectionhead"><h2>Payment activity <span>{feed.length}</span></h2><div className="filters">{[['all','All'],['entry','Buy-ins'],['rebuy','Rebuys'],['reload','Reloads'],['food','Food'],...(ordered.some(p=>paymentKinds(p.kind).includes('other'))?[['other','Other']]:[])].map(([id,label])=><button className={filter===id?'active':''} key={id} onClick={()=>setFilter(id)}>{label}</button>)}</div></div><p className="swipe-hint">Newest first · {filter!=='all'&&<>{filter==='entry'?'Buy-in (including bounty)':labels[filter]} amounts only · </>}Swipe left on a transaction for Delete.</p>
 {!data?<div className="empty">Loading the live schedule and register…</div>:!event?<div className="empty"><h3>No event in this slot.</h3><p>Open a dated game in the Commish schedule. The register will pick it up automatically.</p></div>:event.historyClearedAt?<div className="empty"><h3>Event history cleared.</h3><p>Payments and totals have been cleared. Choose a current game to open its register.</p></div>:filter!=='all'&&feed.length===0?<div className="empty"><h3>No payments in this filter.</h3><button onClick={()=>setFilter('all')}>Show all payments</button></div>:feed.length===0?<div className="empty"><span className="coin">$</span><h3>Ready for the first payment.</h3><p>{event.title}<br/>{event.rules.bountyOptional?'Players can choose whether to add a bounty.':event.rules.bounty?'Printed codes must match the full entry amount.':'Use your printed Venmo codes.'}</p><div className="prices">{PAYMENT_KINDS.map(k=><span key={k}>{labels[k].toUpperCase()}<b>{k==='entry'&&event.rules.bountyOptional?money(event.rules.entryPrize)+' / '+money(event.rules.entry):money(amount(k))}</b></span>)}</div></div>:<div>{feed.slice(0,100).map(p=><div className="payment-swipe-row" key={p.id}><article className={'payment '+(p.status==='review'?'pending':'')}><PlayerAvatar {...identity(p)}/><div className="paymentname"><h3>{identity(p).name}</h3><p>{p.event_id?filteredLabel(p):'Choose event'} · {paymentMethodLabel(p.method)} · {time(p.received_at)}</p>{bountyStatus(p)&&<small className="receipt-match-status">{bountyStatus(p)}</small>}{otherPurpose(p)&&<small className="receipt-match-status">{otherPurpose(p)}</small>}{receiptMatchLabel(p)&&<small className="receipt-match-status">{receiptMatchLabel(p)}</small>}</div><div className="amount"><strong>{paymentPortion(p,filter)===null?'Needs split':money(paymentPortion(p,filter)!)}</strong>{filter!=='all'&&paymentKinds(p.kind).length>1&&<span className="portion-note">of {money(p.cents)} payment</span>}<span className={p.status}>{p.status==='confirmed'?'CONFIRMED':p.status==='review'?'NEEDS CHECK':p.status==='void'?'VOIDED':p.status.toUpperCase()}</span></div><button disabled={busy} onClick={()=>open(p)}>{p.status==='review'?'Review':p.status==='confirmed'?'Correct':'Options'}</button></article><button className="swipe-delete" disabled={busy} aria-label={'Delete '+(p.player||p.payer)+' '+money(p.cents)+' transaction'} onClick={()=>startDelete(p)}><Trash2 aria-hidden="true"/><span>Delete</span></button></div>)}</div>}</section>
 </div>
 </section>
 {batchOpen&&event&&reconciliation&&<BatchWorkspace key={event.id} event={event} payments={ordered} links={data?.receiptLinks||[]} players={players} aliases={payerAliases} initialPayments={batchSeed} initialMatch={matchSeed} review={reconciliation} time={time} paymentLabel={paymentLabel} onClose={()=>{setBatchOpen(false);setBatchSeed([]);}} onRefresh={async()=>{await refresh(undefined,true);}} onSaved={batchSaved} onPrepare={()=>{saleSound.current?.prepare();}}/>}
 <footer><span>TLPT is a BostnMike Production.</span><span><a href="https://tlpt.org/" target="_blank" rel="noreferrer">TLPT.org ↗</a> · Cash Register · Times in Eastern</span></footer>
 {correction&&formEvent&&!formEvent.historyClearedAt&&<PaymentCorrection event={formEvent} payment={correction} players={players} names={names} initialPlayer={correctionPlayer} initialItems={correctionItems} initialMethod={method} bountyChoices={bountyChoices} history={(data?.corrections||[]).filter(row=>correction!=='manual'&&row.payment_id===correction.id)} onClose={()=>setCorrection(null)} onOptions={()=>{const original=correction;setCorrection(null);open(original,undefined,['entry'],true);}} onSaved={async(newSale,key)=>{if(newSale)void saleSound.current?.confirmed('confirm',key);setCorrection(null);setNotice('Payment override saved. No money was sent or refunded.');await refresh(undefined,true);}}/>}
 {form&&<div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="formtitle"><button className="close" onClick={()=>!busy&&setForm(null)} aria-label="Close">×</button><p className="eyebrow">CASHIER</p><h2 id="formtitle">{form==='manual'?'Record a payment':form.status==='confirmed'?'Correct a record':form.status==='review'?'Check this receipt':'Transaction options'}</h2>{form!=='manual'&&<p className="receiptinfo">{form.payer} · {money(form.cents)} · {time(form.received_at)}<br/>{form.note||'No recognized payment note'}</p>}
 {form!=='manual'&&form.status==='review'&&formEvent===event&&reconciliation&&<>
  {reconciliation.duplicates.some(pair=>pair.a.id===form.id||pair.b.id===form.id)&&<p className="banner">Possible duplicate. Compare the records in Reconciliation before counting this receipt.</p>}
  <button type="button" disabled={busy} onClick={()=>openBatch([form])}>Split or match payment</button>
  {!!reconciliation.matches.get(form.id)?.length&&<div className="banner">Already recorded? Matching adds $0. <button disabled={busy} onClick={()=>openBatch([form],reconciliation.suggestions.get(form.id)??null)}>{reconciliation.suggestions.has(form.id)?'Review suggested match':'Find manual entry'}</button></div>}
 </>}
 <div className="form-fields"><label>Event<select value={formEventId} disabled={form==='manual'||!!form.event_id||busy} onChange={e=>{const chosen=data?.events.find(event=>event.id===e.target.value);setFormEventId(e.target.value);setLinkId('');setChecked(false);if(chosen&&form!=='manual')setReceiptItems(form,chosen);}}>{data?.events.filter(e=>form==='manual'||form.event_id||JSON.parse(form.candidate_event_ids||'[]').includes(e.id)).map(e=><option key={e.id} value={e.id}>{slots[e.slot]} · {e.dateLabel}</option>)}</select></label>
 <PlayerPicker value={player} onChange={setPlayer} names={names} players={players} preferredNames={(formEvent||event)?.roster||[]} disabled={busy||(form!=='manual'&&form.status!=='review'&&form.status!=='confirmed')}/></div>
 {!correcting&&formEvent&&<>
  <fieldset className="payment-items"><legend>Payment items <span>Select all that apply</span></legend><div>{PAYMENT_KINDS.map(kind=><button type="button" key={kind} aria-pressed={items.includes(kind)} disabled={busy||paymentItemPrice(formEvent,kind)<=0} onClick={()=>toggleItem(kind)}><span>{items.includes(kind)?'✓ ':''}{itemLabel(formEvent,kind,bountyChoices)}</span><b>{money(paymentItemPrice(formEvent,kind,bountyChoices))}</b></button>)}</div></fieldset>
  <BountyChoices event={formEvent} items={items} choices={bountyChoices} disabled={busy} onChange={choices=>{setBountyChoices(choices);setChecked(false);}}/>
 </>}
 <section className="payment-breakdown" aria-label="Payment total" aria-live="polite"><div><span>{correcting?'Recorded payment':'Payment total'}</span><strong>{money(correcting?form.cents:selectedPayment?.cents||0)}</strong></div><p>{correcting?paymentLabel(form):selectedPayment&&formEvent?selectedPayment.items.map((kind:string)=>itemLabel(formEvent,kind,bountyChoices)).join(' + '):'Select at least one item.'}</p>{(correcting||selectedPayment)&&<small>{money(correcting?form.prize_cents:selectedPayment!.prize)} prize pool · {money(correcting?form.bounty_cents:selectedPayment!.bounty)} bounties · {money(correcting?form.food_cents:selectedPayment!.food)} food</small>}</section>
 {form==='manual'&&<label>Payment method<select value={method} onChange={e=>{setMethod(e.target.value);setChecked(false);}}>{PAYMENT_METHODS.map(({id,label,verification})=><option value={id} key={id}>{label} — {verification}</option>)}</select></label>}{form!=='manual'&&form.status==='review'&&form.cents!==selectedPayment?.cents&&<p className="banner error">Select items totaling {money(form.cents)} to match this receipt, or link it to an existing manual payment.</p>}{candidates.length>0&&<label>Already entered manually?<select value={linkId} onChange={e=>setLinkId(e.target.value)}><option value="">No — this is a new payment</option>{candidates.map(p=><option key={p.id} value={p.id}>{identity(p).name} · {paymentLabel(p)} · {time(p.received_at)}</option>)}</select><small>Linking preserves the existing total and prevents counting it twice.</small></label>}{centrallyMatched&&<p className="sound-help">Matched from the TLPT player directory. No additional saved match is needed.</p>}{rememberProfile&&<div className="remember-name-option"><label className="check"><input type="checkbox" checked={rememberName} onChange={e=>setRememberName(e.target.checked)}/><span>Remember this Venmo name for {rememberProfile.name}</span></label><p>{form!=='manual'&&form.payer} → {rememberProfile.name}. Future receipts will select this player for review. Turn this off for a one-off payment for someone else.</p>{rememberName&&previousAlias&&previousAlias.player_slug!==rememberProfile.slug&&<p className="alias-change">Currently remembered as {players.find(p=>p.slug===previousAlias.player_slug)?.name||previousAlias.player_name}. Confirming will replace that match for future receipts.</p>}</div>}{(form==='manual'||form.status==='review'||form.status==='confirmed')&&<label className="check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/><span>{form!=='manual'&&form.status==='confirmed'?'Void this accounting record. I understand this does not refund the payment.':form==='manual'&&method==='apple-cash'?'I verified the Apple Cash payment in Wallet.':form==='manual'&&method==='venmo-balance'?'I’m funding this from my existing Venmo balance.':'I verified this payment.'}</span></label>}{notice&&<p role="alert" className="banner error">{notice}</p>}<div className="modalbuttons">{(form==='manual'||form.status==='review'||form.status==='confirmed')&&<button className="primary" disabled={busy||!formEvent||!checked||!player.trim()||(!correcting&&!linkId&&!selectedPayment)||(form!=='manual'&&form.status==='review'&&form.cents!==selectedPayment?.cents&&!linkId)} onClick={()=>save(form==='manual'?'manual':form.status==='confirmed'?'void':linkId?'link':'confirm')}>{busy?'Saving…':form!=='manual'&&form.status==='confirmed'?'Void record':linkId?'Link to recorded payment':form==='manual'&&selectedPayment?'Confirm '+money(selectedPayment.cents)+' payment':'Confirm payment'}</button>}{form!=='manual'&&form.status==='review'&&<button disabled={busy||!player.trim()} onClick={()=>save('ignore')}>Exclude from event</button>}{(form==='manual'||form.status==='review')&&<button disabled={busy||!formEvent} onClick={()=>{saleSound.current?.prepare();setCorrectionPlayer(player);setCorrectionItems(items);setCorrection(form);setForm(null);}}>{form==='manual'?'Custom amount':'Override amount or items'}</button>}{form!=='manual'&&<button className="danger-outline" disabled={busy} onClick={()=>startDelete(form,formEventId)}><Trash2 aria-hidden="true"/>Delete transaction</button>}</div></section></div>}
 {deleting&&<DeletePayment player={deleting.player||deleting.payer} amount={money(deleting.cents)} description={paymentLabel(deleting)+' · '+paymentMethodLabel(deleting.method)+' · '+(deleting.status==='void'?'Voided':deleting.status==='confirmed'?'Confirmed':'Needs check')} eventLabel={data?.events.find(e=>e.id===deletingEventId)?.dateLabel||''} linkedReceipts={new Set([...(data?.payments.filter(p=>p.linked_to===deleting.id).map(p=>p.id)||[]),...(data?.receiptLinks||[]).filter(l=>l.payment_id===deleting.id).map(l=>l.receipt_id)]).size} busy={busy} error={deleteError} onCancel={()=>!busy&&setDeleting(null)} onConfirm={()=>void deleteTransaction()}/>}
 </main>;
}
