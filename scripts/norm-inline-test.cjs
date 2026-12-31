const {chromium}=require('playwright');
const {mockRsvpFeed} = require('./browser-rsvp-fixture.cjs');
const assert=require('node:assert/strict');
const dashboard = [
  {category:'performance', key:'roi', file:'dashboard-roi', duration:16.20},
  {category:'performance', key:'cashRate', file:'dashboard-cash-rate', duration:16.04},
  {category:'performance', key:'hitRate', file:'dashboard-knockouts-per-entry', duration:17.16},
  {category:'performance', key:'bubbleRate', file:'dashboard-bubble-rate', duration:16.27},
  {category:'bounties', key:'bountiesWon', file:'dashboard-bounties-won', duration:18.36},
  {category:'bounties', key:'bountyNet', file:'dashboard-bounty-profit-loss', duration:17.95},
  {category:'player-dna', key:'trueSkillScore', file:'dashboard-power', duration:20.19},
  {category:'player-dna', key:'luckIndex', file:'dashboard-luck', duration:19.49},
  {category:'player-dna', key:'clutchIndex', file:'dashboard-clutch', duration:14.37},
  {category:'player-dna', key:'aggressionIndex', file:'dashboard-aggression', duration:15.96},
  {category:'player-dna', key:'survivorIndex', file:'dashboard-survivor', duration:16.59},
  {category:'player-dna', key:'tiltIndex', file:'dashboard-composure', duration:17.71},
  {category:'coffee', key:'coffeeConsumed', file:'dashboard-coffee-analytics', duration:16.51}
];
function guideAudioPath(file, isDashboard) {
 const path='media/norm-narrates/norm-'+file+'.mp3';
 if (!isDashboard) return path;
 const bytes=require('node:fs').readFileSync(require('node:path').join(__dirname,'..',path));
 return path+'?v='+require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0,16);
}
const guides={standings:['standings',50.83],'form-lab':['form-lab',53.24],'player-movement':['heater-meter',52.85],streaks:['streaks',51.80],knockouts:['knockouts',50.44],bounties:['bounty-hunters',60.53],players:['meet-the-crew',52.35],player:['player-profile',58.51]};
const characters={performance:'classic','player-dna':'detective',coffee:'classic',standings:'classic','form-lab':'detective','player-movement':'weather',streaks:'clock',knockouts:'hockey',bounties:'explorer',players:'explorer',player:'host'};

async function assertSwitch(page,card,opener,on,width){
 const toggle=page.getByRole('switch',{name:'Norm Narrates',exact:true});
 const toolbar=page.locator('.norm-narration-toolbar');
 assert.equal(await toggle.evaluate(el=>el instanceof HTMLButtonElement),true,'The narration switch uses native keyboard controls');
 assert.equal(await toggle.getAttribute('aria-checked'),String(on));
 const panelId=await card.getAttribute('id');
 assert.ok(panelId,'The narration panel has an ID');
 assert.equal(await toggle.getAttribute('aria-controls'),panelId);
 assert.equal(await card.evaluate(el=>el.hidden),!on);
 assert.equal(await card.isVisible(),on);
 const chip=toggle.locator('img.norm-switch-chip');
 assert.equal(await toggle.locator('img').count(),1,'The switch uses one poker chip');
 assert.equal(await chip.getAttribute('alt'),'','The chip is decorative');
 const chipPath=on?'images/site/chip-T-25.png':'images/site/chip-T-25000.png';
 assert.equal(await chip.getAttribute('src'),chipPath);
 assert.equal(await chip.isVisible(),true);
 // Chromium briefly keeps the old currentSrc when the chip changes. Verify
 // the selected image loaded instead of decoding a request mid-transition.
 await page.waitForFunction(path=>{
  const image=document.querySelector('.norm-switch-chip');
  return image.complete&&image.naturalWidth>0&&image.currentSrc===new URL(path,document.baseURI).href;
 },chipPath);
 const state=toggle.locator('.norm-switch-state');
 assert.equal(await state.isVisible(),true);
 assert.equal((await state.textContent()).trim(),on?'On':'Off');
 assert.equal(await opener.isVisible(),true,'The written guide stays visible in either state');
 assert.match(await opener.getAttribute('aria-label'),/^Read-me guide: .+/);
 assert.equal(await toolbar.locator('button[role="switch"]').count(),1);
 assert.equal(await toolbar.locator('[data-dashboard-help-open], [data-stats-help-open]').count(),1);
 // Measure both controls in the same frame to avoid scroll or font races.
 await page.evaluate(()=>document.fonts.ready);
 const {switchBox,guideBox,overflows}=await toolbar.evaluate(el=>({
  switchBox:el.querySelector('button[role="switch"]').getBoundingClientRect().toJSON(),
  guideBox:el.querySelector('[data-dashboard-help-open], [data-stats-help-open]').getBoundingClientRect().toJSON(),
  overflows:el.scrollWidth>el.clientWidth+1
 }));
 assert.equal(overflows,false,'The narration toolbar fits the current viewport');
 assert.ok(switchBox.x>=0&&guideBox.right<=width+1);
 assert.ok(switchBox.height>=44&&guideBox.height>=44,'Both actions have usable touch targets');
 assert.ok(guideBox.left>=switchBox.right-1,'The written guide sits to the right of the switch');
 assert.ok(Math.abs(guideBox.top+guideBox.height/2-switchBox.top-switchBox.height/2)<2,'The switch and guide share a row');
 return toggle;
}

