import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../studio/firebase-auth';
import AssistantStudio from './AssistantStudio';
import { checkSupabaseConnection } from '../../studio/supabase';

type GateState = 'checking' | 'allowed' | 'signed-out';
type BackendState = 'connecting' | 'ready' | 'error' | 'restricted';
const localDemoEnabled = import.meta.env.DEV && import.meta.env.VITE_STUDIO_LOCAL_DEMO === 'true';

export default function StudioAuthGate({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const previewRequested = new URLSearchParams(location.search).get('preview') === '1';
  const [state, setState] = useState<GateState>('checking');
  const [backendState, setBackendState] = useState<BackendState>('connecting');
  const [backendError, setBackendError] = useState('');
  const [accountId, setAccountId] = useState('');

  useEffect(() => {
    let active = true;
    let authEvent = 0;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const currentEvent = ++authEvent;
      if (!user || user.isAnonymous) {
        if (active) { setState('signed-out'); setBackendState('connecting'); setAccountId(''); }
        return;
      }
      if (active) { setState('allowed'); setBackendState('connecting'); setBackendError(''); setAccountId(user.uid); }
      try {
        const result = await checkSupabaseConnection() as { account?: { account_status?: string; firebase_uid?: string } };
        if (result.account?.firebase_uid !== user.uid) throw Error('The backend could not confirm the signed-in account.');
        if (active && currentEvent === authEvent) setBackendState(result.account?.account_status === 'active' ? 'ready' : 'restricted');
      } catch (reason) {
        if (!active || currentEvent !== authEvent) return;
        setBackendError(reason instanceof Error ? reason.message : 'Malvin backend connection is unavailable.');
        setBackendState('error');
      }
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  if (state === 'allowed' && children) {
    if (backendState !== 'ready') return <p role="status">{backendState === 'connecting' ? 'Checking Malvin account...' : 'Studio administration requires an active connected Malvin account.'}</p>;
    return <Fragment key={accountId}>{children}</Fragment>;
  }
  if (state === 'allowed') return <AssistantStudio key={accountId} accountId={accountId || 'local-demo'} backendState={backendState} backendError={backendError} />;
  if (state === 'signed-out') {
    if (!children && localDemoEnabled && previewRequested) return <AssistantStudio developmentPreview />;
    return <Navigate to="/assistant/login" replace state={{ from: location.pathname }} />;
  }
  return <div className="flex min-h-screen items-center justify-center bg-[#F5F8FC] text-sm text-[#52637A]">Checking Malvin account…</div>;
}
