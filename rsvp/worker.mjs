import {closeoutPreview, finishCloseout} from './closeout.mjs';
import {canCloseOutEvent} from './lib/event-closeout.mjs';
import {coffeeQueue} from './coffee.mjs';
import {broadcastOverview,publicPolls,sendBroadcast,vote,closePoll} from './broadcasts.mjs';
import {galleryCatalog} from './posters.mjs';
import {playerAvatars,withPlayerAvatars} from './player-avatars.mjs';
import {pushConfiguration,notificationTransitions,enqueueStatement,subscriptionAction,scheduleNotifications,drainNotifications} from './notifications.mjs';
import {Rejected,requireValue,publicFeed,publicPlayer,comparePlayers,HOST,coffeeEvent,publicCoffeeOrder,playerView,applyOperation,compareEvents} from './model.mjs';
const encoder=new TextEncoder();
export const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
export const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' https://tlpt.org; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
function json(value,status=200,extra={}){return new Response(JSON.stringify(value),{status,headers:{...headers,'Content-Type':'application/json',...extra}});}
async function read(db){const row=await db.prepare('SELECT body FROM rsvp_state WHERE id=1').first();requireValue(row,'RSVP service awaiting setup.',503);return JSON.parse(row.body);}
// Older consumers reject an unknown slot, even on a closed event.
function externalState(state, env) {
 if (env.HEADS_UP_PUBLIC === '1') return state;
 return {...state, events:state.events.filter(event => event.metadata.slot !== 'heads-up')};
}
async function update(db,actor,op){
 for(let i=0;i<10;i++){
  const state=await read(db),revision=state.revision;requireValue(actor.role==='shared'?state.players.some(p=>p.slug===actor.slug):actor.role==='admin'?actor.generation===state.adminGeneration:state.players.some(p=>p.slug===actor.slug&&p.generation===actor.generation),'Your private link was replaced. Ask The Commish for the new link.',401);
  const before=structuredClone(state);applyOperation(state,actor,op);
  const statements=[db.prepare('UPDATE rsvp_state SET revision=?,body=? WHERE id=1 AND revision=?').bind(state.revision,JSON.stringify(state),revision)];if(op.type==='closeout-finalize')statements.push(db.prepare("DELETE FROM push_jobs WHERE changes()>0 AND json_extract(payload,'$.eventId')=?").bind(op.eventId));statements.push(enqueueStatement(db,notificationTransitions(before,state,new Date(),actor,op),state.revision,Date.now()));const result=await db.batch(statements);if(result[0].meta.changes)return state;
 }
 throw new Rejected('Busy saving other responses. Please try again.',409);
}
async function identity(req,env,state){
 const token=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)tlpt_rsvp=([a-f0-9]{64})(?:;|$)/)?.[1];requireValue(token,'Open your private link to sign in.',401);
 const session=await env.DB.prepare('SELECT * FROM sessions WHERE hash=? AND expires>?').bind(await hash(token),Date.now()).first();requireValue(session,'Your session expired. Reopen your private link.',401);
 const valid=session.role==='admin'?session.generation===state.adminGeneration:state.players.some(p=>p.slug===session.slug&&p.generation===session.generation&&p.linkHash);
 requireValue(valid,'This link has been revoked. Ask The Commish for a new link.',401);return session;
}
async function body(req){requireValue(req.headers.get('Content-Type')?.split(';')[0]==='application/json','JSON required.',415);requireValue(Number(req.headers.get('Content-Length')||0)<=12000,'Request too large.',413);const t=await req.text();requireValue(t.length<=12000,'Request too large.',413);try{return JSON.parse(t);}catch{throw new Rejected('Invalid request.');}}
async function limited(req,env){
 const notifications=['/api/notifications','/api/commish-notifications'].includes(new URL(req.url).pathname),bucket=notifications?'notifications:':'',limit=notifications?120:60;
 const key=await hash(bucket+(req.headers.get('CF-Connecting-IP')||'local')+':'+Math.floor(Date.now()/60000));
 await env.DB.prepare('DELETE FROM rate_limits WHERE expires<?').bind(Date.now()).run();
 const row=await env.DB.prepare('INSERT INTO rate_limits(key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,Date.now()+120000).first();requireValue(row.count<=limit,'Too many attempts. Try again in a minute.',429);
}
export default {async fetch(req,env,ctx){
 const url=new URL(req.url),path=url.pathname;
 try{
  if(path==='/api/notifications/config'&&req.method==='GET'){const config=pushConfiguration(env);return json({available:!!config,...(config?{publicKey:config.publicKey}:{})});}
  if(path==='/api/version')return json({app:'tlpt-rsvp',revision:env.REVISION});
  if(path==='/api/public/polls'&&req.method==='GET')return json(await publicPolls(env.DB,await read(env.DB)));
  if(path==='/api/public/events'&&req.method==='GET'){
   const [state,{posters},avatars]=await Promise.all([read(env.DB),galleryCatalog(env.GALLERY_FETCH||fetch),playerAvatars(env.PLAYER_DIRECTORY_FETCH||fetch)]);
   const response=json(publicFeed(withPlayerAvatars(externalState(state,env),avatars),new Date(),posters),200,{'Access-Control-Allow-Origin':'*','Cache-Control':'public, max-age=0, must-revalidate'});return response;
  }
  if(path==='/api/public/posters'&&req.method==='GET'){
   const catalog=await galleryCatalog(env.GALLERY_FETCH||fetch);return json(catalog,200,{'Cache-Control':'public, max-age='+ (catalog.unavailable?30:300)});
  }
  if(path==='/commish.webmanifest'&&req.method==='GET'){
   const res=await env.ASSETS.fetch(new Request(new URL('/manifest.webmanifest',url),req));
   requireValue(res.ok,'Installation unavailable.',503);const manifest=await res.json();
   return json({...manifest,id:'/?commish=1',start_url:'/?commish=1',description:'Manage TLPT events and RSVPs as The Commish.'},200,{'Content-Type':'application/manifest+json'});
  }
  if(!path.startsWith('/api/')){
   const res=await env.ASSETS.fetch(req),outHeaders={...Object.fromEntries(res.headers),...headers};
   if(req.method==='GET'&&res.status===200&&['/','/index.html'].includes(path)&&url.searchParams.has('commish')&&res.headers.get('Content-Type')?.includes('text/html')){
    const html=(await res.text()).replace(/(<link rel="manifest" href=")\/manifest\.webmanifest/,'$1/commish.webmanifest').replace('<body>','<body class="is-commish-entry">');
    delete outHeaders['content-length'];delete outHeaders['content-encoding'];delete outHeaders.etag;return new Response(html,{status:200,headers:outHeaders});
   }
   return new Response(res.body,{status:res.status,headers:outHeaders});
  }
  requireValue(['GET','POST'].includes(req.method),'Method not allowed.',405);
  if(req.method==='POST'){requireValue(req.headers.get('Origin')===url.origin,'Open this page directly to save.',403);await limited(req,env);}
  const state=await read(env.DB);
  if(['/api/notifications','/api/commish-notifications'].includes(path)&&req.method==='POST'){const b=await body(req),commish=path==='/api/commish-notifications',actor=commish&&b?.action==='enable'?await identity(req,env,state):null;requireValue(!actor||actor.role==='admin','Commish sign-in required.',403);requireValue(b?.action!=='enable'||pushConfiguration(env),'Notifications are not available right now.',503);return json(await subscriptionAction(env.DB,state,b,hash,commish,actor));}
  if(path==='/api/coffee'&&req.method==='GET'){
   const slug=url.searchParams.get('slug');
   requireValue(slug!==HOST&&state.players.some(p=>p.slug===slug),'Choose your player name.');
   const event=coffeeEvent(state,url.searchParams.get('eventId'),undefined,false);
   return json({orders:Object.entries(event.coffeeOrders?.[slug]||{}).map(([orderId,order])=>({orderId,...publicCoffeeOrder(order)}))});
  }
  if(path==='/api/coffee'&&req.method==='POST'){
   const b=await body(req);
   requireValue(b&&b.slug!==HOST&&state.players.some(p=>p.slug===b.slug),'Choose your player name.');
   const saved=await update(env.DB,{role:'shared',slug:b.slug},{type:'coffee',slug:b.slug,eventId:b.eventId,orderId:b.orderId,action:b.action,order:b.order,expectedVersion:b.expectedVersion,requestId:b.requestId});
   scheduleNotifications(ctx,env);
   return json({ok:true,order:{orderId:b.orderId,...publicCoffeeOrder(saved.events.find(e=>e.id===b.eventId).coffeeOrders?.[b.slug]?.[b.orderId])}});
  }
  if(path==='/api/player-install'&&req.method==='POST'){
   const {slug}=await body(req)||{};
   requireValue(slug!==HOST&&state.players.some(p=>p.slug===slug),'Choose your player name first.');
   await env.DB.prepare('INSERT INTO player_installs(slug) VALUES(?) ON CONFLICT(slug) DO NOTHING').bind(slug).run();
   return json({ok:true});
  }
  if(path==='/api/poll-vote'&&req.method==='POST')return json(await vote(env.DB,state,await body(req)));
  if(path==='/api/respond'&&req.method==='POST'){
   const b=await body(req);requireValue(b&&typeof b==='object'&&!Array.isArray(b),'Choose your name.');requireValue(typeof b.slug==='string'&&state.players.some(p=>p.slug===b.slug),'Choose your name.');
   requireValue(['yes','maybe','no'].includes(b.answer),'Choose In, Maybe or Out.');
   const saved=await update(env.DB,{role:'shared',slug:b.slug},{type:'respond',slug:b.slug,eventId:b.eventId,answer:b.answer});
   scheduleNotifications(ctx,env);return json({ok:true,revision:saved.revision});
  }
  if(path==='/api/exchange'&&req.method==='POST'){
   const b=await body(req);requireValue(typeof b.key==='string'&&/^[a-f0-9]{64}$/.test(b.key),'Invalid private link.',401);
   const h=await hash(b.key),admin=state.adminHash===h,p=state.players.find(p=>p.linkHash===h);requireValue(admin||p,'This private link is invalid or was replaced.',401);
   const token=random();await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),env.DB.prepare('DELETE FROM rate_limits WHERE expires<?').bind(Date.now()),env.DB.prepare('INSERT INTO sessions(hash,role,slug,generation,expires) VALUES(?,?,?,?,?)').bind(await hash(token),admin?'admin':'player',p?.slug||null,admin?state.adminGeneration:p.generation,Date.now()+7*86400000)]);
   return json({role:admin?'admin':'player'},200,{'Set-Cookie':`tlpt_rsvp=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`});
  }
  const actor=await identity(req,env,state);
  if(path==='/api/closeout'){
   requireValue(actor.role==='admin','Commish only.',403);
   if(req.method==='GET')return json(await closeoutPreview(env,state,url.searchParams.get('eventId')));
   const result=await finishCloseout(env,state,await body(req),op=>update(env.DB,actor,op));
   return json(result,result.ok?200:result.status||503);
  }
  if(path==='/api/coffee-orders'){
   requireValue(actor.role==='admin','Commish only.',403);
   if(req.method==='GET')return json(coffeeQueue(state));
   const input=await body(req);
   requireValue(input?.type==='coffee-complete'||input?.type==='coffee-clear','Choose a coffee queue action.');
   const saved=await update(env.DB,actor,input);
   if(input.type==='coffee-complete')scheduleNotifications(ctx,env);
   return json(coffeeQueue(saved));
  }
  if(path==='/api/player-adoption'&&req.method==='GET'){
   requireValue(actor.role==='admin','Commish only.',403);
   const [installed,alerts]=await Promise.all([
    env.DB.prepare('SELECT slug FROM player_installs').all(),
    env.DB.prepare('SELECT slug,COUNT(*) AS devices FROM push_subscriptions GROUP BY slug').all()
   ]);
   const seen=new Set(installed.results.map(row=>row.slug));
   const deviceCounts=new Map(alerts.results.map(row=>[row.slug,row.devices]));
   const players=state.players.filter(p=>p.slug!==HOST).sort(comparePlayers).map(p=>({
    name:publicPlayer(p).name,
    installed:seen.has(p.slug),
    alertDevices:deviceCounts.get(p.slug)||0
   }));
   return json({players});
  }
  if(path==='/api/broadcasts'){
   requireValue(actor.role==='admin','Commish only.',403);
   if(req.method==='GET')return json({...await broadcastOverview(env.DB,state),available:!!pushConfiguration(env)});
   const b=await body(req);
   if(b?.action==='close')return json(await closePoll(env.DB,b.id));
   requireValue(pushConfiguration(env),'Notifications are not available right now.',503);
   const result=await sendBroadcast(env.DB,state,b);scheduleNotifications(ctx,env);return json(result);
  }
  if(path==='/api/me'&&req.method==='GET'){const [{posters},avatars]=await Promise.all([galleryCatalog(env.GALLERY_FETCH||fetch),playerAvatars(env.PLAYER_DIRECTORY_FETCH||fetch)]);const view=withPlayerAvatars(state,avatars);return json(actor.role==='admin'?{role:'admin',headsUpPublic:env.HEADS_UP_PUBLIC==='1',players:view.players.map(publicPlayer),events:publicFeed(view,new Date(),posters).events,allEvents:[...state.events].sort(compareEvents).map(e=>({id:e.id,archived:e.archived,closeoutAvailable:canCloseOutEvent(e),closeoutPending:!!e.closeoutPending,cancelled:!!e.cancelled,deletedAt:e.deletedAt||null,metadata:e.metadata,capacity:e.capacity,open:e.open})),revision:state.revision}:{role:'player',...playerView(externalState(view,env),actor.slug,posters)});}
  if(path==='/api/logout'&&req.method==='POST'){
   await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(actor.hash).run();return json({ok:true},200,{'Set-Cookie':'tlpt_rsvp=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
  }
  if(path==='/api/backup'&&req.method==='GET'){requireValue(actor.role==='admin','Commish only.',403);return json({...state,adminHash:undefined,players:state.players.map(publicPlayer)},200,{'Content-Disposition':'attachment; filename="tlpt-rsvp-backup.json"'});}
  if(path==='/api/action'&&req.method==='POST'){
   const b=await body(req);requireValue(!String(b?.type||'').startsWith('closeout-'),'Use the verified Commish close-out flow.',403);requireValue(b.type!=='link'||actor.role==='admin','Commish only.',403);
   if (b.type==='event' && b.metadata?.slot==='heads-up' && b.open) {
    requireValue(env.HEADS_UP_PUBLIC==='1','Heads-Up RSVPs are closed until the website and Cashier support this format.',409);
   }
   const key=b.type==='link'&&!b.revoke?random():null;
   // These values can only be generated server-side, never from caller input.
   const op={...b,newId:crypto.randomUUID(),hash:key?await hash(key):null};
   const saved=await update(env.DB,actor,op);scheduleNotifications(ctx,env);return json({ok:true,revision:saved.revision,...(key?{privateLink:`${url.origin}/#key=${key}`}:{})});
  }
  throw new Rejected('Not found.',404);
 }catch(e){return json({error:e instanceof Rejected?e.message:'RSVP service unavailable. Your answer was not saved. Please try again later.'},e instanceof Rejected?e.status:503);}
},async scheduled(_event,env,ctx){ctx.waitUntil(drainNotifications(env));}};
