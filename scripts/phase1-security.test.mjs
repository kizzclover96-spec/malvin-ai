import assert from 'node:assert/strict';
import test from 'node:test';
import {authorizePhase1Operation as authorize} from '../src/studio/phase1Authorization.ts';
import {planOwnerChange} from '../src/studio/phase1OwnerBinding.ts';

const deviceId = 'a'.repeat(32);
const ownerId = 'b'.repeat(32);
const adminCredential = 'c'.repeat(64);
const recoveryCredential = 'd'.repeat(64);
const phoneCredential = 'e'.repeat(64);
const initial = 'f'.repeat(64);
const nonce = '1'.repeat(64);
const assignment = {ownerId, adminCredential, recoveryCredential, phoneCredential};
const unowned = {deviceId, epoch: 0, assignment: null};
const challenge = {nonce, openedAtMs: 1_000, expectedEpoch: 0};
const enrollment = {deviceId, expectedEpoch: 0, nonce, kind: 'enroll', signer: initial, replacement: assignment};

test('enrollment requires matching authority, current physical challenge and previously unowned epoch', () => {
  const change = (patch, now = 2_000) => planOwnerChange(unowned, challenge, now, initial, {...enrollment, ...patch});
  assert.equal(change({signer: phoneCredential}), null);
  assert.equal(change({nonce: initial}), null);
  assert.equal(change({}, 121_000), null);
  assert.equal(change({}).epoch, 1);
  assert.equal(planOwnerChange(change({}), challenge, 2_000, initial, enrollment), null);
});

test('revocation survives state reload and separates recovery from a secondary phone', () => {
  const assigned = planOwnerChange(unowned, challenge, 2_000, initial, enrollment);
  const revokeChallenge = {...challenge, expectedEpoch: 1};
  const revoked = planOwnerChange(assigned, revokeChallenge, 2_000, initial,
    {...enrollment, expectedEpoch: 1, kind: 'revoke', signer: adminCredential, replacement: null});
  assert.equal(revoked.assignment.phoneCredential, null);
  const reloaded = JSON.parse(JSON.stringify(revoked));
  const recovered = {...enrollment, expectedEpoch: 2, kind: 'recover', signer: recoveryCredential};
  const recoveryChallenge = {...challenge, expectedEpoch: 2};
  assert.equal(planOwnerChange(reloaded, challenge, 2_000, initial, recovered), null);
  assert.equal(planOwnerChange(reloaded, recoveryChallenge, 2_000, initial, {...recovered, signer: phoneCredential}), null);
  assert.equal(planOwnerChange(reloaded, recoveryChallenge, 2_000, initial, recovered).epoch, 3);
});

const facts = {
  authenticatedPeer: true, sessionEpoch: 1, ownerEpoch: 1, modeId: 'basic', availability: 'available',
  capabilities: ['sensor.read', 'telephone.call', 'emergency.dispatch', 'intelligence.cloud'],
  requestConfirmed: false, rateAllowed: true, cancelled: false, physicalPresence: false,
  emergencyIntentVerified: true, online: false, cloudAuthorized: false, cloudConsent: false,
};
test('offline system services and verified SOS do not require a cloud lease', () => {
  assert.equal(authorize('sensors', facts), 'authorized');
  assert.equal(authorize('sos', facts), 'authorized');
  assert.equal(authorize('sos', {...facts, emergencyIntentVerified: false}), 'denied');
  assert.equal(authorize('sensors', {...facts, sessionEpoch: 0}), 'denied');
  assert.equal(authorize('sensors', {...facts, authenticatedPeer: false}), 'denied');
});

test('command gates report unavailability and require confirmation independently of ownership', () => {
  assert.equal(authorize('call', facts), 'confirmation_required');
  assert.equal(authorize('call', {...facts, requestConfirmed: true, availability: 'unavailable'}), 'unavailable');
  assert.equal(authorize('call', {...facts, requestConfirmed: true, rateAllowed: false}), 'denied');
  assert.equal(authorize('call', {...facts, requestConfirmed: true, cancelled: true}), 'denied');
  assert.equal(authorize('call', {...facts, requestConfirmed: true}), 'authorized');
});

test('cloud permission cannot expand the existing mode restrictions', () => {
  const cloud = {...facts, online: true, cloudAuthorized: true, cloudConsent: true};
  assert.equal(authorize('cloud', cloud), 'denied');
  assert.equal(authorize('cloud', {...cloud, modeId: 'spindle_0_2'}), 'denied');
  assert.equal(authorize('cloud', {...cloud, modeId: 'spindle_0_3'}), 'authorized');
});
