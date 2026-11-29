import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {requireRevision,readBounded,loadApproved,planApproved,prepareMissing,signedRequest,r2Client,uploadMissing,requireCurrentUploader,publishedUrls,verifyPublishedUrls} from './stage-marchand-media.mjs';
const body=Buffer.from('approved derivative'),path='images/pucks/27/front.webp';
const expected={bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')};
const source='a'.repeat(40),library='b'.repeat(40);
const approved={source,library,inventory:{[path]:expected},local:{}};
const json=value=>new Response(JSON.stringify(value));
test('only immutable approved revisions and agreeing inventories are accepted',async()=>{
 for(const value of ['main','HEAD','../secret','a'.repeat(39),'$(env)'])assert.throws(()=>requireRevision(value));
 assert.equal(requireRevision(source),source);
 const fetcher=async url=>url.endsWith('/scripts/marchand-external-media.json')?json({}):url.endsWith('/assets.json')?json({assets:approved.inventory}):json({baseUrl:'https://media.tlpt.org/',assets:approved.inventory});
 assert.deepEqual((await loadApproved(source,library,fetcher)).inventory,approved.inventory);
 await assert.rejects(()=>loadApproved(source,library,async url=>url.endsWith('/assets.json')?json({assets:{}}):fetcher(url)),/disagree/);
 await assert.rejects(()=>loadApproved(source,library,async()=>new Response(null,{status:302})),/unavailable/);
});
test('bounded readers reject both declared and streamed excess bytes',async()=>{
 await assert.rejects(()=>readBounded(new Response(body,{headers:{'content-length':'999'}}),5),/exceeds/);
 await assert.rejects(()=>readBounded(new Response(body),5),/exceeds/);
});
test('only missing public objects are planned; stale bytes and redirects stop',async()=>{
 assert.deepEqual(await planApproved(approved,async()=>new Response(body)),{total:1,existing:1,missing:[]});
 assert.deepEqual((await planApproved(approved,async()=>new Response(null,{status:404}))).missing,[path]);
 for(const response of [()=>new Response('bad'),()=>new Response(null,{status:302}),()=>new Response(null,{status:403})])await assert.rejects(()=>planApproved(approved,async()=>response()),/does not match/);
});
test('all new bytes must match the pinned source before upload',async()=>{
 let requested='';const plan={missing:[path]};
 assert.deepEqual((await prepareMissing(approved,plan,async url=>{requested=url;return new Response(body)})).get(path),body);
 assert.equal(requested,`https://raw.githubusercontent.com/bostnmike/marchand-puck-images/${library}/${path}`);
 await assert.rejects(()=>prepareMissing(approved,plan,async()=>new Response('bad')),/do not match/);
});
test('conditional SigV4 requests bind the fixed bucket, bytes and create-only header',()=>{
 const credentials={accessKeyId:'test-id',secretAccessKey:'test-secret'};
 const first=signedRequest('PUT',path,body,credentials,new Date('2026-11-29T00:00:00Z'));
 assert.equal(first.url,`https://4d5ea071300fa71b8fa947c06d8ba314.r2.cloudflarestorage.com/tlpt-marchand-public-media/${path}`);
 assert.equal(first.options.headers['if-none-match'],'*');
 assert.equal(first.options.headers['x-amz-content-sha256'],expected.sha256);
 assert.match(first.options.headers.Authorization,/SignedHeaders=cache-control;content-type;host;if-none-match;x-amz-content-sha256;x-amz-date/);
 assert.notEqual(first.options.headers.Authorization,signedRequest('PUT',path,Buffer.from('changed'),credentials,new Date('2026-11-29T00:00:00Z')).options.headers.Authorization);
 assert.throws(()=>r2Client({}),/not installed/);
 for(const [method,name] of [['DELETE',path],['PUT','images/pucks/../secret.webp'],['PUT','images/pucks//secret.webp'],['PUT','private/key.webp']])assert.throws(()=>signedRequest(method,name,body,credentials),/Unapproved/);
});
test('existing bucket objects are never overwritten, including CDN misses',async()=>{
 const methods=[];
 const r2=async method=>{methods.push(method);return method==='HEAD'?new Response(null,{status:200}):new Response(body)};
 assert.deepEqual(await uploadMissing(approved,{missing:[path]},new Map([[path,body]]),r2),[]);
 assert.deepEqual(methods,['HEAD','GET']);
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>method==='HEAD'?new Response(null,{status:200}):new Response('bad')),/conflicts/);
});
test('new objects require successful create-only write and exact authenticated readback',async()=>{
 const methods=[];
 const r2=async method=>{methods.push(method);return method==='HEAD'?new Response(null,{status:404}):method==='PUT'?new Response(null,{status:200}):new Response(body)};
 assert.deepEqual(await uploadMissing(approved,{missing:[path]},new Map([[path,body]]),r2),[path]);
 assert.deepEqual(methods,['HEAD','PUT','GET']);
 let puts=0;
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>method==='HEAD'?new Response(null,{status:404}):(puts++,new Response(null,{status:412}))),/no retry or overwrite/);
 assert.equal(puts,1);
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>method==='HEAD'?new Response(null,{status:403}):new Response(body)),/Bucket check failed/);
});
test('the trusted uploader is checked again immediately before writing',async()=>{
 await requireCurrentUploader(source,'test-token',async()=>json({sha:source}));
 await assert.rejects(()=>requireCurrentUploader(source,'test-token',async()=>json({sha:library})),/superseded/);
 const methods=[];
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>{methods.push(method);return new Response(null,{status:404})},()=>{},async()=>{throw Error('superseded')}),/superseded/);
 assert.deepEqual(methods,['HEAD']);
});
test('accepted and unknown writes remain recorded when readback or transport fails',async()=>{
 const events=[];
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>method==='HEAD'?new Response(null,{status:404}):method==='PUT'?new Response(null,{status:200}):new Response(null,{status:500}),event=>events.push(event)),/did not verify/);
 assert.equal(events[0].acceptance,'UNKNOWN');assert.equal(events[1].acceptance,'ACCEPTED');assert.equal(events.at(-1).readback,'FAILED');
 const unknown=[];
 await assert.rejects(()=>uploadMissing(approved,{missing:[path]},new Map([[path,body]]),async method=>{if(method==='HEAD')return new Response(null,{status:404});throw Error('connection lost')},event=>unknown.push(event)),/connection lost/);
 assert.equal(unknown[0].acceptance,'UNKNOWN');
});
test('actual bare and manifest query URLs must work, not only cache-busted delivery',async()=>{
 const current={...approved,references:[{url:path+'?v=approved-version',thumbnailUrl:'https://media.tlpt.org/'+path+'?v=second-version'}]};
 assert.equal(publishedUrls(current,[path]).size,3);
 const seen=[];await verifyPublishedUrls(current,[path],async url=>{seen.push(url);return new Response(body)});
 assert.ok(seen.includes('https://media.tlpt.org/'+path+'?v=approved-version'));
 await assert.rejects(()=>verifyPublishedUrls(current,[path],async url=>url.includes('?v=')?new Response(null,{status:404}):new Response(body)),/Actual published/);
});
test('a repeated run cannot clear a cached bad visitor URL just because no objects are missing',async()=>{
 const current={...approved,references:[{url:path+'?v=approved-version'}]};
 assert.equal((await planApproved(current,async()=>new Response(body))).missing.length,0);
 await assert.rejects(()=>verifyPublishedUrls(current,Object.keys(current.inventory),async url=>url.includes('?v=')?new Response(null,{status:404}):new Response(body)),/Actual published/);
});
test('visitor URL proof exercises the original site URL and exact redirect query',async()=>{
 const current={...approved,references:[{url:path+'?v=approved-version'}]};
 const seen=[];
 await verifyPublishedUrls(current,[path],async url=>{seen.push(url);return url.startsWith('https://tlpt.org/')?new Response(null,{status:307,headers:{location:'https://media.tlpt.org/'+path+'?v=approved-version'}}):new Response(body)},true);
 assert.ok(seen.includes('https://tlpt.org/'+path+'?v=approved-version'));
 await assert.rejects(()=>verifyPublishedUrls(current,[path],async url=>url.startsWith('https://tlpt.org/')?new Response(null,{status:307,headers:{location:'https://media.tlpt.org/'+path}}):new Response(body),true),/redirect differs/);
});
test('workflow credentials stay in main-only staging; source input is never executed',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/stage-approved-media.yml',import.meta.url),'utf8');
 assert.match(workflow,/workflow_dispatch:/);assert.doesNotMatch(workflow,/pull_request_target:|pull_request:|contents: write/);
 assert.match(workflow,/environment: cloudflare-media-staging/);
 assert.equal((workflow.match(/github\.ref == 'refs\/heads\/main'/g)||[]).length,2);
 assert.doesNotMatch(workflow,/ref: \$\{\{ inputs\./);
 assert.match(workflow,/persist-credentials: false/);
 assert.match(workflow,/node scripts\/stage-marchand-media.mjs stage "\$APPROVED_SOURCE" "\$APPROVED_LIBRARY"/);
});
