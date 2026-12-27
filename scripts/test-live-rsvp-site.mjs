import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('app.js','utf8');
const scheduleMarkup=readFileSync('schedule.html','utf8');
const hero=scheduleMarkup.match(/<section[^>]*schedule-hero[^]*?<\/section>/)?.[0];
assert.ok(hero?.includes('id="live-rsvp-status"'), 'Live RSVP notice belongs inside the Schedule header');
assert.equal((scheduleMarkup.match(/id="live-rsvp-status"/g)||[]).length,1, 'Only one live notice');
assert.match(hero, /<p id="live-rsvp-status"[^>]*>Games open for RSVPs · schedule and lineups sync every minute\. RSVP is not payment or recorded attendance\.<\/p>\s*<\/section>/, 'RSVP notice is the final header line');
const statusFunction=source.match(/^function renderLiveRsvpStatus\([^]*?^}/m)?.[0];
assert.ok(statusFunction, 'Schedule status renderer exists');
const notice={textContent:''};
let scheduleVisible=false;
const statusContext={document:{getElementById:id=>id==='schedule-list' ? (scheduleVisible ? {} : null) : id==='live-rsvp-status' ? notice : {}, createElement:()=>{throw Error('Must not inject a notice on other pages');}}};
vm.createContext(statusContext);
vm.runInContext(statusFunction,statusContext);
statusContext.renderLiveRsvpStatus(false);
statusContext.renderLiveRsvpStatus(true);
assert.equal(notice.textContent,'','Other pages never receive the Schedule notice, including during feed outages');
scheduleVisible=true;
statusContext.renderLiveRsvpStatus(false);
assert.match(notice.textContent,/Games open for RSVPs/);
statusContext.renderLiveRsvpStatus(true);
assert.match(notice.textContent,/Live schedule unavailable/);
statusContext.renderLiveRsvpStatus(false);
assert.match(notice.textContent,/Games open for RSVPs/,'Schedule notice recovers when the feed returns');
const functions=['fmtMoney','buildEventPricingMarkup','loadLiveRsvpEvents','getRsvpCounts','getRsvpPlayersByStatus','buildEventRsvpButtonMarkup','buildRsvpSummaryMarkup','getEventDateKey','getCurrentEvents','getHomeEvents'];
let liveFunctions=functions.map(name=>source.match(new RegExp('^(?:async )?function '+name+'\\([^]*?^}', 'm'))?.[0]).join('\n');
assert.equal(functions.filter(n=>liveFunctions.includes('function '+n)).length,functions.length);
const feed={schemaVersion:1,events:[{id:'friday-2026-10-30',slot:'friday',date:'2026-10-30',rsvp_url:'https://tlpt-rsvp.tlpt-bostnmike.workers.dev/',rsvps:{bostnmike:'yes',red:'maybe',ahmed:'maybe'},waitlist:[{slug:'red',position:1}]}]};
const ctx={fetch:async()=>({ok:true,json:async()=>feed}),AbortSignal,encodeURIComponent,LIVE_RSVP_FEED:'https://feed.test',EVENT_SLOT_ORDER:['friday','saturday','sunday','mtt'],getEventSlot:e=>e.slot,escapeHtmlAttr:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),getEventButtonLabel:()=> 'RSVP for Friday',getEventDayLabel:()=> 'Friday',getPlayerBySlug:(s,d)=>d.players.find(p=>p.slug===s),getDisplayNameForRsvpSlug:s=>s,compareEventRosterPlayers:(a,b)=>a.slug.localeCompare(b.slug),displayPlayerNamePlain:p=>p.name};
vm.createContext(ctx);vm.runInContext(liveFunctions+'\nthis.api={'+functions.join(',')+'};',ctx);const a=ctx.api;
let live=await a.loadLiveRsvpEvents([]);assert.equal(live.unavailable,false);assert.equal(live.events[0].id,feed.events[0].id);
const counts=a.getRsvpCounts(feed.events[0]);assert.equal(counts.yes,1);assert.equal(counts.maybe,1);assert.deepEqual([...a.getRsvpPlayersByStatus(feed.events[0],{players:[{slug:'red',name:'Red'},{slug:'ahmed',name:'Ahmed'}]},'maybe')],['Ahmed']);
assert.match(a.buildEventRsvpButtonMarkup(feed.events[0]),/\?event=friday-2026-10-30/);
const fallback=[{title:'Saved schedule',apple_invite_url:'https://old.test',rsvps:{red:'yes'}}];ctx.fetch=async()=>{throw Error('quota');};live=await a.loadLiveRsvpEvents(fallback);assert.equal(live.unavailable,true);assert.deepEqual(Object.keys(live.events[0].rsvps),[]);assert.equal(live.events[0].apple_invite_url,'');assert.match(a.buildRsvpSummaryMarkup(live.events[0]),/unavailable/);assert.equal(fallback[0].rsvps.red,'yes');
ctx.fetch=async()=>({ok:true,json:async()=>feed});assert.equal((await a.loadLiveRsvpEvents(fallback)).unavailable,false);
console.log('PASS: live site feed recovery, stable event links, confirmed seats, distinct waitlist/Maybe and no obsolete static confirmations.');

