import type { FaceBaseline, FaceObservation } from './mhv.ts';

export type NormalizedFaceLandmark = { x: number; y: number; z?: number; visibility?: number };

const distance = (a: NormalizedFaceLandmark, b: NormalizedFaceLandmark) => Math.hypot(a.x - b.x, a.y - b.y);

function mean(values: number[]) { return values.reduce((total, value) => total + value, 0) / values.length; }

export function extractFaceObservation(landmarks: NormalizedFaceLandmark[], timestampMs: number): { observation: FaceObservation; baseline: FaceBaseline } | null {
  if (landmarks.length < 264) return null;
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  const chin = landmarks[152];
  const forehead = landmarks[10];
  if (![leftEye, rightEye, nose, chin, forehead].every((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y))) return null;
  const eyeDistance = distance(leftEye, rightEye);
  const faceHeight = distance(forehead, chin);
  if (eyeDistance < 0.02 || faceHeight < 0.04) return null;
  const eyeAspect = (corners: [number, number], upper: [number, number], lower: [number, number]) => {
    const horizontal = distance(landmarks[corners[0]], landmarks[corners[1]]);
    if (horizontal < 0.005) return 0;
    return (distance(landmarks[upper[0]], landmarks[lower[0]]) + distance(landmarks[upper[1]], landmarks[lower[1]])) / (2 * horizontal);
  };
  const earLeft = eyeAspect([33, 133], [160, 153], [144, 158]);
  const earRight = eyeAspect([362, 263], [385, 373], [380, 387]);
  const eyeAspectRatio = mean([earLeft, earRight]);
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const yaw = -(nose.x - eyeMidX) / eyeDistance;
  const pitch = (nose.y - eyeMidY) / faceHeight;
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
  const xs = landmarks.map(({ x }) => x).filter(Number.isFinite);
  const ys = landmarks.map(({ y }) => y).filter(Number.isFinite);
  const faceInFrame = Math.min(...xs) > 0.01 && Math.max(...xs) < 0.99 && Math.min(...ys) > 0.01 && Math.max(...ys) < 0.99;
  const visibility = faceInFrame ? 1 : 0;
  const observation = { timestampMs, faceCount: 1, visibility, yaw, pitch, roll, eyeAspectRatio };
  return { observation, baseline: { yaw, pitch, roll, eyeAspectRatio } };
}

export function averageFaceBaseline(samples: FaceBaseline[]): FaceBaseline | null {
  if (samples.length < 12) return null;
  return {
    yaw: mean(samples.map((sample) => sample.yaw)), pitch: mean(samples.map((sample) => sample.pitch)),
    roll: mean(samples.map((sample) => sample.roll)), eyeAspectRatio: mean(samples.map((sample) => sample.eyeAspectRatio)),
  };
}

export function isStableNeutralBaseline(samples: FaceBaseline[], baseline = averageFaceBaseline(samples)): boolean {
  if (!baseline || samples.length < 20) return false;
  const variance = (key: keyof FaceBaseline) => mean(samples.map((sample) => (sample[key] - baseline[key]) ** 2));
  return Math.sqrt(variance('yaw')) < 0.055 && Math.sqrt(variance('pitch')) < 0.045
    && Math.sqrt(variance('roll')) < 0.08 && Math.sqrt(variance('eyeAspectRatio')) < 0.055;
}
