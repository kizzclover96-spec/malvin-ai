import test from 'node:test';
import assert from 'node:assert/strict';
import { createMhvChallenge, scoreMovement, validateMhvSequence } from '../src/studio/security/mhv.ts';
import { calculateAge, evaluateMavScreening, matchOwnerNames } from '../src/studio/security/mav.ts';
import { averageFaceBaseline, extractFaceObservation, isStableNeutralBaseline } from '../src/studio/security/mhv-landmarks.ts';
import { detectDocumentBounds, evaluateRecognizedSyntheticDocument, estimateDocumentImageQuality, extractSyntheticDocumentFields } from '../src/studio/security/mav-image.ts';
import { getMpcAgreement, MPC_AGREEMENTS } from '../src/studio/security/mpc.ts';
import { getMssPresentationPolicy, getMssRequirementStatus, MSS_PRESENTATION_POLICY_VERSION } from '../src/studio/security/mss-presentation-policy.ts';

const observations = (count, transform, { start = 0, step = 100, faceCount = 1, visibility = 0.96 } = {}) => Array.from({ length: count }, (_, index) => ({
  timestampMs: start + index * step, faceCount, visibility, yaw: 0, pitch: 0, roll: 0, eyeAspectRatio: 0.3, ...transform(index),
}));

test('MHV generates four distinct cryptographically random movement instructions', () => {
  const challenge = createMhvChallenge(1000);
  assert.equal(challenge.actions.length, 4);
  assert.equal(new Set(challenge.actions).size, 4);
  assert.equal(challenge.expiresAtMs, 91_000);
  assert.equal(validateMhvSequence(challenge, challenge.actions, 2000).accepted, true);
  assert.equal(validateMhvSequence(challenge, [...challenge.actions].reverse(), 2000).reason, 'challenge_order_mismatch');
  assert.equal(validateMhvSequence(challenge, challenge.actions, challenge.expiresAtMs).reason, 'challenge_expired');
});

test('MHV movement profiles score left, right, up, down, eye close and eye reopen', () => {
  const baseline = { yaw: 0, pitch: 0, roll: 0, eyeAspectRatio: 0.3 };
  assert.equal(scoreMovement('turn_left', baseline, observations(6, () => ({ yaw: -0.24 }))).passed, true);
  assert.equal(scoreMovement('turn_right', baseline, observations(6, () => ({ yaw: 0.24 }))).passed, true);
  assert.equal(scoreMovement('look_up', baseline, observations(6, () => ({ pitch: -0.2 }))).passed, true);
  assert.equal(scoreMovement('look_down', baseline, observations(6, () => ({ pitch: 0.2 }))).passed, true);
  assert.equal(scoreMovement('eyes_close', baseline, observations(6, () => ({ eyeAspectRatio: 0.1 }))).passed, true);
  assert.equal(scoreMovement('eyes_open', { ...baseline, eyeAspectRatio: 0.15 }, observations(6, () => ({ eyeAspectRatio: 0.3 }))).passed, true);
});

test('MHV rejects absent, multiple, invisible, short or discontinuous observations', () => {
  const baseline = { yaw: 0, pitch: 0, roll: 0, eyeAspectRatio: 0.3 };
  assert.equal(scoreMovement('turn_left', baseline, []).reason, 'insufficient_observations');
  assert.equal(scoreMovement('turn_left', baseline, observations(6, () => ({ yaw: -0.3 }), { faceCount: 2 })).reason, 'single_face_required');
  assert.equal(scoreMovement('turn_left', baseline, observations(6, () => ({ yaw: -0.3 }), { visibility: 0.2 })).reason, 'face_visibility_low');
  assert.equal(scoreMovement('turn_left', baseline, observations(6, () => ({ yaw: Number.NaN }))).reason, 'invalid_observation');
  assert.equal(scoreMovement('turn_left', baseline, observations(3, () => ({ yaw: -0.3 }), { step: 50 })).reason, 'movement_too_short');
  const unordered = observations(4, () => ({ yaw: -0.3 })); unordered[2].timestampMs = 100;
  assert.equal(scoreMovement('turn_left', baseline, unordered).reason, 'invalid_observation_timing');
  assert.equal(scoreMovement('turn_left', baseline, observations(6, () => ({ yaw: 0.02 }))).passed, false);
});

