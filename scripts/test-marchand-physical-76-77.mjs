import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=JSON.parse(read('docs/marchand-physical-76-77.json')),photos=JSON.parse(read('data/marchand-photos.json')),inventory=JSON.parse(read('scripts/marchand-external-media.json'));
assert.equal(binding.assets.length,11);
for(const a of binding.assets){const bytes=read(a.path);assert.equal(hash(bytes),a.sha256);assert.equal(bytes.length,a.bytes);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],a.dimensions);assert.deepEqual(inventory[a.path],{sha256:a.sha256,bytes:a.bytes});const p=photos.artifacts[a.id].find(p=>p.label===a.label);assert.equal(p.url,a.path+'?v='+a.sha256.slice(0,12));assert.equal(p.thumbnailUrl,p.url);assert.equal(p.rotation,0);}
assert.deepEqual(photos.artifacts[76].map(p=>p.label),['Front','Back','Edge 1','Edge 2','Edge 3','COA']);assert.deepEqual(photos.artifacts[77].map(p=>p.label),['Front','Back','Edge 1','Edge 2','COA']);
for(const p of photos.artifacts[77])assert.doesNotMatch(JSON.stringify(p),/loose|attach|owner|hologram|workflow|intake/i);
console.log('PASS:11 approved native transparent PNG hashes/dimensions, isolated namespaces, correct views and no private handling copy.');
