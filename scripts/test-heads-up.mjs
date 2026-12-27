// Use the exact standalone module without changing the classic-script package type.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const code = readFileSync(new URL("../heads-up.js", import.meta.url));
const {graph,resolve,validateDraw,format,portraitLookup} = await import("data:text/javascript;base64," + code.toString("base64"));
const reader = code.toString();
assert.deepEqual([...reader.matchAll(/fetch\("([^"]+)"/g)].map(m=>m[1]), ["https://tlpt-heads-up.tlpt-bostnmike.workers.dev/public", "data/player-metadata.json"]);
assert.match(reader,/credentials:\s*"omit"/);
assert.doesNotMatch(reader,/localStorage|\/(owner|change|login|state|logout)\b/);
assert.equal(graph.length,31);
assert.deepEqual(graph.slice(0,8).map(g=>g.slice(1)),[[1,16],[8,9],[4,13],[5,12],[2,15],[7,10],[3,14],[6,11]]);
assert.deepEqual(graph.filter(([m])=>/^L[24]\./.test(m)).map(g=>g[2]),["-W2.2","-W2.1","-W2.4","-W2.3","-W3.2","-W3.1"]);
assert.throws(()=>resolve({"W1.1":2}));
assert.throws(()=>resolve({GF2:1}));
assert.throws(()=>resolve({unknown:1}));
assert.throws(()=>validateDraw(Array(16).fill("Repeated")));
assert.equal(format, "hu16-bo3-v1");
for (const invalid of [[],[1,1,16],[1,16,1,16],[1,8],[0]]) assert.throws(()=>resolve({"W1.1":invalid}));
for (const games of [[1],[16,1]]) {
  const interim=resolve({"W1.1":games});
  assert.equal(interim.get("W2.1").players[0],undefined);
  assert.equal(interim.get("L1.1").players[0],undefined);
  assert.equal(interim.get("W1.1").ready,true);
}
assert.throws(()=>resolve({"W1.1":[1],"W1.2":[8,8],"W2.1":[8]}));
for (let variant=0;variant<32;variant++) {
  const results={},losses=Array(17).fill(0);
  let champion;
  for (const [id] of graph) {
    const match=resolve(results).get(id);
    if (!match) {
      assert.equal(id,"GF2");
      assert.throws(()=>resolve({...results,GF2:[results.GF1[0]]}));
      break;
    }
    assert.ok(match.ready);
    const side=id==="GF1"?variant%2:(variant>>Object.keys(results).length%5)&1;
    assert.deepEqual(match.scores,[0,0]);
    champion=match.players[side];
    results[id]=variant&2?[champion,match.players[1-side],champion]:[champion,champion];
    assert.equal(resolve(results).get(id).winner,champion);
    losses[match.players[1-side]]++;
    assert.ok(losses[champion]<2);
  }
  assert.equal(Object.keys(results).length,30+variant%2);
  assert.equal(losses.filter(l=>l===2).length,15);
  assert.equal(resolve(results).get(variant%2?"GF2":"GF1").winner,champion);
}
console.log("PASS: Heads-Up draw, crossed drops, winners and 30/31-match paths.");

const load = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const bracket = load("heads-up.html");
assert.match(bracket, />Heads-Up Championship<\/h1>/);
assert.match(bracket, /href="rules\.html#rules-heads-up"/);
assert.ok(bracket.includes('href="structures.html?format=heads-up"'));
assert.equal((bracket.match(/href="https:\/\/tlpt-heads-up\.tlpt-bostnmike\.workers\.dev\/owner"/g)||[]).length,1);
assert.doesNotMatch(bracket, /<form|<input|<table|\/(change|login|state|logout)\b/i);
assert.match(bracket, /id="hu-all" aria-controls="hu-board"/);
const chapter = load("rules.html").split('<section id="rules-heads-up"')[1].split("</section>")[0];
assert.match(chapter, /href="structures.html\?format=heads-up"/);
const people = JSON.parse(load("data/player-metadata.json")).players;
const lookup = portraitLookup(people);
assert.equal(lookup("A.I. Dave"), "images/players/ai-dave.jpg");
assert.equal(lookup("Chris"), null);
assert.equal(lookup("Chris O"), "images/players/chris-o.jpg");
assert.equal(portraitLookup([...people,{name:"CHRIS O",image:"images/players/other.jpg"}])("Chris O"),null);
assert.equal(portraitLookup([{name:"Test",image:"https://invalid.example/test.jpg"}])("Test"),null);
assert.doesNotMatch(bracket,/page-title-green/);
assert.deepEqual(JSON.parse(reader.match(/const lossGroups = (\[.*\]);/)[1]), ["Caaahhd Room Casualties", "Cougar's Compliments, You Suck", "DeckMate Conspiracy Theorists", "Samosa Bandits"]);
const cards = chapter.split('class="rule-card"').slice(1);
assert.equal(cards.length,6);
for (const [i, slug] of ["alex-c","liam-o","p","chris-f","pittsburghbill","griffin"].entries()) {
  const {name,image} = people.find(player=>player.slug===slug);
  assert.ok(cards[i].includes('dealer-button-number">'+(32+i)+'</span>') && cards[i].includes(name));
  assert.ok(load("rules.js").includes((32+i)+': "'+slug+'"') && image.startsWith("images/players/"));
}
console.log("PASS: public bracket links, separate editor, chapter 32–37 and player identities.");

const {projectedField} = await import("data:text/javascript;base64," + code.toString("base64"));
const slots = Array.from({length:21}, (_,i) => i < 15 ? {...people[i],seed:i+1} : null);
const order = Array.from({length:16}, (_,i) => i+1);
const snapshot = {field:{slots,order},draw:null,results:{}};
const preview = projectedField(snapshot);
assert.equal(preview.names[15],null);
assert.deepEqual(preview.alternates, Array(5).fill(null));
assert.throws(()=>projectedField({...snapshot,results:{"W1.1":[1]}}));
assert.throws(()=>projectedField({...snapshot,field:{slots,order:Array(16).fill(1)}}));
slots[15] = {...people[15],seed:16};
slots[17] = {...people[16],seed:18};
[order[0],order[1]] = [2,1];
snapshot.draw = order.map(seed=>slots[seed-1].name);
assert.equal(projectedField(snapshot).names[0], people[1].name);
assert.equal(projectedField(snapshot).alternates[1].name, people[16].name);
assert.throws(()=>projectedField({...snapshot,draw:snapshot.draw.slice().reverse()}));
assert.match(chapter,/shuffle within four pots/);
assert.match(cards[0],/Use Seeds/);
assert.match(cards[0],/Shuffle by Pot/);
assert.deepEqual(Array.from(cards[0].matchAll(/(\d+) vs\. (\d+)/g),m=>[+m[1],+m[2]]),
  [[1,16],[8,9],[4,13],[5,12],[2,15],[7,10],[3,14],[6,11]]);
assert.match(cards[0],/1–4.*5–8.*9–12.*13–16/);
assert.match(cards[0],/first game result locks the field, draw and alternate order/);
assert.match(bracket,/Outside Looking In/);
console.log("PASS: projected vacancies, alternates, seeded draw consistency and rule 32.");
