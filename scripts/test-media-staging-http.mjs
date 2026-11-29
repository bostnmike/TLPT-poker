// Explicit local integration check; requires the existing rclone binary, no account key.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as httpRequest} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {bucket,loadApproved,planApproved,prepareMissing,r2Client,uploadMissing,requireCurrentUploader,verifyPublishedUrls} from './stage-marchand-media.mjs';

test('full HTTP staging with disposable authenticated S3 and failure reconciliation',{timeout:30000},async t=>{
 const directory=mkdtempSync(join(tmpdir(),'tlpt-media-integration-'));
 mkdirSync(join(directory,bucket));
 const credentials={accessKeyId:randomUUID().replaceAll('-',''),secretAccessKey:randomUUID().replaceAll('-','')};
 const source='a'.repeat(40),library='b'.repeat(40),body=Buffer.from('approved disposable public derivative');
 const expected={bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')};
 let activePath='',dropPut=false,failReadback=false,staleVisitor=false,puts=0,child;
 const cases=[];
 const objectFile=()=>join(directory,bucket,activePath);
 const fixture=()=>({source,library,local:{},inventory:{[activePath]:expected},references:[{url:activePath+'?v=approved'}]});
 const publicServer=createServer((request,response)=>{
  const url=new URL(request.url,'http://localhost');
  if(url.pathname==='/api/main'){response.setHeader('content-type','application/json');response.end(JSON.stringify({sha:source}));return;}
  if(url.pathname.startsWith('/raw/')){
   const sourcePath=url.pathname.split('/').slice(5).join('/');
   if(sourcePath===activePath){response.end(body);return;}
   const documents={
    'scripts/marchand-external-media.json':{},
    'data/marchand-photo-library.json':{baseUrl:'https://media.tlpt.org/',assets:{[activePath]:expected}},
    'assets.json':{assets:{[activePath]:expected}},
    'data/marchand-photos.json':{url:activePath+'?v=approved'},
    'data/marchand-game-photos.json':{},'data/marchand-stories.json':{}
   };
   if(!Object.hasOwn(documents,sourcePath)){response.writeHead(404).end();return;}
   response.setHeader('content-type','application/json');response.end(JSON.stringify(documents[sourcePath]));return;
  }
  if(url.pathname.startsWith('/alias/')){response.writeHead(307,{location:'https://media.tlpt.org/'+url.pathname.slice(7)+url.search}).end();return;}
  if(url.pathname.startsWith('/public/')){
   if(!existsSync(objectFile())||(staleVisitor&&url.searchParams.has('v'))){response.writeHead(404).end();return;}
   response.end(readFileSync(objectFile()));return;
  }
  response.writeHead(404).end();
 });
 const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
 const publicPort=await listen(publicServer),reservation=createServer(),s3Port=await listen(reservation);
 await new Promise(resolve=>reservation.close(resolve));
 const localFetch=(port,path,options={})=>new Promise((resolve,reject)=>{
  const request=httpRequest({hostname:'127.0.0.1',port,path,method:options.method||'GET',headers:options.headers},response=>{
   const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve(new Response(options.method==='HEAD'?null:Buffer.concat(chunks),{status:response.statusCode,headers:response.headers})));
  });
  request.on('error',reject);request.setTimeout(3000,()=>request.destroy(Error('Local HTTP timeout')));request.end(options.body);
 });
 const fetcher=async(url,options={})=>{
  const parsed=new URL(url);
  if(parsed.hostname.endsWith('.r2.cloudflarestorage.com')){
   if(options.method==='PUT')puts++;
   const response=await localFetch(s3Port,parsed.pathname,options);
   if(options.method==='PUT'&&dropPut){dropPut=false;throw Error('Injected unknown response after committed PUT');}
   if(options.method==='GET'&&failReadback){failReadback=false;return new Response(null,{status:502});}
   return response;
  }
  const path=parsed.hostname==='raw.githubusercontent.com'?'/raw'+parsed.pathname:parsed.hostname==='api.github.com'?'/api/main':parsed.hostname==='tlpt.org'?'/alias'+parsed.pathname+parsed.search:'/public'+parsed.pathname+parsed.search;
  return localFetch(publicPort,path,options);
 };
 const r2=r2Client(credentials,fetcher),beforeWrite=()=>requireCurrentUploader(source,'disposable-local-token',fetcher);
 const next=name=>{activePath=`images/pucks/automation-disposable-${name}/front.webp`;};
 try{
  child=spawn('rclone',['serve','s3',directory,'--config','/dev/null','--addr',`127.0.0.1:${s3Port}`,'--auth-key',`${credentials.accessKeyId},${credentials.secretAccessKey}`,'--log-level','ERROR'],{stdio:'ignore'});
  next('ready');
  for(let attempt=0;;attempt++){
   try{await r2('HEAD',activePath);break;}catch(error){if(attempt>=30)throw error;await new Promise(resolve=>setTimeout(resolve,50));}
  }
  await t.test('pinned source to actual signed PUT/readback and public alias verification',async()=>{
   next('complete');const approved=await loadApproved(source,library,fetcher),plan=await planApproved(approved,fetcher),bytes=await prepareMissing(approved,plan,fetcher),events=[];
   assert.equal(plan.missing.length,1);
   assert.deepEqual(await uploadMissing(approved,plan,bytes,r2,event=>events.push(event),beforeWrite),[activePath]);
   assert.equal(events.at(-1).readback,'VERIFIED');assert.deepEqual(readFileSync(objectFile()),body);
   assert.equal((await planApproved(approved,fetcher)).missing.length,0);
   await verifyPublishedUrls(approved,Object.keys(approved.inventory),fetcher,true);
   const bad=r2Client({...credentials,secretAccessKey:'wrong-disposable-secret'},fetcher);
   assert.equal((await bad('GET',activePath)).status,403);
   cases.push('PINNED_SOURCE_SIGNED_UPLOAD_READBACK_PUBLIC_URLS_WRONG_SIGNATURE');
  });
  await t.test('existing authenticated object is preserved and never PUT again',async()=>{
   const count=puts;await uploadMissing(fixture(),{missing:[activePath]},new Map([[activePath,body]]),r2,()=>{},beforeWrite);assert.equal(puts,count);
   cases.push('EXISTING_OBJECT_PRESERVED');
  });
  await t.test('unknown accepted upload is reconciled without a second PUT',async()=>{
   next('unknown');dropPut=true;const events=[],approved=fixture(),plan={missing:[activePath]},bytes=new Map([[activePath,body]]);
   await assert.rejects(()=>uploadMissing(approved,plan,bytes,r2,event=>events.push(event),beforeWrite),/unknown response/);
   assert.equal(events.at(-1).acceptance,'UNKNOWN');assert.deepEqual(readFileSync(objectFile()),body);
   const count=puts;await uploadMissing(approved,plan,bytes,r2,()=>{},beforeWrite);assert.equal(puts,count);
   await verifyPublishedUrls(approved,[activePath],fetcher,true);cases.push('UNKNOWN_PUT_RECONCILED_WITHOUT_OVERWRITE');
  });
  await t.test('accepted PUT with failed readback remains explicit and reconciles',async()=>{
   next('readback');failReadback=true;const events=[],approved=fixture(),plan={missing:[activePath]},bytes=new Map([[activePath,body]]);
   await assert.rejects(()=>uploadMissing(approved,plan,bytes,r2,event=>events.push(event),beforeWrite),/did not verify/);
   assert.equal(events.at(-1).acceptance,'ACCEPTED');assert.equal(events.at(-1).readback,'FAILED');
   const count=puts;await uploadMissing(approved,plan,bytes,r2,()=>{},beforeWrite);assert.equal(puts,count);
   cases.push('ACCEPTED_READBACK_FAILURE_RECONCILED');
  });
  await t.test('zero missing on a subsequent plan cannot clear a stale visitor URL',async()=>{
   const approved=fixture();staleVisitor=true;
   assert.equal((await planApproved(approved,fetcher)).missing.length,0);
   await assert.rejects(()=>verifyPublishedUrls(approved,[activePath],fetcher,true),/Actual published/);
   staleVisitor=false;cases.push('STALE_VISITOR_CACHE_REMAINS_BLOCKED_WITH_ZERO_MISSING');
  });
  await t.test('superseded trusted uploader writes nothing',async()=>{
   next('stale');const count=puts;
   await assert.rejects(()=>uploadMissing(fixture(),{missing:[activePath]},new Map([[activePath,body]]),r2,()=>{},()=>requireCurrentUploader(library,'disposable-local-token',fetcher)),/superseded/);
   assert.equal(puts,count);assert.equal(existsSync(objectFile()),false);cases.push('STALE_UPLOADER_NO_WRITE');
  });
 }finally{
  if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
  await new Promise(resolve=>publicServer.close(resolve));rmSync(directory,{recursive:true,force:true});
 }
 mkdirSync('browser-results',{recursive:true});
 writeFileSync('browser-results/media-staging-http.json',JSON.stringify({status:cases.length===6?'PASS':'FAIL',cases,transport:'Actual loopback HTTP and disposable authenticated rclone S3 server',productionWrites:false,accountCredentialsUsed:false,cloudflareConditionalWriteProof:'Official R2 contract plus injected/unit rejection cases; no real Cloudflare PUT performed',serverStopped:true,tempRemoved:!existsSync(directory)},null,2)+'\n');
 assert.equal(cases.length,6);
});
