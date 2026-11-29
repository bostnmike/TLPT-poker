import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectChecks,validatePr,ready,mergeAndDispatch,requireWebsiteScope} from './publish-approved-pr.mjs';
const sha='a'.repeat(40),base='b'.repeat(40),repo={full_name:'bostnmike/TLPT-poker'};
const pr={number:1,state:'open',draft:false,merged:false,mergeable:true,head:{sha,repo},base:{ref:'main',repo}};
const checks=['audit','Quality gate routing and release safety','registration'].map((name,id)=>({id,name,app:{slug:'github-actions'},status:'completed',conclusion:'success'}));
test('content authorization is one frozen head, same repository and main target',()=>{
 validatePr(pr,1,sha);
 for(const changed of [{draft:true},{state:'closed'},{mergeable:false},{head:{...pr.head,sha:base}},{base:{...pr.base,ref:'other'}},{head:{...pr.head,repo:{full_name:'other/fork'}}}])assert.throws(()=>validatePr({...pr,...changed},1,sha));
 for(const [n,s] of [[0,sha],[1,'main'],[NaN,sha]])assert.throws(()=>validatePr(pr,n,s));
});
test('required checks cannot be skipped, spoofed, missing or failed',()=>{
 assert.equal(inspectChecks(checks),true);
 assert.equal(inspectChecks(checks.slice(1)),false);
 assert.equal(inspectChecks(checks.map(c=>c.name==='audit'?{...c,app:{slug:'other'}}:c)),false);
 for(const conclusion of ['failure','cancelled','skipped'])assert.throws(()=>inspectChecks(checks.map(c=>c.name==='audit'?{...c,conclusion}:c)));
 assert.equal(inspectChecks(checks.map(c=>c.name==='registration'?{...c,status:'in_progress',conclusion:null}:c)),false);
 assert.throws(()=>inspectChecks([...checks,{...checks[2],id:100,conclusion:'failure'}]));
});
function fakeApi({comparison='ahead',changedBase=false,failed=false}={}){
 const writes=[];let mains=0;
 return {writes,api:async(path,method='GET',body)=>{
  if(method!=='GET'){writes.push({path,method,body});return path.endsWith('/merge')?{merged:true,sha:'c'.repeat(40)}:null;}
  if(path==='pulls/1')return pr;
  if(path.startsWith('pulls/1/files?'))return [{filename:'marchand.js'}];
  if(path==='commits/main')return {sha:changedBase&&mains++>0?'d'.repeat(40):base};
  if(path.startsWith('compare/'))return {status:comparison};
  if(path.includes('/check-runs'))return {total_count:checks.length,check_runs:failed?checks.map(c=>({...c,conclusion:'failure'})):checks};
  throw Error('Unexpected API path');
 }};
}
test('a branch missing current main is held before any write',async()=>{
 const f=fakeApi({comparison:'diverged'});await assert.rejects(()=>ready(f.api,1,sha),/include current main/);assert.deepEqual(f.writes,[]);
});
test('app source, app workflows and renamed app files stay with their separate publishers',async()=>{
 for(const file of [{filename:'rsvp/src/index.ts'},{filename:'cashier/lib/players.mjs'},{filename:'.github/workflows/rsvp-checks.yml'},{filename:'.github/workflows/cashier-checks.yml'},{filename:'.github/workflows/app-compatibility.yml'},{filename:'scripts/moved.mjs',previous_filename:'rsvp/old.mjs'}])await assert.rejects(()=>requireWebsiteScope(async()=>[file],1),/app owners/);
 await requireWebsiteScope(async()=>[{filename:'registration-domain/index.html'},{filename:'data/marchand-photos.json'}],1);
});
test('fresh checks authorize only the exact head; bot merge explicitly dispatches real publisher',async()=>{
 const f=fakeApi();assert.equal(await mergeAndDispatch(f.api,1,sha,base),'c'.repeat(40));
 assert.deepEqual(f.writes,[{path:'pulls/1/merge',method:'PUT',body:{sha,merge_method:'merge'}},{path:'actions/workflows/tlpt-update.yml/dispatches',method:'POST',body:{ref:'main'}}]);
 const failed=fakeApi({failed:true});await assert.rejects(()=>mergeAndDispatch(failed.api,1,sha,base));assert.deepEqual(failed.writes,[]);
});
test('main advancement holds publication rather than approving a different source',async()=>{
 const f=fakeApi({changedBase:true});await ready(f.api,1,sha);
 await assert.rejects(()=>mergeAndDispatch(f.api,1,sha,base),/changed before merge/);assert.deepEqual(f.writes,[]);
});
test('queue is explicit, main-only and has no Cloudflare secret or direct deployment route',()=>{
 const text=readFileSync(new URL('../.github/workflows/publish-approved.yml',import.meta.url),'utf8');
 assert.match(text,/workflow_dispatch:/);assert.match(text,/github.ref == 'refs\/heads\/main'/);
 assert.doesNotMatch(text,/pull_request_target:|pull_request:|secrets\.|wrangler|pages deploy/);
 assert.match(text,/persist-credentials: false/);assert.match(text,/approved_head:/);
});