async function checkWrittenGuide(page,opener,dialog,width,height,index,onOpen=async()=>{}){
 await opener.click();
 await dialog.waitFor({state:'visible'});
 await onOpen();
 assert.equal(await dialog.locator('audio').count(),0);
 assert.ok(await dialog.locator('h3').count()>=3);
 assert.equal(await dialog.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
 const bounds=await dialog.boundingBox();
 assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=height+1);
 assert.equal(await dialog.locator('button').first().evaluate(e=>e===document.activeElement),true);
 await page.keyboard.press('Shift+Tab');
 await page.keyboard.press('Tab');
 assert.equal(await dialog.evaluate(e=>document.activeElement===document.body||e.contains(document.activeElement)),true);
 // The browser can restore focus before the application's close handler runs.
 // Wait for that event before sending keys to the narration switch again.
 await dialog.evaluate(el=>{
  delete el.dataset.normTestClosed;
  el.addEventListener('close',()=>{el.dataset.normTestClosed='true';},{once:true});
 });
 if(index%3===1)await dialog.locator('button').first().click();
 else if(index%3===2)await page.mouse.click(2,2);
 else await page.keyboard.press('Escape');
 assert.equal(await dialog.isVisible(),false);
 const id=await dialog.getAttribute('id');
 await page.waitForFunction(id=>document.getElementById(id).dataset.normTestClosed==='true',id);
 assert.equal(await opener.evaluate(el=>el===document.activeElement),true);
}

