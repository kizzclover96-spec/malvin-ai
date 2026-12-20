import { QRCodeSVG } from 'qrcode.react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Activity, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { newId, VARIABLES } from '../../../studio/defaults';
import type { Rule } from '../../../studio/types';
import { Badge, Button, Card, Field, Select, TextInput } from '../ui';
import type { PanelProps } from './types';
import { INTELLIGENCE_MODES, INTELLIGENCE_MODE_VERSION, legacyModeFor, VIN_POLICY_VERSION } from '../../../studio/intelligence';
import { buildAnalyticsReport, summarizeLocalUsage, type UsageSummary } from '../../../studio/usage';
import { acceptMssAgreement, authorizeMssMode, beginMssTotpSetup, cancelMavVerification, getMavStatus, getMavVerificationStatus, getMssPolicyDocument, getMyVinUsage, mssAction, requestMssEligibilityReview, startMavVerification, submitProductAnalytics, SUPABASE_CONFIGURED, updateAnalyticsConsent, verifyMssTotp, type MavSessionResult, type MavStatus, type MssClearance, type MssPolicyDocument, type MssRequirement } from '../../../studio/supabase';
import { auth } from '../../../studio/firebase-auth';
import { modeEvidence, studioEvidence } from '../../../studio/capabilities';
import { canReport } from '../../../studio/accountPreferences';
import { checkCloudConfiguration } from '../../../studio/supabase';
import { getMssPresentationPolicy, getMssRequirementStatus, MSS_PRESENTATION_POLICY_VERSION, type MssRequirementStatus } from '../../../studio/security/mss-presentation-policy';
import MhvWorkflow from './MhvWorkflow';
import { getMpcAgreement } from '../../../studio/security/mpc';

const LocalRecognitionDemo = import.meta.env.DEV ? lazy(() => import('./RecognitionDemo')) : null;
const localRecognitionDemoEnabled = import.meta.env.DEV && import.meta.env.VITE_MSS_RECOGNITION_DEMO === 'true';
type ClearanceConnection = 'checking' | 'connected' | 'unavailable';

const statusLabel: Record<MssRequirementStatus, string> = {
  pending: 'Pending', in_progress: 'In progress', verified: 'Verified', demonstration_passed: 'Demonstration passed',
  failed: 'Failed', expired: 'Expired', unavailable: 'Unavailable', action_required: 'Action required',
};

const localVinsForMode = (summary: UsageSummary, id: typeof INTELLIGENCE_MODES[number]['id']) =>
  id === 'spindle_0_3' ? summary.localVins : summary.localByMode[id] ?? 0;

