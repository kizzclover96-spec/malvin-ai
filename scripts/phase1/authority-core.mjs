// Server/operator tooling only. Standard P-256/SHA-256; wire domains are the existing bootstrap contract.
import { createHash, createPrivateKey, createPublicKey, X509Certificate, sign, verify, randomBytes } from 'node:crypto';

export const hash = (bytes) => createHash('sha256').update(bytes).digest();
const fail = (message) => { throw new Error(message); };
export function bytes(value, length) {
  if (typeof value !== 'string' || !/^[0-9a-f]+$/.test(value) || value.length !== length * 2) fail('invalid_fixed_hex');
  const out = Buffer.from(value, 'hex');
  if (!out.some(Boolean)) fail('zero_identifier');
  return out;
}
export function b64(value, max) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(max / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) fail('invalid_base64');
  const result = Buffer.from(value, 'base64');
  if (!result.length || result.length > max || result.toString('base64') !== value) fail('invalid_base64');
  return result;
}
export function keyPair(pem) {
  const privateKey = createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== 'ec' || privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') fail('p256_required');
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  if (publicKey.length !== 91) fail('invalid_spki');
  return { privateKey, publicKey, pin: hash(publicKey) };
}
export function publicRoot(source) {
  if (!source || typeof source !== 'object') fail('public_root_required');
  const publicKey = b64(source.spki, 91), key = createPublicKey({ key: publicKey, type: 'spki', format: 'der' }), pin = hash(publicKey);
  if (publicKey.length !== 91 || !key.export({type:'spki',format:'der'}).equals(publicKey) || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || pin.toString('hex') !== source.sha256) fail('invalid_public_root');
  return { publicKey, pin };
}
export function envelope(body, key) {
  return { body: body.toString('base64'), key: key.publicKey.toString('base64'), signature: sign('sha256', body, { key: key.privateKey, dsaEncoding: 'der' }).toString('base64') };
}
export function validateDevice(entry) {
  bytes(entry.device, 16); bytes(entry.owner, 16);
  if (typeof entry.firebaseUid !== 'string' || !entry.firebaseUid || entry.firebaseUid.length > 128 || entry.firebaseUid.includes('@')) fail('authoritative_uid_required');
  const cert = new X509Certificate(b64(entry.certificate, 1536));
  if (cert.publicKey.asymmetricKeyType !== 'ec' || cert.publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') fail('p256_device_required');
  if (hash(cert.raw).toString('hex') !== entry.deviceIdentity || !cert.verify(cert.publicKey) || cert.raw.toString('base64') !== entry.certificate) fail('device_certificate_pin_mismatch');
  for (const field of ['admin', 'recovery', 'phone', 'timeKey']) bytes(entry[field], 32);
  if (new Set(['admin', 'recovery', 'phone', 'timeKey'].map((f) => entry[f])).size !== 4) fail('role_keys_must_differ');
  if (entry.epoch !== 0 || entry.approved !== true) fail('only_explicit_initial_factory_approval_supported');
  return cert;
}
function deviceProof(proof, entry, tag, epoch) {
  if (!proof || typeof proof !== 'object') fail('device_proof_required');
  const cert = validateDevice(entry), body = b64(proof.body, 112), signature = b64(proof.signature, 72);
  if (signature.length < 8 || body.length !== (tag === 'BOOTACK1' ? 112 : 64) || body.subarray(0, 8).toString() !== tag || !body.subarray(8, 24).equals(bytes(entry.device, 16))) fail('device_proof_scope');
  const at = tag === 'BOOTACK1' ? 40 : 24;
  if (body.readBigUInt64BE(at) !== BigInt(epoch) || !verify('sha256', body, cert.publicKey, signature)) fail('device_proof_signature_or_epoch');
  return body;
}
function grantBody(entry, utc) {
  const out = Buffer.alloc(240); out.write('BOOTGRN1'); bytes(entry.device, 16).copy(out, 8); bytes(entry.owner, 16).copy(out, 24);
  out.writeBigUInt64BE(0n, 40);
  for (const [field, at] of [['admin', 48], ['recovery', 80], ['phone', 112], ['timeKey', 144], ['deviceIdentity', 192]]) bytes(entry[field], 32).copy(out, at);
  out.writeBigUInt64BE(BigInt(utc - 30_000), 176); out.writeBigUInt64BE(BigInt(utc + 120_000), 184); randomBytes(16).copy(out, 224); return out;
}
function stateDigest(entry, revoked = false) {
  const state = Buffer.alloc(224); state.write('BOOTSTA1'); bytes(entry.device, 16).copy(state, 8); bytes(entry.deviceIdentity, 32).copy(state, 24); bytes(entry.owner, 16).copy(state, 56); state.writeBigUInt64BE(1n, 72);
  for (const [field, at] of [['admin', 80], ['recovery', 112], ['phone', 144], ['timeKey', 176]]) bytes(entry[field], 32).copy(state, at);
  if (revoked) { state.writeBigUInt64BE(2n,72); state.fill(0,144,176); }
  // floor and local CAS revision are intentionally normalized, exactly as in the device receipt.
  return hash(state);
}
export function makeAuthority({ ownerKey, timeKey, entries, ledger, persist, now = Date.now, monotonic = () => performance.now(), clockTrusted = false, leaseMs = 7 * 86400_000 }) {
  if (clockTrusted !== true || ownerKey.pin.equals(timeKey.pin) || !Number.isSafeInteger(leaseMs) || leaseMs < 120_000 || leaseMs > 366 * 86400_000 || typeof persist !== 'function') fail('independent_trusted_clock_and_separate_roots_required');
  if (!ledger || ledger.version !== 1 || !Number.isSafeInteger(ledger.floor) || ledger.floor < 0 || ledger.floor >= 4102444800000 || !ledger.devices || typeof ledger.devices !== 'object' || Array.isArray(ledger.devices) || !Array.isArray(entries)) fail('invalid_authority_ledger');
  const map = new Map();
  for (const entry of entries) {
    const cert=validateDevice(entry);
    if (map.has(entry.device)) fail('duplicate_device');
    const pins=[ownerKey.pin, timeKey.pin, hash(cert.publicKey.export({type:'spki',format:'der'}))].map(p=>p.toString('hex'));
    if(new Set([...pins,entry.admin,entry.recovery,entry.phone,entry.timeKey]).size!==7) fail('authority_role_key_reuse');
    map.set(entry.device, structuredClone(entry));
  }
  for (const [device, record] of Object.entries(ledger.devices)) {
    if (!map.has(device) || !record || typeof record !== 'object' || Array.isArray(record) || typeof record.active !== 'boolean' || !Number.isSafeInteger(record.window) || record.window < 1735689600000 || record.window > ledger.floor || !Number.isSafeInteger(record.count) || record.count < 0 || record.count > 6 || !Array.isArray(record.nonces) || record.nonces.length > 4096 || new Set(record.nonces).size !== record.nonces.length) fail('invalid_authority_ledger');
    for (const nonce of record.nonces) bytes(nonce,32);
    if(record.revoked!==undefined && (record.revoked!==true || record.active || record.pending || !record.revocationDigest)) fail('invalid_authority_ledger');
    if(record.revocationDigest!==undefined){ bytes(record.revocationDigest,32); if(record.revoked!==true) fail('invalid_authority_ledger'); }
    if(record.receiptDigest!==undefined) bytes(record.receiptDigest,32);
    if(record.active&&(!record.receiptDigest||!record.nonces.length))fail('missing_verified_receipt');
    if((record.active||record.revoked||record.pending)&&!record.binding)fail('missing_catalog_binding');
    if(record.binding!==undefined && record.binding!==binding(map.get(device))) fail('device_catalog_changed');
    if (record.pending && (record.active || typeof record.pending !== 'object' || !Number.isSafeInteger(record.pending.until) || record.pending.until < 1735689600000 || record.pending.until > ledger.floor + 120000 || !record.nonces.includes(record.pending.nonce))) fail('invalid_authority_ledger');
  }
  const startUtc = now(), startMono = monotonic();
  if (!Number.isSafeInteger(startUtc) || typeof startMono !== 'number' || !Number.isFinite(startMono) || startMono < 0) fail('invalid_trusted_clock');
  function utc() {
    const value = now(), sample = monotonic(), elapsed = sample - startMono;
    if (!Number.isSafeInteger(value) || typeof sample !== 'number' || !Number.isFinite(sample) || value < 1735689600000 || value >= 4102444800000 || elapsed < 0 || Math.abs(value - startUtc - elapsed) > 2000 || value < ledger.floor) fail('trusted_clock_unavailable_or_rollback');
    return value;
  }
  function binding(entry) {
    return hash(Buffer.concat([ownerKey.pin,timeKey.pin,stateDigest(entry),Buffer.from(entry.firebaseUid)])).toString('hex');
  }
  function transaction(device, work, revocation=false) {
    const entry = map.get(device); if (!entry || entry.revoked === true) fail('unapproved_or_revoked_device');
    const time = utc(), copy = structuredClone(ledger), record = copy.devices[device] ??= { nonces: [], window: time, count: 0, active: false };
    if (time - record.window >= 60_000) { record.window = time; record.count = 0; }
    if (++record.count > 6) fail('authority_rate_limited');
    let result;
    try {
      if(record.revoked && !revocation) fail('device_revoked');
      record.binding=binding(entry);
      result = work(entry, record, time);
    }
    catch (error) {
      // Failed requests count too, without committing partially staged enrollment changes.
      const failed = structuredClone(ledger);
      failed.floor = time;
      failed.devices[device] = { ...(ledger.devices[device] ?? { nonces: [], active: false }), window: record.window, count: record.count };
      const saved=persist(failed);if(saved&&typeof saved.then==='function')fail('synchronous_durable_commit_required');ledger = failed; throw error;
    }
    copy.floor = time;
    // Must durably commit before releasing a signature. A persistence error fails closed.
    const saved=persist(copy);if(saved&&typeof saved.then==='function')fail('synchronous_durable_commit_required');ledger = copy; return result;
  }
  function fresh(record, nonce) {
    const hex = nonce.toString('hex'); if (!nonce.some(Boolean) || record.nonces.includes(hex)) fail('replayed_device_nonce');
    // Bound lifetime signing count as well as storage. Re-enrollment/recovery needs a reviewed ledger rotation.
    if (record.nonces.length >= 4096) fail('authority_ledger_capacity'); record.nonces.push(hex);
  }
  function anchor(entry, nonce, time, boot) {
    const cert=new X509Certificate(b64(entry.certificate,1536));
    if(time-2000<Date.parse(cert.validFrom)||time+122000>Date.parse(cert.validTo)) fail('device_certificate_validity');
    const bootNonce=boot===undefined?randomBytes(32):bytes(boot,32);
    if(bootNonce.equals(nonce)) fail('independent_phone_challenge_required');
    const body = Buffer.alloc(128); body.write('BOOTTIM1'); bytes(entry.timeKey, 32).copy(body, 8); bootNonce.copy(body, 40); nonce.copy(body, 72);
    body.writeBigUInt64BE(BigInt(time), 104); body.writeBigUInt64BE(BigInt(time + leaseMs), 112); body.writeUInt32BE(2000, 120); body.writeUInt32BE(1000, 124); return envelope(body, timeKey);
  }
  return {
    enroll(device, proof, verifiedIdentity) {
      return transaction(device, (entry, record, time) => {
        if (!verifiedIdentity || verifiedIdentity.uid !== entry.firebaseUid || verifiedIdentity.active !== true || record.active) fail('authenticated_approved_owner_required');
        const body = deviceProof(proof, entry, 'BOOTPHY1', 0), nonce = body.subarray(32, 64); fresh(record, nonce);
        const cert = new X509Certificate(b64(entry.certificate, 1536));
        if (time - 2000 < Date.parse(cert.validFrom) || time + 122_000 > Date.parse(cert.validTo)) fail('device_certificate_validity');
        record.pending = { nonce: nonce.toString('hex'), until: time + 120_000 };
        return { grant: envelope(grantBody(entry, time), ownerKey), ...(timeKey.privateKey ? { anchor: anchor(entry, nonce, time) } : {}), authoritativeEnrollment: false };
      });
    },
    enrollmentTime(device, proof, grant, boot) {
      return transaction(device, (entry, record, time) => {
        if (record.active) fail('already_enrolled');
        const physical = deviceProof(proof, entry, 'BOOTPHY1', 0), body = b64(grant?.body, 240), key = b64(grant?.key, 91), signature = b64(grant?.signature, 72);
        if (body.length !== 240 || body.subarray(0,8).toString() !== 'BOOTGRN1' || !hash(key).equals(ownerKey.pin) || !verify('sha256', body, { key, type: 'spki', format: 'der' }, signature) || !body.subarray(8,24).equals(bytes(entry.device,16)) || !body.subarray(24,40).equals(bytes(entry.owner,16)) || body.readBigUInt64BE(40) !== 0n || BigInt(time-2000) < body.readBigUInt64BE(176) || BigInt(time+2000) > body.readBigUInt64BE(184)) fail('factory_grant_required');
        for (const [field, at] of [['admin',48],['recovery',80],['phone',112],['timeKey',144],['deviceIdentity',192]]) if (!body.subarray(at,at+32).equals(bytes(entry[field],32))) fail('factory_grant_scope');
        const nonce=physical.subarray(32,64);fresh(record,nonce);record.pending={nonce:nonce.toString('hex'),until:time+120000};
        return {anchor:anchor(entry,nonce,time,boot),seedRequired:true};
      });
    },
    receipt(device, proof) {
      return transaction(device, (entry, record, time) => {
        const body = deviceProof(proof, entry, 'BOOTACK1', 1);
        const digest=hash(body).toString('hex');
        if(record.active && record.receiptDigest===digest) return {receiptVerified:true};
        if (!record.pending || time > record.pending.until || !body.subarray(24, 40).equals(bytes(entry.owner, 16)) || body.subarray(48, 80).toString('hex') !== record.pending.nonce || !body.subarray(80).equals(stateDigest(entry))) fail('receipt_scope_or_expiration');
        record.active = true; record.receiptDigest=digest; delete record.pending; return { receiptVerified: true };
      });
    },
    // The device signs this normalized state only AFTER admin/recovery verification,
    // GPIO confirmation and durable commit. Either isolated service can catch up offline.
    revoke(device, proof) {
      return transaction(device, (entry,record)=>{
        const body=deviceProof(proof,entry,'BOOTACK1',2), digest=hash(body).toString('hex');
        if(!body.subarray(24,40).equals(bytes(entry.owner,16)) || !body.subarray(80).equals(stateDigest(entry,true))) fail('revocation_scope');
        if(record.revoked){
          if(record.revocationDigest!==digest)fail('conflicting_revocation');
          return {revoked:true,epoch:2};
        }
        const nonce=body.subarray(48,80);
        if(!nonce.some(Boolean)||record.nonces.includes(nonce.toString('hex')))fail('replayed_device_nonce');
        record.active=false; record.revoked=true; record.revocationDigest=digest;
        delete record.pending;
        return {revoked:true,epoch:2};
      },true);
    },
    time(device, proof, boot) {
      return transaction(device, (entry, record, time) => {
        if (!record.active) fail('committed_enrollment_receipt_required');
        const body = deviceProof(proof, entry, 'BOOTTCH1', 1), nonce = body.subarray(32, 64); fresh(record, nonce);
        // No Firebase login or phone-provided wall clock is needed for an enrolled device's fresh signed challenge.
        return { anchor: anchor(entry, nonce, time, boot), seedRequired: true };
      });
    },
  };
}