module.exports=async function run(kind,base){
 const browser=await chromium.launch({...(process.env.CI?{}:{channel:'chrome'}),headless:true});
 const isDashboard=kind==='dashboard',pages=isDashboard?['dashboard']:Object.keys(guides).filter(k=>k!=='bounties');
 const openSelector=isDashboard?'[data-dashboard-help-open]':'[data-stats-help-open]';
 const dialogSelector=isDashboard?'#dashboard-help':'#stats-help';
 try{
  for(const [width,height] of [[1440,1000],[820,1180],[390,844],[320,568],[844,390]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
   await mockRsvpFeed(page);
   for(const name of pages){
    const requests=[],errors=[];const onRequest=r=>{if(r.url().includes('/media/norm-narrates/'))requests.push(r.url());};const onError=e=>errors.push(e.message);
    page.on('request',onRequest);page.on('pageerror',onError);
    await page.goto(base+'/'+name+'.html'+(name==='player'?'?name=Wild%20Bill':''));
    if(isDashboard){
     await page.locator('[data-metric-choice="roi"]').waitFor();
     // The shared shell creates the select before async data/bootstrap finishes.
     // Wait for real dashboard output before testing tabs and their narration.
     await page.locator('#dashboard-grid .dashboard-card').first().waitFor();
    }
    if(name==='knockouts')await page.locator('#knockouts-summary-grid > *').first().waitFor();
    const card=page.locator('.norm-page-guide'),audio=card.locator('audio'),opener=page.locator(openSelector),dialog=page.locator(dialogSelector);
    await card.waitFor({state:'attached'});
    const toggle=await assertSwitch(page,card,opener,false,width);
    assert.equal(await audio.getAttribute('src'),null,'Page load does not attach a recording');
    assert.equal(requests.length,0,'Page load never fetches narration');
    await checkWrittenGuide(page,opener,dialog,width,height,0);
    assert.equal(await toggle.getAttribute('aria-checked'),'false','Using the written guide leaves narration off');
    assert.equal(await audio.getAttribute('src'),null);
    const views=isDashboard?dashboard.map(x=>x.category):name==='knockouts'?['knockouts','bounties','knockouts']:[name];
    const selectView=async view=>{
     if(isDashboard)await page.locator('[data-dashboard-category="'+view+'"]').click();
     if(name==='knockouts')await page.locator('[data-knockouts-view="'+view+'"]').click();
    };
    await toggle.press('Space');
    for(const [index,view] of views.entries()){
     const metric = isDashboard && dashboard[index];
     if (!isDashboard || view !== views[index - 1]) await selectView(view);
     if (metric && view !== 'coffee') {
      await page.locator('[data-metric-choice="' + metric.key + '"]').click();
     }
     if (metric) assert.equal(await page.locator('#dashboard-metric-select').inputValue(), metric.key);
     const [file,duration]=isDashboard?[metric.file,metric.duration]:guides[view];
     const src=guideAudioPath(file,isDashboard);
     await page.waitForFunction(src=>document.querySelector('.norm-page-guide audio').getAttribute('src')===src,src);
     if (metric) {
      const label = await page.locator('#dashboard-metric-select option:checked').textContent();
      assert.equal(await audio.getAttribute('aria-label'), 'Listen to Norm explain ' + label);
     }
     await assertSwitch(page,card,opener,true,width);
     assert.equal(await audio.evaluate(e=>e.paused),true,'Changing view stops the previous audio');
     assert.equal(await audio.evaluate(e=>e.currentTime),0,'New recordings start at the beginning');
     assert.equal(await audio.getAttribute('preload'),'none');assert.equal(await audio.getAttribute('autoplay'),null);
     assert.equal(await page.locator('dialog audio').count(),0,'Audio belongs on the actual page');
     const portrait=card.locator('.norm-headshot'),portraitImage=portrait.locator('img');
     await portraitImage.evaluate(e=>e.decode());
     assert.equal(await portrait.getAttribute('data-norm-character'),(isDashboard && view==='bounties' ? 'hotline' : characters[view]),'Stable character matches the current guide');
     const hockey=(isDashboard && view==='bounties' ? 'hotline' : characters[view])==='hockey';
     assert.equal(await portraitImage.getAttribute('src'),hockey?'images/site/norm-hockey-headshot.webp':'images/site/norm-many-faces.jpg');
     assert.deepEqual(await portraitImage.evaluate(e=>[e.naturalWidth,e.naturalHeight]),hockey?[512,512]:[1983,793]);
     assert.ok((await portraitImage.boundingBox()).width > (await portrait.boundingBox()).width, 'Rendered image covers the frame after repeated view changes');
     if(hockey) assert.equal(await portraitImage.evaluate(e=>e.style.width),'128%', 'Hockey crop uses source pixels, not its changing rendered width');
     assert.equal(await portrait.evaluate(e=>getComputedStyle(e).overflow),'hidden','Character stays inside the circular frame');
     assert.equal(await portraitImage.getAttribute('alt'),'','Narration heading already names Norm');
     await page.waitForFunction(size=>Math.round(document.querySelector('.norm-page-guide .norm-headshot').getBoundingClientRect().width)===size,width<=600?80:96);
     assert.equal(Math.round((await portrait.boundingBox()).width),width<=600?80:96);
     const bounds=await card.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);assert.equal(await card.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
     assert.equal(await card.locator('.norm-page-footer').count(),0,'No separate footer row');
     assert.ok(bounds.height<(width<=600?200:170),'Narration stays compact');
     const before=requests.length;await page.waitForTimeout(100);assert.equal(requests.length,before,'View switch does not prefetch');
     await audio.evaluate(async e=>{e.muted=true;await e.play();});await page.waitForFunction(()=>document.querySelector('.norm-page-guide audio').currentTime>.15);
     assert.ok(Math.abs(await audio.evaluate(e=>e.duration)-duration)<1,'Correct recording duration');
     if(index===0){
      const playingAt=await audio.evaluate(e=>e.currentTime);
      await toggle.click();
      await assertSwitch(page,card,opener,false,width);
      const pausedAt=await audio.evaluate(e=>e.currentTime);
      assert.equal(await audio.evaluate(e=>e.paused),true,'Turning the switch off pauses playback');
      assert.ok(pausedAt>=playingAt,'Closing keeps the playback position');
      await toggle.press('Space');
      await assertSwitch(page,card,opener,true,width);
      assert.equal(await audio.evaluate(e=>e.paused),true,'Reopening never resumes playback automatically');
      assert.ok(Math.abs(await audio.evaluate(e=>e.currentTime)-pausedAt)<0.05,'Reopening preserves the paused position');
      await audio.evaluate(e=>e.play());
     }
     const position=await audio.evaluate(e=>e.currentTime);
     await checkWrittenGuide(page,opener,dialog,width,height,index,async()=>{
      assert.equal(await audio.evaluate(e=>e.paused),true,'Opening the written guide pauses narration');
      if(isDashboard){
       const guide=await dialog.innerText();
       assert.match(guide,/Three distinct career events. Rebuys don’t count/);
       assert.doesNotMatch(guide,/two (distinct|separate) career (events|tournaments)/i);
       if(view==='performance'||view==='bounties')assert.match(guide,/one matching/i);
      }
     });
     assert.equal(await audio.evaluate(e=>e.paused),true,'Closing the written guide never auto-resumes');
     assert.ok(await audio.evaluate(e=>e.currentTime)>=position);
     assert.equal(await audio.getAttribute('src'),src);
     await card.scrollIntoViewIfNeeded();if(width===390||width===1440){await page.screenshot({path:'/tmp/norm-inline-'+view+'-'+width+'.png'});await card.screenshot({path:'/tmp/norm-character-'+view+'-'+width+'.png'});}
     // Leave audio playing before the next view so its stop/reset behavior is exercised.
     await audio.evaluate(async e=>{e.muted=true;await e.play();});
     console.log(`PASS ${metric ? metric.key : view} ${width}: narration switch, written guide, portrait, playback and layout`);
    }
    if(views.length>1){
     const nextView=views.find(view=>view!==views.at(-1));
     const nextFile=isDashboard?dashboard.findLast(item=>item.category===nextView).file:guides[nextView][0];
     const nextSrc=guideAudioPath(nextFile,isDashboard);
     await toggle.click();
     await selectView(nextView);
     await assertSwitch(page,card,opener,false,width);
     assert.notEqual(await audio.getAttribute('src'),nextSrc,'While off, changing views does not attach the next recording');
     assert.equal(await audio.evaluate(e=>e.paused),true);
     await toggle.click();
     assert.equal(await audio.getAttribute('src'),nextSrc);
     assert.equal(await card.locator('.norm-headshot').getAttribute('data-norm-character'),characters[nextView]);
     assert.equal(await audio.evaluate(e=>e.paused),true);
     assert.equal(await audio.evaluate(e=>e.currentTime),0,'The reopened panel starts the new recording at zero');
    }
    assert.deepEqual(errors,[]);page.off('request',onRequest);page.off('pageerror',onError);
   }
   await page.close();
  }
  const page=await browser.newPage();
  await mockRsvpFeed(page);
  await page.route('**/media/norm-narrates/**',r=>r.abort());
  await page.goto(base+'/'+(isDashboard?'dashboard':'standings')+'.html');
  await page.getByRole('switch',{name:'Norm Narrates',exact:true}).click();
  await page.locator('.norm-page-guide audio').waitFor();
  await page.locator('.norm-page-guide audio').evaluate(async e=>{e.muted=true;try{await e.play();}catch{}});
  await page.locator('.norm-narration-status').waitFor();assert.match(await page.locator('.norm-narration-status').textContent(),/written guide/);
  await page.locator(openSelector).click();await page.locator(dialogSelector).waitFor({state:'visible'});assert.ok(await page.locator(dialogSelector+' h3').count()>=3);await page.close();
  console.log('PASS failed audio: separate written guide stays usable');
 }finally{await browser.close();}
};
