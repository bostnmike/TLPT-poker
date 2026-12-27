import {HEADS_UP} from './heads-up.mjs?v=20261227-2';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const commishNotificationPanel=$('#commish-notifications');
const activities=[['lineups','Upcoming lineups','events'],['responses','Manage a response','response-panel'],['event','Create / edit event','event-editor-panel'],['message','Send a message','message-panel'],['poll','Send a poll','poll-panel'],['results','Results & sent','results-panel'],['player','Player view','player-preview-panel'],['coffee','Coffee orders','coffee-panel'],['settings','Settings & links','settings-panel']];
function initialActivity(search){const params=new URLSearchParams(search);return activities.some(([id])=>id===params.get('activity'))?params.get('activity'):params.has('poll')?'results':params.has('event')?'responses':'lineups';}
let commishActivity=initialActivity(location.search);
const HOST='bostnmike',chosen=new URLSearchParams(location.search).get('event'),commishEntry=new URLSearchParams(location.search).has('commish');
let me=null,feed=null,busy=false,players=[],posterCatalog=[],catalogLoading=false,playerPreview=false,previewSlug='',selectedSlug='';
try{selectedSlug=localStorage.getItem('tlpt-rsvp-player')||'';if(selectedSlug===HOST){selectedSlug='';localStorage.removeItem('tlpt-rsvp-player');}}catch{}
const msg=(s,error=false)=>{$('#notice').textContent=s;$('#notice').className=error?'error':'';};
async function api(path,data){const r=await fetch('/api/'+path,{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const b=await r.json();if(!r.ok){const e=new Error(b.error||'Service unavailable.');e.status=r.status;throw e;}return b;}
const playerName=slug=>players.find(p=>p.slug===slug)?.name||slug;
function sortedPlayers(){const rank=p=>p.slug===HOST?-1:p.rosterStatus==='alumni'?1:0;return [...players].sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name,'en',{sensitivity:'base'}));}
function playerOptions(selected,includeHost=true){return ['active','alumni'].map(group=>`<optgroup label="${group==='alumni'?'Alumni':'Active'}">${sortedPlayers().filter(p=>(includeHost||p.slug!==HOST)&&(p.rosterStatus||'active')===group).map(p=>`<option value="${esc(p.slug)}" ${p.slug===selected?'selected':''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');}
function person(slug){const p=players.find(p=>p.slug===slug);return `${p?.image?`<img src="https://tlpt.org/${esc(p.image)}" alt="" loading="lazy">`:''}${esc(playerName(slug))}`;}
function lineup(slugs){if(!slugs.length)return '<p>Nobody yet.</p>';return `<ul>${sortedPlayers().filter(p=>slugs.includes(p.slug)).map(p=>`<li>${person(p.slug)}</li>`).join('')}</ul>`;}
function dateLabel(date){return date==='Date TBD'?'Date to be confirmed':new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',year:'numeric'});}
function posterFor(file,date){const value=file==='none'?null:(!file||file==='auto')?(/^\d{4}-\d{2}-\d{2}$/.test(date)?posterCatalog.map(p=>p.file).filter(f=>/^fw\d{2}-\d{2}-\d{2}\.(jpg|png)$/.test(f)).sort().find(f=>f.slice(2,10)===date.slice(2)):null):file;const selected=posterCatalog.find(p=>p.file===value);return value&&/^fw\d{2}-\d{2}-\d{2}\.(jpg|png)$/.test(value)?{file:value,url:selected?.url||`https://tlpt.org/images/fw/${value}`,thumbnailUrl:selected?.thumbnailUrl||`https://tlpt.org/images/fw/thumbs/${value}`}:null;}
function posterMarkup(poster,title){return poster?`<button type="button" class="poster-button" data-poster="${esc(poster.url)}" data-poster-title="${esc(title)}" aria-label="View movie poster for ${esc(title)}"><img class="poster-thumbnail" src="${esc(poster.thumbnailUrl)}" data-full="${esc(poster.url)}" alt="Movie poster for ${esc(title)}" loading="lazy" width="100" height="150"><span>View poster ↗</span></button>`:'';}
function commishMode(){return me?.role==='admin'&&commishEntry;}
function eventsForView(){return (feed?.events||[]).filter(e=>commishMode()&&!playerPreview||e.rsvpOpen===true);}
function viewingPlayer(){
 if(commishMode()&&!playerPreview)return me;
 const slug=playerPreview?previewSlug:selectedSlug,player=players.find(p=>p.slug===slug&&p.slug!==HOST);
 return player?{role:'player',player,responses:Object.fromEntries(feed.events.map(e=>[e.id,e.requestedIn.includes(player.slug)?'yes':e.rsvps[player.slug]]))}:null;
}
function waitlistMarkup(e){
 if(!e)return '';const full=Object.values(e.rsvps).filter(answer=>answer==='yes').length>=e.capacity;if(!full&&!e.waitlist.length)return '';
 const note=e.waitlist.length?'Players are listed in order for the next available seat.':e.rsvpOpen?'Table full. New In responses join the waitlist.':'Table full. RSVPs are closed.';
 return `<section class="waitlist-panel" aria-label="Waitlist for ${esc(e.title)}"><div class="waitlist-heading"><h3>Waitlist</h3><span>${e.waitlist.length} waiting</span></div><p>${note}</p>${e.waitlist.length?`<ol>${e.waitlist.map(w=>`<li>${person(w.slug)}</li>`).join('')}</ol>`:'<p class="waitlist-empty">No one is waiting yet.</p>'}</section>`;
}
const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:cents%100?2:0}).format(cents/100);
function paymentDetails(event) {
 const bounty=event.rsvpBountyCents||0;
 if(bounty&&event.rsvpBountyOptional===true){
  const option=`optional ${money(bounty)} bounty`;
  const entry=event.rsvpBuyInCents==null?option:`Buy-in ${money(event.rsvpBuyInCents)} + ${option}`;
  const rebuy=event.rsvpRebuyCents==null?'':` · Rebuy ${money(event.rsvpRebuyCents)}${event.rsvpBountyOnRebuy?` + ${option}`:''}`;
  return `<br><strong>${entry}${rebuy}</strong><br>Only players who buy a bounty can collect one.`;
 }
 if(event.rsvpBuyInCents!=null&&event.rsvpRebuyCents!=null&&event.rsvpBountyCents!=null){
  const buyIn=event.rsvpBuyInCents+bounty;
  const rebuy=event.rsvpRebuyCents+(event.rsvpBountyOnRebuy?bounty:0);
  const bountyNote=bounty?` · ${money(bounty)} bounty ${event.rsvpBountyOnRebuy?'on both':'on first entry'}`:'';
  return `<br><strong>Buy-in ${money(buyIn)} · Rebuy ${money(rebuy)}${bountyNote}</strong>`;
 }
 return bounty?`<br><strong>${money(bounty)} bounty on ${event.rsvpBountyOnRebuy?'buy-in and rebuys':'first entry'}</strong>`:'';
}
function eventCard(e){
 const viewer=viewingPlayer();
 const headsUp=e.slot==='heads-up';
 const when=e.time?esc(e.time)+(e.endTime?' – '+esc(e.endTime):'')+' · Eastern':'Time to be confirmed';
 const icmTarget=typeof window!=='undefined'&&(window.matchMedia?.('(display-mode: standalone)')?.matches||window.navigator?.standalone)?'_self':'_blank';
 const count=Object.values(e.rsvps).filter(x=>x==='yes').length,own=viewer?.responses?.[e.id],wait=e.waitlist.find(w=>w.slug===viewer?.player?.slug),confirmed=e.rsvps[viewer?.player?.slug]==='yes',host=viewer?.player?.slug===HOST;
 const answer=host?'You’re In · confirmed seat':viewer?.role==='player'?(own==='yes'?(confirmed?'You’re In · confirmed seat':`You’re In · waitlist #${wait?.position||'…'}`):own==='no'?'You’re Out':own==='maybe'?'You’re a Maybe':'Choose your response'):viewer?.role==='admin'?'Manage responses in the Manage a response tab':'Pick your name above to respond';
 const statusSlugs=a=>Object.entries(e.rsvps).filter(([s,v])=>v===a&&!e.waitlist.some(w=>w.slug===s)).map(([s])=>s);
 return `<article class="event" data-slot="${esc(e.slot)}" id="event-${esc(e.id)}"><div class="event-topline"><div class="date">${esc(dateLabel(e.date))}</div><span class="event-kind">${esc(e.day||e.slot)}</span></div><div class="event-poster-layout"><div><h2>${esc(e.title)}</h2><div class="details">${when}<br>${esc(e.format)}${headsUp?'<br>'+esc(e.structure)+'<br>No bounty · Entry fee and prizes pending':''}<br>${esc(e.location)}${e.rsvpBuyInCents!=null||e.rsvpBountyCents>0?paymentDetails(e):''}</div></div>${posterMarkup(e.poster,e.title)}</div><progress class="meter" aria-label="Confirmed seat capacity" max="${e.capacity}" value="${count}"></progress><div class="counts"><span>${count} / ${e.capacity} confirmed</span><span>${e.waitlist.length} waiting · ${e.rsvpOpen?'RSVPs open':'RSVPs closed'}</span></div>${viewer?.role==='admin'?'':`<div class="answer">${esc(answer)}</div>`}${viewer?.role!=='admin'&&!host&&e.rsvpOpen?`<div class="choices" role="group" aria-label="Your response for ${esc(e.title)}">${[['yes','I’m In'],['maybe','Maybe'],['no','I’m Out']].map(([a,l])=>`<button ${playerPreview||!viewer?.player?'disabled':''} data-answer="${a}" data-event="${esc(e.id)}" aria-pressed="${own===a}">${l}</button>`).join('')}</div>`:''}${viewer?.role==='admin'?e.closeoutPending?`<p class="details">Close-out is pending. New responses are paused.</p><button type="button" data-closeout-event="${esc(e.id)}">Resume close-out</button>`:`<div class="toolbar"><button type="button" data-open-event="${esc(e.id)}" ${busy||e.date==='Date TBD'||e.headsUpDraft||headsUp&&!e.time?'disabled':''} class="${e.rsvpOpen?'':'primary'}">${e.rsvpOpen?'Close RSVPs':'Open RSVPs'}</button><button type="button" data-edit-event="${esc(e.id)}">Edit event</button><button type="button" data-manage-event="${esc(e.id)}">Manage responses</button><button type="button" data-closeout-event="${esc(e.id)}" ${busy||!e.closeoutAvailable?'disabled':''} title="Available on the game date; final results and completed payouts are required.">Close out event</button></div>${e.headsUpDraft?'<p class="details">Private draft · RSVPs are closed.</p>':e.date==='Date TBD'?'<p class="details">Assign a date before opening RSVPs.</p>':headsUp&&!e.time?'<p class="details">Choose a start time before opening RSVPs.</p>':''}`:''}${viewer?.role!=='admin'&&e.rsvpOpen&&e.date!=='Date TBD'?`<div class="coffee-invite"><div><strong>Your coffee order might be your best call all night.</strong><small>Order ahead. The Commish gets the memo.</small></div><button type="button" data-coffee-event="${esc(e.id)}" ${playerPreview||!viewer?.player?'disabled':''}>Coffee pre-order</button></div>`:''}${headsUp?'':`<div class="event-tools"><a class="icm-launch" href="/icm.html?event=${encodeURIComponent(e.id)}${viewer?.role==='admin'?'&amp;commish=1':''}" target="${icmTarget}" rel="noopener" aria-label="ICM Chop for ${esc(e.title)}${icmTarget==='_blank'?' (opens in a new tab)':''}">ICM Chop <span aria-hidden="true">↗</span></a></div>`}${waitlistMarkup(e)}<details class="people"><summary>See the lineup</summary><strong>Confirmed seats</strong>${lineup(statusSlugs('yes'))}<strong>Maybe</strong>${lineup(statusSlugs('maybe'))}<strong>Out</strong>${lineup(statusSlugs('no'))}<small>RSVP isn’t payment.</small></details></article>`;
}
function render(){
 $('#no-game-notices').innerHTML=(feed?.noGameDays||[]).map(item=>`<div class="no-game-notice"><img class="no-game-icon" src="/assets/chip-T-25000.png" alt="" aria-hidden="true" width="64" height="64" decoding="async"><div><strong>${esc(item.label)}</strong><p>${esc(dateLabel(item.date))} · The felt gets the night off.</p></div></div>`).join('');
 const commish=commishMode();playerPreview=commish&&commishActivity==='player';if(commish&&!players.some(p=>p.slug===previewSlug&&p.slug!==HOST))previewSlug=sortedPlayers().find(p=>p.slug!==HOST)?.slug||'';const controls=commish&&!playerPreview;
 document.body.classList.toggle('is-commish',controls);document.body.classList.toggle('is-player-preview',commish&&playerPreview);
 $('#commish-sign-in').hidden=!commishEntry||commish;$('#commish-install-help').hidden=!commishEntry;
 $('#player-picker').hidden=commishEntry;$('#player-picker').innerHTML=commishEntry?'':`<label>Your name<select id="shared-player" ${busy?'disabled':''}><option value="">Choose your name…</option>${playerOptions(selectedSlug,false)}</select></label><p>Pick your name. Call your shot.</p><small>When you open the installed app, The Commish can see that your selected name has used it.</small>`;
 $('#view-controls').hidden=!commish;$('#view-controls').innerHTML=commish?`<div class="commish-tabs" role="tablist" aria-label="Commish activities">${activities.map(([id,label,panel])=>`<button type="button" role="tab" id="tab-${id}" data-activity="${id}" aria-controls="${panel}" aria-selected="${commishActivity===id}" tabindex="${commishActivity===id?'0':'-1'}">${label}</button>`).join('')}</div><div id="player-preview-panel" role="tabpanel" aria-labelledby="tab-player" ${playerPreview?'':'hidden'}><div class="preview-details"><label>Preview as<select id="preview-player">${playerOptions(previewSlug,false)}</select></label><p>Player preview · replies are disabled here.</p></div></div>`:'';
 const events=eventsForView();$('#events').innerHTML=events.length?(controls?'<h2 class="lineup-heading">Upcoming lineups</h2>':'')+events.map(eventCard).join(''):controls?'<p>No upcoming games are published.</p>':'<p>No games are open for RSVPs right now.</p>';
 const viewer=viewingPlayer();
 $('#identity').innerHTML=viewer?.role==='player'?`${person(viewer.player.slug)} <span class="tag">${playerPreview?'Player preview':'Your RSVP'}</span>`:'';
 $('#logout').hidden=!me;
 if(controls){renderAdmin();$('#commish-notification-slot').append(commishNotificationPanel);loadPosters();}else{$('#notifications').after(commishNotificationPanel);$('#admin').hidden=true;if(!commish)$('#admin').innerHTML='';}
 for(const [id,,panel] of activities){if(id==='player')continue;const element=$('#'+panel);if(element)element.hidden=commish?id!==commishActivity:id!=='lineups';}
 $('#no-game-notices').hidden=commish&&!playerPreview;
 $('#events').hidden=commish&&!['lineups','player'].includes(commishActivity);
 $('#events').setAttribute('role',commish&&!playerPreview?'tabpanel':'region');if(commish&&!playerPreview)$('#events').setAttribute('aria-labelledby','tab-lineups');else $('#events').removeAttribute('aria-labelledby');
 document.dispatchEvent(new CustomEvent('tlpt-activity-change',{detail:{activity:commishActivity,commish,preview:playerPreview}}));
 document.dispatchEvent(new CustomEvent('tlpt-player-change',{detail:{slug:commishEntry?'':viewingPlayer()?.player?.slug||'',name:viewingPlayer()?.player?.name||'',commish,commishEntry,preview:playerPreview}}));
}
async function refresh(quiet=false){try{
 feed=await api('public/events');try{me=await api('me');}catch(e){if(e.status!==401)throw e;me=null;}players=feed.players;
 if(commishMode()){
  // Show current rules on an old private draft without rewriting its saved record.
  for(const item of me.allEvents){
   if(item.metadata.slot===HEADS_UP.slot&&!item.open&&!item.closeoutPending){
    item.metadata.format=HEADS_UP.format;
    item.metadata.structure=HEADS_UP.structure;
   }
  }
  feed.events=me.events;
  for(const event of feed.events){
   event.headsUpDraft=event.slot===HEADS_UP.slot&&!me.headsUpPublic;
   if(event.headsUpDraft){
    event.format=HEADS_UP.format;
    event.structure=HEADS_UP.structure;
   }
   const saved=me.allEvents.find(item=>item.id===event.id);
   event.closeoutAvailable=saved?.closeoutAvailable===true;
   event.closeoutPending=saved?.closeoutPending===true;
  }
 }
 if(!selectedSlug&&me?.role==='player'&&me.player.slug!==HOST)selectedSlug=me.player.slug;
 render();
 if(!quiet){const cancelled=feed.cancelledEvents?.find(e=>e.id===chosen);msg(cancelled?'This game was cancelled by The Commish. Pick another game below.':chosen&&!(commishMode()&&!playerPreview)&&feed.events.find(e=>e.id===chosen)?.rsvpOpen===false?'This game isn’t open for RSVPs. Games that are open are listed below.':chosen&&!feed.events.some(e=>e.id===chosen)?'That game is no longer available. Upcoming games are listed below.':(commishMode()||viewingPlayer()?.player)?'Live lineup checked '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+'.':new URLSearchParams(location.search).has('commish')?'Commish sign-in needs your separate private Commish link.':'Choose your name, then tap In, Maybe or Out for each game.');}return true;
 }catch(e){$('#no-game-notices').innerHTML='';msg(e.message+' Displayed information may be out of date.',true);$('#events').querySelectorAll('button').forEach(b=>b.disabled=true);return false;}}
function statusOf(e){return e.deletedAt?'Deleted':e.cancelled?'Cancelled':e.archived?'Archived':'Upcoming';}
function posterOptions(value='auto'){const list=[['auto','Match the event date automatically'],['none','No poster'],...posterCatalog.map(p=>[p.file,dateLabel(p.date)])];if(!list.some(([id])=>id===value))list.push([value,'Saved poster · '+value]);return list.map(([id,label])=>`<option value="${esc(id)}" ${value===id?'selected':''}>${esc(label)}</option>`).join('');}
async function loadPosters(){if(catalogLoading||posterCatalog.length)return;catalogLoading=true;try{const data=await api('public/posters');posterCatalog=data.posters||[];const select=$('#event-form select[name=poster]');if(select){const value=select.value;select.innerHTML=posterOptions(value);previewPoster();}}catch{}finally{catalogLoading=false;}}
function renderAdmin(){
 if($('#admin').childElementCount){$('#admin').hidden=false;updateResponseLock();return;}$('#admin').hidden=false;
 const eventOptions=feed.events.map(e=>`<option value="${esc(e.id)}">${esc(e.title)} · ${esc(e.date)}</option>`).join('');
 $('#admin').innerHTML=`<section id="response-panel" class="admin-panel response-panel" role="tabpanel" aria-labelledby="tab-responses"><h2>Manage a response</h2><div class="form-grid"><label>Event<select id="response-event">${eventOptions}</select></label><label>Player<select id="response-player">${playerOptions()}</select></label></div><p id="response-status" role="status"></p><div class="toolbar">${[['yes','Set In'],['maybe','Set Maybe'],['no','Set Out'],['tbd','Reset to no decision']].map(([a,l])=>`<button data-admin-answer="${a}">${l}</button>`).join('')}<button id="promote">Move to front of line</button></div><p>In requests line up first come, first served.</p><div id="response-waitlist"></div></section>
 <section id="event-editor-panel" class="admin-panel" role="tabpanel" aria-labelledby="tab-event"><h2>Create / edit event</h2><label>Edit or create<select id="edit-event"><option value="">Create a new event</option>${['Upcoming','Removed'].map(group=>`<optgroup label="${group==='Upcoming'?'Upcoming games':'Cancelled / deleted / archived'}">${me.allEvents.filter(e=>(statusOf(e)==='Upcoming')===(group==='Upcoming')).map(e=>`<option value="${esc(e.id)}">${esc(e.metadata.title)} · ${esc(e.metadata.date)}${statusOf(e)==='Upcoming'?'':' · '+statusOf(e)}</option>`).join('')}</optgroup>`).join('')}</select></label>
 <form id="event-form"><div class="form-grid"><label>Game day<select name="slot" id="game-slot"><option value="friday">Friday</option><option value="saturday">Saturday</option><option value="sunday">Sunday</option><option value="mtt">MTT</option><option value="heads-up">Heads-Up</option></select></label><label>Event title<input name="title" required maxlength="250"></label><div><label>Event date<input id="event-date" name="date" type="date" required></label><button id="pick-date" type="button">Open calendar</button></div><label class="pending-date"><input name="_pending" type="checkbox">Date TBD</label><input name="day" type="hidden">${[['format','Format'],['structure','Blind structure'],['time','Start time · Eastern'],['endTime','End time · Eastern'],['location','Location'],['address','Area'],['capacity','Seat capacity']].map(([k,label])=>`<label>${label}<input name="${k}" ${k==='capacity'?'type="number" min="1" max="90"':'maxlength="250"'} required></label>`).join('')}<label>Gallery movie poster<select name="poster">${posterOptions()}</select></label><div id="poster-preview" class="poster-preview"></div></div><p id="heads-up-note" hidden>First to two game wins takes each match, including both finals. Each game starts with fresh stacks and a new clock. 16 seats including the host. Entry fee and prizes are pending. No bounty, rebuys or per-match payments.</p><fieldset class="event-payment-settings"><legend>Payment settings</legend><div class="form-grid"><label>Buy-in before bounty ($)<input name="buyInAmount" type="number" min="0.01" max="1000" step="0.01" placeholder="Scheduled amount"></label><label>Rebuy before bounty ($)<input name="rebuyAmount" type="number" min="0.01" max="1000" step="0.01" placeholder="Scheduled amount"></label><label>Bounty game<select name="bountyMode"><option value="scheduled">Use existing event pricing</option><option value="off">No bounty</option><option value="on" selected>Bounty game</option></select></label><label id="bounty-amount" hidden>Bounty amount ($)<input name="bountyAmount" type="number" min="0.01" max="1000" step="0.01" value="10"></label><label id="rebuy-bounty" hidden>Rebuys<select name="rebuyBounty"><option value="off" selected>Rebuy only</option><option value="on">Rebuy + optional bounty</option></select></label></div><p id="bounty-policy" class="details" hidden>Players can pay the base buy-in. Only players who purchase the optional bounty can collect bounties.</p></fieldset><label><input name="open" type="checkbox">Open RSVPs · show game publicly</label><p id="event-edit-note"></p><div class="toolbar"><button type="submit" class="primary">Save event</button><button type="button" id="closeout-event" hidden>Close out event</button><button type="button" id="cancel-event" hidden>Cancel event</button><button type="button" id="delete-event" hidden>Delete event</button><button type="button" id="restore-event" hidden>Restore event</button></div></form><details class="event-help"><summary>Event settings help</summary><p>Open RSVPs is the public on/off switch: turn it off to hide this game from the website and player app. The Commish can still edit or reopen it; saved responses stay with the game. Choose Friday, Saturday, Sunday or MTT to fill the format, blind structure, times, location and capacity, including when editing an existing event. Heads-Up starts closed with a blank date and time. Choose a start time when you schedule it. Sunday starts off: check Open RSVPs and save when ready to publish it. Dates can be corrected after creation; saved responses stay with the event. Close out event verifies published results and asks you to confirm payouts and receipts are settled. It then clears the game’s RSVP and Cashier working records while keeping original reports and final results. Close-out cannot be undone. Cancel hides a game and closes RSVPs. Delete moves it to the removed list; Restore keeps the original answers and leaves RSVPs closed. Payment history is kept separately in Cashier.</p><p>Gallery posters match the event date automatically. Pick another gallery date or choose No poster. Cashier picks up payment settings from this event. Leave the buy-in or rebuy blank to keep its scheduled amount.</p></details></section>
 <section id="settings-panel" class="admin-panel" role="tabpanel" aria-labelledby="tab-settings"><h2>Settings & links</h2><div id="commish-notification-slot"></div><details id="player-adoption"><summary>Player installs &amp; alerts</summary><p>“Seen” means the player opened the installed app with their name selected. Earlier installs show up the next time they do that. Alerts reflect devices registered in TLPT RSVP.</p><p id="player-adoption-status" role="status"></p><table hidden><thead><tr><th scope="col">Player</th><th scope="col">Installed app</th><th scope="col">Alerts</th></tr></thead><tbody></tbody></table></details><p><a href="/api/backup" download>Download RSVP backup</a></p><h3>Share with the table</h3><label>One link for everyone<input id="shared-link" value="${esc(location.origin+'/')}" readonly></label><button type="button" id="copy-shared-link">Copy shared link</button><p id="shared-copy-status" role="status"></p><p>Players open this link, pick their name, and tap In, Maybe or Out. Their browser remembers their name. Anyone with the link can update a selected player’s response.</p><details><summary>Legacy private links</summary><label>Player<select id="link-player">${playerOptions()}</select></label><div class="toolbar"><button id="issue-link">Create / replace private link</button><button id="revoke-link">Revoke link</button></div><p>Existing personal links still work, but are no longer needed. Replacing or revoking one only affects that old sign-in link; shared-link RSVP remains available.</p></details></section>`;
 if(chosen&&feed.events.some(e=>e.id===chosen))$('#response-event').value=chosen;
 applyDayPreset();updateEventControls();updateResponseLock();
}
function dayPreset(slot){if(slot===HEADS_UP.slot)return {...HEADS_UP,time:'',endTime:'',location:'The Caahhd Room',address:'OCW, in Cary'};const fridayStructure='Blinds start 50/100 • 20 min levels • ~4.5 hour event',saved=me.allEvents.find(e=>e.metadata.slot===slot);if(slot==='sunday')return {title:'',format:'50K Format',structure:'50K starting stack • Friday blinds start 50/100 • 20 min levels',time:'7:00 PM',endTime:'11:30 PM',capacity:9,location:'The Caahhd Room',address:'OCW, in Cary'};if(saved)return {...saved.metadata,capacity:saved.capacity,...(slot==='friday'?{structure:fridayStructure}:{})};return slot==='mtt'?{title:'Next MTT | 18-Max',format:'Two-Table 50K Deep Stack',structure:'50K starting stack • 25 min levels • Two-table format',time:'1:00 PM',endTime:'10:30 PM',capacity:18,location:'The Caahhd Room',address:'OCW, in Cary'}:{title:slot==='friday'?'Top Stack | 9-Max':'River Thing | 9-Max',format:slot==='friday'?'40K Format':'500K Format',structure:slot==='friday'?fridayStructure:'Blinds start 500/1000 • 20 min levels • ~4.5 hour event',time:'7:00 PM',endTime:'11:30 PM',capacity:9,location:'The Caahhd Room',address:'OCW, in Cary'};}
function applyDayPreset(){
 const fields=$('#event-form').elements;
 const slot=fields.slot.value;
 const preset=dayPreset(slot);
 for(const key of ['format','structure','time','endTime','capacity','location','address'])fields[key].value=preset[key]||'';
 if (slot === HEADS_UP.slot) {
  fields.title.value=preset.title;
  fields.day.value=preset.day;
  fields.open.checked=false;
  fields.date.value='';
  fields._pending.checked=true;
  fields.buyInAmount.value='';
  fields.rebuyAmount.value='';
  fields.bountyMode.value='off';
  fields.bountyAmount.value='';
  fields.rebuyBounty.value='off';
  return;
 }
 if (fields.day.value === HEADS_UP.day) {
  fields.title.value='';
  fields._pending.checked=false;
 }
 fields.day.value=slot==='mtt'?'Next MTT':slot==='saturday'?'Saturday':slot==='sunday'?'Sunday':'Friday';
 if(slot==='sunday')fields.open.checked=false;
 if(fields.buyInAmount){
  const isMtt=slot==='mtt';
  const includesRebuyBounty=isMtt||Number(preset.capacity)>9;
  fields.buyInAmount.value=isMtt?'40':'30';
  fields.rebuyAmount.value=isMtt?'40':'30';
  fields.bountyMode.value='on';
  fields.bountyAmount.value='10';
  fields.rebuyBounty.value=includesRebuyBounty?'on':'off';
 }
}
function updateResponseLock(){if(!$('#response-player'))return;const slug=$('#response-player').value,e=feed.events.find(e=>e.id===$('#response-event').value),host=slug===HOST,waiting=e?.waitlist.find(w=>w.slug===slug);$('#response-waitlist').innerHTML=waitlistMarkup(e);$('#response-status').textContent=host?'In · confirmed seat':waiting?`${playerName(slug)} · In, waitlist #${waiting.position}`:`${playerName(slug)} · ${e?.rsvps[slug]==='yes'?'In · confirmed seat':e?.rsvps[slug]==='maybe'?'Maybe':e?.rsvps[slug]==='no'?'Out':'No decision'}`;document.querySelectorAll('[data-admin-answer],#promote').forEach(b=>b.disabled=busy||host||!e);}
function updateEventControls(){const f=$('#event-form');if(!f)return;const item=me.allEvents.find(e=>e.id===$('#edit-event').value),removed=item&&statusOf(item)!=='Upcoming',closing=!!item?.closeoutPending,pending=f.elements._pending.checked;f.querySelectorAll('input,select').forEach(e=>e.disabled=!!removed||closing);
 const headsUp=f.elements.slot.value===HEADS_UP.slot;
 const locked=!!removed||closing;
 const payment=f.querySelector('.event-payment-settings');
 payment.hidden=payment.disabled=headsUp;
 $('#heads-up-note').hidden=!headsUp;
 for (const key of ['title','format','structure','capacity']) f.elements[key].readOnly=headsUp;
 f.elements.slot.querySelector('[value="heads-up"]').disabled=!!item&&!headsUp;
 f.elements.slot.disabled=locked||!!item&&headsUp;
 f.elements.time.required=!headsUp||f.elements.open.checked;
 f.elements.endTime.required=!headsUp;
 const bountyOn=!headsUp&&f.elements.bountyMode.value==='on';
 $('#bounty-amount').hidden=!bountyOn;
 $('#rebuy-bounty').hidden=!bountyOn;
 $('#bounty-policy').hidden=!bountyOn;
 f.elements.rebuyBounty.disabled=!bountyOn||!!removed||closing;
 f.elements.bountyAmount.required=bountyOn;
 f.elements.bountyAmount.disabled=!bountyOn||!!removed||closing;
 f.elements.capacity.max=f.elements.slot.value==='sunday'?'9':'90';f.elements.date.disabled=!!removed||closing||pending;f.elements.date.required=!pending;f.elements._pending.disabled=!!removed||closing;f.elements.open.disabled=locked||pending||headsUp&&(!item||!me.headsUpPublic||!f.elements.time.value);
 if(f.elements.open.disabled&&!locked)f.elements.open.checked=false;
 if(headsUp&&!locked)$('#heads-up-note').textContent='First to two game wins takes each match, including both finals. Each game starts with fresh stacks and a new clock. 16 seats including the host. Entry fee and prizes are pending. No bounty, rebuys or per-match payments.'+(me.headsUpPublic?'':' RSVPs will stay closed until Website Changes and Cashier support this format.');
 $('#pick-date').disabled=!!removed||closing||pending;f.querySelector('[type=submit]').disabled=!!removed||closing;$('#closeout-event').hidden=!item||!!removed;$('#closeout-event').disabled=busy||!item||!(item.closeoutAvailable||closing);$('#closeout-event').title='Available on the game date; final results and completed payouts are required.';$('#closeout-event').dataset.closeoutEvent=item?.id||'';$('#closeout-event').textContent=closing?'Resume close-out':'Close out event';$('#cancel-event').hidden=!item||!!removed||closing;$('#delete-event').hidden=!item||!!item.deletedAt||closing;$('#restore-event').hidden=!removed||closing;$('#event-edit-note').textContent=closing?'Close-out is pending. Resume it before making other changes.':removed?`${statusOf(item)} · Restore this game before editing it.`:item?'Day and date changes keep this event’s responses. Existing Cashier payment records keep their original dates.'+(!item.closeoutAvailable?' Close out event is disabled until the game date.':''):'';previewPoster();}
function previewPoster(){const f=$('#event-form');if(!f)return;const date=f.elements._pending.checked?'Date TBD':f.elements.date.value;$('#poster-preview').innerHTML=posterMarkup(posterFor(f.elements.poster.value,date),f.elements.title.value||'this event');}
async function action(op){if(playerPreview){msg('Player preview only. Switch back to Commish view to manage responses.');return;}if(busy)return;busy=true;if($('#shared-player'))$('#shared-player').disabled=true;document.querySelectorAll('button:not(#enable-notifications):not(#disable-notifications):not(#enable-commish-notifications):not(#disable-commish-notifications)').forEach(b=>b.disabled=true);try{const result=await api(op.type==='respond'&&!commishMode()?'respond':'action',op);if(['event','archive','cancel','delete','restore'].includes(op.type)){$('#admin').hidden=true;$('#admin').innerHTML='';}const refreshed=await refresh(true);if(refreshed)msg('Saved. The lineup is up to date.');return result;}catch(e){msg(e.message+' No change was confirmed.',true);}finally{busy=false;if($('#shared-player'))$('#shared-player').disabled=false;document.querySelectorAll('button:not(#enable-notifications):not(#disable-notifications):not(#enable-commish-notifications):not(#disable-commish-notifications)').forEach(b=>b.disabled=false);document.querySelectorAll('[data-answer]').forEach(b=>b.disabled=playerPreview||!viewingPlayer()?.player);updateResponseLock();if(me?.role==='admin')updateEventControls();document.querySelectorAll('[data-closeout-event]').forEach(b=>{const event=feed.events.find(e=>e.id===b.dataset.closeoutEvent);b.disabled=!event||!(event.closeoutAvailable||event.closeoutPending);});document.querySelectorAll('[data-open-event]').forEach(b=>b.disabled=feed.events.find(e=>e.id===b.dataset.openEvent)?.date==='Date TBD');}}
function setActivity(id,focus=false){if(!activities.some(([value])=>value===id))return;commishActivity=id;const url=new URL(location.href);url.searchParams.set('activity',id);history.replaceState(null,'',url.pathname+url.search);render();window.scrollTo(0,0);if(focus)$('#tab-'+id)?.focus();}
$('#view-controls').addEventListener('keydown',event=>{const tab=event.target.closest('[role=tab]');if(!tab||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key)||busy)return;event.preventDefault();const index=activities.findIndex(([id])=>id===tab.dataset.activity),next=event.key==='Home'?0:event.key==='End'?activities.length-1:(index+(event.key==='ArrowRight'?1:-1)+activities.length)%activities.length;setActivity(activities[next][0],true);});
document.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.activity&&commishMode()&&!busy)setActivity(b.dataset.activity);
 if(b.dataset.editEvent&&commishMode()&&!busy){setActivity('event');$('#edit-event').value=b.dataset.editEvent;$('#edit-event').dispatchEvent(new Event('change',{bubbles:true}));}
 if(b.dataset.manageEvent&&commishMode()&&!busy){setActivity('responses');$('#response-event').value=b.dataset.manageEvent;updateResponseLock();}
 if(b.dataset.openEvent&&commishMode()&&!playerPreview&&!busy){const event=me.allEvents.find(e=>e.id===b.dataset.openEvent);if(event)await action({type:'event',eventId:event.id,metadata:event.metadata,capacity:event.capacity,open:!event.open});}
 if(b.dataset.poster){$('#poster-full').src=b.dataset.poster;$('#poster-full').alt='Movie poster for '+b.dataset.posterTitle;$('#poster-caption').textContent=b.dataset.posterTitle;$('#poster-dialog').showModal();}
 if(b.dataset.answer){const viewer=viewingPlayer();if(viewer?.player)await action({type:'respond',slug:viewer.player.slug,eventId:b.dataset.event,answer:b.dataset.answer});}
 if(b.dataset.adminAnswer)await action({type:'respond',eventId:$('#response-event').value,slug:$('#response-player').value,answer:b.dataset.adminAnswer});
 if(b.id==='promote'&&confirm('Move this player to the front after the host? If full, the last confirmed player becomes waitlisted.'))await action({type:'promote',eventId:$('#response-event').value,slug:$('#response-player').value});
 if(b.id==='issue-link'&&confirm('Replace the private link for '+playerName($('#link-player').value)+'? The saved Bitwarden link and old sessions will stop working.')){const r=await action({type:'link',slug:$('#link-player').value});if(r?.privateLink){$('#private-link').value=r.privateLink;$('#copy-status').textContent='';$('#link-dialog').showModal();}}
 if(b.id==='revoke-link'&&confirm('Revoke access for '+playerName($('#link-player').value)+'?'))await action({type:'link',slug:$('#link-player').value,revoke:true});
 if(b.id==='copy-shared-link'){const input=$('#shared-link');input.focus();input.select();try{await navigator.clipboard.writeText(input.value);$('#shared-copy-status').textContent='Copied. Share this same link with everyone.';}catch{$('#shared-copy-status').textContent='Copy the selected link to share with everyone.';}}
 if(b.id==='copy-link'){const input=$('#private-link');input.focus();input.select();try{await navigator.clipboard.writeText(input.value);$('#copy-status').textContent='Copied. Share privately with this player.';}catch{$('#copy-status').textContent='Press and hold the selected link, then choose Copy.';}}
 if(b.id==='logout'){await api('logout',{});location.reload();}
 if(b.id==='pick-date'){const date=$('#event-date');try{date.showPicker?date.showPicker():date.focus();}catch{date.focus();}}
 if(['cancel-event','delete-event','restore-event'].includes(b.id)&&$('#edit-event').value){const type=b.id.split('-')[0],item=me.allEvents.find(e=>e.id===$('#edit-event').value),text=type==='cancel'?`Cancel ${item.metadata.title}? It will leave the public schedule and stop accepting RSVPs. Answers and payment history are retained.`:type==='delete'?`Delete ${item.metadata.title} from the RSVP schedule? You can restore it from the removed list. Answers and Cashier payment history are retained.`:'Restore this event with its original answers? RSVPs will stay closed.';if(confirm(text))await action({type,eventId:item.id});}
});
document.addEventListener('click',ev=>{if(ev.target.id==='event-date'&&!ev.target.disabled){try{ev.target.showPicker?.();}catch{}}});
document.addEventListener('change',ev=>{const e=ev.target;if(e.id==='shared-player'){selectedSlug=e.value;try{localStorage.setItem('tlpt-rsvp-player',selectedSlug);}catch{}render();msg(selectedSlug?'Responding as '+playerName(selectedSlug)+'.':'Choose your name before responding.');}if(e.id==='preview-player'){previewSlug=e.value;render();}if(e.id==='response-player'||e.id==='response-event')updateResponseLock();if(e.id==='game-slot'){applyDayPreset();updateEventControls();}if(['_pending','bountyMode','time','open'].includes(e.name))updateEventControls();if(e.name==='date'&&!$('#edit-event').value&&!['mtt','heads-up'].includes($('#game-slot').value)&&e.value){const weekday=new Date(e.value+'T12:00:00Z').getUTCDay(),slot=weekday===5?'friday':weekday===6?'saturday':weekday===0?'sunday':null;if(slot&&slot!==$('#game-slot').value){$('#game-slot').value=slot;applyDayPreset();updateEventControls();}}if(['date','poster','title'].includes(e.name))previewPoster();if(e.id==='edit-event'){const item=me.allEvents.find(x=>x.id===e.value),f=$('#event-form');f.reset();if(item){for(const [k,v] of Object.entries({...item.metadata,capacity:item.capacity})){if(f.elements[k]&&k!=='date'&&k!=='poster')f.elements[k].value=v;}f.elements._pending.checked=item.metadata.date==='Date TBD';f.elements.date.value=f.elements._pending.checked?'':item.metadata.date;f.elements.open.checked=item.open;
 f.elements.buyInAmount.value=item.metadata.rsvpBuyInCents==null?'':String(item.metadata.rsvpBuyInCents/100);
 f.elements.rebuyAmount.value=item.metadata.rsvpRebuyCents==null?'':String(item.metadata.rsvpRebuyCents/100);
 const bounty=item.metadata.rsvpBountyCents;
 f.elements.bountyMode.value=bounty==null?'scheduled':bounty===0?'off':'on';
 if(bounty>0)f.elements.bountyAmount.value=String(bounty/100);
 f.elements.rebuyBounty.value=item.metadata.rsvpBountyOnRebuy?'on':'off';
 f.elements.poster.innerHTML=posterOptions(item.metadata.poster||'auto');}else applyDayPreset();updateEventControls();}});
