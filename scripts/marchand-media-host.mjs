import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,join} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const origin='https://media.tlpt.org/';
export function mediaInventory(local,library){
 if(library.baseUrl!==origin)throw Error('Current library must use the canonical Cloudflare media origin');
 const entries={...local};
 for(const [name,expected] of Object.entries(library.assets)){
  if(name in entries)throw Error('Media inventories overlap: '+name);
  entries[name]=expected;
 }
 for(const [name,expected] of Object.entries(entries)){
  if(!/^images\/(?:pucks|marchand-games)\/[A-Za-z0-9._/-]+\.(?:webp|png|jpg|jpeg)$/.test(name)||name.split('/').includes('..'))throw Error('Unsafe media inventory path');
  if(!Number.isSafeInteger(expected.bytes)||expected.bytes<=0||expected.bytes>32*1024*1024||!/^[a-f0-9]{64}$/.test(expected.sha256))throw Error('Invalid media size/hash');
 }
 return entries;
}
export async function verifyMediaHost(inventory,fetcher=fetch){
 const entries=Object.entries(inventory),results=new Array(entries.length);let cursor=0;
 await Promise.all(Array.from({length:Math.min(8,entries.length)},async()=>{
  while(cursor<entries.length){
   const index=cursor++,[name,expected]=entries[index];
   try{
    const response=await fetcher(origin+name+'?verified='+expected.sha256.slice(0,16),{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(60000)});
    if(response.status!==200)throw Error('HTTP '+response.status);
    if(response.url&&new URL(response.url).origin!==new URL(origin).origin)throw Error('Unexpected media origin');
    const body=Buffer.from(await response.arrayBuffer());
    if(body.length!==expected.bytes||createHash('sha256').update(body).digest('hex')!==expected.sha256)throw Error('Approved media bytes do not match');
    results[index]={path:name,pass:true};
   }catch(error){results[index]={path:name,pass:false,error:error.message};}
  }
 }));
 return {status:results.every(r=>r.pass)?'PASS':'FAIL',total:results.length,passed:results.filter(r=>r.pass).length,results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const local=JSON.parse(readFileSync(join(root,'scripts/marchand-external-media.json'))),library=JSON.parse(readFileSync(join(root,'data/marchand-photo-library.json')));
  const report=await verifyMediaHost(mediaInventory(local,library));
  mkdirSync(join(root,'browser-results'),{recursive:true});writeFileSync(join(root,'browser-results/marchand-media-host.json'),JSON.stringify(report,null,2)+'\n');
  console.log(`${report.status}: ${report.passed}/${report.total} registered Cloudflare media objects match approved bytes.`);
  for(const row of report.results.filter(r=>!r.pass).slice(0,20))console.error(row.path+': '+row.error);
  if(report.status!=='PASS')process.exitCode=1;
 }catch(error){console.error(error.message);process.exitCode=1;}
}
