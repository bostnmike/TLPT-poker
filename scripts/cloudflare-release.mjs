// Publish only the two checked static packages to the existing Cloudflare projects.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,lstatSync,readdirSync,appendFileSync} from 'node:fs';
import {resolve,join,relative,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {registrationPage} from '../registration-domain/build.mjs';

const SOURCE_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CONFIG=join(SOURCE_ROOT,'cloudflare-pages.json');
export const MANIFEST='.cloudflare-release.json';
const SHA=/^[a-f0-9]{40}$/;
const fail=message=>{throw Error(message);};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function pinnedConfig(config=JSON.parse(readFileSync(CONFIG,'utf8'))){
 const expected={schemaVersion:1,accountId:'4d5ea071300fa71b8fa947c06d8ba314',branch:'main',wranglerVersion:'4.158.0',projects:{main:{name:'tlpt-site',directory:'.site-release',hosts:['tlpt.org','www.tlpt.org']},registration:{name:'tlpt-registration',directory:'.registration-release',hosts:['register.tlpt.org']}}};
 if(JSON.stringify(config)!==JSON.stringify(expected))fail('Cloudflare publishing requires the pinned existing account, static projects, hosts and tooling.');
 return config;
}

function inventory(directory){
 if(!lstatSync(directory).isDirectory()||lstatSync(directory).isSymbolicLink())fail('Release package must be a real directory.');
 const files=[];
 function walk(folder){for(const entry of readdirSync(folder,{withFileTypes:true})){
  const path=join(folder,entry.name),stat=lstatSync(path);
  if(stat.isSymbolicLink())fail('Release packages cannot contain symlinks.');
  if(stat.isDirectory())walk(path);
  else if(stat.isFile())files.push({path:relative(directory,path).split('\\').join('/'),bytes:stat.size,sha256:digest(readFileSync(path))});
  else fail('Unsupported release file type.');
 }}
 walk(directory);
 return files.sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
}

function publicPolicy(names){
 // Use the packager's one authoritative public-path policy, never a broader copy.
 const command="import json,runpy,sys;sys.path.insert(0,'scripts');p=runpy.run_path('scripts/package-site.py')['public_path'];names=json.load(sys.stdin);print(json.dumps([n for n in names if not p(n)]))";
 const rejected=JSON.parse(execFileSync('python3',['-c',command],{cwd:SOURCE_ROOT,input:JSON.stringify(names),encoding:'utf8'}));
 if(rejected.length)fail('Package includes paths outside the public packaging policy.');
 if(names.some(name=>/(^|\/)(?:_worker\.js|_routes\.json|functions)(?:\/|$)/.test(name)))fail('Static releases cannot include Pages Functions.');
}

export function inspectPackages(root,source,config=pinnedConfig()){
 pinnedConfig(config);if(!SHA.test(source||''))fail('A full checked source revision is required.');
 const main=join(root,config.projects.main.directory),reg=join(root,config.projects.registration.directory);
 const mainFiles=inventory(main),registrationFiles=inventory(reg);
 const content=mainFiles.filter(f=>f.path!=='release.json');publicPolicy(content.map(f=>f.path));
 const receipt=JSON.parse(readFileSync(join(main,'release.json'),'utf8'));
 const hash=createHash('sha256');for(const file of content)hash.update(Buffer.from(file.path+'\0')).update(Buffer.from(file.sha256,'hex'));
 if(receipt.sourceRevision!==source||receipt.publicFileCount!==content.length||receipt.contentSha256!==hash.digest('hex'))fail('Main package receipt does not match the exact checked files/source.');
 const names=['.nojekyll','404.html','CNAME','index.html','register.html','robots.txt','source-revision.txt'].sort();
 if(JSON.stringify(registrationFiles.map(f=>f.path).sort())!==JSON.stringify(names))fail('Registration package inventory is not the approved static file set.');
 const expected=registrationPage(readFileSync(join(main,'register.html'),'utf8'));
 if(['index.html','register.html'].some(name=>readFileSync(join(reg,name),'utf8')!==expected))fail('Registration form differs from the approved main-site form.');
 const expected404=readFileSync(join(main,'404.html'),'utf8').replace('<head>','<head>\n  <base href="https://tlpt.org/" />');
 const exact={'404.html':expected404,'CNAME':'register.tlpt.org\n','.nojekyll':'','robots.txt':'User-agent: *\nDisallow: /\n','source-revision.txt':source+'\n'};
 for(const [name,value] of Object.entries(exact))if(readFileSync(join(reg,name),'utf8')!==value)fail('Registration marker, route or privacy policy differs from its checked source.');
 return {schemaVersion:1,sourceRevision:source,config,mainReceipt:receipt,packages:{main:mainFiles,registration:registrationFiles}};
}

export function seal(root,source){
 const manifest=inspectPackages(root,source);writeFileSync(join(root,MANIFEST),JSON.stringify(manifest,null,2)+'\n');return manifest;
}
export function verify(root,source){
 const saved=JSON.parse(readFileSync(join(root,MANIFEST),'utf8')),current=inspectPackages(root,source);
 if(JSON.stringify(saved)!==JSON.stringify(current))fail('A release package changed after it was sealed for testing.');
 return current;
}

async function jsonResponse(fetcher,url,headers={}){
 const response=await fetcher(url,{headers,cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(15000)});
 if(!response.ok)fail(`Release verification could not read ${new URL(url).hostname} (HTTP ${response.status}).`);
 const text=await response.text();if(text.length>2000000)fail('Release verification response exceeded its bound.');
 return JSON.parse(text);
}
export async function preflight(token,fetcher=fetch,config=pinnedConfig()){
 pinnedConfig(config);if(!token)fail('The separate Pages-only CI credential is not configured.');
 for(const project of Object.values(config.projects)){
  const value=await jsonResponse(fetcher,`https://api.cloudflare.com/client/v4/accounts/${config.accountId}/pages/projects/${project.name}`,{Authorization:'Bearer '+token});
  const p=value.result;
  if(!value.success||p?.name!==project.name||p.production_branch!==config.branch||p.source||!project.hosts.every(host=>(p.domains||[]).includes(host)))fail('The existing Cloudflare project/domain/branch binding did not match. No project will be created.');
 }
 return true;
}
export async function currentHead(expected,token,repository,fetcher=fetch){
 if(!SHA.test(expected||'')||repository!=='bostnmike/TLPT-poker'||!token)fail('The exact checked main revision and repository credential are required.');
 const result=await jsonResponse(fetcher,`https://api.github.com/repos/${repository}/git/ref/heads/main`,{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'});
 if(!SHA.test(result.object?.sha||''))fail('GitHub main revision could not be verified.');
 return result.object.sha===expected;
}
export async function verifyLive(root,source,fetcher=fetch){
 const manifest=verify(root,source),config=manifest.config;
 for(const host of config.projects.main.hosts){
  const actual=await jsonResponse(fetcher,`https://${host}/release.json?revision=${source}`);
  for(const key of ['sourceRevision','publicFileCount','contentSha256'])if(actual[key]!==manifest.mainReceipt[key])fail('The live main/www release receipt is not the checked artifact.');
 }
 for(const path of ['app.js','style.css','register.js','register.css','data/player-metadata.json','data/events.json','data/generated/site-data.json','images/fw/gallery-manifest.json']){
  const expected=manifest.packages.main.find(f=>f.path===path);if(!expected)fail('A required runtime asset is absent from the checked artifact.');
  const response=await fetcher(`https://tlpt.org/${path}?release=${source}`,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(!response.ok||digest(Buffer.from(await response.arrayBuffer()))!==expected.sha256)fail('A live runtime asset differs from the checked source.');
 }
 return {sourceRevision:source,contentSha256:manifest.mainReceipt.contentSha256,hosts:[...config.projects.main.hosts,...config.projects.registration.hosts]};
}

export async function awaitLive(root,source,fetcher=fetch,wait=ms=>new Promise(done=>setTimeout(done,ms))){
 // Poll delivery propagation only. Never rerun a build, assertion suite or upload.
 verify(root,source);
 for(let attempt=0;attempt<6;attempt++){
  try{return await verifyLive(root,source,fetcher);}
  catch(error){if(attempt===5)throw error;await wait(10000);}
 }
}

function output(name,value){if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`${name}=${value}\n`);}
async function main(){
 const [command,...args]=process.argv.slice(2);const options={};for(let i=0;i<args.length;i+=2){if(!['--root','--source','--expected-head'].includes(args[i])||!args[i+1])fail('Use explicit release root/source/head arguments.');options[args[i]]=args[i+1];}
 const root=resolve(options['--root']||'.'),source=options['--source'];
 if(command==='seal'){seal(root,source);console.log('Sealed the two public static packages before browser tests.');}
 else if(command==='verify'){const m=verify(root,source);console.log(`Verified immutable public packages for ${m.sourceRevision}.`);}
 else if(command==='preflight'){verify(root,source);await preflight(process.env.CLOUDFLARE_API_TOKEN);console.log('Verified the two existing Cloudflare projects; no infrastructure changed.');}
 else if(command==='head'){const current=await currentHead(options['--expected-head'],process.env.GH_TOKEN,process.env.GITHUB_REPOSITORY);output('current',String(current));output('superseded',String(!current));console.log(current?'Checked main is current.':'A newer main superseded this artifact; publication is skipped.');}
 else if(command==='live'){const result=await awaitLive(root,source);writeFileSync(join(root,'publication-verification.json'),JSON.stringify(result,null,2)+'\n');console.log('Verified main/www receipts and exact live runtime assets.');}
 else fail('Use seal, verify, preflight, head or live.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.message);process.exitCode=1;});
