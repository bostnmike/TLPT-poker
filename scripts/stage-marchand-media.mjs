// Trusted main-branch uploader. Candidate revisions supply data/bytes, never code.
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mediaInventory,origin} from './marchand-media-host.mjs';

export const account='4d5ea071300fa71b8fa947c06d8ba314';
export const bucket='tlpt-marchand-public-media';
const siteRepo='bostnmike/TLPT-poker',libraryRepo='bostnmike/marchand-puck-images';
const hash=body=>createHash('sha256').update(body).digest('hex');
const hmac=(key,value)=>createHmac('sha256',key).update(value).digest();
const shaPattern=/^[a-f0-9]{40}$/;
export function requireRevision(value){
 if(!shaPattern.test(value||''))throw Error('Both approved source revisions must be full lowercase Git commit hashes');
 return value;
}
export async function readBounded(response,limit){
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw Error('Response exceeds registered size');
 const chunks=[];let size=0;
 for await(const chunk of response.body||[]){size+=chunk.length;if(size>limit){throw Error('Response exceeds registered size');}chunks.push(chunk);}
 return Buffer.concat(chunks);
}
async function request(url,options,fetcher){
 const response=await fetcher(url,{...options,redirect:'manual',signal:AbortSignal.timeout(60000)});
 if(response.url&&new URL(response.url).origin!==new URL(url).origin)throw Error('Unexpected response origin');
 return response;
}
async function sourceFile(repo,revision,path,fetcher,limit){
 const response=await request(`https://raw.githubusercontent.com/${repo}/${revision}/${path}`,{},fetcher);
 if(response.status!==200)throw Error(`Pinned source unavailable: ${path} (HTTP ${response.status})`);
 return readBounded(response,limit);
}
export async function loadApproved(source,library,fetcher=fetch){
 requireRevision(source);requireRevision(library);
 const [localBytes,siteBytes,libraryBytes,...referenceBytes]=await Promise.all([
  sourceFile(siteRepo,source,'scripts/marchand-external-media.json',fetcher,5*1024*1024),
  sourceFile(siteRepo,source,'data/marchand-photo-library.json',fetcher,5*1024*1024),
  sourceFile(libraryRepo,library,'assets.json',fetcher,5*1024*1024),
  ...['data/marchand-photos.json','data/marchand-game-photos.json','data/marchand-stories.json'].map(p=>sourceFile(siteRepo,source,p,fetcher,5*1024*1024))
 ]);
 const local=JSON.parse(localBytes),site=JSON.parse(siteBytes),archive=JSON.parse(libraryBytes);
 if(!isDeepStrictEqual(site.assets,archive.assets))throw Error('Pinned website and image-library inventories disagree');
 const inventory=mediaInventory(local,site),entries=Object.entries(inventory);
 if(entries.some(([p])=>p.split('/').some(segment=>!segment||segment==='.'||segment==='..')))throw Error('Noncanonical object path');
 if(!entries.length||entries.length>20000||entries.reduce((sum,[,v])=>sum+v.bytes,0)>8*1024**3)throw Error('Registered collection exceeds automatic staging limits');
 return {source,library,inventory,local,references:referenceBytes.map(bytes=>JSON.parse(bytes))};
}
function matches(body,expected){return body.length===expected.bytes&&hash(body)===expected.sha256;}
export async function requireCurrentUploader(trusted,token,fetcher=fetch){
 requireRevision(trusted);
 if(!token)throw Error('Trusted uploader needs the repository read token');
 const response=await request('https://api.github.com/repos/bostnmike/TLPT-poker/commits/main',{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'}},fetcher);
 if(response.status!==200||JSON.parse(await readBounded(response,1024*1024)).sha!==trusted)throw Error('Trusted uploader is superseded; no new objects may be written');
}
export function publishedUrls(approved,paths,siteAliases=false){
 const urls=new Map(paths.map(path=>[origin+path,path]));
 const selected=new Set(paths);
 const visit=value=>{
  if(typeof value==='string'&&/^(?:images\/|https?:\/\/)/.test(value)){
   const url=new URL(value,'https://tlpt.org/');
   const path=url.pathname.replace(/^\//,'');
   if(selected.has(path)&&['https://tlpt.org',new URL(origin).origin].includes(url.origin)){
    urls.set(origin+path+url.search,path);
    if(siteAliases&&url.origin==='https://tlpt.org')urls.set(url.href,path);
   }
  }else if(Array.isArray(value)){for(const item of value)visit(item);}
  else if(value&&typeof value==='object'){for(const item of Object.values(value))visit(item);}
 };
 for(const document of approved.references||[])visit(document);
 return urls;
}
export async function verifyPublishedUrls(approved,paths,fetcher=fetch,siteAliases=false){
 const urls=[...publishedUrls(approved,paths,siteAliases)];let cursor=0;
 await Promise.all(Array.from({length:Math.min(8,urls.length)},async()=>{
  while(cursor<urls.length){
   const [url,path]=urls[cursor++];
   let response=await request(url,{cache:'no-store'},fetcher);
   if(new URL(url).origin==='https://tlpt.org'){
    const target=origin+path+new URL(url).search;
    if(response.status!==307||response.headers.get('location')!==target)throw Error(`Site media redirect differs from approved R2 destination: ${path}`);
    response=await request(target,{cache:'no-store'},fetcher);
   }
   if(response.status!==200||!matches(await readBounded(response,approved.inventory[path].bytes),approved.inventory[path]))throw Error(`Actual published media URL is not verified: ${path}; delivery cache must be reconciled before site publication`);
  }
 }));
 return urls.length;
}
export async function planApproved(approved,fetcher=fetch){
 const entries=Object.entries(approved.inventory),results=new Array(entries.length),nonce=randomUUID();let cursor=0;
 await Promise.all(Array.from({length:Math.min(8,entries.length)},async()=>{
  while(cursor<entries.length){
   const index=cursor++,[path,expected]=entries[index];
   const response=await request(`${origin}${path}?staging=${nonce}&sha=${expected.sha256}`,{cache:'no-store'},fetcher);
   if(response.status===404){results[index]={path,missing:true};continue;}
   if(response.status!==200||!matches(await readBounded(response,expected.bytes),expected))throw Error(`Existing public object does not match approved bytes: ${path}`);
   results[index]={path,missing:false};
  }
 }));
 const missing=results.filter(row=>row.missing).map(row=>row.path);
 if(missing.length>100||missing.reduce((sum,p)=>sum+approved.inventory[p].bytes,0)>256*1024**2)throw Error('New upload batch exceeds 100 images / 256 MiB; split the approved batch');
 return {total:entries.length,existing:entries.length-missing.length,missing};
}
export async function prepareMissing(approved,plan,fetcher=fetch){
 // Verify the complete upload set before the first write. Raw/master paths cannot enter it.
 const bodies=new Map();
 for(const path of plan.missing){
  const local=Object.hasOwn(approved.local,path),repo=local?siteRepo:libraryRepo,revision=local?approved.source:approved.library;
  const body=await sourceFile(repo,revision,path,fetcher,approved.inventory[path].bytes);
  if(!matches(body,approved.inventory[path]))throw Error(`Pinned source bytes do not match inventory: ${path}`);
  bodies.set(path,body);
 }
 return bodies;
}
export function signedRequest(method,path,body,credentials,now=new Date()){
 if(!['HEAD','GET','PUT'].includes(method)||!/^images\/(?:pucks|marchand-games)\/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g)$/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Unapproved object operation or path');
 const host=`${account}.r2.cloudflarestorage.com`,uri=`/${bucket}/${path}`;
 const date=now.toISOString().replace(/[:-]|\.\d{3}/g,''),day=date.slice(0,8),payload=hash(body);
 const headers={host,'x-amz-content-sha256':payload,'x-amz-date':date};
 if(credentials.sessionToken)headers['x-amz-security-token']=credentials.sessionToken;
 if(method==='PUT'){
  headers['if-none-match']='*';
  headers['content-type']=path.endsWith('.webp')?'image/webp':path.endsWith('.png')?'image/png':'image/jpeg';
  headers['cache-control']='public, max-age=31536000, immutable';
 }
 const names=Object.keys(headers).sort(),signed=names.join(';');
 const canonical=[method,uri,'',names.map(n=>`${n}:${headers[n]}\n`).join(''),signed,payload].join('\n');
 const scope=`${day}/auto/s3/aws4_request`,stringToSign=['AWS4-HMAC-SHA256',date,scope,hash(canonical)].join('\n');
 const key=hmac(hmac(hmac(hmac('AWS4'+credentials.secretAccessKey,day),'auto'),'s3'),'aws4_request');
 headers.Authorization=`AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${hmac(key,stringToSign).toString('hex')}`;
 return {url:`https://${host}${uri}`,options:{method,headers,...(method==='PUT'?{body}:{})}};
}
export function r2Client(credentials,fetcher=fetch){
 if(!credentials.accessKeyId||!credentials.secretAccessKey)throw Error('The separate bucket-only publishing connection is not installed');
 return async(method,path,body=Buffer.alloc(0))=>{
  const signed=signedRequest(method,path,body,credentials);
  return request(signed.url,signed.options,fetcher);
 };
}
export async function uploadMissing(approved,plan,bodies,r2,progress=()=>{},beforeWrite=async()=>{}){
 const uploaded=[];
 for(const path of plan.missing){
  const head=await r2('HEAD',path);
  if(head.status===200){
   const existing=await r2('GET',path);
   if(existing.status!==200||!matches(await readBounded(existing,approved.inventory[path].bytes),approved.inventory[path]))throw Error(`Existing bucket object conflicts; no overwrite permitted: ${path}`);
   progress({path,attempt:'NOT_NEEDED',acceptance:'EXISTING',readback:'VERIFIED'});
   continue;
  }
  if(head.status!==404)throw Error(`Bucket check failed: ${path} (HTTP ${head.status})`);
  await beforeWrite();
  progress({path,attempt:'STARTED',acceptance:'UNKNOWN',readback:'PENDING'});
  const response=await r2('PUT',path,bodies.get(path));
  if(response.status<200||response.status>=300){progress({path,attempt:'COMPLETED',acceptance:'REJECTED',httpStatus:response.status,readback:'NOT_ATTEMPTED'});throw Error(`Create-only upload did not succeed: ${path} (HTTP ${response.status}); no retry or overwrite`);}
  progress({path,attempt:'COMPLETED',acceptance:'ACCEPTED',readback:'PENDING'});
  try{
   const saved=await r2('GET',path);
   if(saved.status!==200||!matches(await readBounded(saved,approved.inventory[path].bytes),approved.inventory[path]))throw Error('Readback mismatch');
  }catch{
   progress({path,attempt:'COMPLETED',acceptance:'ACCEPTED',readback:'FAILED'});
   throw Error(`Uploaded bucket bytes did not verify: ${path}`);
  }
  uploaded.push(path);
  progress({path,attempt:'COMPLETED',acceptance:'ACCEPTED',readback:'VERIFIED'});
 }
 return uploaded;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let receipt;
 const save=()=>{mkdirSync('browser-results',{recursive:true});writeFileSync('browser-results/media-staging.json',JSON.stringify(receipt,null,2)+'\n');};
 try{
  const [mode,source,library]=process.argv.slice(2);
  if(!['plan','stage'].includes(mode)||process.argv.length!==5)throw Error('Usage: stage-marchand-media.mjs plan|stage APPROVED_SITE_SHA APPROVED_LIBRARY_SHA');
  const approved=await loadApproved(source,library),plan=await planApproved(approved);
  const bodies=await prepareMissing(approved,plan);
  receipt={status:'READY',mode,sourceRevision:source,libraryRevision:library,trustedUploader:process.env.TRUSTED_UPLOADER||null,total:plan.total,existing:plan.existing,missing:plan.missing,uploaded:[],attempts:{},publicVerified:false,overwrites:0,deletions:0};save();
  let uploaded=[];
  if(mode==='stage'){
   const beforeWrite=()=>requireCurrentUploader(process.env.TRUSTED_UPLOADER,process.env.GH_TOKEN);
   await beforeWrite();
   const r2=r2Client({accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY,sessionToken:process.env.R2_SESSION_TOKEN});
   const probe=Object.keys(approved.inventory).find(p=>!plan.missing.includes(p))||plan.missing[0];
   const connection=await r2('HEAD',probe);
   if(connection.status!==(plan.missing.includes(probe)?404:200))throw Error('Bucket-only publishing connection verification failed');
   uploaded=await uploadMissing(approved,plan,bodies,r2,event=>{receipt.attempts[event.path]=event;receipt.status='UPLOADING';if(event.acceptance==='ACCEPTED'&&event.readback==='VERIFIED')receipt.uploaded.push(event.path);save();},beforeWrite);
   const final=await planApproved(approved);
   if(final.missing.length)throw Error('Public Cloudflare delivery is not verified; website publication must remain blocked');
   await verifyPublishedUrls(approved,Object.keys(approved.inventory),fetch,true);
  }
  receipt={...receipt,status:'PASS',uploaded,r2DestinationsVerified:mode==='stage',siteAliases:mode==='stage'?'VERIFIED_ACTUAL_URLS':'NOT_CHECKED_BY_PLAN',publicVerified:mode==='stage'};save();
  console.log(`${mode}: ${plan.existing}/${plan.total} already verified; ${plan.missing.length} approved missing; ${uploaded.length} uploaded. No overwrite/deletion.`);
 }catch(error){if(receipt){receipt.status='FAIL';receipt.error=error.message;save();}console.error(error.message);process.exitCode=1;}
}
