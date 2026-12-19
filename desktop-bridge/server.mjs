import https from 'node:https';import crypto from 'node:crypto';import os from 'node:os';
import {desktopCommand,desktopPermission,desktopModeAllows,ADC_PERMISSIONS} from '../src/studio/device-link/desktop.ts';
const token=()=>crypto.randomBytes(32).toString('base64url'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
export const sign=(key,method,path,sequence,body)=>crypto.createHmac('sha256',Buffer.from(key,'base64url')).update(`${method}\n${path}\n${sequence}\n${hash(body)}`).digest('base64url');
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length>256||b.length>256)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const closed=(x,keys)=>object(x)&&Object.keys(x).sort().join()===keys.sort().join();
const privateAddress=ip=>ip==='127.0.0.1'||/^10\./.test(ip)||/^192\.168\./.test(ip)||/^172\.(1[6-9]|2\d|3[01])\./.test(ip);
export async function createDesktopBridge({key,cert,host='127.0.0.1',port=39118,adapter,clock=()=>Date.now()}){
 if(!privateAddress(host)||host!=='127.0.0.1'&&!Object.values(os.networkInterfaces()).flat().some(x=>x?.address===host))throw Error('LOCAL_INTERFACE_REQUIRED');
 if(!adapter||!['simulation','live'].includes(adapter.domain))throw Error('ADAPTER_REQUIRED');
 const invites=new Map(),sessions=new Map(),failures=new Map(),confirmations=new Map();let closedServer=false;
 const cleanup=async(session)=>{session.active?.abort();session.revoked=true;for(const id of confirmations.keys())if(id.startsWith(session.id+'|'))confirmations.delete(id);await adapter.release(session.id);};
 const server=https.createServer({key,cert,minVersion:'TLSv1.3',maxVersion:'TLSv1.3',requestTimeout:5000,headersTimeout:3000},async(req,res)=>{
  const respond=(code,body)=>{if(!res.destroyed){res.writeHead(code,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body));}};
  let active=null;
  try{
   if(req.headers.origin)throw Error('BROWSER_ORIGIN_DENIED');if(!privateAddress(req.socket.remoteAddress?.replace('::ffff:','')??''))throw Error('LOCAL_NETWORK_REQUIRED');
   const path=req.url;if(req.method==='GET'&&path==='/v1/status'){respond(200,{protocol:1,platform:adapter.platform,connected:true,privileged:false,code:'PHASE1_AUTHENTICATION_UNAVAILABLE',capabilities:adapter.capabilities});return;}
   if(req.method!=='POST'||!['/v1/pair','/v1/execute','/v1/stop','/v1/revoke'].includes(path))throw Error('ENDPOINT_UNAVAILABLE');
   if(req.headers['content-type']!=='application/json'||req.headers['content-length']!==undefined&&(!/^\d+$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>8192))throw Error('BODY_INVALID');
   let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>8192){req.destroy();throw Error('BODY_LIMIT');}chunks.push(chunk);}const bytes=Buffer.concat(chunks),body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!object(body))throw Error('BODY_INVALID');
   if(path==='/v1/pair'){
    const ip=req.socket.remoteAddress??'',counter=failures.get(ip)??{n:0,at:clock()};if(clock()-counter.at>60000){counter.n=0;counter.at=clock();}if(counter.n>=5)throw Error('PAIR_RATE_LIMIT');if(failures.size>=64&&!failures.has(ip))throw Error('PAIR_CAPACITY');counter.n++;failures.set(ip,counter);
    if(!closed(body,['invitation','ownerId','nonce'])||typeof body.invitation!=='string'||typeof body.nonce!=='string'||!/^[a-zA-Z0-9_-]{32,64}$/.test(body.nonce))throw Error('PAIR_INVALID');
    const invite=invites.get(hash(body.invitation));if(!invite||invite.used||invite.expires<=clock()||body.ownerId!==invite.ownerId)throw Error('PAIR_DENIED');invite.used=true;
    if(sessions.size>=16)throw Error('SESSION_CAPACITY');const id=token(),credential=token(),session={id,key:credential,ownerId:invite.ownerId,mode:invite.mode,permissions:invite.permissions,preferences:invite.preferences,expires:clock()+invite.durationMs,sequence:0,requests:new Set(),revoked:false,active:null,nonce:body.nonce};sessions.set(id,session);
    respond(200,{protocol:1,id,key:credential,expiresAt:session.expires,ownerId:session.ownerId,privileged:false});return;
   }
   const session=sessions.get(req.headers['x-malvin-session']);if(!session||session.revoked||session.expires<=clock())throw Error('SESSION_DENIED');active=session;
   const sequence=Number(req.headers['x-malvin-sequence']);if(!Number.isSafeInteger(sequence)||sequence!==session.sequence+1||!equal(req.headers['x-malvin-signature'],sign(session.key,req.method,path,sequence,bytes)))throw Error('SESSION_PROOF_DENIED');session.sequence=sequence;
   if(path==='/v1/stop'||path==='/v1/revoke'){if(Object.keys(body).length)throw Error('BODY_INVALID');await cleanup(session);respond(200,{stopped:true,revoked:true});return;}
   if(!closed(body,['requestId','command'])||typeof body.requestId!=='string'||!/^[a-zA-Z0-9_.-]{1,80}$/.test(body.requestId)||session.requests.has(body.requestId))throw Error('REQUEST_REPLAY');if(session.requests.size>=128)throw Error('REQUEST_CAPACITY');const command=desktopCommand(body.command),permission=desktopPermission(command);
   if(!session.preferences.enabled||session.preferences.permissions[permission]!==true||!session.permissions.includes(permission)||!desktopModeAllows(session.mode,command))throw Error('ADC_PERMISSION_DENIED');
   // Pairing/availability is NOT native Ale-X owner authorization. No network field can satisfy Phase 1.
   if(adapter.domain==='live'){throw Error('PHASE1_AUTHENTICATION_UNAVAILABLE');}
   const approval=confirmations.get(session.id+'|'+body.requestId);if(!approval||approval.expires<=clock()||approval.digest!==hash(JSON.stringify(command)))throw Error('OWNER_CONFIRMATION_REQUIRED');confirmations.delete(session.id+'|'+body.requestId);
   if(session.active)throw Error('DESKTOP_BUSY');session.requests.add(body.requestId);const controller=new AbortController();session.active=controller;const timer=setTimeout(()=>controller.abort(),3000);res.once('close',()=>{if(!res.writableEnded){controller.abort();void cleanup(session);}});
   try{const receipt=await Promise.race([adapter.execute(command,{requestId:body.requestId,ownerId:session.ownerId,signal:controller.signal}),new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error('COMMAND_CANCELLED')),{once:true}))]);if(controller.signal.aborted||session.revoked||session.expires<=clock())throw Error('SESSION_DENIED');if(!object(receipt)||receipt.requestId!==body.requestId||receipt.acknowledged!==true||receipt.executed!==true||typeof receipt.physical!=='boolean'||adapter.domain==='simulation'&&receipt.physical!==false)throw Error('ACK_INVALID');respond(200,receipt);}finally{clearTimeout(timer);session.active=null;await adapter.release(session.id);}
  }catch(e){if(active?.active?.signal.aborted)await cleanup(active);respond(403,{error:e instanceof Error&&/^[A-Z][A-Z0-9_]{0,63}$/.test(e.message)?e.message:'INVALID_REQUEST'});}
 });
 server.maxConnections=16;server.keepAliveTimeout=2000;
 const expiry=setInterval(()=>{for(const session of sessions.values())if(!session.revoked&&session.expires<=clock())void cleanup(session);for(const [id,invite] of invites)if(invite.expires<=clock())invites.delete(id);},250);expiry.unref();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});
 return {address:server.address(),fingerprint:new crypto.X509Certificate(cert).fingerprint256,
  issueInvitation({ownerId,mode,permissions,preferences,durationMs=60000,ownerConfirmed=false}){if(closedServer||!ownerConfirmed||typeof ownerId!=='string'||!ownerId.startsWith('synthetic-phase8-')&&adapter.domain==='simulation'||!['basic','spindle_0_2','spindle_0_3'].includes(mode)||!Array.isArray(permissions)||permissions.some(p=>!ADC_PERMISSIONS.includes(p))||!preferences||preferences.enabled!==true||!preferences.permissions||durationMs<1000||durationMs>600000||!Number.isSafeInteger(durationMs)||invites.size>=8)throw Error('LOCAL_OWNER_CONFIRMATION_REQUIRED');const invitation=token();invites.set(hash(invitation),{ownerId,mode,permissions:[...permissions],preferences:structuredClone(preferences),durationMs,expires:clock()+120000,used:false});return invitation;},
  async revokeOwner(ownerId){for(const session of sessions.values())if(session.ownerId===ownerId)await cleanup(session);},
  approveRequest({ownerId,requestId,command,ownerConfirmed=false}){if(!ownerConfirmed||closedServer||typeof ownerId!=='string'||typeof requestId!=='string'||confirmations.size>=128)throw Error('LOCAL_OWNER_CONFIRMATION_REQUIRED');const targets=[...sessions.values()].filter(s=>s.ownerId===ownerId&&!s.revoked&&s.expires>clock());if(targets.length!==1)throw Error('TARGET_SESSION_REQUIRED');confirmations.set(targets[0].id+'|'+requestId,{digest:hash(JSON.stringify(desktopCommand(command))),expires:clock()+30000});},
  async close(){closedServer=true;clearInterval(expiry);for(const session of sessions.values())await cleanup(session);server.closeAllConnections();await new Promise(r=>server.close(r));sessions.clear();invites.clear();},
 };
}