test('MHV landmark geometry extracts head orientation and eye aspect from a face mesh', () => {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const set = (id, x, y) => { points[id] = { x, y, z: 0 }; };
  set(33, 0.38, 0.38); set(263, 0.62, 0.38); set(1, 0.5, 0.54); set(10, 0.5, 0.2); set(152, 0.5, 0.72);
  set(133, 0.44, 0.38); set(160, 0.395, 0.37); set(153, 0.395, 0.39); set(144, 0.425, 0.39); set(158, 0.425, 0.37);
  set(362, 0.56, 0.38); set(385, 0.575, 0.37); set(373, 0.575, 0.39); set(380, 0.605, 0.39); set(387, 0.605, 0.37);
  const result = extractFaceObservation(points, 1000);
  assert.ok(result);
  assert.equal(result.observation.visibility, 1);
  assert.ok(result.observation.eyeAspectRatio > 0);
  assert.equal(averageFaceBaseline(Array.from({ length: 24 }, () => result.baseline)) !== null, true);
  assert.equal(isStableNeutralBaseline(Array.from({ length: 24 }, () => result.baseline)), true);
  assert.equal(extractFaceObservation([], 1000), null);
});

test('MAV age calculation handles exact birthdays, thresholds, leap days and invalid dates', () => {
  const day = new Date('2026-12-04T12:00:00Z');
  assert.equal(calculateAge('2010-12-05', day), 15);
  assert.equal(calculateAge('2010-12-04', day), 16);
  assert.equal(calculateAge('2008-12-05', day), 17);
  assert.equal(calculateAge('2008-12-04', day), 18);
  assert.equal(calculateAge('2027-01-01', day), null);
  assert.equal(calculateAge('2010-02-29', day), null);
  assert.equal(calculateAge('2008-02-29', new Date('2026-02-28T12:00:00Z')), 17);
  assert.equal(calculateAge('2008-02-29', new Date('2026-03-01T12:00:00Z')), 18);
});

test('MAV owner matching normalizes accents, case, punctuation and documented name order only', () => {
  assert.equal(matchOwnerNames('JOSÉ GARCÍA', 'Jose Garcia').matches, true);
  assert.equal(matchOwnerNames('John Michael Smith', 'Smith, John Michael').matches, true);
  assert.equal(matchOwnerNames('Anne-Marie O’Neil', 'Anne Marie ONeil').matches, true);
  assert.equal(matchOwnerNames('John Smith', 'David Williams').matches, false);
  assert.equal(matchOwnerNames('', 'John Smith').reason, 'name_missing');
});

test('MAV screening evaluator accepts only labelled synthetic fixtures and never returns a production attestation', () => {
  const base = { syntheticFixture: true, profileId: 'de-national-id', imageQuality: 0.99, logoMatch: true, layoutMatch: true, ocrConfidence: 0.99, registeredName: 'John Michael Smith', extractedName: 'Smith, John Michael', dateOfBirth: '2008-12-04', minimumAge: 18, asOf: new Date('2026-12-04T12:00:00Z') };
  const success = evaluateMavScreening(base);
  assert.equal(success.status, 'screening_successful');
  assert.equal(success.demoOnly, true);
  assert.equal(success.ageThreshold, 18);
  assert.equal('assuranceLevel' in success, false);
  assert.equal(evaluateMavScreening({ ...base, syntheticFixture: false }).status, 'unsupported_document');
  assert.equal(evaluateMavScreening({ ...base, imageQuality: 0.2 }).status, 'insufficient_image_quality');
  assert.equal(evaluateMavScreening({ ...base, logoMatch: false }).status, 'document_inconsistency');
  assert.equal(evaluateMavScreening({ ...base, ocrConfidence: 0.5 }).status, 'ocr_uncertainty');
  assert.equal(evaluateMavScreening({ ...base, extractedName: 'David Williams' }).status, 'owner_name_mismatch');
  assert.equal(evaluateMavScreening({ ...base, dateOfBirth: '2010-12-05', minimumAge: 16 }).status, 'insufficient_age');
  assert.equal(evaluateMavScreening({ ...base, documentExpiry: '2026-12-03' }).reason, 'document_expired_or_invalid');
  assert.equal(evaluateMavScreening({ ...base, profileId: 'unknown' }).status, 'unsupported_document');
});

