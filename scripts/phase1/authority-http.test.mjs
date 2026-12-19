import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateKeyPairSync, X509Certificate, sign } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { request as tlsRequest } from 'node:https';
import { hash, keyPair, publicRoot, makeAuthority } from './authority-core.mjs';

test('actual local time service: signed challenge accepted; replay, malformed proof and missing factory authentication rejected', {timeout:30000}, async () => {
  const directory=mkdtempSync(join(tmpdir(),'alex-authority-http-'));let child;
  try {
    execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',resolve('scripts/phase1/prepare-dev-authority.ps1'),'-OutputDirectory',join(directory,'protected')],{stdio:'pipe'});
    const protectedDirectory=join(directory,'protected'),file=(name)=>join(protectedDirectory,name);
    const openssl='C:/Program Files/Git/usr/bin/openssl.exe';
    execFileSync(openssl,['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-sha256','-days','2','-subj','/CN=AleX local HTTP fixture','-keyout',file('device.pem'),'-out',file('device.crt')],{stdio:'ignore'});
    const cert=new X509Certificate(readFileSync(file('device.crt'))),deviceKey=readFileSync(file('device.pem'));
    // Validate public-root generation and sensitive factory CSV preparation against
    // exact offsets emitted by the real Xtensa compiler, entirely off-device.
    const layout=resolve('.local/system-eval/phase1-prerequisites-20261211/factory-layout.json');
    execFileSync('node',[resolve('scripts/phase1/prepare-public-roots.mjs'),file('public-roots.json'),file('Phase1FactoryAnchors.h')],{stdio:'pipe'});
    const header=readFileSync(file('Phase1FactoryAnchors.h'),'utf8');assert.ok(header.includes('DEVELOPMENT ONLY'));assert.ok(!header.includes('PRIVATE KEY'));
    writeFileSync(file('identity.json'),JSON.stringify({developmentOnly:true,device:'11'.repeat(16),certificate:cert.raw.toString('base64'),privateKey:file('device.pem')}));
    execFileSync('node',[resolve('scripts/phase1/prepare-factory-record.mjs'),layout,file('public-roots.json'),file('identity.json'),file('factory.csv')],{stdio:'pipe'});
    const raw=Buffer.from(readFileSync(file('factory.csv'),'utf8').trim().split('\n').at(-1).split(',')[3],'base64'),abi=JSON.parse(readFileSync(layout)).layout;
    assert.equal(raw.length,abi.recordBytes);assert.equal(raw.readUInt32LE(abi.version),1);assert.equal(raw.subarray(abi.deviceIdentity,abi.deviceIdentity+32).toString('hex'),hash(cert.raw).toString('hex'));
    const nvsPython=resolve('.local/system-eval/phase1-prerequisites-20261211/nvs-tools/Scripts/python.exe');
    if(!existsSync(nvsPython))throw new Error('Official Espressif NVS generator environment required; see physical integration checklist.');
    const nvs=(args)=>execFileSync(nvsPython,['-m','esp_idf_nvs_partition_gen',...args],{stdio:'pipe'});
    nvs(['generate',file('factory.csv'),'plain.bin','0xF000','--version','2','--outdir',protectedDirectory]);
    nvs(['encrypt',file('factory.csv'),'secure.bin','0xF000','--version','2','--keygen','--keyfile','dev-keys.bin','--outdir',protectedDirectory]);
    nvs(['decrypt',file('secure.bin'),file('keys/dev-keys.bin'),'roundtrip.bin','--outdir',protectedDirectory]);
    assert.equal(readFileSync(file('keys/dev-keys.bin')).length,4096);assert.equal(readFileSync(file('secure.bin')).length,0xF000);
    assert.notDeepEqual(readFileSync(file('secure.bin')),readFileSync(file('plain.bin')));assert.deepEqual(readFileSync(file('roundtrip.bin')),readFileSync(file('plain.bin')));
    const entry={approved:true,epoch:0,device:'11'.repeat(16),owner:'22'.repeat(16),firebaseUid:'firebase:authority-http-owner',certificate:cert.raw.toString('base64'),deviceIdentity:hash(cert.raw).toString('hex'),admin:'33'.repeat(32),recovery:'44'.repeat(32),phone:'55'.repeat(32),timeKey:'66'.repeat(32)};
    const config=JSON.parse(readFileSync(file('time.json')));config.clockTrust='operator-reviewed-host-clock';config.devices=[entry];writeFileSync(file('time.json'),JSON.stringify(config));
    const roots=JSON.parse(readFileSync(file('public-roots.json')));
    const factory=JSON.parse(readFileSync(file('factory.json')));factory.clockTrust='operator-reviewed-host-clock';factory.devices=[entry];writeFileSync(file('factory.json'),JSON.stringify(factory));
    const provision=pin=>execFileSync('node',[resolve('scripts/phase1/verify-factory-inputs.mjs'),protectedDirectory,entry.device,pin,roots.time.sha256,entry.deviceIdentity,file('native-trust.json')],{stdio:'pipe'});
    assert.throws(()=>provision(roots.time.sha256));
    provision(roots.owner.sha256);
    const trust=readFileSync(file('native-trust.json'),'utf8');
    assert.equal(JSON.parse(trust).owner,entry.owner);
    assert.ok(!trust.includes('PRIVATE KEY')&&!trust.includes(entry.firebaseUid));
    // Controlled device signer and identity. The real time service starts with an empty ledger.
    const env={...process.env,ALEX_DEV_AUTHORITY_ENABLE:'reviewed-local-only',ALEX_DEV_AUTHORITY_CONFIG:file('time.json')};
    child=spawn('deno',['run','--node-modules-dir=none','--cached-only','--allow-env','--allow-read','--allow-write='+protectedDirectory,'--allow-net=127.0.0.1:3199',resolve('scripts/phase1/authority-server.ts')],{env,stdio:['ignore','pipe','pipe']});
    let output='';child.stdout.on('data',(b)=>{output+=b;});child.stderr.on('data',(b)=>{output+=b;});
    const until=Date.now()+15000;while(!output.includes('Listening on https://127.0.0.1:3199/')){if(child.exitCode!==null)throw new Error('Local service exited during startup (no credentials logged)');if(Date.now()>until)throw new Error('Bounded service startup timeout');await new Promise(r=>setTimeout(r,50));}
    const call=(path,body)=>new Promise((resolve,reject)=>{
      const req=tlsRequest('https://127.0.0.1:3199'+path,{method:'POST',ca:readFileSync(file('time.crt')),agent:false,headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(3000)},res=>{
        let data='';res.on('data',chunk=>{data+=chunk;});res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(data)}));
      });req.on('error',reject);req.end(JSON.stringify(body));
    });

    const issuer=makeAuthority({ownerKey:keyPair(readFileSync(file('owner-private.pem'))),timeKey:publicRoot(roots.time),
      entries:[entry],ledger:{version:1,floor:0,devices:{}},persist:()=>{},clockTrusted:true});
    const signed=b=>({body:b.toString('base64'),signature:sign('sha256',b,deviceKey).toString('base64')});
    const opening=Buffer.alloc(64);opening.write('BOOTPHY1');Buffer.from(entry.device,'hex').copy(opening,8);opening.fill(0x99,32);
    const proof=signed(opening);
    const delay=Date.parse(cert.validFrom)+2100-Date.now();if(delay>0)await new Promise(r=>setTimeout(r,delay));
    const {grant}=issuer.enroll(entry.device,proof,{uid:entry.firebaseUid,active:true});
    const initial=await call('/enrollment-time',{device:entry.device,grant,proof,boot:'aa'.repeat(32)});
    assert.equal(initial.status,200);
    assert.equal(Buffer.from(initial.body.anchor.body,'base64').subarray(40,72).toString('hex'),'aa'.repeat(32));
    const receipt=revoked=>{
      const state=Buffer.alloc(224);state.write('BOOTSTA1');
      const epoch=revoked?2n:1n;state.writeBigUInt64BE(epoch,72);
      for(const [f,i] of [['device',8],['deviceIdentity',24],['owner',56],['admin',80],['recovery',112],['phone',144],['timeKey',176]])
        if(!revoked||f!=='phone')Buffer.from(entry[f],'hex').copy(state,i);
      const ack=Buffer.alloc(112);ack.write('BOOTACK1');Buffer.from(entry.device+entry.owner,'hex').copy(ack,8);
      ack.writeBigUInt64BE(epoch,40);ack.fill(revoked?0x88:0x99,48,80);hash(state).copy(ack,80);
      return {device:entry.device,proof:signed(ack)};
    };
    assert.equal((await call('/receipt',receipt(false))).status,200);
    const body=Buffer.alloc(64);body.write('BOOTTCH1');Buffer.from(entry.device,'hex').copy(body,8);body.writeBigUInt64BE(1n,24);body.fill(0x77,32);
    const request={device:entry.device,proof:{body:body.toString('base64'),signature:sign('sha256',body,deviceKey).toString('base64')}};
    assert.equal((await call('/time',{device:entry.device,proof:{body:'bad',signature:'bad'}})).status,403);
    const valid=await call('/time',request);assert.equal(valid.status,200);assert.equal(Buffer.from(valid.body.anchor.body,'base64').subarray(72,104).toString('hex'),'77'.repeat(32));
    assert.equal((await call('/time',request)).status,403);
    assert.equal((await call('/revocation-receipt',receipt(true))).status,200);
    assert.equal(JSON.parse(readFileSync(file('time-ledger.json'))).devices[entry.device].revoked,true);
    assert.throws(()=>provision(roots.owner.sha256),/unused device ledger/);
    assert.equal((await call('/enroll',request)).status,404); // time process has no factory route or private key.
    child.kill('SIGINT');await once(child,'exit');child=undefined;
    child=spawn('deno',['run','--node-modules-dir=none','--cached-only','--allow-env','--allow-read','--allow-write='+protectedDirectory,'--allow-net=127.0.0.1:3198',resolve('scripts/phase1/authority-server.ts')],{env:{...env,ALEX_DEV_AUTHORITY_CONFIG:file('factory.json'),SUPABASE_URL:'http://127.0.0.1:3101'},stdio:['ignore','pipe','pipe']});
    output='';child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{output+=b;});const factoryUntil=Date.now()+10000;
    while(!output.includes('Listening on https://127.0.0.1:3198/')){if(child.exitCode!==null||Date.now()>factoryUntil)throw new Error('Factory service startup failed');await new Promise(r=>setTimeout(r,50));}
    const enroll=ca=>new Promise((resolve,reject)=>{
      const req=tlsRequest('https://127.0.0.1:3198/enroll',{method:'POST',ca,agent:false,headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(3000)},res=>{res.resume();resolve(res.statusCode);});
      req.on('error',reject);req.end(JSON.stringify(request));
    });
    await assert.rejects(enroll(readFileSync(file('device.crt'))),/certificate|issuer/i);
    assert.equal(await enroll(readFileSync(file('factory.crt'))),403);
    console.log('HTTP results: valid signed time 200; malformed/replayed proof 403; missing Firebase token 403; wrong authority role 404. Public-only roots, target-ABI factory CSV and official encrypted-NVS round trip passed. Controlled enrollment fixture only; no physical NVS claim.');
  } finally {
    if(child){const exited=once(child,'exit');child.kill('SIGINT');await exited;}
    // Only this test's resolved, newly allocated directory; never a source or user directory.
    if(existsSync(directory))rmSync(directory,{recursive:true,force:true});
  }
});
