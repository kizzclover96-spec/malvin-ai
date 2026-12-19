import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizePhase1Operation as authorize} from '../src/studio/phase1Authorization.ts';
import {AuthenticatedInstallationTransport} from '../src/studio/transfer/authenticated.ts';
import {frozenNativeChannel} from '../src/studio/device-link/channel.ts';

const facts={authenticatedPeer:true,sessionEpoch:1,ownerEpoch:1,modeId:'spindle_0_2',capabilities:[],availability:'available',requestConfirmed:true,rateAllowed:true,cancelled:false,physicalPresence:false,emergencyIntentVerified:false,online:false,cloudAuthorized:false,cloudConsent:false};
test('all later-phase permissions remain separate from successful owner authentication',()=>{
  for(const operation of ['awareness','reasoning','memoryRead','memoryWrite','speechInput','speechOutput','desktop','install'])assert.equal(authorize(operation,facts),'denied');
  for(const [operation,permission] of [['awareness','hardware.read'],['reasoning','intelligence.local'],['speechInput','audio.listen'],['speechOutput','audio.speak']]){
    assert.equal(authorize(operation,{...facts,capabilities:[permission]}),'authorized');
    assert.equal(authorize(operation,{...facts,capabilities:[permission],ownerEpoch:2}),'denied');
  }
});
test('memory activation, package-bound approval and ADC scopes cannot be fabricated by configuration',()=>{
  assert.equal(authorize('memoryWrite',{...facts,capabilities:['memory.write']}),'denied');
  assert.equal(authorize('memoryWrite',{...facts,capabilities:['memory.write'],memoryReady:true}),'authorized');
  assert.equal(authorize('install',{...facts,capabilities:['configuration.install']}),'denied');
  assert.equal(authorize('install',{...facts,capabilities:['configuration.install'],packageAuthorized:true,requestConfirmed:false}),'confirmation_required');
  assert.equal(authorize('desktop',{...facts,capabilities:['desktop.control','desktop.keyboardTextEntry'],desktopPermission:'keyboardTextEntry',desktopOperation:{operation:'text',text:'Synthetic'}}),'authorized');
  assert.equal(authorize('desktop',{...facts,capabilities:['desktop.control'],desktopPermission:'shell'}),'denied');
  assert.equal(authorize('desktop',{...facts,modeId:'basic',capabilities:['desktop.control','desktop.browserSearch'],desktopPermission:'browserSearch',desktopOperation:{operation:'search',query:'Synthetic'}}),'denied');
  assert.equal(authorize('desktop',{...facts,modeId:'basic',capabilities:['desktop.control','desktop.applicationShortcuts'],desktopPermission:'applicationShortcuts',desktopOperation:{operation:'shortcut',name:'select_all'}}),'authorized');
});
test('unknown modes, cancellation and unavailable cloud eligibility fail closed',()=>{
  assert.equal(authorize('reasoning',{...facts,capabilities:['intelligence.local'],modeId:'unexpected'}),'denied');
  assert.equal(authorize('reasoning',{...facts,capabilities:['intelligence.local'],cancelled:true}),'denied');
  assert.equal(authorize('cloud',{...facts,modeId:'spindle_0_2',capabilities:['intelligence.cloud'],online:true,cloudAuthorized:true,cloudConsent:true}),'denied');
});
function fixture(){let active=true,epoch='1';const calls=[];const channel={domain:'simulation',current:()=>active?{ownerId:'synthetic-owner',deviceId:'synthetic-device',connectionId:'test-session',epoch,expiresAt:performance.now()+10000,permissions:['configuration.install']}:null,async request(purpose,bytes,signal){signal.throwIfAborted();calls.push({purpose,bytes:bytes.slice()});return Uint8Array.of(1,2);}};return {channel,calls,revoke:()=>active=false,replace:()=>epoch='2'};}
test('live installer cannot use bonding or missing native authority as installation permission',async()=>{
  const live=new AuthenticatedInstallationTransport(frozenNativeChannel);await assert.rejects(live.open(),/AUTHORIZATION_REQUIRED/);
});
test('existing ANTP bytes pass unchanged through an explicitly scoped controlled channel',async()=>{
  const f=fixture(),transport=new AuthenticatedInstallationTransport(f.channel),responses=[];transport.setReceiver(x=>responses.push([...x]));await transport.open();const bytes=Uint8Array.of(0x41,0x4e,0x54,0x50,1,2,3,4);await transport.write(bytes);assert.deepEqual(f.calls[0],{purpose:'antp.v1',bytes});assert.deepEqual(responses,[[1,2]]);f.replace();await assert.rejects(transport.write(bytes),/REVOKED/);assert.equal(f.calls.length,1);await transport.close();
});
test('revocation during transfer suppresses the response; cancellation and queue bounds are enforced',async()=>{
  const f=fixture();let enter,finish;const ready=new Promise(r=>enter=r);f.channel.request=async()=>{enter();await new Promise(r=>finish=r);return Uint8Array.of(1);};const t=new AuthenticatedInstallationTransport(f.channel);let delivered=0;t.setReceiver(()=>delivered++);await t.open();const first=t.write(new Uint8Array(8));await ready;f.revoke();finish();await assert.rejects(first,/REVOKED/);assert.equal(delivered,0);await t.close();
  const second=fixture();second.channel.request=async(_p,_b,s)=>{await new Promise(r=>s.addEventListener('abort',r,{once:true}));s.throwIfAborted();};const bounded=new AuthenticatedInstallationTransport(second.channel);await bounded.open();const work=Array.from({length:4},()=>bounded.write(new Uint8Array(8)));const outcomes=Promise.allSettled(work);await assert.rejects(bounded.write(new Uint8Array(8)),/QUEUE_LIMIT/);await bounded.close();assert.ok((await outcomes).every(x=>x.status==='rejected'));
});