const preview = { slot:'friday',date:'Friday, October 30, 2026',seatAssignments:[['bostnmike','']] };
const seated = await a.loadLiveRsvpEvents([preview]);
assert.deepEqual(JSON.parse(JSON.stringify(seated.events[0].seatAssignments)),preview.seatAssignments);
assert.equal(seated.events[0].rsvps.bostnmike,'yes');
const cleared = await a.loadLiveRsvpEvents([{...preview,seatAssignments:[]}]);
assert.deepEqual([...cleared.events[0].seatAssignments],[]);
console.log('PASS: site-owned manual preview edits merge by exact event type/date without changing live RSVP ownership.');

const off={id:'off',title:'Hidden Friday',slot:'friday',date:'2099-01-02',rsvpOpen:false,rsvps:{red:'yes'}},on={id:'on',title:'Visible Friday',slot:'friday',date:'2099-01-09',rsvpOpen:true},mtt={id:'mtt',title:'Hidden MTT',slot:'mtt',date:'Date TBD',rsvpOpen:false};
const schedule={events:[off,on,mtt]};
assert.deepEqual([...a.getCurrentEvents(schedule)].map(e=>e.id),['on']);assert.deepEqual([...a.getHomeEvents(schedule)].map(e=>e.id),['on']);
off.rsvpOpen=true;assert.deepEqual([...a.getHomeEvents(schedule)].map(e=>e.id),['off']);assert.equal(off.rsvps.red,'yes');
off.rsvpOpen=false;on.rsvpOpen=false;assert.equal(a.getCurrentEvents(schedule).length,0);assert.equal(a.getHomeEvents(schedule).length,0);
ctx.fetch=async()=>{throw Error('offline');};const unavailable=await a.loadLiveRsvpEvents([{...on,rsvpOpen:true}]);assert.equal(a.getCurrentEvents(unavailable).length,0,'Unverified fallback games must not reappear while the public switch cannot be checked');
console.log('PASS: Open RSVPs switches home/schedule visibility off and on, retains responses, hides undated closed MTT, and does not resurrect unverified fallback games.');

