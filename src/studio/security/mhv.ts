export type MhvAction = 'turn_left' | 'turn_right' | 'look_up' | 'look_down' | 'eyes_close' | 'eyes_open';

export type FaceObservation = {
  timestampMs: number;
  faceCount: number;
  visibility: number;
  yaw: number;
  pitch: number;
  roll: number;
  eyeAspectRatio: number;
};

export type FaceBaseline = Pick<FaceObservation, 'yaw' | 'pitch' | 'roll' | 'eyeAspectRatio'>;

export type MovementProfile = {
  id: MhvAction;
  minimumDurationMs: number;
  minimumConfidence: number;
  minimumVisibility: number;
  yawDelta?: number;
  pitchDelta?: number;
  eyeAspectRatioRatio?: number;
  direction: 'below' | 'above';
};

// Thresholds are conservative starting values. They require calibration with a
// real landmark tracker and are not represented as certified liveness checks.
export const MHV_MOVEMENT_PROFILES: Record<MhvAction, MovementProfile> = {
  turn_left: { id: 'turn_left', minimumDurationMs: 350, minimumConfidence: 0.72, minimumVisibility: 0.75, yawDelta: 0.18, direction: 'below' },
  turn_right: { id: 'turn_right', minimumDurationMs: 350, minimumConfidence: 0.72, minimumVisibility: 0.75, yawDelta: 0.18, direction: 'above' },
  look_up: { id: 'look_up', minimumDurationMs: 300, minimumConfidence: 0.70, minimumVisibility: 0.75, pitchDelta: 0.14, direction: 'below' },
  look_down: { id: 'look_down', minimumDurationMs: 300, minimumConfidence: 0.70, minimumVisibility: 0.75, pitchDelta: 0.14, direction: 'above' },
  eyes_close: { id: 'eyes_close', minimumDurationMs: 180, minimumConfidence: 0.75, minimumVisibility: 0.68, eyeAspectRatioRatio: 0.68, direction: 'below' },
  eyes_open: { id: 'eyes_open', minimumDurationMs: 180, minimumConfidence: 0.72, minimumVisibility: 0.68, eyeAspectRatioRatio: 0.86, direction: 'above' },
};

export type MhvChallenge = { challengeId: string; actions: MhvAction[]; createdAtMs: number; expiresAtMs: number };

export function createMhvChallenge(nowMs = Date.now(), random: Crypto = globalThis.crypto): MhvChallenge {
  if (!random?.getRandomValues) throw new Error('Secure randomness is unavailable.');
  const actions = Object.keys(MHV_MOVEMENT_PROFILES) as MhvAction[];
  const chosen: MhvAction[] = [];
  while (chosen.length < 4) {
    const bytes = new Uint32Array(1);
    random.getRandomValues(bytes);
    const candidate = actions[bytes[0] % actions.length];
    if (!chosen.includes(candidate)) chosen.push(candidate);
  }
  const idBytes = new Uint8Array(16);
  random.getRandomValues(idBytes);
  const challengeId = [...idBytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return { challengeId, actions: chosen, createdAtMs: nowMs, expiresAtMs: nowMs + 90_000 };
}

export function scoreMovement(action: MhvAction, baseline: FaceBaseline, observations: FaceObservation[]): { passed: boolean; confidence: number; reason: string } {
  const profile = MHV_MOVEMENT_PROFILES[action];
  if (!profile || observations.length < 3) return { passed: false, confidence: 0, reason: 'insufficient_observations' };
  if (![baseline.yaw, baseline.pitch, baseline.roll, baseline.eyeAspectRatio].every(Number.isFinite) || observations.some((sample) => ![sample.timestampMs, sample.visibility, sample.yaw, sample.pitch, sample.roll, sample.eyeAspectRatio].every(Number.isFinite) || sample.visibility < 0 || sample.visibility > 1 || !Number.isInteger(sample.faceCount) || sample.faceCount < 0)) return { passed: false, confidence: 0, reason: 'invalid_observation' };
  if (observations.some((sample) => sample.faceCount !== 1)) return { passed: false, confidence: 0, reason: 'single_face_required' };
  if (observations.some((sample) => sample.visibility < profile.minimumVisibility)) return { passed: false, confidence: 0, reason: 'face_visibility_low' };
  for (let index = 1; index < observations.length; index += 1) {
    if (observations[index].timestampMs <= observations[index - 1].timestampMs) return { passed: false, confidence: 0, reason: 'invalid_observation_timing' };
  }
  const span = observations.at(-1)!.timestampMs - observations[0].timestampMs;
  if (span < profile.minimumDurationMs) return { passed: false, confidence: 0, reason: 'movement_too_short' };

  const matches = observations.filter((sample) => {
    if (profile.yawDelta) return profile.direction === 'below' ? sample.yaw <= baseline.yaw - profile.yawDelta : sample.yaw >= baseline.yaw + profile.yawDelta;
    if (profile.pitchDelta) return profile.direction === 'below' ? sample.pitch <= baseline.pitch - profile.pitchDelta : sample.pitch >= baseline.pitch + profile.pitchDelta;
    if (profile.eyeAspectRatioRatio) return profile.direction === 'below' ? sample.eyeAspectRatio <= baseline.eyeAspectRatio * profile.eyeAspectRatioRatio : sample.eyeAspectRatio >= baseline.eyeAspectRatio * profile.eyeAspectRatioRatio;
    return false;
  }).length;
  const confidence = matches / observations.length;
  return { passed: confidence >= profile.minimumConfidence, confidence, reason: confidence >= profile.minimumConfidence ? 'movement_profile_matched' : 'movement_profile_not_matched' };
}

export function validateMhvSequence(challenge: MhvChallenge, completed: MhvAction[], nowMs = Date.now()): { accepted: boolean; reason: string } {
  if (nowMs >= challenge.expiresAtMs) return { accepted: false, reason: 'challenge_expired' };
  if (completed.length !== challenge.actions.length || completed.some((action, index) => action !== challenge.actions[index])) return { accepted: false, reason: 'challenge_order_mismatch' };
  return { accepted: true, reason: 'sequence_matched' };
}
