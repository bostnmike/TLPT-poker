import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const read=name=>JSON.parse(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const proof=read('docs/marchand-public-copy-preservation-20261217.json');
const pucks=read('data/marchand-pucks.json'),physical=read('data/marchand-photos.json'),games=read('data/marchand-game-photos.json');
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
const digest=v=>crypto.createHash('sha256').update(stable(v)).digest('hex');
const select=(v,keys)=>Object.fromEntries(keys.filter(k=>k in v).map(k=>[k,v[k]]));
const videoRelease=read('docs/marchand-video-source-v26.json');
const historicalRecords=pucks.records.filter(r=>r.inventoryId!==78).map(r=>videoRelease.priorVideoFieldsByKey[r.key]?{...r,...videoRelease.priorVideoFieldsByKey[r.key],sourceData:r.sourceData.filter(f=>f.label!=='Game Video')}:r);
const facts=historicalRecords.map(r=>Object.fromEntries(Object.entries(r).filter(([k])=>!proof.recordCopyKeys.includes(k)).map(([k,v])=>[k,k==='sourceData'?v.filter(f=>!proof.sourceCopyLabels.includes(f.label)):v])));
assert.equal(digest(facts),proof.collectionFactsSha256,'Copy cleanup must preserve all other catalogued facts');
const physicalIdentity={stableAssetFolders:Object.fromEntries(Object.entries(physical.stableAssetFolders).filter(([id])=>!["76","77","78"].includes(id))),artifacts:Object.fromEntries(Object.entries(physical.artifacts).filter(([id])=>!["76","77","78"].includes(id)).map(([id,views])=>[id,views.map(v=>select(v,['label','url','thumbnailUrl','rotation']))]))};
assert.equal(digest(physicalIdentity),proof.physicalMediaSha256,'Every original view remains with its actual artifact');
const gameIdentity={artifacts:Object.fromEntries(Object.entries(games.artifacts).filter(([k])=>!["goal-76","goal-77","goal-78"].includes(k)).map(([k,v])=>[k,select(v,['inventoryId','assetId','artifactDate','photoDate','displaySelected','galleryPosition'])])),assets:Object.fromEntries(Object.entries(games.assets).filter(([,v])=>!["2017020511","2015020837","2016021034"].includes(v.gameId)).map(([k,v])=>[k,select(v,proof.gameAssetKeys)]))};
assert.equal(digest(gameIdentity),proof.gameMediaSha256,'Pixels, dimensions, gallery order and source credits must stay unchanged');
const priorGames=Object.fromEntries(Object.entries(read('data/marchand-game-stats.json').games).filter(([id])=>!['2017020511','2015020837','2016021034'].includes(id)));
assert.equal(Object.keys(priorGames).length,proof.priorGameCount);
assert.equal(digest(priorGames),proof.priorGameStatsSha256,'Every prior full game line and official source must remain unchanged');
assert.equal(pucks.records.length,175);assert.equal(Object.keys(physical.artifacts).length,175);assert.equal(Object.keys(games.assets).length,175);
const unsafe=/owner[- ](?:approved|supplied|confirmed|direct|selected|assign)|\b(?:intake|workflow|canonical|(?:collection|media) registry|chat)\b|in transit|pending (?:arrival|receipt|review|owner|photo)|photo(?:graphy|graphs?) (?:pending|approved)|\bQA\b|native Excel|\/Users\/|\/Volumes\//i;
function check(value,path=[]){
 if(Array.isArray(value)){value.forEach((v,i)=>check(v,[...path,i]));return;}
 if(value&&typeof value==='object'){Object.entries(value).forEach(([k,v])=>check(v,[...path,k]));return;}
 if(typeof value!=='string')return;
 // Stable existing asset identifiers and URLs are opaque addresses, not public prose.
 assert.doesNotMatch(value,/\/Users\/|\/Volumes\//i,path.join('.'));
 if(['url','thumbnailUrl','assetId','label'].includes(path.at(-1))||/^(?:https?:\/\/|images\/)/.test(value))return;
 assert.doesNotMatch(value,unsafe,path.join('.'));
}
for(const name of ['marchand-pucks','marchand-stories','marchand-photos','marchand-game-photos','marchand-game-stats','marchand-players','marchand-goalies','marchand-photo-library','marchand-image-optimization','marchand-public-collection','marchand-public-authentication'])check(read('data/'+name+'.json'),[name]);
assert.ok(!('currentCanonicalMaster' in pucks.meta));
assert.ok(pucks.records.every(r=>!('sourceRow' in r)),'Private spreadsheet rows must not be served');
const current=read('docs/marchand-intake-78-20261224.json');
const publicRows=read('data/marchand-public-collection.json').records;
const authentication=read('data/marchand-public-authentication.json').records;
for(const [file,expected] of [['marchand-public-collection.json',current.publicCollectionSha256],['marchand-public-authentication.json',current.publicAuthenticationSha256]]) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL('../data/'+file,import.meta.url))).digest('hex'),expected);
const authFields={'Authentication Type':'authenticationType','Authentication Issuer':'authenticationIssuer','Hologram Number':'authenticationSerial','Authentication Record URL':'authenticationRecordUrl','Additional Authentication Issuer':'authenticationAlternateIssuer','Additional Hologram Number':'authenticationAlternateSerial','Additional Authentication Record URL':'authenticationAlternateRecordUrl'};
for(const r of pucks.records){
 const approved=publicRows.find(x=>x.id===r.inventoryId),auth=authentication.find(x=>x.id===r.inventoryId).authentication_facts;
 assert.equal(r.notes,approved.commentary);assert.equal(r.authenticationNotes,approved.authentication_commentary);
 for(const [label,key] of Object.entries(authFields))assert.equal(r[key],String(auth[label]??''));
 const values={...approved.facts,...auth,'Artifact No.':r.inventoryId,'Date':approved.date,'Notes':approved.commentary,'Authentication Notes':approved.authentication_commentary};
 for(const f of r.sourceData){
  if(f.label==='Game Video'){assert.equal(f.url,r.videoUrl);continue;}
  assert.ok(Object.hasOwn(values,f.label),`${r.key}: field outside the public allowlist: ${f.label}`);
  assert.equal(f.value,String(values[f.label]??''));
 }
 assert.ok(!r.sourceData.some(f=>/workflow|intake|filename|research sources|lookup instructions|last updated/i.test(f.label)));
}
for(const asset of Object.values(games.assets))assert.equal(asset.relationNote,undefined,'Private image-selection deliberation must remain private');
assert.deepEqual(Object.keys(physical).sort(),['artifacts','stableAssetFolders']);
for(const id of [76,77]){
 const r=pucks.records.find(r=>r.inventoryId===id);
 assert.equal(r.imageDisplay,false);assert.equal(r.receiptStatus,undefined);assert.equal(r.photoStatus,undefined);assert.equal(r.photoPlaceholder,undefined);
 assert.equal(physical.artifacts[id][0].label,"Front");assert.equal(games.artifacts[r.key].galleryPosition,'last');
 assert.equal(r.authenticationSerial,'');assert.equal(r.authenticationRecordUrl,'');
}
console.log('PASS: all175 public records use collection-only copy; facts and all172 original photo/game identities preserved; no private workflow or local paths served.');
