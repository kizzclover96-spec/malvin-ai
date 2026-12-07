import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Login from '../auth/loginscreen';
import { auth } from '../../studio/firebase-auth';

const localDemoEnabled = import.meta.env.DEV && import.meta.env.VITE_STUDIO_LOCAL_DEMO === 'true';

/** Reuses Malvin's established sign-in and registration flow. */
export default function AssistantLogin() {
  const navigate = useNavigate();

  const destination = useLocation().state?.from === '/assistant/admin' ? '/assistant/admin' : '/assistant/studio';

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (user && !user.isAnonymous) navigate(destination, { replace: true });
  }), [navigate, destination]);

  return (
    <div className="min-h-screen bg-[#F5F8FC]">
      <div className="mx-auto max-w-[920px] px-4 pt-5">
        <Link to="/" className="text-sm font-semibold text-[#45566E] hover:text-[#163B70]">← Back to Malvin</Link>
      </div>
      <Login />
      {localDemoEnabled && (
        <div className="mx-auto max-w-[520px] px-5 pb-10 text-center">
          <p className="mb-3 text-xs text-[#64748B]">Local interface and recognition demonstrations only. No account or backend privileges.</p>
          <button type="button" onClick={() => navigate('/assistant/studio?preview=1')} className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#334155] hover:bg-[#F1F5F9]">
            Open local development preview
          </button>
        </div>
      )}
    </div>
  );
}
