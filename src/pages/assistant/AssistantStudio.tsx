import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signOut as firebaseSignOut } from 'firebase/auth';
import {
  Bot, Cpu, FlaskConical, LayoutDashboard, LogOut, Mic, Rocket, Sparkles, User,
} from 'lucide-react';
import { defaultConfig } from '../../studio/defaults';
import {
  loadConfig, recordInstallation, reviseConfig, saveConfig, wipeAll,
} from '../../studio/storage';
import type { AssistantConfig, DeviceInfo, VoiceClip } from '../../studio/types';
import OverviewPanel from './panels/OverviewPanel';
import ProfilePanel from './panels/ProfilePanel';
import IdentityPanel from './panels/IdentityPanel';
import IntelligencePanel from './panels/IntelligencePanel';
import HardwarePanel from './panels/HardwarePanel';
import VoicePanel from './panels/VoicePanel';
import TestPanel from './panels/TestPanel';
import DeployPanel from './panels/DeployPanel';
import type { PanelProps, TabId } from './panels/types';
import { loadBundledVoiceClips } from '../../voice-scripts/registry';
import { auth } from '../../studio/firebase-auth';
import { saveAccountConfiguration, authorizeMssMode } from '../../studio/supabase';
import { clearLocalUsage } from '../../studio/usage';

const TABS: { id: TabId; label: string; description: string; icon: typeof User }[] = [
  { id: 'overview', label: 'Overview', description: 'See Ale-X setup progress and your next steps.', icon: LayoutDashboard },
  { id: 'profile', label: 'Owner profile', description: 'Choose what Ale-X can remember and use offline.', icon: User },
  { id: 'identity', label: 'My Ale-X', description: 'Shape Ale-X’s name, wake word, and personality.', icon: Bot },
  { id: 'intelligence', label: 'AI mode', description: 'Set how Ale-X responds when offline or connected.', icon: Sparkles },
  { id: 'hardware', label: 'Capabilities', description: 'Choose the NeuralSpine features Ale-X can use.', icon: Cpu },
  { id: 'voice', label: 'Voice & speech', description: 'Choose and preview a developer voice pack.', icon: Mic },
  { id: 'test', label: 'Preview & test', description: 'Try commands and hear sample responses.', icon: FlaskConical },
  { id: 'deploy', label: 'Transfer centre', description: 'Review and send Ale-X to your NeuralSpine.', icon: Rocket },
];