test('MAV local image helpers detect boundaries, parse only expected fixture fields and require actual recognition thresholds', () => {
  const text = 'DEMO COUNTRY\nTESTLAND\nDEMO CARD\nLOCAL SYNTHETIC PROFILE\nLEGAL NAME: ALEXANDRA EXAMPLE\nDATE OF BIRTH: 04.12.2000\nVALID UNTIL: 04.12.2030';
  const fields = extractSyntheticDocumentFields(text);
  assert.equal(fields.legalName, 'ALEXANDRA EXAMPLE');
  assert.equal(fields.dateOfBirth, '2000-12-04');
  assert.equal(fields.expiryDate, '2030-12-04');
  assert.equal(fields.layoutMatches, true);
  const width = 60; const height = 40; const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) { const x = i % width; const y = Math.floor(i / width); const inside = x >= 8 && x < 52 && y >= 7 && y < 33; const color = inside ? 240 : 32; data.set([color, color, color, 255], i * 4); }
  const bounds = detectDocumentBounds({ width, height, data });
  assert.ok(bounds); assert.ok(bounds.x >= 7 && bounds.x <= 9); assert.ok(bounds.y >= 6 && bounds.y <= 8);
  const quality = estimateDocumentImageQuality({ width, height, data });
  assert.equal(quality.resolutionOk, false);
  const result = evaluateRecognizedSyntheticDocument({ ocrText: text, ocrConfidence: 96, logoScore: 0.95, emblemScore: 0.92, imageQuality: 0.9, registeredLegalName: 'Alexandra Example', minimumAge: 18, asOf: new Date('2026-12-04T12:00:00Z') });
  assert.equal(result.status, 'recognition_completed'); assert.equal(result.age, 26); assert.equal(result.demoOnly, true);
  const basic = evaluateRecognizedSyntheticDocument({ ocrText: text, ocrConfidence: 96, logoScore: 0.95, emblemScore: 0.92, imageQuality: 0.9, registeredLegalName: 'Alexandra Example', minimumAge: null, asOf: new Date('2026-12-04T12:00:00Z') });
  assert.equal(basic.status, 'recognition_completed'); assert.match(basic.message, /no MAV age requirement/i);
  assert.equal(evaluateRecognizedSyntheticDocument({ ocrText: text, ocrConfidence: 96, logoScore: 0.5, emblemScore: 0.92, imageQuality: 0.9, registeredLegalName: 'Alexandra Example', minimumAge: 18 }).status, 'unsupported_document');
});

test('MPC has versioned, distinct policies for both Spindle modes and no Basic agreement', () => {
  assert.equal(getMpcAgreement('basic'), null);
  assert.equal(MPC_AGREEMENTS.spindle_0_2.version, 'spindle-0.2-beta-v1');
  assert.equal(MPC_AGREEMENTS.spindle_0_3.version, 'spindle-0.3-beta-v1');
  assert.ok(MPC_AGREEMENTS.spindle_0_2.advantages.length >= 3);
  assert.ok(MPC_AGREEMENTS.spindle_0_3.limitations.some((line) => line.toLowerCase().includes('cloud vin')));
  assert.ok(MPC_AGREEMENTS.spindle_0_3.terms.some((line) => line.toLowerCase().includes('professional judgement')));
});

test('MSS frontend presentation policy lists the required checks for every mode', () => {
  const basic = getMssPresentationPolicy('basic').requirements;
  const spindle02 = getMssPresentationPolicy('spindle_0_2').requirements;
  const spindle03 = getMssPresentationPolicy('spindle_0_3').requirements;
  assert.equal(MSS_PRESENTATION_POLICY_VERSION, 'mss-clearance-presentation-v1');
  assert.deepEqual(basic.map(({ id }) => id), ['email', 'eligibility', 'captcha']);
  assert.equal(spindle02.find(({ id }) => id === 'age')?.minimumAge, 16);
  assert.equal(spindle02.some(({ id }) => id === 'totp'), false);
  assert.equal(spindle03.find(({ id }) => id === 'age')?.minimumAge, 18);
  assert.ok(spindle03.some(({ id }) => id === 'totp'));
  assert.ok(spindle03.some(({ id }) => id === 'agreement'));
});

test('MSS requirement status stays unverified offline and uses backend completion only when connected', () => {
  const completed = { complete: true, available: true };
  const required = { complete: false, available: true };
  assert.equal(getMssRequirementStatus(required, 'checking'), 'pending');
  assert.equal(getMssRequirementStatus(completed, 'unavailable'), 'unavailable');
  assert.equal(getMssRequirementStatus(completed, 'connected'), 'verified');
  assert.equal(getMssRequirementStatus(required, 'connected'), 'action_required');
  assert.equal(getMssRequirementStatus({ ...required, status: 'expired' }, 'connected'), 'expired');
  assert.equal(getMssRequirementStatus({ ...completed, status: 'expired' }, 'connected'), 'expired');
  assert.equal(getMssRequirementStatus({ ...required, status: 'awaiting_verification' }, 'connected'), 'in_progress');
});
