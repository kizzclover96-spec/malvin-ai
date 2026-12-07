// Developer/native-host reference transport; never imported into the website/AISDK.
import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {Readable} from 'node:stream';
import {AwiError,boundedJson,validateTarget,searchPolicy} from '../../src/studio/awi/policy.ts';

export function isPublicAddress(address){
  if(isIP(address)===4){const a=address.split('.').map(Number),n=(((a[0]*256+a[1])*256+a[2])*256+a[3])>>>0;
    const inRange=(base,bits)=>((n>>>(32-bits))===(base>>>(32-bits)));
    return ![[0x00000000,8],[0x0a000000,8],[0x64400000,10],[0x7f000000,8],[0xa9fe0000,16],[0xac100000,12],
      [0xc0000000,24],[0xc0000200,24],[0xc0586300,24],[0xc0a80000,16],[0xc6120000,15],[0xc6336400,24],[0xcb007100,24],[0xe0000000,4],[0xf0000000,4]].some(([b,p])=>inRange(b,p));
  }
  // Fail closed to global unicast only; exclude documentation, tunneling and special prefixes.
  if(isIP(address)!==6||address.includes('.')||!/^2[0-9a-f]{3}:/i.test(address))return false;
  const first=address.toLowerCase();return !/^2001:(?:0*:|db8:|0*2:|0*10:|0*20:)/.test(first)&&!first.startsWith('2002:');
}
async function cancellable(promise,signal){
  signal.throwIfAborted();let abort;
  try{return await Promise.race([promise,new Promise((_,reject)=>{abort=()=>reject(signal.reason??new Error('Aborted'));signal.addEventListener('abort',abort,{once:true});})]);}
  finally{if(abort)signal.removeEventListener('abort',abort);}
}
export class NodeProviderTransport{
  constructor({identity='Malvin-AWI-Evaluation/0.4 (https://malvinai.com)',resolver=lookup,request=https.request,observe=()=>{},budget=6}={}){
    if(!/^Malvin-[\w -]+\/[\w.]+ \(https:\/\/malvinai\.com\)$/.test(identity))throw Error('Use an approved developer identification, not owner contact data');
    this.options={identity,resolver,request,observe};this.remaining=budget;
  }
  session(maxRequests){return new NodeProviderTransport({...this.options,budget:maxRequests});}
  async get(value,signal,policy){
    policy=searchPolicy(policy);signal=AbortSignal.any([signal,AbortSignal.timeout(policy.deadlineMs)]);
    let url=validateTarget(value);
    for(let redirects=0;;redirects++){
      signal.throwIfAborted();if(--this.remaining<0)throw new AwiError('AWI_REQUEST_LIMIT');
      const addresses=await cancellable(this.options.resolver(url.hostname,{all:true,verbatim:true}),signal);
      if(!addresses.length||addresses.length>32||addresses.some(a=>!isPublicAddress(a.address)))throw new AwiError('AWI_NETWORK_DENIED');
      // Pin the vetted address. Node must not resolve the hostname a second time at connect.
      const selected=addresses.find(a=>a.family===4)??addresses[0];signal.throwIfAborted();
      let request,response;const started=performance.now();
      try{
        response=await new Promise((resolve,reject)=>{
          request=this.options.request(url,{method:'GET',agent:false,servername:url.hostname,rejectUnauthorized:true,maxHeaderSize:16384,
            lookup:(_hostname,options,callback)=>options?.all?callback(null,[selected]):callback(null,selected.address,selected.family),
            headers:{'User-Agent':this.options.identity,'Api-User-Agent':this.options.identity,'Accept':'application/json','Accept-Encoding':'identity'},signal},resolve);
          request.on('error',reject);request.setTimeout(policy.deadlineMs,()=>request.destroy(new AwiError('AWI_TIMEOUT')));request.end();
        });
        this.options.observe({host:url.hostname,path:url.pathname,status:response.statusCode,headerMs:Math.round(performance.now()-started)});
        const status=response.statusCode??0;
        if([301,302,303,307,308].includes(status)){
          response.destroy();if(redirects>=policy.maxRedirects||!response.headers.location)throw new AwiError('AWI_REDIRECT_DENIED');
          const next=validateTarget(new URL(response.headers.location,url).href);if(next.origin!==url.origin)throw new AwiError('AWI_REDIRECT_DENIED');url=next;continue;
        }
        if(status===429||status===503){
          const value=String(response.headers['retry-after']??'');let delay=1000;
          if(/^\d+$/.test(value))delay=Number(value)*1000;else if(Number.isFinite(Date.parse(value)))delay=Math.max(0,Date.parse(value)-Date.now());
          response.destroy();throw new AwiError(status===429?'AWI_RATE_LIMITED':'AWI_PROVIDER_UNAVAILABLE',Math.min(delay,86400000));
        }
        if(status<200||status>=300){response.destroy();throw new AwiError('AWI_PROVIDER_HTTP_'+status);}
        if(response.headers['content-encoding']&&response.headers['content-encoding']!=='identity'){response.destroy();throw new AwiError('AWI_ENCODING_DENIED');}
        const headers=new Headers();for(const key of ['content-length','content-type'])if(response.headers[key])headers.set(key,String(response.headers[key]));
        return await boundedJson(new Response(Readable.toWeb(response),{headers}),policy.maxBytes);
      }finally{response?.destroy();request?.destroy();}
    }
  }
}
