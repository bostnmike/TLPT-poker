import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=f=>fs.readFileSync(root+f,'utf8');
const html=read('ecosystem.html'), js=read('ecosystem.js');
const blocks=[...html.matchAll(/<script id="ecosystem-data" type="application\/json">([\s\S]*?)<\/script>/g)];
assert.equal(blocks.length,1);
const data=JSON.parse(blocks[0][1]);
assert.equal(data.nodes.length,9);assert.equal(data.edges.length,13);assert.equal(data.journeys.length,15);
assert.equal(data.journeys.reduce((n,j)=>n+j.steps.length,0),76);
const nodes=new Set(data.nodes.map(n=>n.id)), edges=new Map(data.edges.map(e=>[e.id,e]));
assert.equal(nodes.size,9);assert.equal(edges.size,13);
for(const edge of edges.values()){assert.ok(nodes.has(edge.from));assert.ok(nodes.has(edge.to));}
for(const journey of data.journeys){
 assert.ok(journey.steps.length);for(const step of journey.steps)assert.ok(step.nodeId?nodes.has(step.nodeId):edges.has(step.edgeId));
 for(const id of journey.nodeIds)assert.ok(nodes.has(id));for(const id of journey.edgeIds)assert.ok(edges.has(id));
}
assert.ok(edges.has('registration-avatars'));assert.ok(edges.has('registration-directory'));assert.ok(edges.has('avatars-directory'));
const flow=id=>data.journeys.find(j=>j.id===id);
const text=value=>JSON.stringify(value);
const modes=['input','approval','request','automatic','reference','review'];
assert.equal(new Set(data.journeys.map(j=>j.id)).size,15);
for(const station of data.nodes){
 assert.ok(station.related.length&&station.related.every(flow));
 if(station.link)assert.ok(['https://register.tlpt.org/','players.html','schedule.html','standings.html','news.html','index.html'].includes(station.link[1]));
}
for(const j of data.journeys){
 assert.ok(j.steps.every(s=>modes.includes(s.mode)&&s.detail&&s.title));
 assert.deepEqual(j.edgeIds,[...new Set(j.steps.map(s=>s.edgeId).filter(Boolean))]);
 assert.deepEqual(new Set(j.nodeIds),new Set(j.steps.flatMap(s=>s.nodeId?[s.nodeId]:[edges.get(s.edgeId).from,edges.get(s.edgeId).to])));
}
for(const e of edges.values())assert.ok(['review','reference','automatic'].includes(e.mode));
assert.equal(edges.get('results-content').mode,'reference');
const join=flow('join');
assert.equal(join.steps.length,9);
assert.match(text(join),/On request.*duplicate.*draft.*Mike approves the exact public name.*final portrait.*verifies the live profile.*separate RSVP and Tournament Director.*confirmed seat.*payment and check-in.*actual participation.*first appearance/);
const results=flow('results');
assert.equal(results.title,'Run the Results');
assert.equal(results.steps.length,8);
assert.match(text(results.steps[0]),/Mike requests Run the Results.*Windows.*actual coffee tally/);
assert.match(text(results.steps[1]),/named, saved, completed.*final payouts.*blank or running.*older save is never chosen silently/);
assert.match(text(results.steps[2]),/original Event Summary.*complete play history.*Private working copies stay on the PC/);
assert.match(text(results.steps[3]),/original files, settlement and coffee record.*complete package ready/);
assert.match(text(results.steps[4]),/staged transfer.*admitted submission.*Staging alone starts no import/);
assert.match(text(results.steps[5]),/Mac watcher.*completeness, file integrity, event revision, identities, financial agreement and duplicates.*processing receipt/);
assert.match(text(results.steps[6]),/rebuilds history.*Missing or conflicting financial evidence stops/);
assert.match(text(results.steps[7]),/live event and aggregate stats.*Felt Whispers.*flagged for Registration and Audio review/);
assert.match(results.note,/actual coffee tally for this game.*stays unknown.*never delays valid financial results.*Pre-orders/);
assert.match(html,/December 11 game.*live verification.*December 15 handoff rehearsal.*without importing a game/);
const story=flow('story');
assert.match(text(story.steps[2]),/same-event notes.*wait for his highlights.*explicit answer/);
assert.match(text(story.steps[3]),/Mike’s answer.*three options/);
assert.match(text(story.steps[4]),/Mike selects the angle/);
assert.match(text(story.steps[5]),/Mike approves the specific copy/);
assert.match(text(flow('postpone')), /saved answers.*reconfirm.*original game slot and date/);
assert.match(text(flow('schedule')), /fresh events.*own identity.*never invents/);
assert.match(text(flow('mtt')), /survey.*Mike confirms.*undated event.*Only an RSVP/);
assert.match(text(flow('closeout')), /published finish.*reviews payments and receipts.*payouts were made.*matching confirmation.*Both apps/);
assert.match(text(flow('audio')), /Mike approves exact lines, speakers, pronunciation.*credit limit.*Private cues stay off/);
assert.match(text(flow('video')), /YouTube upload.*cover.*playback.*gallery/);
assert.match(text(flow('publish')), /One specific approval.*GitHub.*privacy.*browser.*Linux screenshot.*protected main.*Cloudflare Pages.*verifies the release/);
assert.match(text(flow('cashier-change')), /Cashier’s own workflow publishes and verifies/);
assert.match(text(flow('rsvp-change')), /RSVP owner performs the guarded deployment/);
assert.doesNotMatch(html+js,/GitHub Pages|next live validation|schemaVersion 3|private-ops|TLPT-Operations|@gmail\.com|workers\.dev|\/api\//i);

assert.doesNotMatch(text(data),/\/Users\/|[A-Z]:\\|https?:\/\/(?:localhost|127[.]0[.]0[.]1)|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|OneDrive Personal.*TLPT Results Exchange/i,'Private paths, queue locations and chat identifiers stay off the public page');
assert.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/,'Explanatory page makes no operational reads or writes');
assert.doesNotMatch(html,/<script\b[^>]*\bsrc=["']app[.]js/);
assert.doesNotMatch(read('templates/site/navigation.json'),/ecosystem[.]html/);
assert.match(read('templates/site/footer.html'),/<a href="\{\{ROOT\}\}ecosystem[.]html">BostnMike Production<\/a>[.]{3}/);
const feltHash=createHash('sha256').update(fs.readFileSync(root+'images/site/winter-classic.png')).digest('hex').slice(0,16);
assert.ok(html.includes('images/site/winter-classic.png?v='+feltHash));
assert.match(html,/<symbol id="art-website" viewBox="110 75 700 350">/);
assert.match(html,/preserveAspectRatio="xMidYMid meet"/);
console.log('PASS: Behind the Cards inventory, 76 journey steps, registration branches, canonical felt and footer-only entry.');
