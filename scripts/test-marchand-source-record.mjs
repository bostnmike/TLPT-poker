import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../marchand.js', import.meta.url), 'utf8');
const render = script.slice(script.indexOf('  function renderSourceRecord(record) {'), script.indexOf('  function showPuckPlaceholder(record) {'));
const element = () => ({children: [], classList: {add() {}}, addEventListener() {}, append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; }});
const context = {
  document: {createDocumentFragment: element, createElement: element},
  elements: {provenance: element(), sourceGrid: element()},
  state: {players: {}},
  collectionWing: value => value,
  displayDate: value => value,
  categoryLabel: value => value,
  puckTypeLabel: value => value,
  goalTypeLabel: value => value,
  goalieLabel: record => record.goalieScoredAgainst,
  puckLabel: record => record.puckType,
  sourceVideoUrl: record => record.videoUrl,
  SWEDEN_CREST: "images/site/team-sweden-three-crowns.png",
};
vm.createContext(context);
vm.runInContext(script.slice(script.indexOf('  function canonicalMediaUrl'), script.indexOf('  const state =')), context);
vm.runInContext(script.slice(script.indexOf('  const OPPONENT_CODES'), script.indexOf('  const ARENA_LOCATIONS')), context);
vm.runInContext(script.slice(script.indexOf('  function opponentLogo(record) {'), script.indexOf('  function opponentCell(record) {')), context);
vm.runInContext(script.slice(script.indexOf('  function opponentIdentity(record) {'), script.indexOf('  function addOpponentFact(record) {')), context);
vm.runInContext(render, context);
const record = {sourceSheet:'Test', inventoryId:1, sourceRow:2, sourceData:[
  ...[undefined, null, '', '  ', '—', '–', '-'].map(value=>({label:'Empty',value})),
  {label:'Zero',value:0}, {label:'False',value:false},
  {label:'Text',value:'Verified'}, {label:'URL only',value:'',url:'https://example.com'},
  {label:'Score',value:'BOS 6 @ NYI 3'}, {label:'Opponent',value:'New York Islanders'},
  {label:'Front Image Filename',value:'images/pucks/1/front.webp'},
  {label:'Original COA Filename',value:'IMG_1234.jpeg'},
  {label:'Authentication Evidence',value:'images/pucks/1/coa.webp'},
  {label:'Authentication Type',value:'COA / Supporting Document'},
  {label:'Authentication Notes',value:'Fanatics hologram visible in Back photograph.'},
]};
context.renderSourceRecord(record);
let fields = context.elements.sourceGrid.children[0].children;
assert.deepEqual(fields.map(f=>f.children[0].textContent), ['Zero','False','Text','URL only','Final Result','Opponent','Authentication Type','Authentication Notes']);
assert.equal(fields[0].children[1].textContent, 0);
assert.equal(fields[1].children[1].textContent, false);
assert.equal(fields[3].children[1].target, '_blank');
assert.equal(fields[4].children[1].textContent, 'BOS 6 @ NYI 3');
assert.equal(fields[5].children[1].children[0].children[0].src, 'https://assets.nhle.com/logos/nhl/svg/NYI_light.svg');
assert.equal(fields[5].children[1].children[1].textContent, 'New York Islanders');
assert.equal(context.opponentIdentity({opponent:'Sweden'}).children[0].children[0].src, context.SWEDEN_CREST);
const html = fs.readFileSync(new URL('../marchand.html', import.meta.url), 'utf8');
assert.match(html, /id="complete-record-title">Collection Record<\/h4>/);
assert.match(script, /addFact\("Final Result", record\.score\)/);
const {records} = JSON.parse(fs.readFileSync(new URL('../data/marchand-pucks.json', import.meta.url)));
for (const record of records) {
  context.renderSourceRecord(record);
  fields = context.elements.sourceGrid.children[0].children;
  const populated = record.sourceData.filter(f=> !/image|filename|authentication evidence|workflow|intake date|last updated/i.test(f.label) && (String(f.url??'').trim() || (String(f.value??'').trim() && !/^[-–—]+$/.test(String(f.value).trim()))));
  assert.deepEqual(fields.map(f=>f.children[0].textContent), populated.map(f=>f.label === 'Score' ? 'Final Result' : f.label), record.key);
  for (const field of fields.filter(field => /Authentication Record URL$/.test(field.children[0].textContent))) {
    assert.equal(field.children[1].textContent, 'Look Up Authentication Record', record.key);
    assert.match(field.children[1].href, /^https?:\/\//, record.key);
  }
  const opponent = fields.find(f=>f.children[0].textContent === 'Opponent');
  if (opponent) {
    assert.equal(opponent.children[1].children[1].textContent, record.opponent, record.key);
    assert.ok(opponent.children[1].children[0].children[0].src, `${record.key} opponent logo missing`);
  }
}
console.log(`PASS: populated-only source record rendering for ${records.length} artifacts; image-reference fields and blank placeholders omitted; opponent logos, Final Result, authentication notes, zeros and source URLs retained.`);

// A missing paper certificate must not obscure the hologram-linked digital COA.
const byId = new Map(records.map(record => [record.inventoryId, record]));
const artifact70 = byId.get(70);
assert.equal(artifact70.authenticationType, 'Digital COA / Hologram');
assert.match(artifact70.notes, /Fanatics hologram AA0016994 identifies this puck’s digital COA/);
assert.match(artifact70.notes, /Packaging label GUHKPK1529/);
context.renderSourceRecord(artifact70);
fields = context.elements.sourceGrid.children[0].children;
assert.match(fields.find(field => field.children[0].textContent === 'Authentication Notes').children[1].textContent, /AA0016994.*digital COA/);
for (const record of records) {
  assert.doesNotMatch([record.notes, record.authenticationNotes].join(' '), /Authentication limitation|not a formal certificate|No separate COA/i, record.key);
  for (const [label, name] of [['Notes', 'notes'], ['Authentication Type', 'authenticationType'], ['Authentication Evidence', 'authenticationEvidence'], ['Authentication Notes', 'authenticationNotes']]) {
    const field = record.sourceData.find(field => field.label === label);
    if (field) assert.equal(field.value, record[name], `${record.key}: ${label} differs between listing and database detail`);
  }
  if (record.authenticationType === 'Digital COA / Hologram') {
    assert.match(record.authenticationNotes, /digital COA|digital authentication tag/, record.key);
    assert.match(record.authenticationEvidence, /\/(back|edge-0[14])\.(?:webp|png|jpe?g)/, record.key);
  }
}
for (const id of [20, 21, 24, 38, 43, 71, 711]) assert.match([byId.get(id).notes,byId.get(id).authenticationNotes].join(" "), /discrepancy|conflict|erroneous|certificate.*(?:prints|identifies)|differ/i, `Artifact ${id}: actual evidence conflict must remain`);
assert.match(byId.get(62).notes, /2024.*2025.*91638/);
const photos = JSON.parse(fs.readFileSync(new URL('../data/marchand-photos.json', import.meta.url))).artifacts;
for (const [id, views] of Object.entries(photos)) {
  for (const view of views) assert.doesNotMatch(view.caption ?? '', /not a formal certificate|no individual serial/i, `Artifact ${id} caption`);
}
console.log('PASS: digital COAs appear in database detail; packaging identifiers remain distinct; actual certificate and marking conflicts retained.');

for (const id of [31,49,61]) {
 const record=byId.get(id);context.renderSourceRecord(record);
 const shown=context.elements.sourceGrid.children[0].children.find(field=>field.children[0].textContent==='Notes');
 assert.equal(shown.children[1].textContent,record.notes);
 assert.doesNotMatch(shown.children[1].textContent,/images\/pucks|namespace|approval|source_sha/i);
 assert.equal(record.sourceData.find(field=>field.label==='Notes').value,record.notes,'Only approved collection commentary is public');
 assert.ok(!record.sourceData.some(field=>/Filename|Workflow|Lookup Instructions|Intake Date|Research Sources/.test(field.label)));
}
