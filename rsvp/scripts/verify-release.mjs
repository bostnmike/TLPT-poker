import assert from 'node:assert/strict';
const base='https://tlpt-rsvp.tlpt-bostnmike.workers.dev';
const version=await (await fetch(base+'/api/version',{cache:'no-store'})).json();
assert.equal(version.app,'tlpt-rsvp');if(process.env.EXPECTED_REVISION)assert.equal(version.revision,process.env.EXPECTED_REVISION);
const response=await fetch(base+'/api/public/events',{cache:'no-store'}),feed=await response.json();assert.equal(response.status,200);assert.equal(feed.schemaVersion,1);assert.ok(Array.isArray(feed.events));
for(const word of ['linkHash','adminHash','generation','session','audit','venmo','email','phone','coffeeOrders','extraShot'])assert.ok(!JSON.stringify(feed).toLowerCase().includes(word.toLowerCase()),'Public feed contains forbidden field: '+word);
for(const e of feed.events){assert.ok(e.id&&e.date);assert.ok(Object.values(e.rsvps).filter(a=>a==='yes').length<=e.capacity);assert.ok(e.waitlist.every(w=>e.rsvps[w.slug]!=='yes'));}
for(const path of ['me','backup','broadcasts','player-adoption','coffee-orders','closeout?eventId=__release_check__']){const r=await fetch(base+'/api/'+path,{headers:{'X-Admin':'true','X-Player':'bostnmike'}});assert.equal(r.status,401);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(Object.keys(await r.json()),['error']);}
const denied=await fetch(base+'/api/action',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({type:'respond',eventId:feed.events[0]?.id,answer:'yes',slug:'bostnmike'})});assert.equal(denied.status,401);
const forged=await fetch(base+'/api/exchange',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({key:'f'.repeat(64)})});assert.equal(forged.status,401);
const invalidShared=await fetch(base+'/api/respond',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({slug:'__release_check_unknown_player__',eventId:'unavailable',answer:'yes'})});assert.equal(invalidShared.status,400);
const crossOrigin=await fetch(base+'/api/respond',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.test'},body:JSON.stringify({slug:'__release_check_unknown_player__',answer:'yes'})});assert.equal(crossOrigin.status,403);
const manifestResponse=await fetch(base+'/manifest.webmanifest',{cache:'no-store'});assert.equal(manifestResponse.status,200);const manifest=await manifestResponse.json();assert.equal(manifest.name,'TLPT RSVP');assert.equal(manifest.start_url,'/');assert.equal(manifest.display,'standalone');
for(const icon of manifest.icons){const r=await fetch(base+icon.src);assert.equal(r.status,200);assert.match(r.headers.get('Content-Type'),/^image\/png/);const bytes=new DataView(await r.arrayBuffer());assert.equal(bytes.getUint32(16),parseInt(icon.sizes));assert.equal(bytes.getUint32(20),parseInt(icon.sizes));}
const commishManifest=await(await fetch(base+'/commish.webmanifest',{cache:'no-store'})).json();assert.equal(commishManifest.name,'TLPT RSVP');assert.equal(commishManifest.id,'/?commish=1');assert.equal(commishManifest.start_url,'/?commish=1');assert.deepEqual(commishManifest.icons,manifest.icons);assert.ok(!JSON.stringify(commishManifest).includes('#key='));
for(const [path,manifestPath] of [['/','manifest.webmanifest'],['/?commish=1','commish.webmanifest']]){const r=await fetch(base+path,{cache:'no-store'});assert.equal(r.status,200);assert.ok((await r.text()).includes('href="/'+manifestPath+'?'));}
const notifications=await(await fetch(base+'/api/notifications/config',{cache:'no-store'})).json();assert.equal(notifications.available,true);assert.match(notifications.publicKey,/^[A-Za-z0-9_-]{87}$/);assert.deepEqual(Object.keys(notifications).sort(),['available','publicKey']);
const invalidNotification=await fetch(base+'/api/notifications',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({action:'status',token:'invalid'})});assert.equal(invalidNotification.status,400);
const invalidCommishNotification=await fetch(base+'/api/commish-notifications',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({action:'enable',token:'f'.repeat(64),subscription:{}})});assert.equal(invalidCommishNotification.status,401);
for(const file of ['/heads-up.mjs','/install.mjs','/commish.mjs','/notifications.mjs','/broadcasts.mjs','/player-adoption.mjs','/coffee.mjs','/coffee-menu.mjs','/closeout.mjs','/icm.mjs','/icm-math.mjs','/icm-sound.mjs','/sw.js']){const r=await fetch(base+file,{cache:'no-store'});assert.equal(r.status,200);assert.match(r.headers.get('Content-Type'),/javascript/);}
const ui=await (await fetch(base+'/app.js',{cache:'no-store'})).text();
assert.ok(ui.includes('value="heads-up">Heads-Up</option>'));
const preset=await (await fetch(base+'/heads-up.mjs?v=20261227-2',{cache:'no-store'})).text();
assert.ok(preset.includes('16-player double elimination · Best of three'));
assert.ok(preset.includes('25K per game · 150/300 opening blinds · 15-minute levels · no antes · no rebuys'));
const polls=await fetch(base+'/api/public/polls',{cache:'no-store'});assert.equal(polls.status,200);assert.ok(Array.isArray((await polls.json()).polls));
assert.equal((await fetch(base+'/')).status,200);

for(const [path,type] of [['/icm.html','text/html'],['/icm.css','text/css']]){const r=await fetch(base+path,{cache:'no-store'});assert.equal(r.status,200);assert.ok(r.headers.get('Content-Type').startsWith(type));}

const icmAudio=await fetch(base+'/assets/pay-that-man-his-money.m4a');assert.equal(icmAudio.status,200);assert.ok((await icmAudio.arrayBuffer()).byteLength>1000);

console.log('PASS: RSVP release revision, feed privacy, capacity, private endpoint protection, shared-input/origin validation, ICM wizard/audio assets and invalid link denial.');
