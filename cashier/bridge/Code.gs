/* TLPT payment reader: legacy default stays active until an explicit, tested cutover. */
const LEGACY_REGISTER_ORIGIN='https://tlpt-cash-register-oct24.blanchettemr.chatgpt.site';
const RECEIPT_QUERY='from:venmo.com {subject:"paid you" subject:"to your Venmo account"}';
const PAYPAL_QUERY='from:service@paypal.com {subject:"sent you" subject:"got money"}';
function header_(m,name){return ((m.payload.headers||[]).find(x=>x.name.toLowerCase()===name.toLowerCase())||{}).value||'';}
function decodePart_(part){if(!part.body||!part.body.data)return '';try{if(Array.isArray(part.body.data))return Utilities.newBlob(part.body.data).getDataAsString('UTF-8');const raw=String(part.body.data).replace(/\s/g,'');return Utilities.newBlob(Utilities.base64DecodeWebSafe(raw+'='.repeat((4-raw.length%4)%4))).getDataAsString('UTF-8');}catch{return '';}}
function htmlText_(html){
 return String(html).slice(0,250000).replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<!--[^]*?-->/g,'').replace(/<br\b[^>]*>|<\/(?:p|div|td|tr|table|li|h[1-6])\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,entity)=>{
  const key=entity.toLowerCase(),named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};if(key[0]!=='#')return named[key];const n=key[1]==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
 }).split(/\r?\n/).map(line=>line.trim()).filter(Boolean).join('\n');
}
function mimeText_(part,mime){return (part.mimeType===mime?decodePart_(part):'')+'\n'+(part.parts||[]).map(p=>mimeText_(p,mime)).join('\n');}
function plainText_(part){const plain=mimeText_(part,'text/plain').trim();return plain||htmlText_(mimeText_(part,'text/html'));}
function receipt_(m){const auth=(m.payload.headers||[]).find(x=>x.name.toLowerCase()==='authentication-results'&&/^mx\.google\.com;/i.test(x.value.trim()));return {id:m.id,internalDate:m.internalDate,from:header_(m,'From'),subject:header_(m,'Subject'),authenticationResults:auth?auth.value:'',body:plainText_(m.payload).slice(0,30000)};}
function registerOrigin_(value){const origin=String(value||'').replace(/\/$/,'');if(!/^https:\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*\.workers\.dev|cashier(?:-staging)?\.tlpt\.org|tlpt-cash-register-oct24\.blanchettemr\.chatgpt\.site)$/.test(origin))throw new Error('Use the exact HTTPS cashier origin, without a path or query.');return origin;}
function requestRegister_(origin,token,sitesToken,messages,mode,readerUrl){
 origin=registerOrigin_(origin);if(!token)throw new Error('Reader import key has not been configured.');
 const headers={'X-Register-Token':token};
 if(origin===LEGACY_REGISTER_ORIGIN){if(!sitesToken)throw new Error('Existing Sites connection key is missing.');headers['OAI-Sites-Authorization']='Bearer '+sitesToken;}
 else if(token.length<32)throw new Error('Use a separate Cloudflare import key of at least 32 characters.');
 const response=UrlFetchApp.fetch(origin+'/api/import',{method:'post',contentType:'application/json',followRedirects:false,muteHttpExceptions:true,headers,payload:JSON.stringify({messages,mode:mode||'live',readerMode:'rolling',readerUrl})});
 if(response.getResponseCode()!==200)throw new Error('Register request failed ('+response.getResponseCode()+'). No receipts marked processed.');
 const result=JSON.parse(response.getContentText());if(!result.ok)throw new Error('Register did not confirm the request.');return result;
}
function sendBatch_(messages,mode){
 const p=PropertiesService.getScriptProperties(),origin=p.getProperty('REGISTER_ORIGIN')||LEGACY_REGISTER_ORIGIN;
 const result=requestRegister_(origin,p.getProperty('IMPORT_TOKEN'),p.getProperty('SITES_ACCESS_TOKEN'),messages,mode);
 // Secondary intake is independent: failure never changes primary acknowledgments.
 const shadow=p.getProperty('SHADOW_REGISTER_ORIGIN');
 if(shadow&&shadow!==origin){try{requestRegister_(shadow,p.getProperty('SHADOW_IMPORT_TOKEN'),null,messages.filter(message=>!/(?:<|\s|^)service@paypal\.com>?$/i.test(message.from)),mode);}catch{console.log('Secondary cashier check failed; the current register remains active.');}}
 return result;
}
function checkShadowConnection(){const p=PropertiesService.getScriptProperties();requestRegister_(p.getProperty('SHADOW_REGISTER_ORIGIN'),p.getProperty('SHADOW_IMPORT_TOKEN'),null,[],'connection-test');console.log('Secondary cashier connection verified. Current reader target unchanged.');}
function promoteCloudflareReader(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw new Error('Reader is busy; try the cutover again.');
 try{
  const p=PropertiesService.getScriptProperties(),target='https://tlpt-cashier-staging.tlpt-bostnmike.workers.dev';
  const current=p.getProperty('REGISTER_ORIGIN')||LEGACY_REGISTER_ORIGIN;
  if(current===target){requestRegister_(target,p.getProperty('IMPORT_TOKEN'),null,[],'connection-test');console.log('Cloudflare is already the primary register. Existing timer and processed IDs unchanged.');return;}
  if(current!==LEGACY_REGISTER_ORIGIN||p.getProperty('SHADOW_REGISTER_ORIGIN')!==target)throw new Error('Expected the verified legacy primary and Cloudflare secondary. No settings changed.');
  const token=p.getProperty('SHADOW_IMPORT_TOKEN');
  requestRegister_(target,token,null,[],'connection-test');
  // Move existing credentials inside Google; never return or log their values.
  p.setProperties({PREVIOUS_REGISTER_ORIGIN:current,PREVIOUS_IMPORT_TOKEN:p.getProperty('IMPORT_TOKEN'),REGISTER_ORIGIN:target,IMPORT_TOKEN:token});
  p.deleteProperty('SHADOW_REGISTER_ORIGIN');p.deleteProperty('SHADOW_IMPORT_TOKEN');
  console.log('Cloudflare is now the primary register. Previous connection retained privately for rollback. Existing timer and processed IDs unchanged.');
 }finally{lock.releaseLock();}
}
function verifyShadowReceiptFormat(){
 const p=PropertiesService.getScriptProperties(),list=Gmail.Users.Messages.list('me',{q:'in:anywhere '+RECEIPT_QUERY,maxResults:5});
 if(!(list.messages||[]).length){console.log('No genuine received-payment emails found. Format remains unverified.');return;}
 const samples=list.messages.map(x=>receipt_(Gmail.Users.Messages.get('me',x.id,{format:'full'})));
 console.log(JSON.stringify(requestRegister_(p.getProperty('SHADOW_REGISTER_ORIGIN'),p.getProperty('SHADOW_IMPORT_TOKEN'),null,samples,'receipt-test').diagnostics,null,2));console.log('Dry run only. Neither register’s payment records were changed.');
}
function diagnoseVenmoEmails(){const list=Gmail.Users.Messages.list('me',{q:'in:anywhere from:venmo.com',maxResults:30});const samples=(list.messages||[]).map(x=>receipt_(Gmail.Users.Messages.get('me',x.id,{format:'metadata'})));console.log(JSON.stringify(samples.map(x=>({subject:x.subject,from:x.from,date:new Date(Number(x.internalDate)).toISOString(),gmailAuthenticated:/dkim=pass/.test(x.authenticationResults)})),null,2));console.log('Venmo emails: '+samples.length+'; payment subjects: '+samples.filter(x=>/paid you/i.test(x.subject)).length+'.');}
function checkConnection(){sendBatch_([],'connection-test');console.log('Default register connection verified. No payment records were created.');}
function verifyReceiptFormat(){const list=Gmail.Users.Messages.list('me',{q:'in:anywhere '+RECEIPT_QUERY+' newer_than:14d',maxResults:30});if(!(list.messages||[]).length){console.log('No genuine received-payment emails found. Format remains unverified.');return;}const samples=list.messages.map(x=>receipt_(Gmail.Users.Messages.get('me',x.id,{format:'full'})));console.log(JSON.stringify(sendBatch_(samples,'receipt-test').diagnostics,null,2));console.log('Dry run only. No payment records or totals were changed.');}
function verifyPayPalReceiptFormat(){
 const list=Gmail.Users.Messages.list('me',{q:'in:anywhere -in:spam '+PAYPAL_QUERY+' newer_than:14d',includeSpamTrash:true,maxResults:20});
 const samples=(list.messages||[]).map(item=>receipt_(Gmail.Users.Messages.get('me',item.id,{format:'full'})));
 if(!samples.length){console.log('No incoming PayPal emails found to verify.');return;}
 const result=sendBatch_(samples,'receipt-test');
 const reasons={};
 result.diagnostics.filter(row=>!row.accepted).forEach(row=>{reasons[row.reason]=(reasons[row.reason]||0)+1;});
 console.log('Rejected by reason: '+JSON.stringify(reasons)+'; empty text: '+samples.filter(m=>!m.body).length);
 console.log('PayPal receipt format accepted for '+result.diagnostics.filter(row=>row.accepted).length+' of '+samples.length+' candidates. No payment records created.');
}
function connectManualPaymentsCheck(){
 const properties=PropertiesService.getScriptProperties();
 const url=properties.getProperty('PAYMENT_READER_URL')||ScriptApp.getService().getUrl();
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{16,200}\/exec$/.test(url||''))throw new Error('Set PAYMENT_READER_URL to the published web app URL shown in Manage deployments.');
 requestRegister_(properties.getProperty('REGISTER_ORIGIN'),properties.getProperty('IMPORT_TOKEN'),null,[],'manual-check-config',url);
 console.log('Check Payments Now is connected. The automatic reader timer stays active.');
}
function manualCheckResult_(result){return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);}
function authorizedReaderCommand_(command,token){
 if(!command||!token||token.length<32||!['check','probe'].includes(command.action)||!Number.isSafeInteger(command.timestamp)||Math.abs(Date.now()/1000-command.timestamp)>45)return false;
 if(typeof command.nonce!=='string'||!(/^[a-f0-9-]{36}$/).test(command.nonce)||typeof command.signature!=='string'||!(/^[a-f0-9]{64}$/).test(command.signature))return false;
 const signed='tlpt.cashier.venmo-check.v1:'+command.action+':'+command.timestamp+':'+command.nonce;
 const expected=Utilities.computeHmacSha256Signature(signed,token,Utilities.Charset.UTF_8).map(byte=>(byte&255).toString(16).padStart(2,'0')).join('');
 let difference=0;for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^command.signature.charCodeAt(i);
 return difference===0;
}
function doPost(event){
 const contents=event?.postData?.contents;
 if(typeof contents!=='string'||contents.length>512)return manualCheckResult_({ok:false});
 let command;try{command=JSON.parse(contents);}catch{return manualCheckResult_({ok:false});}
 const token=PropertiesService.getScriptProperties().getProperty('IMPORT_TOKEN');
 if(!authorizedReaderCommand_(command,token))return manualCheckResult_({ok:false});
 if(command.action==='probe')return manualCheckResult_({ok:true,ready:true,nonce:command.nonce});
 try{return manualCheckResult_({...pollVenmoReceipts_(2,command.nonce),nonce:command.nonce});}
 catch{console.log('On-demand payment check could not finish. The automatic timer will continue.');return manualCheckResult_({ok:false,nonce:command.nonce});}
}
function pollVenmoReceipts(){return pollVenmoReceipts_(10);}
function pollVenmoReceipts_(maxPages,nonce){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {ok:false,code:'busy'};
 try{
  if(nonce){
   const cache=CacheService.getScriptCache();
   if(cache.get(nonce))return {ok:false};
   cache.put(nonce,'1',120);
  }
  const config=sendBatch_([],'config'),p=PropertiesService.getScriptProperties();
  let seen=JSON.parse(p.getProperty('ROLLING_PROCESSED_IDS')||'[]');
  if(p.getProperty('SCHEDULE_GENERATION')!==config.generation){seen=[];p.setProperty('ROLLING_PROCESSED_IDS','[]');p.setProperty('SCHEDULE_GENERATION',config.generation);}
  // Never reopen old games when expanding discovery to Trash and new templates.
  let start=Number(p.getProperty('RECOVERY_SCAN_AFTER'));
  if(!Number.isSafeInteger(start)||start<=0){
   start=Math.floor(Date.now()/1000);
   p.setProperty('RECOVERY_SCAN_AFTER',String(start));
  }
  const since=Math.max(start,config.queryAfter);
  const searches=[{provider:'venmo',q:RECEIPT_QUERY+' after:'+since}];
  if(config.receiptProviders?.includes('paypal')){
   // PayPal starts at activation so old receipts cannot be counted again.
   let initiated=Number(p.getProperty('PAYPAL_SCAN_AFTER'));
   if(!Number.isSafeInteger(initiated)||initiated<=0){
    initiated=Math.floor(Date.now()/1000);
    p.setProperty('PAYPAL_SCAN_AFTER',String(initiated));
   }
   searches.push({provider:'paypal',q:PAYPAL_QUERY+' after:'+Math.max(since,initiated)});
  }
  if(!config.events.length){sendBatch_([]);return {ok:true,imported:0,providers:[],noEvents:true,scheduleStale:!!config.scheduleError};}
  let batch=[],imported=0,partial=false,unverified=0,existing=0,outside=0;
  const checked=[],failed=[],visited=new Set();
  function flush(){
   const result=sendBatch_(batch);
   imported+=result.imported||0;
   existing+=Math.max(0,(result.acceptedIds||[]).length-(result.imported||0));
   const skipped=result.rejectedReasons?.['outside-active-events']||0;
   outside+=skipped;
   unverified+=Math.max(0,(result.rejected||0)-skipped);
   if(batch.length)console.log('Payment intake '+JSON.stringify({sent:batch.length,accepted:(result.acceptedIds||[]).length,ignored:(result.ignoredIds||[]).length,rejected:result.rejected||0,rejectedReasons:result.rejectedReasons||{}}));
   seen.push(...(result.acceptedIds||[]),...(result.ignoredIds||[]));
   seen=Array.from(new Set(seen)).slice(-300);
   p.setProperty('ROLLING_PROCESSED_IDS',JSON.stringify(seen));batch=[];
  }
  for(const search of searches){
   let page='';
   try{
    for(let pages=0;pages<maxPages;pages++){
     const options={q:'in:anywhere -in:spam '+search.q,includeSpamTrash:true,maxResults:100};
     if(page)options.pageToken=page;
     const list=Gmail.Users.Messages.list('me',options);
     for(const item of list.messages||[]){
      if(visited.has(item.id)||(!nonce&&seen.includes(item.id)))continue;
      visited.add(item.id);
      let message;
      try{message=Gmail.Users.Messages.get('me',item.id,{format:'full'});}
      catch{partial=true;continue;}
      if((message.labelIds||[]).includes('SPAM'))continue;
      if(nonce&&seen.includes(item.id)&&Number(message.internalDate)<Date.now()-12*3600000)continue;
      batch.push(receipt_(message));
      if(batch.length===5)flush();
     }
     page=list.nextPageToken||'';
     if(!page)break;
    }
    if(batch.length)flush();
    if(page)partial=true;
    checked.push(search.provider);
   }catch{
    batch=[];failed.push(search.provider);
    console.log('Payment scan failed for '+search.provider+'. Unacknowledged messages will retry.');
   }
  }
  if(!checked.length)throw Error('No payment search completed.');
  if(!visited.size||partial)flush();
  return {ok:true,imported,providers:checked,failed,unverified,existing,outside,partial,scheduleStale:!!config.scheduleError};
 }finally{lock.releaseLock();}
}
function startReceiptImport(){checkConnection();stopReceiptImport();ScriptApp.newTrigger('pollVenmoReceipts').timeBased().everyMinutes(1).create();sendBatch_([],'armed');pollVenmoReceipts();console.log('Default reader active. Friday, Saturday, and MTT follow the live event JSON. Replaced event records clear after a successful schedule refresh.');}
function stopReceiptImport(){ScriptApp.getProjectTriggers().filter(x=>x.getHandlerFunction()==='pollVenmoReceipts').forEach(x=>ScriptApp.deleteTrigger(x));}
