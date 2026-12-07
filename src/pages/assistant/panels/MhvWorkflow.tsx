import { useEffect, useReducer, useRef } from 'react';
import { createMssCaptcha, verifyMssCaptcha } from '../../../studio/supabase';
import { ACTION_LABEL, useFaceScan } from './useFaceScan';

import { initial, mhvWorkflowReducer } from '../../../studio/security/mhv-workflow';
import './MhvWorkflow.css';

export default function MhvWorkflow({ purpose, faceEnabled, onReturn }: {
  purpose: string; faceEnabled: boolean; onReturn: () => void;
}) {
  const [state, dispatch] = useReducer(mhvWorkflowReducer, initial);
  const scan = useFaceScan(phase => dispatch({ type: 'face', phase }), state.transitionDone);
  const request = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);

  const loadCaptcha = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const controller = new AbortController();
    request.current = controller;
    try {
      const captcha = await createMssCaptcha(purpose, controller.signal);
      if (mounted.current && stateRef.current.phase === 'captcha') dispatch({ type: 'captcha', value: captcha });
      return true;
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) dispatch({ type: 'error', message: error instanceof Error ? error.message : 'CAPTCHA unavailable. Retry when connected.' });
      return false;
    } finally { inFlight.current = false; }
  };
  useEffect(() => {
    if (state.phase !== 'captcha') return;
    let active = true, failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const ok = await loadCaptcha();
      if (!active) return;
      failures = ok ? 0 : failures + 1;
      if (failures < 3) timer = setTimeout(refresh, ok ? 15_000 : 5000 * 2 ** (failures - 1));
    };
    void refresh();
    return () => { active = false; clearTimeout(timer); request.current?.abort(); };
  }, [state.phase === 'captcha', purpose]);

  useEffect(() => {
    if (state.phase !== 'transitioning') return;
    void scan.startCamera();
    const timer = setTimeout(() => dispatch({ type: 'transition_done' }), 3000);
    return () => clearTimeout(timer);
  }, [state.phase === 'transitioning', scan.startCamera]);

  useEffect(() => {
    if (state.phase !== 'completed') return;
    const timer = setTimeout(onReturn, 3000);
    return () => clearTimeout(timer);
  }, [state.phase, onReturn]);

  const submit = async () => {
    if (state.busy || inFlight.current || !state.captcha || state.position === null) return;
    dispatch({ type: 'busy' });
    inFlight.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await verifyMssCaptcha(state.captcha.challengeId, state.position, purpose, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      if (result.verified === true) dispatch({ type: 'verified', faceEnabled });
      else {
        dispatch({ type: 'error', message: 'Incorrect or expired answer. Choose the requested symbol in a new challenge.' });
        inFlight.current = false;
        await loadCaptcha();
      }
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) dispatch({ type: 'error', message: error instanceof Error ? error.message : 'CAPTCHA verification failed.' });
    } finally { inFlight.current = false; }
  };
  const action = scan.challenge?.actions[scan.challengeIndex];
  const scanning = ['transitioning','camera_initialization','face_positioning','movement_challenge'].includes(state.phase);
  const button = 'mhv-secondary min-h-11 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-60';
  return <section data-mhv-stage={state.phase} className="mhv-workflow mt-4 space-y-3">
    {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
    {state.phase === 'captcha' && <>
      {state.captcha ? <>
        <p className="font-semibold text-[#172A45]">{state.captcha.targetPrompt}</p>
        <img src={'data:image/png;base64,' + state.captcha.image} alt={'Find the ' + state.captcha.target} className="h-56 w-56" />
        <fieldset disabled={state.busy}><legend className="mb-3 text-sm font-medium text-[#43556D]">Select the matching image position</legend>
          <div className="grid w-56 grid-cols-3 gap-2">{state.captcha.alternatives.positions.map(position =>
            <button type="button" className="mhv-choice min-h-14 rounded-xl transition disabled:cursor-not-allowed"
              key={position} aria-pressed={state.position === position}
              onClick={() => dispatch({ type: 'position', value: position })}>{position}</button>)}</div>
        </fieldset>
        <button type="button" className="mhv-verify flex min-h-12 w-56 items-center justify-center rounded-xl shadow-md transition" disabled={state.busy || state.position === null} onClick={() => void submit()}>{state.busy ? 'Verifying...' : 'Verify CAPTCHA'}</button>
      </> : <p role="status">Loading CAPTCHA...</p>}
      <button type="button" className={button} disabled={state.busy} onClick={() => void loadCaptcha()}>New challenge</button>
    </>}
    {scanning && <>
      {(state.phase === 'transitioning' || state.phase === 'camera_initialization') &&
        <div role="status" className="flex items-center gap-3"><span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-blue-700" />
          <span>{state.phase === 'transitioning' ? 'Opening face scan...' : 'Initializing face scan...'}<small className="block">{scan.message}</small></span></div>}
      <div className={'relative overflow-hidden rounded-xl bg-slate-900 ' + (['transitioning','camera_initialization'].includes(state.phase) ? 'hidden' : '')}>
        <video ref={scan.videoRef} autoPlay muted playsInline aria-label="Face scan live preview" className="aspect-video w-full -scale-x-100 object-cover" />
        <div aria-hidden className="pointer-events-none absolute inset-x-[25%] inset-y-[10%] rounded-[50%] border-2 border-white/80" />
      </div>
      {['face_positioning','movement_challenge'].includes(state.phase) && <>
        <p role="status">{scan.message}</p>
        <p>{scan.faceCount === 1 ? 'One face visible' : scan.faceCount > 1 ? 'Keep only one face in view' : 'Center your face inside the guide'}</p>
        {action && <p className="font-semibold">{ACTION_LABEL[action]}</p>}
        <progress aria-label="Movement challenge progress" max={scan.challenge?.actions.length ?? 4} value={scan.challengeIndex} />
      </>}
      <p className="text-xs text-slate-600">Backend CAPTCHA passed. This local face scan provides demonstration feedback.</p>
      <button type="button" className={button} onClick={scan.stopCamera}>Cancel face scan</button>
    </>}
    {['completed','failed','cancelled'].includes(state.phase) && <div role="status">
      <p>{state.phase === 'completed' ? faceEnabled ? 'Facial movement challenge completed.' : 'Backend CAPTCHA verified.' : state.phase === 'failed' ? 'Face scan failed. ' + scan.message : 'Face scan cancelled. Camera stopped.'}</p>
      {faceEnabled && <p className="text-sm">CAPTCHA is backend verified. The face result is local feedback and grants no additional clearance.</p>}
      {state.phase !== 'completed' && <button type="button" className={button} onClick={() => dispatch({ type: 'retry' })}>Retry face scan</button>}
      <button type="button" className={button} onClick={onReturn}>Return to security requirements</button>
    </div>}
  </section>;
}
