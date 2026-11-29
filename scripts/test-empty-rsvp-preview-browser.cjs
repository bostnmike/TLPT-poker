// Isolated public-feed fixtures only; never submit or change a production RSVP.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {rsvpFeedFixture}=require('./browser-rsvp-fixture.cjs');
const base=process.argv[2];
const roster=JSON.parse(fs.readFileSync(path.join(__dirname,'../.site-release/data/generated/site-data.json'))).players;
const players=[roster.find(p=>p.slug==='bostnmike'),...roster.filter(p=>p.slug!=='bostnmike')].slice(0,18);
(async()=>{
 const browser=await chromium.launch({...(process.env.CI?{}:{channel:'chrome'}),headless:true});
 try{for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce'});
  const event={...rsvpFeedFixture().events.find(e=>e.slot==='mtt'),id:'empty-preview-regression',
   slot:'mtt',date:'2099-02-27',rsvpOpen:true,tables:2,capacity:18,
   seatAssignments:[Array(9).fill(''),Array(9).fill('')],waitlist:[]};
  await page.route('**/api/public/events*',route=>route.fulfill({json:{schemaVersion:1,
   revision:'empty-grid-'+Object.values(event.rsvps||{}).filter(v=>v==='yes').length,events:[event],noGameDays:[]}}));
  for(const count of [0,1,4,18]){
   event.rsvps=Object.fromEntries(players.map((p,i)=>[p.slug,i<count?'yes':'tbd']));
   for(const name of ['index','schedule']){
    await page.goto(base+'/'+name+'.html',{waitUntil:'networkidle'});
    const list=page.locator(name==='index'?'#home-events-list':'#schedule-list');
    const rows=list.locator('.event-rsvp-avatar-row');await rows.first().waitFor();
    assert.equal(await rows.count(),2,'MTT retains two tables');
    assert.equal(await list.locator('.event-rsvp-seat-player').count(),count,'All confirmed avatars must appear');
    assert.equal(await list.locator('.event-empty-seat').count(),18-count,'Only remaining chairs are empty');
    for(let table=0;table<2;table++)assert.equal(await rows.nth(table).locator('.event-rsvp-seat-player').count(),table===0?Math.ceil(count/2):Math.floor(count/2));
    if(count)assert.equal(await rows.first().locator('.event-rsvp-seat-player').first().getAttribute('data-player-name'),'BostnMike');
    assert.ok(!(await list.innerText()).includes('Confirmed, not placed in this preview:'),'Default grid cannot hide confirmed players below the preview');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No overflow');
    console.log(`PASS ${name} ${width}px: default MTT grid displays ${count} confirmed players and ${18-count} empty chairs`);
   }
  }
  await page.close();
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