document.addEventListener('submit',async e=>{if(e.target.id!=='event-form')return;e.preventDefault();const f=e.target,item=me.allEvents.find(x=>x.id===$('#edit-event').value),metadata={};for(const k of ['title','format','structure','time','endTime','location','address','poster'])metadata[k]=f.elements[k].value;metadata.slot=f.elements.slot.value;metadata.day=f.elements.day.value;metadata.date=f.elements._pending.checked?'Date TBD':f.elements.date.value;
 for(const [name,key] of [['buyInAmount','rsvpBuyInCents'],['rebuyAmount','rsvpRebuyCents']]){
  const field=f.elements[name];
  metadata[key]=field.value===''?null:Math.round(field.valueAsNumber*100);
 }
 const mode=f.elements.bountyMode.value;
 metadata.rsvpBountyCents=mode==='on'?Math.round(f.elements.bountyAmount.valueAsNumber*100):mode==='off'?0:null;
 metadata.rsvpBountyOnRebuy=mode==='on'&&f.elements.rebuyBounty.value==='on';
 await action({type:'event',eventId:item?.id||null,metadata,capacity:Number(f.elements.capacity.value),open:f.elements.open.checked});});
document.addEventListener('error',e=>{const img=e.target;if(!img.classList?.contains('poster-thumbnail'))return;if(!img.dataset.fallback){img.dataset.fallback='1';img.src=img.dataset.full;}else img.closest('.poster-button').hidden=true;},true);
$('#link-dialog').addEventListener('close',()=>{$('#private-link').value='';});$('#poster-dialog').addEventListener('close',()=>{$('#poster-full').removeAttribute('src');});
async function start(){const fragment=new URLSearchParams(location.hash.slice(1)),key=fragment.get('key');if(location.hash)history.replaceState(null,'',location.pathname+location.search);if(key){try{await api('exchange',{key});}catch(e){await refresh(true);msg(e.message,true);return;}}await refresh();}
setInterval(()=>{if(!busy&&!document.hidden&&!$('#closeout-dialog').open&&!$('#coffee-dialog').open&&!$('#link-dialog').open&&!$('#poster-dialog').open&&!document.activeElement?.closest('#admin')&&!document.activeElement?.closest('#view-controls')&&!document.activeElement?.closest('#player-picker'))refresh(true);},60000);
window.addEventListener('hashchange',()=>{if(location.hash)start();});start();

document.addEventListener('tlpt-closeout-updated',async event=>{$('#admin').innerHTML='';await refresh(true);if(event.detail?.message)msg(event.detail.message);});
