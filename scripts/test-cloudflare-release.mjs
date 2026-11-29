import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {registrationPage} from '../registration-domain/build.mjs';
import {pinnedConfig,inspectPackages,seal,verify,preflight,currentHead,verifyLive,awaitLive,MANIFEST} from './cloudflare-release.mjs';
const source='a'.repeat(40),hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'tlpt-cloudflare-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const files={'index.html':'<!doctype html><html><head></head><body>Public fixture</body></html>',
  '404.html':'<!doctype html><html><head></head><body>Not found</body></html>',
  'register.html':'<!doctype html><html><head><meta name="robots" content="noindex,nofollow,noarchive"></head><body><form action="https://formsubmit.co/blanchettemr@gmail.com"><input name="_next" value="https://tlpt.org/register.html?submitted=1"></form></body></html>',
  'app.js':'/* checked client */','style.css':'body{color:white}', 'register.js':'/* approved form */','register.css':'form{display:block}',
  'data/player-metadata.json':'{"players":[]}','data/events.json':'{"events":[]}',
  'data/generated/site-data.json':'{"players":[]}','images/fw/gallery-manifest.json':'{"files":[]}'};
 const write=(dir,path,body)=>{const file=join(root,dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,body);};
 const digest=createHash('sha256');for(const name of Object.keys(files).sort()){write('.site-release',name,files[name]);digest.update(name+'\0').update(Buffer.from(hash(files[name]),'hex'));}
 const receipt={sourceRevision:source,publicFileCount:Object.keys(files).length,contentSha256:digest.digest('hex')};write('.site-release','release.json',JSON.stringify(receipt));
 const reg={'index.html':registrationPage(files['register.html']),'register.html':registrationPage(files['register.html']),
  '404.html':files['404.html'].replace('<head>','<head>\n  <base href="https://tlpt.org/" />'),
  'robots.txt':'User-agent: *\nDisallow: /\n','CNAME':'register.tlpt.org\n','.nojekyll':'','source-revision.txt':source+'\n'};
 for(const [name,body]of Object.entries(reg))write('.registration-release',name,body);
 return {root,files,receipt,write};
}

