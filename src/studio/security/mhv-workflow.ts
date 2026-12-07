import type { createMssCaptcha } from '../supabase.ts';
export type FaceScanPhase = 'camera_initialization' | 'face_positioning' | 'movement_challenge' | 'completed' | 'failed' | 'cancelled';
export type Phase = 'captcha' | 'transitioning' | FaceScanPhase;
type Captcha = Awaited<ReturnType<typeof createMssCaptcha>>;
type State = {
  phase: Phase; captcha: Captcha | null; position: number | null; busy: boolean;
  error: string; backendVerified: boolean; transitionDone: boolean; readyPhase: FaceScanPhase | null;
};
type Event =
  | { type: 'captcha'; value: Captcha }
  | { type: 'position'; value: number }
  | { type: 'busy' }
  | { type: 'error'; message: string }
  | { type: 'verified'; faceEnabled: boolean }
  | { type: 'face'; phase: FaceScanPhase }
  | { type: 'transition_done' }
  | { type: 'retry' };
export const initial: State = { phase: 'captcha', captcha: null, position: null, busy: false,
  error: '', backendVerified: false, transitionDone: false, readyPhase: null };
export function mhvWorkflowReducer(state: State, event: Event): State {
  switch (event.type) {
    case 'captcha': return { ...state, captcha: event.value, position: null, busy: false };
    case 'position': return { ...state, position: event.value };
    case 'busy': return { ...state, busy: true, error: '' };
    case 'error': return { ...state, busy: false, error: event.message };
    case 'verified': if (state.phase !== 'captcha') return state; return { ...state, phase: event.faceEnabled ? 'transitioning' : 'completed',
      captcha: null, position: null, busy: false, error: '', backendVerified: true };
    case 'face':
      if (!state.backendVerified) return state;
      if (state.phase === 'cancelled') return state;
      if (state.phase === 'transitioning' && !state.transitionDone && !['failed','cancelled'].includes(event.phase)) {
        return { ...state, readyPhase: event.phase };
      }
      return { ...state, phase: event.phase, readyPhase: event.phase };
    case 'transition_done': if (state.phase !== 'transitioning') return state; return { ...state, transitionDone: true, phase: state.readyPhase ?? 'camera_initialization' };
    case 'retry': if (!state.backendVerified || !['failed','cancelled'].includes(state.phase)) return state; return { ...state, phase: 'transitioning', readyPhase: null, transitionDone: false, error: '' };
  }
}