feed.noGameDays=[{date:'2026-10-30',day:'Friday',label:'NO GAME THIS FRIDAY'}];
ctx.fetch=async()=>({ok:true,json:async()=>feed});
assert.deepEqual(JSON.parse(JSON.stringify((await a.loadLiveRsvpEvents([])).noGameDays)),feed.noGameDays);
const noGameTarget={innerHTML:''};
const noGameContext={document:{getElementById:()=>noGameTarget},escapeHtmlAttr:ctx.escapeHtmlAttr};
vm.createContext(noGameContext);
vm.runInContext(source.match(/^function renderNoGameNotices\([^]*?^}/m)[0],noGameContext);
noGameContext.renderNoGameNotices({noGameDays:feed.noGameDays});
assert.match(noGameTarget.innerHTML,/NO GAME THIS FRIDAY/);
assert.match(noGameTarget.innerHTML,/October 30, 2026/);
noGameContext.renderNoGameNotices({noGameDays:feed.noGameDays,rsvpUnavailable:true});
assert.equal(noGameTarget.innerHTML,'','Outage must remove unverified no-game notices');
noGameContext.renderNoGameNotices({noGameDays:[{date:'2026-11-01',day:'Sunday',label:'NO GAME THIS SUNDAY'}]});
assert.equal(noGameTarget.innerHTML,'','Optional Sunday never receives routine no-game notices');
noGameContext.renderNoGameNotices({noGameDays:[]});assert.equal(noGameTarget.innerHTML,'');
assert.match(source,/JSON\.stringify\(live.noGameDays\) === JSON\.stringify\(data.noGameDays\)/,'Midnight notice changes must bypass unchanged revision optimization');
console.log('PASS: dated no-game notices, empty-state cleanup, outage suppression and revision-independent rollover.');

const pricing = a.buildEventPricingMarkup;
assert.match(pricing({rsvpBuyInCents:3000,rsvpBountyCents:1000}), /\$30 buy-in \+ \$10 bounty/);
assert.match(pricing({rsvpBuyInCents:3025,rsvpBountyCents:0}), /\$30\.25 buy-in · no bounty/);
assert.match(pricing({rsvpBuyInCents:3000,rsvpBountyCents:null}), />\$30 buy-in</);
assert.match(pricing({rsvpBuyInCents:null,rsvpBountyCents:1000}), />\$10 bounty</);
assert.match(pricing({rsvpBountyCents:0}), />no bounty</);
assert.equal(pricing({rsvpBuyInCents:null,rsvpBountyCents:null}), '');
assert.equal(pricing({}), '');
assert.equal(pricing({rsvpBuyInCents:'3000',rsvpBountyCents:-100}), '');
console.log('PASS: event pricing displays only explicit valid RSVP amounts and distinguishes no bounty from an unset bounty.');

// A Heads-Up field can coexist with a regular game on the same weekday.
const huContext = vm.createContext({escapeHtmlAttr: ctx.escapeHtmlAttr, Intl, Date});
for (const file of ["08-rsvp-and-seat-maps", "09-home-event-rotation"]) {
  vm.runInContext(readFileSync(new URL("../site-src/app/" + file + ".js", import.meta.url), "utf8"), huContext);
}
const hu = {id:"fixture-hu",slot:"heads-up",title:"TLPT Heads-Up Championship",day:"Heads-Up",
  date:"Friday, January 1, 2099",capacity:16,rsvpOpen:true,rsvp_url:"https://example.test/",
  rsvpBountyCents:0,rsvps:Object.fromEntries(Array.from({length:16},(_,i)=>["test"+i,"yes"])),waitlist:[{slug:"private-test"}]};
const normal = {...hu,id:"fixture-standard",slot:"friday",day:"Friday"};
assert.equal(huContext.getHomeEvents({events:[hu,normal]}).length,2);
assert.equal(huContext.getCurrentEvents({events:[{...hu,rsvpOpen:false}]}).length,0);
const huMarkup = huContext.eventRsvpAvatarMarkup(hu,{}) + huContext.eventRsvpForecastMarkup(hu,{}) +
  huContext.buildEventFormatMarkup(hu) + huContext.buildEventAdminStatusMarkup(hu);
assert.match(huMarkup,/16 of 16 entrants confirmed.*1 on the waitlist/);
assert.match(huMarkup,/href="heads-up.html"/);
assert.doesNotMatch(huMarkup,/private-test|table-|seat-|Tournament Director|merge|bounty|price|test0/i);
assert.match(huContext.buildEventRsvpButtonMarkup(hu),/event=fixture-hu/);
assert.equal(huContext.getEventThemeClass(hu),"schedule-event-card-heads-up");
