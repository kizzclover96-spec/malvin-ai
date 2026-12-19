import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, verify, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { hash, keyPair, publicRoot, makeAuthority } from './authority-core.mjs';

const directory = mkdtempSync(join(tmpdir(), 'alex-authority-'));
const openssl = process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl';
execFileSync(openssl, ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-sha256', '-days', '2', '-subj', '/CN=AleX isolated authority fixture', '-keyout', join(directory, 'device.pem'), '-out', join(directory, 'device.crt')], { stdio: 'ignore' });
const cert = new X509Certificate(readFileSync(join(directory, 'device.crt'))), deviceKey = readFileSync(join(directory, 'device.pem'));
const pair = () => { const p = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); return keyPair(p.privateKey.export({ type: 'pkcs8', format: 'pem' })); };
const ownerKey = pair(), timeKey = pair();
const entry = { approved: true, epoch: 0, device: '11'.repeat(16), owner: '22'.repeat(16), firebaseUid: 'firebase:authority-test-owner', certificate: cert.raw.toString('base64'), deviceIdentity: hash(cert.raw).toString('hex'), admin: '33'.repeat(32), recovery: '44'.repeat(32), phone: '55'.repeat(32), timeKey: '66'.repeat(32) };
function fixture() {
  // The just-issued fixture certificate must predate the full uncertainty interval.
  let time = Date.now() + 5000, mono = 0, stored = { version: 1, floor: 0, devices: {} };
  const options = { ownerKey, timeKey, entries: [entry], ledger: stored, persist: (v) => { stored = structuredClone(v); }, now: () => time, monotonic: () => mono, clockTrusted: true };
  return { api: makeAuthority(options), advance: (delta, monotonicDelta = delta) => { time += delta; mono += monotonicDelta; }, stored: () => stored, options };
}
function proof(tag = 'BOOTPHY1', epoch = 0, nonce = '77'.repeat(32)) {
  const b = Buffer.alloc(tag === 'BOOTACK1' ? 112 : 64); b.write(tag); Buffer.from(entry.device, 'hex').copy(b, 8);
  b.writeBigUInt64BE(BigInt(epoch), tag === 'BOOTACK1' ? 40 : 24); Buffer.from(nonce, 'hex').copy(b, tag === 'BOOTACK1' ? 48 : 32);
  return { body: b.toString('base64'), signature: sign('sha256', b, deviceKey).toString('base64') };
}
const identity = { uid: entry.firebaseUid, active: true };
test('factory grant and independent root time signatures use exact native domains and offsets', () => {
  const f = fixture(), result = f.api.enroll(entry.device, proof(), identity);
  for (const [part, key, size, tag] of [[result.grant, ownerKey, 240, 'BOOTGRN1'], [result.anchor, timeKey, 128, 'BOOTTIM1']]) {
    const body = Buffer.from(part.body, 'base64'); assert.equal(body.length, size); assert.equal(body.subarray(0, 8).toString(), tag); assert.ok(verify('sha256', body, { key: key.publicKey, type: 'spki', format: 'der' }, Buffer.from(part.signature, 'base64')));
  }
  assert.equal(result.authoritativeEnrollment, false); assert.equal(f.stored().devices[entry.device].active, false);
});
test('wrong UID and restricted owner cannot obtain grant', () => {
  for (const id of [{ uid: 'other', active: true }, { uid: entry.firebaseUid, active: false }, null]) assert.throws(() => fixture().api.enroll(entry.device, proof(), id), /approved_owner/);
});
test('tampered device proof and wrong epoch denied', () => {
  const p = proof(); p.signature = Buffer.alloc(70, 5).toString('base64');
  assert.throws(() => fixture().api.enroll(entry.device, p, identity)); assert.throws(() => fixture().api.enroll(entry.device, proof('BOOTPHY1', 1), identity));
});
test('factory nonce replay stays denied after service restart', () => {
  const f = fixture(); f.api.enroll(entry.device, proof(), identity);
  const restarted = makeAuthority({ ...f.options, ledger: f.stored() }); assert.throws(() => restarted.enroll(entry.device, proof(), identity), /replayed/);
});
test('uncommitted device cannot request cold-boot time', () => {
  const f = fixture(); f.api.enroll(entry.device, proof(), identity); assert.throws(() => f.api.time(entry.device, proof('BOOTTCH1', 1)), /receipt_required/);
});
test('signed commit receipt enables nonce-bound time without recurring Firebase authentication', () => {
  const f = fixture(); f.api.enroll(entry.device, proof(), identity);
  const state = Buffer.alloc(224); state.write('BOOTSTA1'); Buffer.from(entry.device, 'hex').copy(state, 8); Buffer.from(entry.deviceIdentity, 'hex').copy(state, 24); Buffer.from(entry.owner, 'hex').copy(state, 56); state.writeBigUInt64BE(1n, 72);
  for (const [field, at] of [['admin', 80], ['recovery', 112], ['phone', 144], ['timeKey', 176]]) Buffer.from(entry[field], 'hex').copy(state, at);
  const receipt = Buffer.from(proof('BOOTACK1', 1).body, 'base64'); Buffer.from(entry.owner, 'hex').copy(receipt, 24); hash(state).copy(receipt, 80);
  assert.equal(f.api.receipt(entry.device, { body: receipt.toString('base64'), signature: sign('sha256', receipt, deviceKey).toString('base64') }).receiptVerified, true);
  const challenge = proof('BOOTTCH1', 1, '88'.repeat(32)); const result = f.api.time(entry.device, challenge);
  const body = Buffer.from(result.anchor.body, 'base64'); assert.equal(body.subarray(72, 104).toString('hex'), '88'.repeat(32)); assert.equal(result.seedRequired, true);
  assert.throws(() => f.api.time(entry.device, challenge), /replayed/);
});
test('failed attempts are durably rate limited', () => {
  const f = fixture(); for (let i = 0; i < 6; i++) assert.throws(() => f.api.enroll(entry.device, proof(), { uid: 'wrong', active: true }));
  assert.throws(() => f.api.enroll(entry.device, proof(), identity), /rate_limited/); assert.equal(f.stored().devices[entry.device].count, 6);
});
test('clock rollback, clock jumps, untrusted clock and failed durable storage fail closed', () => {
  const f = fixture(); f.api.enroll(entry.device, proof(), identity); f.advance(-100); assert.throws(() => f.api.enroll(entry.device, proof(), identity), /clock/);
  const g = fixture(); g.advance(10_000, 10); assert.throws(() => g.api.enroll(entry.device, proof(), identity), /clock/);
  assert.throws(() => makeAuthority({ ...fixture().options, clockTrusted: false }));
  const h = fixture(); const api = makeAuthority({ ...h.options, persist: () => { throw new Error('disk_unavailable'); } }); assert.throws(() => api.enroll(entry.device, proof(), identity), /disk_unavailable/);
});
test('revoked registry entry, duplicate device and role-key reuse rejected', () => {
  const f = fixture(); assert.throws(() => makeAuthority({ ...f.options, entries: [{ ...entry, revoked: true }] }).enroll(entry.device, proof(), identity));
  assert.throws(() => makeAuthority({ ...f.options, entries: [entry, entry] })); assert.throws(() => makeAuthority({ ...f.options, entries: [{ ...entry, phone: entry.admin }] }));
});
test('independent services hold only their own private role key', () => {
  const asPublic = (key) => publicRoot({spki:key.publicKey.toString('base64'),sha256:key.pin.toString('hex')});
  const f=fixture(), factory=makeAuthority({...f.options,timeKey:asPublic(timeKey)}), t=fixture(), time=makeAuthority({...t.options,ownerKey:asPublic(ownerKey)});
  const grant=factory.enroll(entry.device,proof(),identity);assert.equal(grant.anchor,undefined);
  const result=time.enrollmentTime(entry.device,proof(),grant.grant);assert.equal(Buffer.from(result.anchor.body,'base64').subarray(0,8).toString(),'BOOTTIM1');
  assert.throws(()=>time.enrollmentTime(entry.device,proof(),grant.grant),/replayed/);
  const other=fixture();assert.throws(()=>makeAuthority({...other.options,ownerKey:asPublic(pair())}).enrollmentTime(entry.device,proof(),grant.grant),/factory_grant/);
});
test('corrupt replay ledgers and asynchronous persistence fail closed', () => {
  const f=fixture();
  for(const ledger of [{version:1,floor:0,devices:[]},{version:1,floor:-1,devices:{}},{version:1,floor:Date.now(),devices:{[entry.device]:{active:true,window:Date.now(),count:0,nonces:['77'.repeat(32),'77'.repeat(32)]}}}])assert.throws(()=>makeAuthority({...f.options,ledger}));
  const asyncStore=makeAuthority({...f.options,persist:async()=>{}});assert.throws(()=>asyncStore.enroll(entry.device,proof(),identity),/synchronous_durable/);
  const expired=fixture();expired.api.enroll(entry.device,proof(),identity);expired.advance(121000);assert.throws(()=>expired.api.receipt(entry.device,proof('BOOTACK1',1)));
  assert.doesNotThrow(()=>makeAuthority({...expired.options,ledger:expired.stored()}).enroll(entry.device,proof('BOOTPHY1',0,'88'.repeat(32)),identity));
});
function ack(revoke=false, nonce=revoke?'aa'.repeat(32):'77'.repeat(32), corrupt=false) {
  const epoch=revoke?2:1, state=Buffer.alloc(224);
  state.write('BOOTSTA1');state.writeBigUInt64BE(BigInt(epoch),72);
  for (const [field,at] of [['device',8],['deviceIdentity',24],['owner',56],['admin',80],['recovery',112],['phone',144],['timeKey',176]]) {
    if(field!=='phone'||!revoke)Buffer.from(entry[field],'hex').copy(state,at);
  }
  const b=Buffer.from(proof('BOOTACK1',epoch,nonce).body,'base64');
  Buffer.from(entry.owner,'hex').copy(b,24);hash(state).copy(b,80);
  if(corrupt)b[90]^=1;
  return {body:b.toString('base64'),signature:sign('sha256',b,deviceKey).toString('base64')};
}
test('separate factory and time ledgers converge on signed enrollment and offline revocation',()=>{
  const pub=k=>publicRoot({spki:k.publicKey.toString('base64'),sha256:k.pin.toString('hex')});
  const f=fixture(),t=fixture(),factory=makeAuthority({...f.options,timeKey:pub(timeKey)}),clock=makeAuthority({...t.options,ownerKey:pub(ownerKey)});
  const boot='ed'.repeat(32), {grant}=factory.enroll(entry.device,proof(),identity);
  const evidence=clock.enrollmentTime(entry.device,proof(),grant,boot);
  assert.equal(Buffer.from(evidence.anchor.body,'base64').subarray(40,72).toString('hex'),boot);
  for(const service of [factory,clock]){
    assert.ok(service.receipt(entry.device,ack()).receiptVerified);
    assert.ok(service.receipt(entry.device,ack()).receiptVerified);
  }
  const refresh=clock.time(entry.device,proof('BOOTTCH1',1,'cd'.repeat(32)),'ab'.repeat(32));
  assert.equal(Buffer.from(refresh.anchor.body,'base64').subarray(40,72).toString('hex'),'ab'.repeat(32));
  for (const service of [factory,clock]) {
    assert.equal(service.revoke(entry.device,ack(true)).epoch,2);
    assert.equal(service.revoke(entry.device,ack(true)).revoked,true);
  }
  t.advance(61000);f.advance(61000);
  const restart=makeAuthority({...t.options,ownerKey:pub(ownerKey),ledger:t.stored()});
  assert.throws(()=>restart.time(entry.device,proof('BOOTTCH1',1,'ef'.repeat(32))),/revoked/);
  assert.throws(()=>restart.receipt(entry.device,ack()),/revoked/);
  assert.throws(()=>factory.enroll(entry.device,proof(),identity),/revoked/);
});
test('wrong normalized state, wrong epoch, reused nonce and tampered revocation are denied',()=>{
  const f=fixture();f.api.enroll(entry.device,proof(),identity);
  for(const invalid of [ack(),ack(true,'77'.repeat(32)),ack(true,undefined,true),{...ack(true),signature:proof().signature}])
    assert.throws(()=>f.api.revoke(entry.device,invalid));
  assert.equal(f.stored().devices[entry.device].revoked,undefined);
  assert.ok(f.api.receipt(entry.device,ack()).receiptVerified);
  assert.throws(()=>makeAuthority({...f.options,ledger:f.stored(),entries:[{...entry,firebaseUid:'changed'}]}),/catalog_changed/);
});
test('a late authenticated revocation also blocks an offline service missing the initial receipt',()=>{
  const f=fixture();assert.ok(f.api.revoke(entry.device,ack(true)).revoked);
  assert.throws(()=>f.api.revoke(entry.device,ack(true,'ab'.repeat(32))),/conflicting/);
  assert.throws(()=>f.api.enroll(entry.device,proof(),identity),/revoked/);
});
test.after(() => rmSync(directory, { recursive: true, force: true }));
