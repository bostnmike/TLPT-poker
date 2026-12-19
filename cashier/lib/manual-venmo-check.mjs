const encoder=new TextEncoder();
const namespace='tlpt.cashier.venmo-check.v1';
export function validReaderUrl(value){
 return typeof value==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{16,200}\/exec$/.test(value);
}
function googleResponseUrl(location){
 try{
  const url=new URL(location);
  if(url.origin==='https://script.googleusercontent.com'&&url.pathname==='/macros/echo'&&!url.username&&!url.password&&!url.hash)return url.href;
 }catch{}
 return null;
}
export async function readerCommand(action,token,now=Date.now(),nonce=crypto.randomUUID()){
 if(!['check','probe'].includes(action)||typeof token!=='string'||token.length<32)throw Error('Invalid reader connection');
 const timestamp=Math.floor(now/1000);
 const key=await crypto.subtle.importKey('raw',encoder.encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(`${namespace}:${action}:${timestamp}:${nonce}`)));
 const signature=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 return {action,timestamp,nonce,signature};
}
export async function callManualReader(url,token,action,fetcher=fetch){
 if(!validReaderUrl(url))throw Error('Invalid reader URL');
 const command=await readerCommand(action,token);
 const signal=AbortSignal.timeout(22000);
 let response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),redirect:'manual',signal});
 if([302,303].includes(response.status)){
  const resultUrl=googleResponseUrl(response.headers.get('Location'));
  if(!resultUrl)throw Error('Unexpected reader redirect');
  await response.body?.cancel();
  // Google serves the result at a one-time URL. The signed request stays with the original POST.
  response=await fetcher(resultUrl,{method:'GET',redirect:'manual',signal});
 }
 if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Reader response unavailable');
 const reader=response.body?.getReader();
 if(!reader)throw Error('Empty reader response');
 const decoder=new TextDecoder();let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>2048)throw Error('Reader response too large');
   text+=decoder.decode(value,{stream:true});
  }
 }finally{await reader.cancel().catch(()=>{});}
 const result=JSON.parse(text+decoder.decode());
 if(result.nonce!==command.nonce)throw Error('Reader response does not match');
 if(result.ok===false&&result.code==='busy')return {ok:false,code:'busy'};
 if(action==='probe'&&result.ok===true&&result.ready===true)return {ok:true,ready:true};
 if(result.ok!==true||!Number.isSafeInteger(result.imported)||result.imported<0||result.imported>400)throw Error('Invalid reader response');
 const providers=['venmo','paypal'];
 const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=400?value:0;
 return {ok:true,imported:result.imported,providers:Array.isArray(result.providers)?providers.filter(p=>result.providers.includes(p)):['venmo'],
  failed:providers.filter(p=>Array.isArray(result.failed)&&result.failed.includes(p)),noEvents:result.noEvents===true,
  unverified:count(result.unverified),existing:count(result.existing),outside:count(result.outside),
  partial:result.partial===true,scheduleStale:result.scheduleStale===true};
}
