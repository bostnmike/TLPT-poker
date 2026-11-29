import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {origin,mediaInventory,verifyMediaHost} from './marchand-media-host.mjs';
const body=Buffer.from('approved image bytes'),expected={bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')};
const name='images/pucks/27/front.webp',inventory={[name]:expected};
test('both inventories require canonical origin, nonoverlapping paths and approved size/hash',()=>{
 assert.deepEqual(mediaInventory({}, {baseUrl:origin,assets:inventory}),inventory);
 assert.throws(()=>mediaInventory({}, {baseUrl:'https://bostnmike.github.io/marchand-puck-images/',assets:inventory}),/canonical/);
 assert.throws(()=>mediaInventory(inventory,{baseUrl:origin,assets:inventory}),/overlap/);
 for(const path of ['../private.json','images/pucks/../secret.webp','https://other.example/image.webp'])assert.throws(()=>mediaInventory({[path]:expected},{baseUrl:origin,assets:{}}),/Unsafe/);
 assert.throws(()=>mediaInventory({[name]:{...expected,sha256:'bad'}},{baseUrl:origin,assets:{}}),/Invalid/);
});
test('published bytes must match and requests cannot follow another host',async()=>{
 const report=await verifyMediaHost(inventory,async(url,options)=>{assert.ok(url.startsWith(origin+name));assert.equal(options.redirect,'manual');return new Response(body);});
 assert.equal(report.status,'PASS');assert.equal(report.passed,1);
});
test('missing, wrong, redirected and unavailable objects block without assertion retries',async()=>{
 for(const response of [()=>new Response(null,{status:404}),()=>new Response('stale image'),()=>new Response(null,{status:302,headers:{location:'https://bostnmike.github.io/'}}),()=>{throw Error('network unavailable')}]){
  let calls=0;const report=await verifyMediaHost(inventory,async()=>{calls++;return response()});
  assert.equal(report.status,'FAIL');assert.equal(report.passed,0);assert.equal(calls,1);
 }
});
