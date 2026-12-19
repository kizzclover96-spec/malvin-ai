import { useCallback, useEffect, useRef, useState } from 'react';
import { createMhvChallenge, scoreMovement, type FaceBaseline, type FaceObservation, type MhvAction, type MhvChallenge } from '../../../studio/security/mhv';
import { averageFaceBaseline, extractFaceObservation, isStableNeutralBaseline } from '../../../studio/security/mhv-landmarks';
import { claimRecognitionCamera } from '../../../studio/security/camera-session';

import type { FaceScanPhase } from '../../../studio/security/mhv-workflow';
type Tracker = {
  challenge: MhvChallenge | null;
  baselineSamples: FaceBaseline[];
  baseline: FaceBaseline | null;
  observations: FaceObservation[];
  index: number;
  stepStartedAt: number;
  lastVideoTime: number;
};

export const ACTION_LABEL: Record<MhvAction, string> = {
  turn_left: 'Turn your head to the left side of the preview',
  turn_right: 'Turn your head to the right side of the preview',
  look_up: 'Look upward',
  look_down: 'Look downward',
  eyes_close: 'Close both eyes briefly',
  eyes_open: 'Open both eyes and look forward',
};
const basePath = import.meta.env.BASE_URL;
async function bounded<T>(operation: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally { clearTimeout(timer!); }
}

