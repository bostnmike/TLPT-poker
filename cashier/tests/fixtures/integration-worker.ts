// Test-only wrapper. Production continues to use worker.ts directly.
import worker from '../../worker';
import {fixedFeed,ready} from './integration-feeds';
import {readerCommand} from '../../lib/manual-venmo-check.mjs';
import {LIVE_RSVP_URL} from '../../lib/live-rsvp.mjs';
globalThis.fetch=async (input,options)=>{
 const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
 if(url==='https://script.google.com/macros/s/manual-venmo-check-fixture/exec'){
  const command=JSON.parse(String(options?.body));
  const expected=await readerCommand(command.action,'local-test-import-token-not-for-deployment',command.timestamp*1000,command.nonce);
  if(options?.method!=='POST'||options?.redirect!=='manual'||expected.signature!==command.signature)throw Error('Fixture reader request was not signed');
  return Response.redirect('https://script.googleusercontent.com/macros/echo?fixture='+command.action+'&nonce='+command.nonce,302);
 }
 if(url.startsWith('https://script.googleusercontent.com/macros/echo?fixture=')){
  if(options?.method!=='GET'||options?.body||options?.headers)throw Error('Fixture redirect must not forward signed data');
  const query=new URL(url).searchParams,nonce=query.get('nonce');
  return Response.json(query.get('fixture')==='probe'?{ok:true,ready:true,nonce}:{ok:true,imported:1,providers:['venmo','paypal'],nonce});
 }
 if(url===LIVE_RSVP_URL)return new Response('Fixture public transport denied',{status:403});
 return fixedFeed(input);
};
Date.now=()=>Date.parse('2026-11-13T20:00:00Z');
export default {fetch(request:Request,env:Cloudflare.Env & {TEST_RUN_ID:string}){
 return ready(request,env)||worker.fetch(request,env);
}};