export default function AssistantStudio({ accountId = 'local-demo', developmentPreview = false, backendState, backendError = '' }: { accountId?: string; developmentPreview?: boolean; backendState?: 'connecting' | 'ready' | 'error' | 'restricted'; backendError?: string }) {
  const navigate = useNavigate();

  const [config, setConfig] = useState<AssistantConfig>(() => loadConfig(accountId));
  const [clips, setClipsState] = useState<Map<string, VoiceClip>>(new Map());
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [tab, setTab] = useState<TabId>('overview');

  const [syncStatus, setSyncStatus] = useState('Local draft. Complete security clearance to sync.');
  const [syncAttempt, setSyncAttempt] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => saveConfig(config, accountId), 900);
    return () => clearTimeout(timer);
  }, [config, accountId]);

  // Check clearance once per mode or explicit retry. Edits alone cannot retry a denial.
  const [clearedMode, setClearedMode] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setClearedMode(null);
    setSyncStatus('Local draft. Checking security clearance.');
    if (!developmentPreview && backendState === 'ready') {
      void authorizeMssMode(config.intelligenceModeId, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        if (result.authorized) setClearedMode(config.intelligenceModeId);
        else setSyncStatus('Local draft. Complete the selected mode security requirements, then retry sync.');
      }).catch(error => {
        if (!controller.signal.aborted) setSyncStatus('Local draft. ' + (error instanceof Error ? error.message : 'Backend unavailable.'));
      });
    } else setSyncStatus('Local draft. Account backend is unavailable.');
    return () => controller.abort();
  }, [config.intelligenceModeId, developmentPreview, backendState, syncAttempt]);

  useEffect(() => {
    let current = true;
    if (clearedMode !== config.intelligenceModeId) return;
    setSyncStatus('Local draft. Backend save pending.');
    const timer = setTimeout(() => {
      void saveAccountConfiguration(config).then(() => {
        if (current) setSyncStatus('Configuration preferences synced. Personal profile and memory stay local.');
      }).catch(error => {
        if (!current) return;
        setClearedMode(null);
        setSyncStatus('Local draft. ' + (error instanceof Error ? error.message : 'Backend save failed.') + ' Retry sync when ready.');
      });
    }, 900);
    return () => { current = false; clearTimeout(timer); };
  }, [config, clearedMode]);


  useEffect(() => {
    let cancelled = false;
    loadBundledVoiceClips(config.identity.voicePackId)
      .then((bundled) => {
        if (cancelled || bundled.length === 0) return;
        setClipsState((current) => {
          const prefix = `${config.identity.voicePackId}::`;
          const next = new Map([...current].filter(([key]) => !key.startsWith(prefix)));
          for (const clip of bundled) next.set(clip.id, clip);
          return next;
        });
      })
      .catch(() => { /* Missing pack recordings are surfaced in the Voice section. */ });
    return () => { cancelled = true; };
  }, [config.identity.voicePackId]);

  const update = useCallback((fn: (c: AssistantConfig) => AssistantConfig) => setConfig((c) => reviseConfig(c, fn)), []);
  const markInstalled = useCallback((deviceInfo: DeviceInfo) => setConfig((c) => recordInstallation(c, deviceInfo.deviceId)), []);
  const setClips = useCallback((fn: (m: Map<string, VoiceClip>) => Map<string, VoiceClip>) => setClipsState((m) => fn(m)), []);

  const resetAll = useCallback(async () => {
    await wipeAll(accountId);
    clearLocalUsage(accountId);
    setConfig(defaultConfig());
    setClipsState(new Map());
    setDevice(null);
  }, [accountId]);

  const props: PanelProps = useMemo(
    () => ({ accountId, config, update, markInstalled, clips, setClips, device, setDevice, go: setTab, resetAll }),
    [accountId, config, update, markInstalled, clips, setClips, device, resetAll],
  );

  const signOut = async () => {
    if (developmentPreview) {
      navigate('/assistant/login', { replace: true });
      return;
    }
    // Unmounting this protected route clears its private in-memory view state.
    await firebaseSignOut(auth);
    navigate('/assistant/login', { replace: true });
  };

  const activeSection = TABS.find((item) => item.id === tab) ?? TABS[0];
  const sectionNumber = String(TABS.findIndex((item) => item.id === tab) + 1).padStart(2, '0');
  const SectionIcon = activeSection.icon;

  return (
    <div className="min-h-screen bg-[#F5F8FC] text-[#0B1220]" style={{ colorScheme: 'light', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap');
        .malvin-display { font-family: 'Space Grotesk', sans-serif; }
      `}</style>

      <header className="sticky top-0 z-30 border-b border-[rgba(11,18,32,0.08)] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-[rgba(11,18,32,0.08)] bg-[#F5F8FC]">
              <img src="/logo.png" alt="" className="h-full w-full object-cover" />
            </span>
            <span className="malvin-display text-[1rem] font-bold tracking-[0.5px]">ALE-X</span>
            <span className="hidden rounded-full bg-[rgba(47,111,224,0.1)] px-2.5 py-0.5 text-[0.72rem] font-semibold text-[#2459B8] sm:inline">Assistant Control Centre</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden max-w-[220px] truncate text-[0.82rem] text-[rgba(11,18,32,0.6)] sm:inline">{developmentPreview ? 'Local development preview' : auth.currentUser?.email}</span>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(11,18,32,0.12)] px-3 py-1.5 text-[0.82rem] font-semibold hover:bg-[#F5F8FC]"
            >
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </div>
      </header>

      {developmentPreview && <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6"><p className="rounded-xl border border-[#E8D59D] bg-[#FFF9E8] px-4 py-3 text-sm text-[#725B1D]">Local development preview: changes stay in this browser. Authentication, cloud services and production MSS clearance are unavailable.</p></div>}
      {!developmentPreview && backendState === 'connecting' && <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6"><p role="status" className="rounded-xl border border-[#D5E2F3] bg-white px-4 py-3 text-sm text-[#45566E]">Connecting your Malvin account…</p></div>}
      {!developmentPreview && backendState === 'error' && <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6"><div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8D59D] bg-[#FFF9E8] px-4 py-3 text-sm text-[#725B1D]"><p>Studio sign-in is active. Backend services, cloud use and MSS checks are unavailable until Malvin reconnects. {backendError}</p><button type="button" onClick={() => window.location.reload()} className="shrink-0 rounded-lg border border-[#D8C88F] bg-white px-3 py-1.5 font-semibold">Retry</button></div></div>}
      {!developmentPreview && backendState === 'restricted' && <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6"><p role="alert" className="rounded-xl border border-[#E9C9C9] bg-[#FFF4F4] px-4 py-3 text-sm text-[#823838]">This Malvin account is restricted. Local Studio remains available; protected cloud, MSS and administration requests will be denied.</p></div>}

      <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[252px_minmax(0,1fr)] lg:gap-7">
        <nav aria-label="Studio sections" className="rounded-[26px] border border-[#E1E9F3] bg-white/90 p-3 shadow-[0_10px_30px_rgba(27,52,87,0.06)] backdrop-blur lg:sticky lg:top-[76px] lg:self-start">
          <div className="mb-3 hidden rounded-2xl bg-[#F5F8FC] px-3.5 py-3 lg:block">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[#6D7E95]">Creation centre</p>
            <p className="mt-1 text-[0.82rem] font-semibold text-[#163B70]">8 setup sections</p>
          </div>
          <ul className="flex gap-2.5 overflow-x-auto pb-1 lg:flex-col lg:gap-2 lg:overflow-visible lg:pb-0">
            {TABS.map(({ id, label, icon: Icon }, index) => (
              <li key={id} className="shrink-0 lg:w-full">
                <button
                  type="button"
                  onClick={() => setTab(id)}
                  aria-current={tab === id ? 'page' : undefined}
                  className={`group flex w-full items-center gap-3 whitespace-nowrap rounded-2xl border px-3.5 py-3 text-left text-[0.88rem] font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2F6FE0]/20 ${
                    tab === id
                      ? 'border-[#C6D0DC] bg-[#E2E8F0] text-[#26364A] shadow-[0_6px_16px_rgba(38,54,74,0.1)] hover:bg-[#D8E1EC]'
                      : 'border-transparent bg-transparent text-[#45566E] hover:border-[#D9E5F4] hover:bg-[#EEF4FC] hover:text-[#163B70]'
                  }`}
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${tab === id ? 'bg-[#CBD5E1] text-[#334155]' : 'bg-[#F1F5FA] text-[#73849A] group-hover:bg-white group-hover:text-[#2F6FE0]'}`}>
                    <Icon size={17} strokeWidth={2.1} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <span className={`hidden text-[0.66rem] font-bold tracking-wider lg:inline ${tab === id ? 'text-[#68788D]' : 'text-[#A0ACBA]'}`}>{String(index + 1).padStart(2, '0')}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 rounded-[28px] border border-[#E0E9F4] bg-gradient-to-br from-[#F9FBFE] via-[#F1F6FC] to-[#EAF1F9] p-3 shadow-[0_14px_36px_rgba(27,52,87,0.06)] sm:p-5 lg:p-6">
          <div className="mb-3 text-sm" role="status">{syncStatus} <button type="button" className="underline" onClick={() => setSyncAttempt(value => value + 1)}>Retry sync</button></div>
          <header className="mb-5 flex items-center justify-between gap-4 rounded-[22px] border border-white/80 bg-white/85 px-4 py-4 shadow-[0_5px_18px_rgba(27,52,87,0.05)] sm:px-6 sm:py-5">
            <div className="min-w-0">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.15em] text-[#68809D]">Ale-X creation centre <span className="mx-1.5 text-[#B8C6D7]">/</span> Section {sectionNumber} of 08</p>
              <h1 className="malvin-display mt-1 text-[1.4rem] font-bold tracking-[-0.025em] text-[#112C50] sm:text-[1.7rem]">{activeSection.label}</h1>
              <p className="mt-1 text-[0.84rem] leading-relaxed text-[#61738A]">{activeSection.description}</p>
            </div>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F0FC] text-[#2F6FE0] shadow-inner sm:h-14 sm:w-14">
              <SectionIcon size={23} strokeWidth={1.9} />
            </span>
          </header>
          <div className="space-y-5 pb-10">
            {tab === 'overview' && <OverviewPanel {...props} />}
            {tab === 'profile' && <ProfilePanel {...props} />}
            {tab === 'identity' && <IdentityPanel {...props} />}
            {tab === 'intelligence' && <IntelligencePanel {...props} />}
            {tab === 'hardware' && <HardwarePanel {...props} />}
            {tab === 'voice' && <VoicePanel {...props} />}
            {tab === 'test' && <TestPanel {...props} />}
            {tab === 'deploy' && <DeployPanel {...props} />}
          </div>
        </main>
      </div>
    </div>
  );
}