test('only pinned existing Pages resources and tools are accepted',()=>{
 const config=pinnedConfig();assert.equal(config.projects.main.name,'tlpt-site');assert.equal(config.projects.registration.name,'tlpt-registration');
 for(const mutate of [c=>c.accountId='other',c=>c.projects.main.name='new-project',c=>c.projects.main.directory='.',c=>c.branch='preview',c=>c.wranglerVersion='latest']){
  const wrong=structuredClone(config);mutate(wrong);assert.throws(()=>pinnedConfig(wrong),/pinned existing/);
 }
});
test('both exact static packages are sealed, and changes after testing fail verification',t=>{
 const f=fixture(t),manifest=seal(f.root,source);assert.equal(manifest.mainReceipt.contentSha256,f.receipt.contentSha256);assert.deepEqual(verify(f.root,source),manifest);
 f.write('.registration-release','index.html',registrationPage(f.files['register.html']).replace('noarchive','index'));
 assert.throws(()=>verify(f.root,source),/Registration form differs/);
});
test('main artifact tampering, a stale marker, private paths and symlinks fail closed',async t=>{
 for(const [name,mutate,pattern]of [
  ['tampering',f=>f.write('.site-release','app.js','changed after checks'),/receipt does not match/],
  ['source marker',f=>f.write('.registration-release','source-revision.txt','b'.repeat(40)+'\n'),/marker, route or privacy/],
  ['private source',f=>f.write('.site-release','private-ops/secret.json','PRIVATE'),/outside the public/],
  ['raw report',f=>f.write('.site-release','data/raw/events/report.json','PRIVATE'),/outside the public/],
  ['server code',f=>f.write('.site-release','_worker.js','export default {}'),/Pages Functions/],
  ['extra registration data',f=>f.write('.registration-release','applicant.json','PRIVATE'),/inventory/],
  ['symlink',f=>symlinkSync(join(f.root,'.site-release','app.js'),join(f.root,'.site-release','copy.js')),/symlinks/]
 ])await t.test(name,t=>{const f=fixture(t);seal(f.root,source);mutate(f);assert.throws(()=>verify(f.root,source),pattern);});
});
test('a modified sealed transport manifest cannot select a different project',t=>{
 const f=fixture(t);seal(f.root,source);const path=join(f.root,MANIFEST),m=JSON.parse(readFileSync(path));m.config.projects.main.name='other';writeFileSync(path,JSON.stringify(m));assert.throws(()=>verify(f.root,source),/changed after/);
});
test('Cloudflare preflight reads only the exact existing projects and refuses wrong bindings',async()=>{
 const config=pinnedConfig(),calls=[];
 const fetcher=async(url,init)=>{calls.push(url);assert.equal(init.redirect,'manual');assert.equal(init.headers.Authorization,'Bearer disposable');const p=Object.values(config.projects).find(p=>url.endsWith('/'+p.name));assert.ok(p);return Response.json({success:true,result:{name:p.name,production_branch:'main',source:null,domains:p.hosts}});};
 assert.equal(await preflight('disposable',fetcher),true);assert.equal(calls.length,2);
 await assert.rejects(preflight('',fetcher),/separate Pages-only/);
 for(const wrong of [{name:'other'},{name:'tlpt-site',production_branch:'other'},{name:'tlpt-site',production_branch:'main',domains:['tlpt.org'],source:{type:'github'}}])await assert.rejects(preflight('disposable',async()=>Response.json({success:true,result:wrong})),/existing Cloudflare project/);
 await assert.rejects(preflight('disposable',async()=>new Response(null,{status:403})),/HTTP 403/);
});
test('stale main never authorizes publication and unavailable head verification fails closed',async()=>{
 const request=sha=>async(_url,init)=>{assert.equal(init.headers.Authorization,'Bearer disposable');return Response.json({object:{sha}});};
 assert.equal(await currentHead(source,'disposable','bostnmike/TLPT-poker',request(source)),true);
 assert.equal(await currentHead(source,'disposable','bostnmike/TLPT-poker',request('b'.repeat(40))),false);
 await assert.rejects(currentHead(source,'disposable','other/repo',request(source)),/exact checked main/);
 await assert.rejects(currentHead(source,'','bostnmike/TLPT-poker',request(source)),/exact checked main/);
 await assert.rejects(currentHead(source,'disposable','bostnmike/TLPT-poker',async()=>new Response(null,{status:503})),/HTTP 503/);
});
test('live verification checks both hosts and exact runtime data/assets, not just accepted upload',async t=>{
 const f=fixture(t);seal(f.root,source);
 const fetcher=async url=>{const p=new URL(url).pathname.slice(1);return p==='release.json'?Response.json(f.receipt):new Response(f.files[p]);};
 const result=await verifyLive(f.root,source,fetcher);assert.equal(result.sourceRevision,source);
 await assert.rejects(verifyLive(f.root,source,async url=>url.includes('www.tlpt.org')?Response.json({...f.receipt,sourceRevision:'b'.repeat(40)}):fetcher(url)),/live main\/www/);
 await assert.rejects(verifyLive(f.root,source,async url=>url.includes('/app.js')?new Response('stale app'):fetcher(url)),/runtime asset differs/);
});
test('delivery polling is bounded and never accepts a permanently stale release',async t=>{
 const f=fixture(t);seal(f.root,source);let delays=0;
 const ready=async url=>{const p=new URL(url).pathname.slice(1);return p==='release.json'?Response.json(f.receipt):new Response(f.files[p]);};
 const result=await awaitLive(f.root,source,async url=>delays<2?new Response(null,{status:503}):ready(url),async ms=>{assert.equal(ms,10000);delays++;});
 assert.equal(result.sourceRevision,source);assert.equal(delays,2);
 let requests=0;delays=0;
 await assert.rejects(awaitLive(f.root,source,async()=>{requests++;return Response.json({...f.receipt,sourceRevision:'b'.repeat(40)});},async()=>{delays++;}),/live main\/www/);
 assert.equal(requests,6);assert.equal(delays,5);
});