export default function IntelligencePanel({ config, update, accountId, backendReady, confirmedConsent, setConfirmedConsent, retrySync }: PanelProps) {
  const popupRequests = useRef(new AbortController());
  const clearanceRequest = useRef<Promise<void> | null>(null);
  const [health, setHealth] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [usage, setUsage] = useState<UsageSummary>(() => summarizeLocalUsage(undefined, accountId));
  const [serverUsage, setServerUsage] = useState<{ cloudVins: number; cloudAllowance: number; cloudRemaining: number; syncStatus: string } | null>(null);
  const [usageStatus, setUsageStatus] = useState('Usage is stored locally on this browser until an authorised account sync is available.');
  const [consentBusy, setConsentBusy] = useState(false);
  const [clearanceMode, setClearanceMode] = useState<typeof config.intelligenceModeId | null>(null);
  useEffect(() => {
    popupRequests.current = new AbortController();
    return () => {
      popupRequests.current.abort();
      clearanceRequest.current = null;
    };
  }, [clearanceMode]);
  const [clearance, setClearance] = useState<MssClearance | null>(null);
  const [clearanceBusy, setClearanceBusy] = useState(false);
  const [clearanceError, setClearanceError] = useState('');
  const [clearanceConnection, setClearanceConnection] = useState<ClearanceConnection>('checking');
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null);
  const [totpSetup, setTotpSetup] = useState<{ enrollmentId: string; secret: string; otpauthUri: string; instructions: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [mavOpen, setMavOpen] = useState(false);
  const [mavStatus, setMavStatus] = useState<MavStatus | null>(null);
  const [mavSession, setMavSession] = useState<MavSessionResult | null>(null);
  const [mavBusy, setMavBusy] = useState(false);
  const [mavError, setMavError] = useState('');
  const [mpcDocument, setMpcDocument] = useState<MssPolicyDocument | null>(null);
  const [mpcAccepted, setMpcAccepted] = useState(false);
  const [mpcBusy, setMpcBusy] = useState(false);
  const activeMode = INTELLIGENCE_MODES.find((mode) => mode.id === config.intelligenceModeId) ?? INTELLIGENCE_MODES[0];
  const [comparison, setComparison] = useState('');
  const inspected = INTELLIGENCE_MODES.find(mode => mode.id === comparison) ?? activeMode;

  const setRule = (id: string, patch: Partial<Rule>) =>
    update((c) => ({ ...c, rules: c.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));

  const check = async () => {
    setChecking(true);
    setHealth(null);
    try {
      setHealth(await checkCloudConfiguration(accountId));
    } catch (error) {
      setHealth(error instanceof Error ? error.message : 'The authenticated cloud service could not be reached.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const refresh = () => setUsage(summarizeLocalUsage(undefined, accountId));
    refresh();
    window.addEventListener('alex:usage-updated', refresh);
    let active = true;
    if (backendReady && SUPABASE_CONFIGURED) {
      void getMyVinUsage().then((result) => {
        if (!active) return;
        setServerUsage({ cloudVins: result.usage.cloudVins, cloudAllowance: result.usage.cloudAllowance, cloudRemaining: result.usage.cloudRemaining, syncStatus: result.syncStatus });
        setUsageStatus(result.syncStatus);
      }).catch((error: unknown) => {
        if (!active) return;
        setServerUsage(null);
        setUsageStatus(error instanceof Error ? error.message : 'Cloud usage is not available until the account service is connected.');
      });
    }
    return () => { active = false; window.removeEventListener('alex:usage-updated', refresh); };
  }, [config.intelligenceModeId, backendReady, accountId]);

  const selectMode = (id: typeof config.intelligenceModeId) => {
    update((c) => ({ ...c, intelligenceModeId: id, intelligenceModeVersion: INTELLIGENCE_MODE_VERSION, intelligence: legacyModeFor(id), vinPolicyVersion: VIN_POLICY_VERSION }));
  };

  const refreshClearance = (modeId: typeof config.intelligenceModeId): Promise<void> => {
    if (clearanceRequest.current) return clearanceRequest.current;
    const signal = popupRequests.current.signal;
    return clearanceRequest.current = (async () => {
    setClearanceBusy(true); setClearanceError(''); setClearanceConnection('checking');
    try {
      const state = await authorizeMssMode(modeId, signal);
      if (signal.aborted) return;
      setClearanceConnection('connected');
      setClearance(state);
    } catch (error) {
      if (!signal.aborted) { setClearanceConnection('unavailable'); setClearanceError(error instanceof Error ? error.message : 'Security service unavailable.'); }
    }
    finally { if (!signal.aborted) setClearanceBusy(false); }
    })().finally(() => { clearanceRequest.current = null; });
  };
  const startClearance = (modeId: typeof config.intelligenceModeId) => {
    setMavOpen(false); setMavStatus(null); setMavSession(null); setMavError(''); setClearanceMode(modeId); setClearance(null); setClearanceError(''); setClearanceConnection('checking'); setActiveRequirementId(null); setTotpSetup(null); setTotpCode(''); setRecoveryCodes(null); setEmailSent(false); setMpcDocument(null); setMpcAccepted(false);

  };
  useEffect(() => { if (clearanceMode) void refreshClearance(clearanceMode); }, [clearanceMode]);
  const requirementAction = async (item: MssRequirement) => {
    if (!clearanceMode) return;
    setClearanceError('');
    try {
      if (item.action === 'captcha') return;
      if (item.action === 'email') {
        const user = auth.currentUser;
        if (!user || user.isAnonymous || !user.email) throw new Error('Sign in with an email account before verifying your address.');
        if (user.emailVerified) { await refreshEmailStatus(); return; }
        const { sendEmailVerification } = await import('firebase/auth');
        await sendEmailVerification(user); setEmailSent(true); return;
      }
      if (item.action === 'eligibility') { if (clearanceConnection === 'unavailable') return; await requestMssEligibilityReview(); await refreshClearance(clearanceMode); return; }
      if (item.action === 'mav') { setMavOpen(true); setMavStatus(null); setMavSession(null); setMavError(clearanceConnection === 'unavailable' ? 'Backend age status is unavailable; the local demonstration remains available.' : ''); if (clearanceConnection !== 'unavailable') { setMavBusy(true); try { setMavStatus(await getMavStatus()); } catch (error) { setMavError(error instanceof Error ? error.message : 'Age verification status is unavailable.'); } finally { setMavBusy(false); } } return; }
      if (item.action === 'totp') {
        if (clearanceConnection === 'unavailable') return;
        if (item.enrolled) { setTotpSetup(null); setTotpCode(''); return; }
        const setup = await beginMssTotpSetup(); if (!/^[A-Z2-7]{32}$/.test(setup.secret)) throw new Error("Malvin returned an invalid authenticator setup key."); const uri = new URL(setup.otpauthUri); if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" || uri.searchParams.get("secret") !== setup.secret) throw new Error("Invalid authenticator enrollment URI."); setTotpSetup({ enrollmentId: setup.enrollmentId, secret: setup.secret, otpauthUri: setup.otpauthUri, instructions: setup.instructions }); setTotpCode(''); return;
      }
      if (item.action === 'agreement') {
        if (clearanceMode === 'basic') throw new Error('Basic mode has no Spindle agreement.');
        const agreementId = clearanceMode as 'spindle_0_2' | 'spindle_0_3';
        const localAgreement = getMpcAgreement(agreementId);
        const document = clearanceConnection !== 'unavailable'
          ? await getMssPolicyDocument(agreementId).catch(() => {
            if (!localAgreement) throw new Error('The local agreement is unavailable.');
            return { modeId: agreementId, version: localAgreement.version, document: localAgreement };
          })
          : localAgreement ? { modeId: agreementId, version: localAgreement.version, document: localAgreement } : null;
        if (!document) throw new Error('The agreement is unavailable.');
        if (item.version && document.version !== item.version) throw new Error('The agreement changed. Refresh the security requirements before accepting.');
        setMpcDocument(document); setMpcAccepted(false); return;
      }
    } catch (error) { setClearanceError(error instanceof Error ? error.message : 'That security check could not be completed.'); }
  };
  const acceptMpc = async () => {
    if (!mpcDocument || !mpcAccepted || !clearanceMode || clearanceConnection !== 'connected') return;
    setMpcBusy(true); setClearanceError('');
    try { await acceptMssAgreement(mpcDocument.version); setMpcDocument(null); setMpcAccepted(false); await refreshClearance(clearanceMode); }
    catch (error) { setClearanceError(error instanceof Error ? error.message : 'The agreement acceptance was rejected.'); }
    finally { setMpcBusy(false); }
  };
  const submitTotp = async (enrollment: boolean) => {
    if (!clearanceMode) return;
    setClearanceBusy(true); setClearanceError('');
    try {
      const result = await verifyMssTotp(totpCode, enrollment, totpSetup?.enrollmentId);
      if (result.verified === false) throw new Error('That authenticator code was not accepted. Wait for a new code and try again.');
      setTotpCode(''); setTotpSetup(null); if (result.recoveryCodes) setRecoveryCodes(result.recoveryCodes); await refreshClearance(clearanceMode);
    } catch (error) { setClearanceError(error instanceof Error ? error.message : 'TOTP verification failed.'); }
    finally { setClearanceBusy(false); }
  };
  const beginTotpFactorChange = async (recovery: boolean) => {
    if (!totpCode) return;
    setClearanceBusy(true); setClearanceError('');
    try {
      const setup = await mssAction<{ enrollmentId: string; secret: string; otpauthUri: string; instructions: string }>(recovery ? 'totp_recovery_begin' : 'totp_replace_begin', { code: totpCode });
      if (!/^[A-Z2-7]{32}$/.test(setup.secret)) throw new Error("Malvin returned an invalid authenticator setup key."); const uri = new URL(setup.otpauthUri); if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" || uri.searchParams.get("secret") !== setup.secret) throw new Error("Invalid authenticator enrollment URI."); setTotpSetup({ enrollmentId: setup.enrollmentId, secret: setup.secret, otpauthUri: setup.otpauthUri, instructions: setup.instructions }); setTotpCode(''); setRecoveryCodes(null);
    } catch (error) { setClearanceError(error instanceof Error ? error.message : 'Authenticator replacement could not be started.'); }
    finally { setClearanceBusy(false); }
  };
  const refreshEmailStatus = async () => {
    const user = auth.currentUser; if (!user) return;
    const { reload } = await import('firebase/auth'); await reload(user); await user.getIdToken(true);
    if (clearanceMode) await refreshClearance(clearanceMode);
  };

  const beginMavMethod = async (methodId: string) => {
    if (!clearanceMode) return;
    setMavBusy(true); setMavError(''); setMavSession(null);
    try {
      const session = await startMavVerification(clearanceMode, methodId, newId());
      setMavSession(session);
      if (session.status === 'verified' || session.alreadyVerified) { await refreshClearance(clearanceMode); setMavStatus(await getMavStatus()); }
    } catch (error) { setMavError(error instanceof Error ? error.message : 'Age verification could not be started.'); }
    finally { setMavBusy(false); }
  };
  const cancelMavSession = async () => {
    if (!mavSession?.verificationId) return;
    setMavBusy(true);
    try { await cancelMavVerification(mavSession.verificationId); setMavSession({ ...mavSession, status: 'cancelled' }); }
    catch (error) { setMavError(error instanceof Error ? error.message : 'Age verification could not be cancelled.'); }
    finally { setMavBusy(false); }
  };

  useEffect(() => {
    if (!mavOpen || !clearanceMode || !mavSession?.verificationId || !['awaiting_verification','processing','manual_review_required'].includes(mavSession.status)) return;
    const controller = new AbortController();
    let current = true, attempts = 0, failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const latest = await getMavVerificationStatus(mavSession.verificationId!, controller.signal);
        if (!current) return;
        setMavSession(latest); failures = 0;
        if (latest.status === 'verified') { await refreshClearance(clearanceMode); return; }
      } catch (error) {
        if (!current) return;
        failures++;
        setMavError(error instanceof Error ? error.message : 'Age verification unavailable.');
      }
      if (current && ++attempts < 40 && failures < 3) timer = setTimeout(poll, 2500 * 2 ** failures);
      else if (current) setMavError('Automatic refresh stopped. Reopen this check to retry.');
    };
    timer = setTimeout(poll, 2500);
    return () => { current = false; controller.abort(); clearTimeout(timer); };
  }, [mavOpen, mavSession?.verificationId, mavSession?.status, clearanceMode]);

  const changeConsent = async (status: 'granted' | 'denied') => {
    setConsentBusy(true);
    const updatedAt = new Date().toISOString();
    update((c) => ({ ...c, analyticsConsent: { status, updatedAt } }));
    try {
      setConfirmedConsent(null);
      if (!backendReady) throw Error('Account offline.');
      const receipt = await updateAnalyticsConsent(status, accountId);
      if (receipt.status !== status) throw Error('Missing consent confirmation.');
      setConfirmedConsent(status);
      setUsageStatus(status === 'granted' ? 'Analytics consent saved. Only aggregate usage metrics can be uploaded.' : 'Analytics sharing is off. Local functionality and private memory are unchanged.');
    } catch (error) {
      setUsageStatus(error instanceof Error ? `${error.message} Your local choice is saved; nothing will upload until the server confirms consent.` : 'Your local choice is saved; server consent could not be confirmed.');
    } finally { setConsentBusy(false); }
  };

  const syncAnalytics = async () => {
    if (!backendReady || !canReport(config.analyticsConsent.status, confirmedConsent)) return;
    setConsentBusy(true);
    try {
      await submitProductAnalytics(accountId, buildAnalyticsReport(usage, `local-${usage.period}-v${config.vinPolicyVersion}`));
      setUsageStatus('Aggregate usage report synced.');
    } catch (error) {
      setUsageStatus(error instanceof Error ? error.message : 'Analytics sync did not complete. It can be retried later.');
    } finally { setConsentBusy(false); }
  };

  const baseRequirements = clearanceMode ? getMssPresentationPolicy(clearanceMode).requirements : [];
  const visibleClearanceRequirements: (MssRequirement & { description?: string })[] = [
    ...baseRequirements.map((base) => {
      const authoritative = clearance?.requirements.find((item) => item.id === base.id);
      return {
        ...base,
        label: authoritative?.label || base.label,
        required: authoritative?.required ?? true,
        complete: authoritative?.complete ?? false,
        available: authoritative?.available ?? false,
        action: authoritative?.action || base.action,
        status: authoritative?.status ?? (clearanceConnection === 'connected' ? 'not_reported_by_backend' : undefined),
        minimumAge: authoritative?.minimumAge ?? base.minimumAge,
        version: authoritative?.version,
        enrolled: authoritative?.enrolled,
      };
    }),
    ...(clearance?.requirements.filter((item) => !baseRequirements.some((base) => base.id === item.id)) ?? []),
  ];

  return (
    <>
      <Card title="Intelligence" icon={<Sparkles size={18} />} subtitle="How smart your assistant is, and where the thinking happens.">
        <div className="grid gap-3 md:grid-cols-3">
          {INTELLIGENCE_MODES.map((m) => (
            <button
              key={m.id} type="button"
              onClick={() => startClearance(m.id)}
              aria-pressed={config.intelligenceModeId === m.id}
              className={`rounded-2xl border p-4 text-left transition ${
                config.intelligenceModeId === m.id ? 'border-[#2F6FE0] bg-[rgba(47,111,224,0.06)] ring-2 ring-[rgba(47,111,224,0.18)]' : 'border-[rgba(11,18,32,0.1)] hover:bg-[#F5F8FC]'
              }`}
            >
              <div className="flex items-center justify-between gap-2"><div className="malvin-display text-[1rem] font-semibold">{m.title}</div>{config.intelligenceModeId === m.id && <Badge tone="info">Selected</Badge>}</div>
              <p className="mt-1 text-[0.82rem] leading-snug text-[rgba(11,18,32,0.6)]">{m.summary}</p>
              <p className="mt-2 text-[0.76rem] font-medium text-[#2459B8]">{m.connectivity}</p>
              {m.localBenchmark > 0 && <p className="mt-2 text-[0.78rem] font-semibold">{m.localBenchmark.toLocaleString()} Local Vin monthly benchmark · analytics only</p>}
              {m.cloudAllowance > 0 && <p className="mt-2 text-[0.78rem] font-semibold">{m.cloudAllowance.toLocaleString()} Cloud Vins initial monthly allowance</p>}
              <span className="mt-3 block text-[0.76rem] font-semibold">{m.id === 'basic' ? 'Standalone commands' : 'Extended phone intelligence'}</span>
              <span className="mt-1 block text-xs text-[#52637A]">{m.id === 'spindle_0_3' ? 'Cloud authorization required' : 'No cloud inference'}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 border-t border-slate-200 pt-4">
          <label className="flex flex-wrap items-center gap-3 text-sm font-bold">
            Compare capabilities · AISDK {studioEvidence.sdk}
            <select className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800" aria-label="View capabilities"
              value={comparison} onChange={event => setComparison(event.target.value)}>
              <option value="">Current mode · {activeMode.title}</option>
              {INTELLIGENCE_MODES.filter(mode => mode.id !== activeMode.id).map(mode =>
                <option key={mode.id} value={mode.id}>{mode.title}</option>)}
            </select>
          </label>
          {inspected !== activeMode && <p className="mt-2 text-xs font-semibold">Viewing {inspected.title}. Your mode remains {activeMode.title}.</p>}
          <p className="mt-1 text-xs text-slate-600">Account {backendReady ? 'connected' : 'offline'} · Phone resources and physical authorization unverified</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {modeEvidence(inspected.id, backendReady).map(row => <div key={row.id} className="rounded-xl bg-[#F5F8FC] px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[0.82rem]"><strong>{row.label}</strong><Badge tone="info">{row.state}</Badge></div>
              <p className="mt-1 text-xs leading-relaxed text-[#52637A]">{row.detail}</p>
            </div>)}
          </div>
          <details className="mt-3 text-xs text-slate-600"><summary className="cursor-pointer">Essential services across all modes</summary>
            <p className="mt-1">{studioEvidence.phone.join(' · ')}. Each needs its own permissions and compatible hardware.</p>
          </details>
        </div>
        {config.intelligenceModeId === 'spindle_0_3' && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#F5F8FC] p-4">
          <Button small onClick={check} disabled={checking || !backendReady}>{checking ? 'Checking…' : 'Check provider configuration'}</Button>
          {health && <span role="status" className="text-[0.82rem] text-[rgba(11,18,32,0.7)]">{health}</span>}
        </div>}
      </Card>

      <Card title="Monthly Vin usage" icon={<Activity size={18} />} subtitle="Vins are measurement units, not provider tokens or a price. Local benchmarks never restrict supported offline operation.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Reporting period', value: usage.period === 'unassigned' ? 'Unassigned' : usage.period, detail: usage.reportingStatus === 'estimated_local_clock' ? 'Website clock estimate' : 'Waiting for reliable time' },
            { label: 'Local Vins', value: localVinsForMode(usage, activeMode.id).toLocaleString(), detail: activeMode.localBenchmark ? `${activeMode.localBenchmark.toLocaleString()} benchmark · no limit` : 'Recorded separately from Cloud Vins' },
            { label: 'Cloud Vins', value: serverUsage ? serverUsage.cloudVins.toLocaleString() : 'Not verified', detail: !activeMode.cloudAllowance ? 'Account usage only. Cloud calls disabled in this mode.' : serverUsage ? `${serverUsage.cloudRemaining.toLocaleString()} remaining of ${serverUsage.cloudAllowance.toLocaleString()}` : 'Cloud usage comes only from the server ledger' },
            { label: 'Combined', value: serverUsage ? (localVinsForMode(usage, activeMode.id) + serverUsage.cloudVins).toLocaleString() : 'Incomplete', detail: serverUsage ? 'Local plus verified Cloud Vins' : 'Waiting for a signed-in account and Supabase sync' },
          ].map((item) => <div key={item.label} className="rounded-xl bg-[#F5F8FC] p-4">
            <p className="text-[0.74rem] font-semibold uppercase tracking-wide text-[rgba(11,18,32,0.52)]">{item.label}</p>
            <p className="mt-1 text-[1.2rem] font-bold text-[#0B1220]">{item.value}</p>
            <p className="mt-1 text-[0.76rem] text-[rgba(11,18,32,0.58)]">{item.detail}</p>
          </div>)}
        </div>
        {activeMode.localBenchmark > 0 && <div className="mt-4">
          <div className="mb-1.5 flex justify-between gap-2 text-[0.78rem]"><span>Local benchmark use</span><strong>{Math.floor(localVinsForMode(usage, activeMode.id) / activeMode.localBenchmark * 100)}%</strong></div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[#E4EAF2]"><div className="h-full rounded-full bg-[#2F6FE0]" style={{ width: `${Math.min(100, localVinsForMode(usage, activeMode.id) / activeMode.localBenchmark * 100)}%` }} /></div>
          <p className="mt-1.5 text-[0.76rem] text-[rgba(11,18,32,0.55)]">Going over this benchmark does not turn off commands or offline intelligence.</p>
        </div>}
        <p className="mt-4 text-[0.78rem] leading-relaxed text-[rgba(11,18,32,0.58)]">{usageStatus} Local ledger: {usage.localInteractions} interactions, {usage.successfulInteractions} successful, {usage.failedInteractions} unsuccessful. Local and Cloud accounting are separate.</p>
      </Card>

      <Card title="Optional product analytics" icon={<ShieldCheck size={18} />} subtitle="Local usage counters support your own monthly view. This separate choice controls whether aggregate reports are sent to Malvin.">
        <p className="text-[0.83rem] leading-relaxed text-[rgba(11,18,32,0.65)]">Analytics excludes transcripts, microphone audio, personal memories, biometric readings, business records, keystrokes, clipboard data, screenshots, search text, documents and credentials. Withdrawing consent stops future uploads; it does not disable offline features or erase your local usage display.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge tone={canReport(config.analyticsConsent.status, confirmedConsent) ? 'ok' : 'neutral'}>Browser · {config.analyticsConsent.status}</Badge>
          <Badge tone={confirmedConsent === config.analyticsConsent.status ? 'info' : 'warn'}>Account · {confirmedConsent ?? 'unconfirmed'}</Badge>
          {!canReport(config.analyticsConsent.status, confirmedConsent) && <Button onClick={() => void changeConsent('granted')} disabled={consentBusy}>Allow aggregate analytics</Button>}
          {(config.analyticsConsent.status !== 'denied' || confirmedConsent !== 'denied') && <Button variant="danger" onClick={() => void changeConsent('denied')} disabled={consentBusy}>{config.analyticsConsent.status === 'denied' ? 'Retry withdrawal' : 'Decline or withdraw'}</Button>}
          {canReport(config.analyticsConsent.status, confirmedConsent) && <Button onClick={() => void syncAnalytics()} disabled={consentBusy || !backendReady}><RefreshCw size={14} />Sync report</Button>}
        </div>
      </Card>


      {config.intelligence !== 'basic' && (
        <Card
          title="Decision rules"
          subtitle="Act on real sensor readings. A rule never fires when there is no reading."
          action={
            <Button small onClick={() => update((c) => ({ ...c, rules: [...c.rules, { id: newId(), name: 'New rule', enabled: true, sensor: 'heart_rate', op: '>', value: 120, action: 'haptic', param: 'double', cooldownSec: 300 }] }))}>
              <Plus size={14} /> Add rule
            </Button>
          }
        >
          {config.rules.length === 0 && <p className="text-[0.88rem] text-[rgba(11,18,32,0.55)]">No rules yet.</p>}
          <div className="space-y-3">
            {config.rules.map((r) => (
              <div key={r.id} className="rounded-xl border border-[rgba(11,18,32,0.08)] p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-[0.9rem] font-semibold">
                    <input type="checkbox" checked={r.enabled} onChange={(e) => setRule(r.id, { enabled: e.target.checked })} />
                    <TextInput aria-label="Rule name" value={r.name} onChange={(e) => setRule(r.id, { name: e.target.value })} className="!py-1.5" />
                  </label>
                  <Button small variant="danger" aria-label="Delete rule" onClick={() => update((c) => ({ ...c, rules: c.rules.filter((x) => x.id !== r.id) }))}><Trash2 size={14} /></Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-5">
                  <Field label="When">
                    <Select value={r.sensor} onChange={(e) => setRule(r.id, { sensor: e.target.value as Rule['sensor'] })}>
                      <option value="heart_rate">Heart rate</option>
                      <option value="spo2">Blood oxygen</option>
                    </Select>
                  </Field>
                  <Field label="Is">
                    <Select value={r.op} onChange={(e) => setRule(r.id, { op: e.target.value as Rule['op'] })}>
                      <option value=">">above</option>
                      <option value="<">below</option>
                    </Select>
                  </Field>
                  <Field label="Value">
                    <TextInput type="number" value={r.value} onChange={(e) => setRule(r.id, { value: Number(e.target.value) })} />
                  </Field>
                  <Field label="Then">
                    <Select value={r.action} onChange={(e) => setRule(r.id, { action: e.target.value as Rule['action'], param: e.target.value === 'say' ? 'Your heart rate is {heart_rate} beats per minute.' : e.target.value === 'led' ? 'red' : 'double' })}>
                      <option value="haptic">Vibrate</option>
                      <option value="led">Light</option>
                      <option value="say">Speak</option>
                    </Select>
                  </Field>
                  <Field label="Cooldown (s)">
                    <TextInput type="number" min={5} value={r.cooldownSec} onChange={(e) => setRule(r.id, { cooldownSec: Number(e.target.value) })} />
                  </Field>
                </div>
                <div className="mt-3">
                  {r.action === 'say' ? (
                    <Field label="What to say" hint={`Placeholders: ${Object.keys(VARIABLES).filter((k) => VARIABLES[k].kind === 'number').map((k) => `{${k}}`).join(' ')}`}>
                      <TextInput value={r.param} onChange={(e) => setRule(r.id, { param: e.target.value })} />
                    </Field>
                  ) : r.action === 'haptic' ? (
                    <Field label="Vibration pattern">
                      <Select value={r.param} onChange={(e) => setRule(r.id, { param: e.target.value })}>
                        <option value="single">Single pulse</option><option value="double">Double pulse</option><option value="long">Long buzz</option>
                      </Select>
                    </Field>
                  ) : (
                    <Field label="Light colour">
                      <Select value={r.param} onChange={(e) => setRule(r.id, { param: e.target.value })}>
                        <option value="red">Red</option><option value="amber">Amber</option><option value="green">Green</option><option value="blue">Blue</option>
                      </Select>
                    </Field>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {clearanceMode && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1220]/55 p-3 sm:p-6" role="presentation">
        <section role="dialog" aria-modal="true" aria-labelledby="mss-title" className="max-h-[92vh] w-full max-w-[680px] overflow-y-auto rounded-3xl border border-[#DDE7F3] bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4"><div><p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[#52719A]">Malvin Security System</p><h2 id="mss-title" className="malvin-display mt-1 text-[1.4rem] font-bold text-[#112C50]">Security clearance · {INTELLIGENCE_MODES.find((mode) => mode.id === clearanceMode)?.title}</h2><p className="mt-2 text-[0.84rem] text-[#61738A]">Known requirements appear immediately. Only current Malvin backend checks can grant production clearance.</p></div><button type="button" className="rounded-lg px-3 py-1 text-[#52637A] hover:bg-[#F1F5FA]" onClick={() => setClearanceMode(null)}>Close</button></div>
          {clearanceBusy && <p className="mt-4 text-[0.83rem] text-[#52637A]">Checking current authoritative status with Malvin…</p>}
          {clearanceError && <p role="alert" className="mt-4 rounded-lg bg-[#FFF2F0] p-3 text-[0.82rem] text-[#9A2E25]">{clearanceError}</p>}
          {clearanceConnection === 'unavailable' && <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#FFF8E8] p-3 text-[0.78rem] text-[#7A500F]"><p>{!SUPABASE_CONFIGURED ? 'MSS backend is not configured in this deployment. Known requirements and local demonstrations remain available; verification is unverified and production clearance stays locked.' : 'MSS backend is temporarily unavailable. Known requirements and local demonstrations remain available; verification is unverified and production clearance stays locked.'}</p><Button small disabled={clearanceBusy} onClick={() => void refreshClearance(clearanceMode)}>Retry backend</Button></div>}
          <div className="mt-5 space-y-3">
            {(activeRequirementId ? visibleClearanceRequirements.filter((item) => item.id === activeRequirementId) : visibleClearanceRequirements).map((item) => {
              const status = getMssRequirementStatus(item, clearanceConnection);
              const base = baseRequirements.find((requirement) => requirement.id === item.id);
              const tone = status === 'verified' ? 'ok' : status === 'failed' || status === 'expired' ? 'bad' : status === 'unavailable' ? 'warn' : 'info';
              return <article key={item.id} className="rounded-xl border border-[#E1E9F3] p-4">
                {!activeRequirementId ? <button type="button" onClick={() => { setActiveRequirementId(item.id); void requirementAction(item); }} className="flex w-full flex-wrap items-center justify-between gap-3 text-left" aria-label={`Open ${item.label} workflow`}><span><span className="block font-semibold text-[#172A45]">{item.action === 'captcha' ? 'MHV human verification' : item.label}</span><span className="mt-1 block text-[0.76rem] text-[#687B93]">{base?.description ?? item.status ?? 'Additional requirement returned by the Malvin backend.'}</span></span><Badge tone={tone}>{statusLabel[status]}</Badge></button> : <div>
                  <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-[#172A45]">{item.action === 'captcha' ? 'MHV human verification' : item.label}</h3><p className="mt-1 text-[0.76rem] text-[#687B93]">{base?.description ?? 'Additional backend requirement. Its policy details are authoritative.'}</p></div><Badge tone={tone}>{statusLabel[status]}</Badge></div>
                  <Button small className="mt-3" onClick={() => { setActiveRequirementId(null); setMavOpen(false); setMpcDocument(null); }}>Back to security requirements</Button>
                  {item.id === 'captcha' && <MhvWorkflow key={clearanceMode} purpose={`mode:${clearanceMode}`} faceEnabled={localRecognitionDemoEnabled} onReturn={() => { setActiveRequirementId(null); void refreshClearance(clearanceMode); }} />}
                  {item.id === 'email' && <div className="mt-4 space-y-3"><p className="text-[0.78rem] text-[#52637A]">{emailSent ? 'Verification email sent. Verify it, then refresh authoritative status.' : 'A verified email address is required by Malvin.'}</p><div className="flex flex-wrap gap-2"><Button small variant="primary" onClick={() => void requirementAction(item)}>{emailSent ? 'Resend verification email' : 'Send verification email'}</Button><Button small onClick={() => void refreshEmailStatus()}>I verified my email</Button></div></div>}
                  {item.id === 'eligibility' && <div className="mt-4 space-y-3"><p className="text-[0.78rem] text-[#52637A]">Authoritative account status: <strong>{item.status ?? (clearanceConnection === 'connected' ? 'not reported' : 'unverified')}</strong>. A review request does not itself make an account eligible.</p><Button small disabled={clearanceConnection !== 'connected' || clearanceBusy} onClick={() => void requirementAction(item)}>{item.status === 'pending' ? 'Refresh review status' : 'Request eligibility review'}</Button></div>}
                  {item.id === 'age' && <p className="mt-4 rounded-lg bg-[#F5F8FC] p-3 text-[0.78rem] text-[#43556D]">An approved backend method must verify age {item.minimumAge ?? base?.minimumAge}+ and match the registered legal owner name. The local demonstration remains separate.</p>}
                  {item.id === 'totp' && <div className="mt-4 space-y-2">{clearanceConnection !== 'connected' && <p className="text-[0.78rem] text-[#7A500F]">Authenticator setup and verification require the Malvin backend.</p>}{clearanceConnection === 'connected' && !item.complete && !totpSetup && !item.enrolled && <Button small variant="primary" disabled={clearanceBusy} onClick={() => void requirementAction(item)}>Set up authenticator</Button>}{!item.complete && (totpSetup || item.enrolled) && <div className="flex flex-wrap items-end gap-2">{totpSetup && <div className="w-full rounded-lg bg-[#F5F8FC] p-3"><p className="text-[0.78rem]">{totpSetup.instructions}</p><div className="my-4 flex justify-center">
  <div className="rounded-xl bg-white p-3">
    <QRCodeSVG value={totpSetup.otpauthUri} size={220} level="M" marginSize={4} />
  </div>
</div>
<p className="text-sm">Scan with Google Authenticator or another TOTP app. Complete setup within 10 minutes.</p>
<p className="mt-3 text-xs font-semibold">Manual setup key</p>
<p className="mt-2 select-all break-all font-mono text-[0.9rem] font-semibold">{totpSetup.secret}</p>
<button type="button" className="mt-2 rounded-lg border px-3 py-2 text-sm" onClick={() => { void navigator.clipboard.writeText(totpSetup.secret).catch(() => setClearanceError("Copy failed. Select and copy the setup key manually.")); }}>Copy setup key</button></div>}<Field label="Six-digit authenticator code"><TextInput inputMode="text" autoComplete="one-time-code" maxLength={24} value={totpCode} onChange={(e) => setTotpCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24))} /></Field><Button small variant="primary" disabled={clearanceConnection !== 'connected' || clearanceBusy || (totpSetup ? !/^\d{6}$/.test(totpCode) : totpCode.length !== 6)} onClick={() => void submitTotp(!item.enrolled || !!totpSetup)}>Verify TOTP</Button>{item.enrolled && !totpSetup && <><Button small disabled={clearanceConnection !== 'connected' || clearanceBusy || totpCode.length !== 6} onClick={() => void beginTotpFactorChange(false)}>Replace factor</Button><Button small disabled={clearanceConnection !== 'connected' || clearanceBusy || totpCode.length < 20} onClick={() => void beginTotpFactorChange(true)}>Recover with code</Button></>}</div>}{recoveryCodes && <div role="status" className="mt-3 rounded-lg border border-[#E8D59A] bg-[#FFF9E8] p-3"><p className="font-semibold text-[#674B11]">Save these one-time recovery codes now. Malvin will not show them again.</p><div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[0.8rem]">{recoveryCodes.map((code) => <span key={code}>{code}</span>)}</div><Button small className="mt-2" onClick={() => setRecoveryCodes(null)}>I saved these codes</Button></div>}</div>}
                  {item.id === 'agreement' && <p className="mt-4 rounded-lg bg-[#F5F8FC] p-3 text-[0.78rem] leading-relaxed text-[#43556D]">Open the complete Spindle agreement. Its authoritative acceptance is recorded only by Malvin.</p>}
                  {!['captcha', 'email', 'eligibility', 'age', 'totp', 'agreement'].includes(item.id) && <p className="mt-4 rounded-lg bg-[#F5F8FC] p-3 text-[0.78rem] text-[#43556D]">Backend status: {item.status ?? 'unverified'}. This requirement stays fail-closed until Malvin confirms it.</p>}
                </div>}
              </article>;
            })}
            {activeRequirementId && <p className="text-[0.72rem] text-[#718096]">Presentation policy {MSS_PRESENTATION_POLICY_VERSION}. Demonstration results never change backend verification state.</p>}
          </div>
          {!activeRequirementId && <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-[0.76rem] text-[#718096]">Presentation policy {MSS_PRESENTATION_POLICY_VERSION} · backend policy {clearance?.policyVersion ?? 'unverified'}.</p><div className="flex gap-2"><Button small onClick={() => void refreshClearance(clearanceMode)} disabled={clearanceBusy}>Refresh checks</Button>{clearance?.authorized && clearanceConnection === 'connected' && <Button small variant="primary" onClick={() => { selectMode(clearanceMode); retrySync(); setClearanceMode(null); }}>Use this mode</Button>}</div></div>}
        </section>
      </div>}
      {mpcDocument && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0B1220]/70 p-3 sm:p-6">
        <section role="dialog" aria-modal="true" aria-labelledby="mpc-title" className="max-h-[92vh] w-full max-w-[760px] overflow-y-auto rounded-3xl border border-[#DDE7F3] bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4"><div><p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[#52719A]">Malvin Policy Control · {mpcDocument.version}</p><h2 id="mpc-title" className="malvin-display mt-1 text-[1.4rem] font-bold text-[#112C50]">{mpcDocument.document.title}</h2><p className="mt-2 text-[0.84rem] text-[#52637A]">{mpcDocument.document.overview}</p>{clearanceConnection !== 'connected' && <p className="mt-2 text-[0.76rem] text-[#8A5A10]">Local agreement copy for review. Acceptance is unavailable until the Malvin backend responds.</p>}</div><button type="button" className="rounded-lg px-3 py-1 text-[#52637A] hover:bg-[#F1F5FA]" onClick={() => { setMpcDocument(null); setMpcAccepted(false); setActiveRequirementId(null); }}>Close</button></div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {([['Advantages', mpcDocument.document.advantages], ['Limitations', mpcDocument.document.limitations], ['Risks', mpcDocument.document.risks], ['Privacy', mpcDocument.document.privacy], ['Terms and conditions', mpcDocument.document.terms], ['Available now', mpcDocument.document.capabilityStatus.available], ['Beta capabilities', mpcDocument.document.capabilityStatus.beta], ['Planned capabilities', mpcDocument.document.capabilityStatus.planned]] as const).map(([title, entries]) => <section key={title} className="rounded-xl border border-[#E1E9F3] p-4"><h3 className="font-semibold text-[#172A45]">{title}</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-[0.78rem] leading-relaxed text-[#52637A]">{entries.map((entry) => <li key={entry}>{entry}</li>)}</ul></section>)}
            <section className="rounded-xl border border-[#E1E9F3] p-4 sm:col-span-2"><h3 className="font-semibold text-[#172A45]">Recommended usage</h3><p className="mt-2 text-[0.78rem] leading-relaxed text-[#52637A]">{mpcDocument.document.recommendedUsage}</p></section>
          </div>
          <label className="mt-5 flex items-start gap-3 rounded-xl bg-[#F5F8FC] p-4 text-[0.82rem] leading-relaxed text-[#354B67]"><input className="mt-1" type="checkbox" checked={mpcAccepted} onChange={(event) => setMpcAccepted(event.target.checked)} /><span>I have read and understand this Spindle agreement. My explicit acceptance applies to Malvin Studio selection and creation.</span></label>
          <div className="mt-4 flex flex-wrap justify-end gap-2"><Button small onClick={() => { setMpcDocument(null); setMpcAccepted(false); setActiveRequirementId(null); }}>Back to security requirements</Button><Button small variant="primary" disabled={!mpcAccepted || mpcBusy || clearanceConnection !== 'connected'} onClick={() => void acceptMpc()}>{mpcBusy ? 'Recording…' : 'Accept agreement'}</Button></div>
        </section>
      </div>}

      {mavOpen && clearanceMode && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0B1220]/65 p-3 sm:p-6">
        <section role="dialog" aria-modal="true" aria-labelledby="mav-title" className="max-h-[92vh] w-full max-w-[640px] overflow-y-auto rounded-3xl border border-[#DDE7F3] bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4"><div><p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[#52719A]">Malvin Age Verification</p><h2 id="mav-title" className="malvin-display mt-1 text-[1.4rem] font-bold text-[#112C50]">Age assurance · {INTELLIGENCE_MODES.find((mode) => mode.id === clearanceMode)?.title}</h2><p className="mt-2 text-[0.84rem] text-[#61738A]">This Spindle requires a Malvin verified age of {clearanceMode === 'spindle_0_3' ? '18+' : '16+'}. A verified 18+ attestation also satisfies the 16+ policy.</p></div><button type="button" className="rounded-lg px-3 py-1 text-[#52637A] hover:bg-[#F1F5FA]" onClick={() => { setMavOpen(false); setActiveRequirementId(null); }}>Back to security requirements</button></div>
          <div className="mt-4 rounded-xl border border-[#DCE7F4] bg-[#F6F9FD] p-4 text-[0.8rem] leading-relaxed text-[#43556D]">
            <p className="font-semibold text-[#172A45]">What Malvin records</p><p className="mt-1">Only an age threshold decision, method, assurance level, policy version, timestamp and expiry/revocation status. Malvin does not retain your full date of birth, document number, address or nationality.</p>
            <p className="mt-3 font-semibold text-[#172A45]">Production privacy state</p><p className="mt-1">Production identity evidence collection, facial matching, biometrics and manual approval are disabled. The development demo below accepts only synthetic test images and keeps OCR results in this browser session.</p>
          </div>
          {mavStatus?.attestation && <p className="mt-3 rounded-lg bg-[#F4F7FA] p-3 text-[0.78rem] text-[#43556D]">Current attestation: {mavStatus.attestation.status.replaceAll('_', ' ')}{mavStatus.attestation.verifiedThreshold ? ` · ${mavStatus.attestation.verifiedThreshold}+` : ''}{mavStatus.attestation.expiresAt ? ` · expires ${new Date(mavStatus.attestation.expiresAt).toLocaleDateString()}` : ''}.</p>}
          <h3 className="mt-5 font-semibold text-[#172A45]">Verification methods</h3>
          {mavBusy && <p className="mt-2 text-[0.8rem] text-[#52637A]">Checking with Malvin…</p>}
          {mavError && <p role="alert" className="mt-3 rounded-lg bg-[#FFF2F0] p-3 text-[0.8rem] text-[#9A2E25]">{mavError}</p>}
          <div className="mt-2 grid gap-2">{(mavStatus?.methods ?? []).map((method) => { const requiredAge = clearanceMode === 'spindle_0_3' ? 18 : 16; const supportsThreshold = method.supportedThresholds.includes(requiredAge); return <article key={method.methodId} className="rounded-xl border border-[#E1E9F3] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-medium text-[#172A45]">{method.displayName}</h4><p className="mt-1 text-[0.72rem] text-[#687B93]">{method.available ? `Approved assurance: ${method.assuranceLevel ?? 'unspecified'} · thresholds ${method.supportedThresholds.map((age) => `${age}+`).join(', ')}` : method.unavailableReason}</p></div><Button small disabled={mavBusy || (method.available && !supportsThreshold)} onClick={() => void beginMavMethod(method.methodId)}>{method.available ? supportsThreshold ? 'Continue' : 'Threshold unsupported' : 'Check availability'}</Button></div></article>; })}</div>
          {localRecognitionDemoEnabled && LocalRecognitionDemo && <div className="mt-5"><p className="mb-2 rounded-lg bg-[#FFF8E8] p-3 text-[0.74rem] text-[#7A500F]">Synthetic document testing. Local results cannot provide authoritative age evidence.</p><LocalRecognitionDemo config={config} scope="mav" /></div>}
          {mavSession && <div role="status" className={`mt-4 rounded-xl p-4 text-[0.8rem] ${mavSession.status === 'verified' ? 'bg-[#EAF7EF] text-[#27653C]' : 'bg-[#FFF6E5] text-[#725016]'}`}>
            <p className="font-semibold">{mavSession.status === 'verified' ? 'Age threshold verified' : mavSession.status === 'method_unavailable' ? 'Verification method unavailable' : mavSession.status === 'insufficient_age' ? 'Insufficient age eligibility' : mavSession.status === 'unable_to_verify' ? 'Unable to verify age' : mavSession.status === 'expired' ? 'Verification session expired' : mavSession.status === 'cancelled' ? 'Verification cancelled' : mavSession.status === 'revoked' ? 'Attestation revoked' : mavSession.status === 'awaiting_verification' ? 'Awaiting verification' : mavSession.status === 'processing' ? 'Verification processing' : mavSession.status === 'manual_review_required' ? 'Manual review required' : 'Verification status'}</p>
            <p className="mt-1">{mavSession.code === 'mav_rate_limited' ? `Too many verification requests were started. Try again ${mavSession.retryAt ? `after ${new Date(mavSession.retryAt).toLocaleString()}` : 'later'}. No age decision was made.` : mavSession.status === 'insufficient_age' ? 'The approved method established that its threshold was not met. This does not mark the account as fraudulent.' : mavSession.status === 'unable_to_verify' ? 'Malvin could not establish age from the available evidence. This is not a finding that you are underage or fraudulent.' : mavSession.status === 'verified' ? `Malvin recorded a verified ${mavSession.verifiedThreshold ?? mavSession.requestedThreshold ?? ''}+ age threshold.` : ['awaiting_verification','processing','manual_review_required'].includes(mavSession.status) ? 'The backend verification session is active. No age decision has been made yet.' : 'No evidence was submitted and no age decision was made. This Spindle remains locked until an approved verification method is available.'}</p>
            {mavSession.verificationId && ['awaiting_verification','processing','manual_review_required'].includes(mavSession.status) && <Button small className="mt-3" disabled={mavBusy} onClick={() => void cancelMavSession()}>Cancel verification</Button>}
          </div>}
          <p className="mt-4 text-[0.7rem] leading-relaxed text-[#718096]">Method stages may include not started, awaiting verification, processing, manual review, verified, insufficient age, unable to verify, expired, cancelled or revoked. Methods that cannot establish authenticity and applicant association remain unavailable.</p>
          <div className="mt-4 flex justify-end"><Button small onClick={() => { setMavOpen(false); setActiveRequirementId(null); }}>Return to security requirements</Button></div>
        </section>
      </div>}

    </>
  );
}
