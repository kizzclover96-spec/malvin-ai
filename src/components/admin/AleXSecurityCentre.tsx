import { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { mssAction } from '../../studio/supabase';

type Policy = { mode_id: string; policy_version: number; enabled: boolean; minimum_age: number | null; age_verification_available: boolean; agreement_version: string | null; max_assistants: number; max_drafts: number; require_captcha: boolean; require_verified_email: boolean; require_account_eligibility: boolean; require_totp: boolean };
type MpcSummary = { modeId: string; version: string; status: string; publishedAt: string | null; acceptances: number }[];
type Centre = { policies: Policy[]; pendingReviews: number; pendingQueue: { userId: string; createdAt: string }[]; mav: { methods: { methodId: string; displayName: string; category: string; availabilityStatus: string; approved: boolean; assuranceLevel: string | null; supportedThresholds: number[]; unavailableReason: string }[]; activeAttestations: number; expiredAttestations: number; revokedAttestations: number; pendingManualReviews: number; attestations: { userId: string; status: string; verifiedThreshold: number | null; methodId: string | null; assuranceLevel: string | null; verifiedAt: string | null; expiresAt: string | null }[]; sessionStats: { status: string; count: number }[]; attemptStats: { outcome: string; count: number }[]; recentAttempts: { methodId: string | null; outcome: string; occurredAt: string }[] }; recentEvents: { eventType: string; modeId?: string; outcome: string; occurredAt: string }[] };
const panel: React.CSSProperties = { background: '#10151d', border: '1px solid #252b35', borderRadius: 14, padding: 18 };
const field: React.CSSProperties = { display: 'grid', gap: 5, color: '#b8c2d0', fontSize: 11 };
const input: React.CSSProperties = { background: '#0a0e14', color: '#edf2f7', border: '1px solid #343b46', borderRadius: 8, padding: '8px 10px' };
const button: React.CSSProperties = { ...input, cursor: 'pointer' };

export default function AleXSecurityCentre() {
  const [data, setData] = useState<Centre | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewUid, setReviewUid] = useState('');
  const [reason, setReason] = useState('manual_account_review');
  const [riskStatus, setRiskStatus] = useState<'clear' | 'review' | 'blocked'>('review');
  const [adminTotpCode, setAdminTotpCode] = useState('');
  const [mavReason, setMavReason] = useState('security_centre_revocation');
  const [mpcAgreements, setMpcAgreements] = useState<MpcSummary>([]);
  const load = async () => {
    setBusy(true); setError(''); setNotice('');
    try { setData(await mssAction<Centre>('admin_centre')); try { const result = await mssAction<{ agreements: MpcSummary }>('admin_mpc_summary'); setMpcAgreements(result.agreements); } catch { setMpcAgreements([]); } }
    catch (e) { setData(null); setError(e instanceof Error ? e.message : 'Security Centre is unavailable.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);
  const updatePolicy = async (p: Policy) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await mssAction('admin_update_policy', { modeId: p.mode_id, policyVersion: p.policy_version + 1, enabled: p.enabled, maxAssistants: p.max_assistants, maxDrafts: p.max_drafts, minimumAge: p.minimum_age, requireCaptcha: p.require_captcha, requireVerifiedEmail: p.require_verified_email, requireAccountEligibility: p.require_account_eligibility, requireTotp: p.require_totp, agreementVersion: p.agreement_version });
      await load(); setNotice('Saved ' + p.mode_id + ' policy version ' + (p.policy_version + 1) + '.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Policy change was rejected.'); setBusy(false); }
  };
  const stepUp = async () => {
    setBusy(true); setError(''); setNotice('');
    try { await mssAction('totp_verify', { code: adminTotpCode, scope: 'admin' }); setAdminTotpCode(''); await load(); setNotice('MSS administrator step-up verified for this authenticated session.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Administrator step-up was rejected.'); setBusy(false); }
  };
  const review = async (status: 'eligible' | 'rejected' | 'suspended') => {
    if (!reviewUid.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try { await mssAction('admin_review_eligibility', { userId: reviewUid.trim(), status, riskStatus, reasonCode: reason }); setNotice('Account review saved: ' + status + ' / risk ' + riskStatus + '.'); setReviewUid(''); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Account review was rejected.'); setBusy(false); }
  };
  const revokeAge = async (userId: string) => {
    if (!window.confirm(`Revoke the current Malvin age attestation for account ${userId}? The affected Spindle modes will become unavailable.`)) return;
    setBusy(true); setError(''); setNotice('');
    try { await mssAction('mav_admin_revoke', { userId, reasonCode: mavReason }); setNotice('Age attestation revoked.'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Age attestation revocation was rejected.'); setBusy(false); }
  };
  return <div style={{ color: '#edf2f7', display: 'grid', gap: 16 }}>
    <section style={panel}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 10 }}>
        <div><h2 style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'center', fontSize: 18 }}><ShieldCheck size={18} />Malvin Security Centre</h2><p style={{ margin: '6px 0 0', opacity: .63, fontSize: 12 }}>Backend-owned mode policy, account eligibility review and security audit. Age verification stays unavailable and fail-closed.</p></div>
        <button style={button} onClick={() => void load()} disabled={busy}><RefreshCw size={14} />{busy ? 'Loading…' : 'Refresh'}</button>
      </header>
      {error && <p role="alert" style={{ color: '#ff9d91', fontSize: 13 }}>{error}</p>}{notice && <p role="status" style={{ color: '#a3e6ba', fontSize: 13 }}>{notice}</p>}
      <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}><label style={field}>Administrator TOTP code<input style={input} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={adminTotpCode} onChange={(e) => setAdminTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label><button style={button} disabled={busy || adminTotpCode.length !== 6} onClick={() => void stepUp()}>Verify admin step-up</button><span style={{ fontSize: 11, opacity: .65 }}>If you have not enrolled TOTP, start enrollment from the Intelligence mode clearance dialog.</span></div>
      {!data && !error && <p style={{ opacity: .65, fontSize: 13 }}>Load policy from the protected MSS backend.</p>}
      {data && <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>{data.policies.map((p) => <article key={p.mode_id} style={{ background: '#0a0e14', border: '1px solid #252b35', borderRadius: 12, padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><strong>{p.mode_id}</strong><span style={{ fontSize: 11, opacity: .65 }}>Policy version {p.policy_version}</span></div>
        <p style={{ margin: '8px 0', fontSize: 11, opacity: .7 }}>{[p.require_captcha && 'CAPTCHA', p.require_verified_email && 'verified email', p.require_account_eligibility && 'eligibility', p.minimum_age !== null && `age ${p.minimum_age}+ (${p.age_verification_available ? 'verification available' : 'verification unavailable'})`, p.require_totp && 'TOTP', p.agreement_version && 'agreement'].filter(Boolean).join(' · ') || 'No requirements enabled'}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
          <label style={field}>Policy version (next save auto-increments)<input style={input} type="number" min="1" value={p.policy_version} readOnly /></label>
          <label style={field}>Active Ale-X limit<input style={input} type="number" min="1" max="100" value={p.max_assistants} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, max_assistants: Number(e.target.value) } : x) }))} /></label>
          <label style={field}>Draft limit<input style={input} type="number" min="0" max="100" value={p.max_drafts} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, max_drafts: Number(e.target.value) } : x) }))} /></label>
          {p.minimum_age !== null && <label style={field}>Minimum age<input style={input} type="number" min="13" max="120" value={p.minimum_age} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, minimum_age: Number(e.target.value) } : x) }))} /></label>}
          {(['require_captcha', 'require_verified_email', 'require_account_eligibility'] as const).map((key) => <label key={key} style={{ ...field, display: 'flex', alignItems: 'center' }}><input type="checkbox" checked={p[key]} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, [key]: e.target.checked } : x) }))} />{key === 'require_captcha' ? 'CAPTCHA' : key === 'require_verified_email' ? 'Verified email' : 'Eligibility review'}</label>)}
          {p.mode_id !== 'spindle_0_3' && <label style={{ ...field, display: 'flex', alignItems: 'center' }}><input type="checkbox" checked={p.require_totp} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, require_totp: e.target.checked } : x) }))} />Require TOTP</label>}
          {p.mode_id === 'spindle_0_3' && <span style={{ fontSize: 11, opacity: .7 }}>TOTP is mandatory</span>}
          <label style={{ ...field, display: 'flex', alignItems: 'center' }}><input type="checkbox" checked={p.enabled} onChange={(e) => setData((d) => d && ({ ...d, policies: d.policies.map((x) => x.mode_id === p.mode_id ? { ...x, enabled: e.target.checked } : x) }))} />Mode enabled</label>
          <button style={button} disabled={busy} onClick={() => void updatePolicy(p)}>Save policy</button>
        </div>
      </article>)}</div>}
    </section>
    <section style={panel}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Malvin Age Verification (MAV)</h3>
      <p style={{ opacity: .62, fontSize: 12 }}>Age decisions remain fail-closed. No document uploads, OCR, facial matching, or manual approvals are enabled. Threshold changes use the versioned Spindle policy above. Method enablement is intentionally unavailable until an assurance-tested verifier and legal/privacy review are approved.</p>
      {data && <>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
          {[['Active attestations', data.mav.activeAttestations], ['Expired', data.mav.expiredAttestations], ['Revoked', data.mav.revokedAttestations], ['Pending reviews', data.mav.pendingManualReviews]].map(([label, count]) => <div key={String(label)} style={{ ...panel, padding: 10, minWidth: 130 }}><strong>{count}</strong><div style={{ opacity: .65, fontSize: 11 }}>{label}</div></div>)}
        </div>
        <div style={{ display: 'grid', gap: 8 }}>{data.mav.methods.map((method) => <article key={method.methodId} style={{ background: '#0a0e14', border: '1px solid #252b35', borderRadius: 10, padding: 12 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{method.displayName}</strong><span style={{ fontSize: 11, color: method.approved ? '#a3e6ba' : '#f2cb76' }}>{method.availabilityStatus.replaceAll('_', ' ')}</span></div><p style={{ margin: '6px 0 0', opacity: .65, fontSize: 11 }}>{method.unavailableReason}</p></article>)}</div>
        <label style={{ ...field, marginTop: 16, maxWidth: 360 }}>Revocation reason code<input style={input} value={mavReason} maxLength={64} pattern="[a-z0-9_.-]+" onChange={(e) => setMavReason(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, '_'))} /></label>
        <h4 style={{ margin: '16px 0 8px', fontSize: 13 }}>Recent attestations · {data.mav.attestations.length} shown (maximum 100)</h4>
        {data.mav.attestations.length ? data.mav.attestations.map((attestation) => <div key={attestation.userId} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTop: '1px solid #252b35', padding: '9px 0', fontSize: 11 }}><span>{attestation.userId} · {attestation.status} · {attestation.verifiedThreshold ? `${attestation.verifiedThreshold}+` : 'no active threshold'} · {attestation.methodId ?? 'unknown method'}</span><span>{attestation.expiresAt ? `expires ${new Date(attestation.expiresAt).toLocaleDateString()}` : 'no expiry recorded'}</span>{attestation.status !== 'revoked' && <button style={button} disabled={busy} onClick={() => void revokeAge(attestation.userId)}>Revoke</button>}</div>) : <p style={{ opacity: .6, fontSize: 12 }}>No age attestations have been created.</p>}
        <h4 style={{ margin: '16px 0 8px', fontSize: 13 }}>Verification activity</h4>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{data.mav.sessionStats.map((item) => <span key={item.status} style={{ ...button, cursor: 'default' }}>{item.status.replaceAll('_', ' ')}: {item.count}</span>)}{data.mav.attemptStats.map((item) => <span key={`attempt-${item.outcome}`} style={{ ...button, cursor: 'default' }}>attempt · {item.outcome.replaceAll('_', ' ')}: {item.count}</span>)}</div>
        {data.mav.recentAttempts.slice(0, 10).map((attempt, i) => <div key={attempt.occurredAt + i} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #252b35', padding: '7px 0', fontSize: 11 }}><span>{attempt.outcome} · {attempt.methodId ?? 'unknown method'}</span><span>{new Date(attempt.occurredAt).toLocaleString()}</span></div>)}
      </>}
    </section>
    <section style={panel}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Malvin Policy Control (MPC)</h3>
      <p style={{ opacity: .62, fontSize: 12 }}>Published Spindle agreements and backend acceptance counts. Publishing a material change requires a new agreement version; old acceptance records do not satisfy the new version.</p>
      {mpcAgreements.length ? mpcAgreements.map((agreement) => <article key={agreement.modeId + agreement.version} style={{ background: '#0a0e14', border: '1px solid #252b35', borderRadius: 10, padding: 12, marginTop: 8 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{agreement.modeId}</strong><span>{agreement.status.replaceAll('_', ' ')}</span></div><p style={{ margin: '6px 0 0', opacity: .68, fontSize: 11 }}>Version {agreement.version} · {agreement.acceptances} acceptance(s) · {agreement.publishedAt ? new Date(agreement.publishedAt).toLocaleDateString() : 'not published'}</p></article>) : <p style={{ opacity: .65, fontSize: 12 }}>MPC agreement status requires an authenticated administrator session with TOTP step-up.</p>}
    </section>
    <section style={panel}><h3 style={{ margin: 0, fontSize: 15 }}>Account eligibility review · {data?.pendingReviews ?? '—'} pending</h3><p style={{ opacity: .62, fontSize: 12 }}>Approval does not override CAPTCHA, age, email, TOTP or agreement checks.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}><label style={{ ...field, minWidth: 250 }}>Account UID<input style={input} value={reviewUid} onChange={(e) => setReviewUid(e.target.value)} placeholder="Choose a pending account below" /></label><label style={field}>Risk assessment<select style={input} value={riskStatus} onChange={(e) => setRiskStatus(e.target.value as typeof riskStatus)}><option value="clear">Clear</option><option value="review">Requires further review</option><option value="blocked">Blocked</option></select></label><label style={field}>Reason<select style={input} value={reason} onChange={(e) => setReason(e.target.value)}><option value="manual_account_review">Manual account review</option><option value="eligibility_confirmed">Eligibility confirmed</option><option value="eligibility_not_confirmed">Eligibility not confirmed</option><option value="risk_review">Risk review</option></select></label><button style={button} disabled={busy || !reviewUid.trim()} onClick={() => void review('eligible')}>Approve eligibility</button><button style={button} disabled={busy || !reviewUid.trim()} onClick={() => void review('rejected')}>Reject</button><button style={button} disabled={busy || !reviewUid.trim()} onClick={() => void review('suspended')}>Suspend</button></div>
      {!!data?.pendingQueue.length && <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 6 }}>{data.pendingQueue.map((item) => <button key={item.userId} style={button} onClick={() => setReviewUid(item.userId)}>{item.userId.slice(0, 8)}… · {new Date(item.createdAt).toLocaleDateString()}</button>)}</div>}
    </section>
    <section style={panel}><h3 style={{ margin: 0, fontSize: 15 }}>Recent security audit</h3>{data?.recentEvents.length ? data.recentEvents.map((e, i) => <div key={e.occurredAt + i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, borderTop: '1px solid #252b35', padding: '8px 0', fontSize: 11 }}><span>{e.eventType}{e.modeId ? ' · ' + e.modeId : ''}</span><span>{e.outcome} · {new Date(e.occurredAt).toLocaleString()}</span></div>) : <p style={{ opacity: .6, fontSize: 12 }}>No security events are recorded yet.</p>}</section>
  </div>;
}
