// An explicit dispatch authorizes ONE immutable, already approved content revision.
// Production still runs the complete existing pipeline; no Cloudflare key here.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const repo='bostnmike/TLPT-poker';
export function inspectChecks(checks){
 if(checks.length>=100)throw Error('Too many checks to establish a complete approval');
 const latest=new Map();
 for(const check of checks){
  const key=`${check.app?.slug}:${check.name}`;
  if(!latest.has(key)||check.id>latest.get(key).id)latest.set(key,check);
 }
 for(const name of ['audit','Quality gate routing and release safety']){
  const check=latest.get(`github-actions:${name}`);
  if(!check)return false;
  if(check.status==='completed'&&check.conclusion!=='success')throw Error(`Required check did not pass: ${name}`);
 }
 for(const check of latest.values()){
  if(check.status!=='completed')return false;
  if(!['success','skipped'].includes(check.conclusion))throw Error(`Check did not pass: ${check.name}`);
 }
 return true;
}
export function validatePr(pr,number,approvedHead){
 if(!Number.isSafeInteger(number)||number<1||!/^[a-f0-9]{40}$/.test(approvedHead||''))throw Error('Provide a PR number and full approved head commit');
 if(pr.number!==number||pr.state!=='open'||pr.draft||pr.merged)throw Error('Approved PR must still be open and ready for publication');
 if(pr.head?.sha!==approvedHead)throw Error('Approved content changed; this dispatch cannot approve the new revision');
 if(pr.base?.ref!=='main'||pr.base?.repo?.full_name!==repo||pr.head?.repo?.full_name!==repo)throw Error('Only same-repository main PRs can use approved publication');
 if(pr.mergeable===false)throw Error('Resolve merge conflicts before queuing publication');
}
export async function requireWebsiteScope(api,number){
 for(let page=1;page<=30;page++){
  const files=await api(`pulls/${number}/files?per_page=100&page=${page}`);
  for(const file of files){
   for(const name of [file.filename,file.previous_filename].filter(Boolean)){
    if(/^(?:rsvp|cashier)\//.test(name)||/^\.github\/workflows\/(?:rsvp|cashier|app-compatibility)/.test(name))throw Error('RSVP/Cashier changes belong to their app owners and publishers, not the website queue');
   }
  }
  if(files.length<100)return;
 }
 throw Error('PR file inventory exceeds the bounded website approval review');
}
export async function ready(api,number,approvedHead){
 const pr=await api(`pulls/${number}`);validatePr(pr,number,approvedHead);
 await requireWebsiteScope(api,number);
 const main=(await api('commits/main')).sha;
 const comparison=await api(`compare/${main}...${approvedHead}`);
 if(!['ahead','identical'].includes(comparison.status))throw Error('Approved branch must include current main; refresh and check the branch before queuing');
 const runs=await api(`commits/${approvedHead}/check-runs?per_page=100`);
 if(runs.total_count>=100)throw Error('Too many checks to establish a complete approval');
 return {pass:pr.mergeable===true&&inspectChecks(runs.check_runs),base:main};
}
export async function mergeAndDispatch(api,number,approvedHead,base){
 // Fresh content/base/check checks immediately before the irreversible merge.
 const confirmation=await ready(api,number,approvedHead);
 if(!confirmation.pass||confirmation.base!==base)throw Error('Content, checks or main changed before merge; publication held');
 const merged=await api(`pulls/${number}/merge`,'PUT',{sha:approvedHead,merge_method:'merge'});
 if(!merged.merged||!/^[a-f0-9]{40}$/.test(merged.sha||''))throw Error('GitHub did not confirm the approved merge');
 // GITHUB_TOKEN-created merges do not trigger push workflows; dispatch explicitly.
 await api('actions/workflows/tlpt-update.yml/dispatches','POST',{ref:'main'});
 return merged.sha;
}
export function githubApi(token,fetcher=fetch){
 if(!token)throw Error('The repository workflow token is required');
 return async(path,method='GET',body)=>{
  const response=await fetcher(`https://api.github.com/repos/${repo}/${path}`,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error(`GitHub publication operation failed (HTTP ${response.status})`);
  return response.status===204?null:response.json();
 };
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [numberString,approvedHead]=process.argv.slice(2),number=Number(numberString),api=githubApi(process.env.GH_TOKEN);
  if(process.argv.length!==4)throw Error('Usage: publish-approved-pr.mjs PR_NUMBER APPROVED_HEAD_SHA');
  const deadline=Date.now()+30*60*1000;
  let state;
  do{
   state=await ready(api,number,approvedHead);
   if(state.pass)break;
   if(Date.now()>=deadline)throw Error('Approved checks are still pending; no merge was performed');
   await new Promise(resolve=>setTimeout(resolve,30000));
  }while(true);
  const merged=await mergeAndDispatch(api,number,approvedHead,state.base);
  console.log(`Approved PR ${number} merged as ${merged}; complete Cloudflare pipeline dispatched. Live publication is confirmed only by that pipeline's verified release receipt.`);
 }catch(error){console.error(error.message);process.exitCode=1;}
}
