import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=JSON.parse(read('docs/marchand-physical-76-77.json')),photos=JSON.parse(read('data/marchand-photos.json')),inventory=JSON.parse(read('scripts/marchand-external-media.json'));
const correction=JSON.parse(read('docs/marchand-detroit-coa-rectangular-v3.json'));
assert.equal(binding.assets.length,11);
const activeAssets=binding.assets.map(a=>a.id===77&&a.label==='COA'?correction.asset:a);
assert.equal(hash(read(correction.priorPath)),correction.prior.sha256);
assert.deepEqual(inventory[correction.priorPath],correction.prior);
assert.deepEqual(JSON.parse(read('scripts/marchand-retained-media.json')),correction.retainedAssets);
for(const [p,v] of Object.entries(correction.retainedAssets)){assert.equal(hash(read(p)),v.sha256);assert.equal(read(p).length,v.bytes);assert.deepEqual(inventory[p],v);}
const addition=JSON.parse(read('docs/marchand-intake-78-20261224.json'));
for(const [p,sha] of Object.entries(correction.unchangedFiles))assert.equal(hash(read(p)),addition.currentFileHashes[p]??sha,p);
// Match the deterministic lexical-key ordering used to freeze the mapping fixture.
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
assert.equal(hash(Buffer.from(canonical(Object.fromEntries(Object.entries({...photos,stableAssetFolders:Object.fromEntries(Object.entries(photos.stableAssetFolders).filter(([id])=>id!=='78'))}).filter(([k])=>k!=='artifacts'))))),correction.unchangedPhotoMappingsSha256);
assert.equal(hash(Buffer.from(canonical(Object.fromEntries(Object.entries(photos.artifacts).filter(([id])=>id!=='78').map(([k,v])=>[k,v.filter(p=>!(k==='77'&&p.label==='COA'))]))))),correction.unchangedGalleriesSha256);
for(const a of activeAssets){const bytes=read(a.path);assert.equal(hash(bytes),a.sha256);assert.equal(bytes.length,a.bytes);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],a.dimensions);assert.deepEqual(inventory[a.path],{sha256:a.sha256,bytes:a.bytes});const p=photos.artifacts[a.id].find(p=>p.label===a.label);assert.equal(p.url,a.path+'?v='+a.sha256.slice(0,12));assert.equal(p.thumbnailUrl,p.url);assert.equal(p.rotation,0);}
assert.deepEqual(photos.artifacts[76].map(p=>p.label),['Front','Back','Edge 1','Edge 2','Edge 3','COA']);assert.deepEqual(photos.artifacts[77].map(p=>p.label),['Front','Back','Edge 1','Edge 2','COA']);
for(const p of photos.artifacts[77])assert.doesNotMatch(JSON.stringify(p),/loose|attach|owner|hologram|workflow|intake/i);
await import('./test-marchand-retained-media.mjs');
console.log('PASS: 11 active physical crops, rectangular Detroit COA, both prior immutable images and all other mappings/source facts preserved.');
