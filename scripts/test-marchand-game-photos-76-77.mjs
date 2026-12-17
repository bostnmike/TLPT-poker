import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url)));
const media=read('data/marchand-game-photos.json'),external=read('scripts/marchand-external-media.json');
for(const [id,hash,bytes,width,height,photographer]of [
 [76,'493fd479c634d207a9628fcb04d58a19935bae6195349206059cc5db5c92fcb2',1395683,1365,2048,'Steve Babineau/NHLI via Getty Images'],
 [77,'2a12a6057451568683e3d194907cd46cfeb8048a63a86e33720ff03f71cf3c7b',6411095,2048,1638,'Dave Reginek/NHLI via Getty Images']]){
 const mapping=media.artifacts[`goal-${id}`],asset=media.assets[mapping.assetId];
 assert.equal(mapping.inventoryId,id);assert.equal(mapping.galleryPosition,'last');
 const path=asset.url.split('?')[0],body=fs.readFileSync(new URL('../'+path,import.meta.url));
 assert.equal(crypto.createHash('sha256').update(body).digest('hex'),hash);assert.equal(body.length,bytes);
 assert.deepEqual(external[path],{bytes,sha256:hash});
 assert.equal(asset.sha256,hash);assert.equal(asset.nativeSha256,hash);assert.equal(asset.originalAssetSha256,hash);
 assert.deepEqual([asset.width,asset.height,asset.nativeWidth,asset.nativeHeight],[width,height,width,height]);
 assert.equal(asset.nativeFullSize,true);assert.equal(asset.selectedImageProcessing.no_resampling,true);
 assert.deepEqual(asset.selectedImageProcessing.crop_box,[0,0,width,height]);
 assert.equal(asset.altText,asset.caption);assert.equal(asset.credit,photographer);
 assert.equal(asset.exactScoringInstantAsserted,false);
 assert.equal(asset.thumbnailUrl,asset.url,'Preview uses the same unchanged source; no derivative or hidden crop');
 assert.equal(asset.thumbnailSha256,hash);
}
assert.match(media.assets[media.artifacts['goal-76'].assetId].context,/Third-period.*not the first-period scoring instant/);
console.log('PASS: two exact original game photographs, complete frames/source marks, correct captions/credits and gallery-last mappings.');
