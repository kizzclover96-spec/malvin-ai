import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, mhvWorkflowReducer as reduce } from '../src/studio/security/mhv-workflow.ts';

test('MHV requires a backend CAPTCHA result before camera events or retries can advance', () => {
  assert.equal(reduce(initial, { type: 'face', phase: 'completed' }), initial);
  assert.equal(reduce(initial, { type: 'retry' }), initial);
  assert.equal(reduce(initial, { type: 'error', message: 'Incorrect answer' }).phase, 'captcha');
});
test('MHV removes CAPTCHA and waits for transition and engine readiness independently', () => {
  const verified = reduce(initial, { type: 'verified', faceEnabled: true });
  assert.equal(verified.phase, 'transitioning');
  assert.equal(verified.captcha, null);
  const ready = reduce(verified, { type: 'face', phase: 'face_positioning' });
  assert.equal(ready.phase, 'transitioning');
  assert.equal(reduce(ready, { type: 'transition_done' }).phase, 'face_positioning');
  assert.equal(reduce(verified, { type: 'transition_done' }).phase, 'camera_initialization');
});
test('MHV cancellation rejects stale engine completion and preserves a distinct CAPTCHA result', () => {
  const verified = reduce(initial, { type: 'verified', faceEnabled: true });
  const cancelled = reduce(verified, { type: 'face', phase: 'cancelled' });
  assert.equal(cancelled.backendVerified, true);
  assert.equal(reduce(cancelled, { type: 'face', phase: 'completed' }), cancelled);
  assert.equal(reduce(cancelled, { type: 'transition_done' }), cancelled);
  const retry = reduce(cancelled, { type: 'retry' });
  assert.equal(retry.phase, 'transitioning');
  assert.equal(retry.transitionDone, false);
});
test('MHV permission/init failures cannot be overwritten by a late transition timer', () => {
  const verified = reduce(initial, { type: 'verified', faceEnabled: true });
  const failed = reduce(verified, { type: 'face', phase: 'failed' });
  assert.equal(failed.phase, 'failed');
  assert.equal(reduce(failed, { type: 'transition_done' }), failed);
});