export function useFaceScan(onPhase: (phase: FaceScanPhase) => void, evaluationEnabled = true) {
  const evaluationRef = useRef(evaluationEnabled);
  evaluationRef.current = evaluationEnabled;
  const phaseRef = useRef(onPhase);
  phaseRef.current = onPhase;
  const notify = useCallback((phase: FaceScanPhase) => phaseRef.current(phase), []);
  const [mhvMessage, setMhvMessage] = useState('');
  const [challenge, setChallenge] = useState<MhvChallenge | null>(null);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [faceCount, setFaceCount] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<{ detectForVideo: (video: HTMLVideoElement, timestamp: number) => { faceLandmarks: Array<Array<{ x: number; y: number; z?: number }>> }; close: () => void } | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const cameraRunRef = useRef(0);
  const releaseOwnershipRef = useRef<(() => void) | null>(null);
  const initializationRef = useRef<AbortController | null>(null);
  const trackerRef = useRef<Tracker>({ challenge: null, baselineSamples: [], baseline: null, observations: [], index: 0, stepStartedAt: 0, lastVideoTime: -1 });
  const releaseCamera = useCallback(() => {
    cameraRunRef.current += 1;
    initializationRef.current?.abort();
    activeRef.current = false;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    releaseOwnershipRef.current?.();
    releaseOwnershipRef.current = null;
  }, []);

  const stopCamera = useCallback(() => {
    releaseCamera();
    notify('cancelled');
    setChallenge(null);
    setChallengeIndex(0);
    setFaceCount(0);
    setMhvMessage('Camera stopped. No image, video or landmark history was saved.');
  }, [releaseCamera]);

  useEffect(() => () => {
    releaseCamera();
  }, [releaseCamera]);

  const startCamera = useCallback(async () => {
    if (releaseOwnershipRef.current) return;
    releaseOwnershipRef.current = claimRecognitionCamera(stopCamera);
    const cameraRun = ++cameraRunRef.current;
    const initialization = new AbortController();
    initializationRef.current = initialization;
    setChallenge(null); setChallengeIndex(0); setFaceCount(0);
    notify('camera_initialization'); setMhvMessage('Requesting camera permission…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost and a supported browser.');
      if ('permissionsPolicy' in document) {
        const policy = document.permissionsPolicy;
        if (policy && typeof policy === 'object' && 'allowsFeature' in policy &&
            typeof policy.allowsFeature === 'function' && !policy.allowsFeature('camera')) {
          throw new Error('This page or embedding frame blocks camera access. Open Studio directly on localhost or HTTPS.');
        }
      }
      const capture = navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      // A late permission result after cancel/timeout must never leave a track live.
      void capture.then(stream => { if (cameraRun !== cameraRunRef.current) stream.getTracks().forEach(track => track.stop()); }, () => {});
      const stream = await bounded(capture, 45_000, 'Camera permission timed out. Allow the camera in browser settings and retry.');
      if (cameraRun !== cameraRunRef.current) { for (const track of stream.getTracks()) track.stop(); return; }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error('Camera preview is unavailable.');
      video.muted = true; video.playsInline = true; video.srcObject = stream;
      setMhvMessage('Camera connected. Starting live preview…');
      await bounded(video.play(), 10_000, 'The camera connected but video playback did not start. Stop other camera applications and retry.');
      if (cameraRun !== cameraRunRef.current) return;
      setMhvMessage('Live preview active. Loading the face recognition engine…');
      const vision = await bounded(import('@mediapipe/tasks-vision'), 15_000, 'Loading the local recognition library timed out.');
      if (cameraRun !== cameraRunRef.current) return;
      const modelUrl = `${basePath}mss-recognition/models/face_landmarker.task`;
      const modelResponse = await bounded(fetch(modelUrl, { signal: initialization.signal }), 15_000, 'The local face model request timed out.');
      if (!modelResponse.ok || modelResponse.headers.get('content-type')?.includes('text/html')) {
        throw new Error('The local face model is unavailable. Restart the Vite development server and retry.');
      }
      const model = await bounded(modelResponse.arrayBuffer(), 15_000, 'The local face model download timed out.');
      if (cameraRun !== cameraRunRef.current) return;
      setMhvMessage('Live preview active. Initializing local WASM and the face model…');
      const wasm = await bounded(vision.FilesetResolver.forVisionTasks(`${basePath}mss-recognition/wasm`, false), 15_000, 'The local WASM resolver timed out.');
      if (cameraRun !== cameraRunRef.current) return;
      const creation = vision.FaceLandmarker.createFromOptions(wasm, {
        baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate: 'CPU' },
        runningMode: 'VIDEO', numFaces: 2, minFaceDetectionConfidence: 0.62, minFacePresenceConfidence: 0.62, minTrackingConfidence: 0.62,
      });
      void creation.then(landmarker => { if (cameraRun !== cameraRunRef.current) landmarker.close(); }, () => {});
      const landmarker = await bounded(creation, 30_000, 'Face recognition initialization timed out. Check the local WASM assets and retry.');
      if (cameraRun !== cameraRunRef.current) return;
      landmarkerRef.current = landmarker;
      activeRef.current = true;
      trackerRef.current = { challenge: null, baselineSamples: [], baseline: null, observations: [], index: 0, stepStartedAt: 0, lastVideoTime: -1 };
      notify('face_positioning'); setMhvMessage('Center one face in the guide and hold still for neutral calibration.');
      const recognitionStartedAt = performance.now();

      const loop = () => {
        if (!activeRef.current) return;
        if (!evaluationRef.current) { rafRef.current = requestAnimationFrame(loop); return; }
        if (performance.now() - recognitionStartedAt > 60_000) {
          releaseCamera(); notify('failed'); setMhvMessage('The camera challenge timed out. Check lighting and face visibility, then retry.'); return;
        }
        const currentVideo = videoRef.current;
        const tracker = trackerRef.current;
        if (currentVideo && currentVideo.readyState >= 2 && currentVideo.currentTime !== tracker.lastVideoTime && landmarkerRef.current) {
          tracker.lastVideoTime = currentVideo.currentTime;
          const now = performance.now();
          try {
            const result = landmarkerRef.current.detectForVideo(currentVideo, now);
            setFaceCount(result.faceLandmarks.length);
            if (result.faceLandmarks.length !== 1) {
              tracker.baselineSamples = []; tracker.observations = [];
              if (!tracker.baseline) setMhvMessage(result.faceLandmarks.length === 0 ? 'No face found. Improve light and center your face.' : 'More than one face found. Leave only one face in view.');
            } else {
              const derived = extractFaceObservation(result.faceLandmarks[0], now);
              if (!derived || derived.observation.visibility < 1) {
                tracker.baselineSamples = []; tracker.observations = [];
                setMhvMessage('Move closer to the center so your full face is visible.');
              } else if (!tracker.baseline) {
                tracker.baselineSamples.push(derived.baseline);
                if (tracker.baselineSamples.length > 36) tracker.baselineSamples.shift();
                const candidate = averageFaceBaseline(tracker.baselineSamples);
                if (candidate && tracker.baselineSamples.length >= 24 && isStableNeutralBaseline(tracker.baselineSamples, candidate)) {
                  tracker.baseline = candidate;
                  tracker.challenge = createMhvChallenge(Date.now());
                  tracker.index = 0; tracker.stepStartedAt = now; tracker.observations = [];
                  setChallenge(tracker.challenge); setChallengeIndex(0); notify('movement_challenge');
                  setMhvMessage('Calibration complete. Follow each movement prompt; steps advance automatically.');
                } else if (tracker.baselineSamples.length >= 24) setMhvMessage('Hold a steady forward-facing neutral pose so the calibration can settle.');
              } else if (tracker.challenge && tracker.challenge.actions[tracker.index]) {
                tracker.observations.push(derived.observation);
                tracker.observations = tracker.observations.filter((sample) => now - sample.timestampMs <= 1500);
                const action = tracker.challenge.actions[tracker.index];
                const recognition = scoreMovement(action, tracker.baseline, tracker.observations);
                if (recognition.passed) {
                  tracker.index += 1; tracker.stepStartedAt = now; tracker.observations = [];
                  setChallengeIndex(tracker.index);
                  if (tracker.index >= tracker.challenge.actions.length) {
                    releaseCamera();
                    notify('completed');
                    setMhvMessage('Recognition completed. This local demo result does not grant Spindle clearance.');
                  } else setMhvMessage(`Movement recognized (${Math.round(recognition.confidence * 100)}%). Continue to the next prompt.`);
                } else if (now - tracker.stepStartedAt > 7000) {
                  releaseCamera();
                  notify('failed');
                  setMhvMessage(`Could not recognize “${ACTION_LABEL[action]}”. Retry with one face fully visible.`);
                }
              }
            }
          } catch (error) {
            releaseCamera(); notify('failed');
            setMhvMessage(error instanceof Error ? `Recognition stopped: ${error.message}` : 'Recognition stopped unexpectedly.');
          }
        }
        if (activeRef.current) rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (error) {
      if (cameraRun !== cameraRunRef.current) return;
      releaseCamera(); notify('failed');
      const message = error instanceof Error ? `${error.name}: ${error.message}` : 'Camera recognition could not start.';
      setMhvMessage('Camera stopped. ' + message);
    }
  }, [releaseCamera, stopCamera]);

  return { videoRef, startCamera, stopCamera, releaseCamera, message: mhvMessage, challenge, challengeIndex, faceCount };
}
