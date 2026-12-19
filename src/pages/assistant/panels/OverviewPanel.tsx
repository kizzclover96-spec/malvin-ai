import { modeDefinition } from '../../../studio/intelligence';
import { studioEvidence } from '../../../studio/capabilities';
import { useMemo } from 'react';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { toDeviceAssistant, validateConfig } from '../../../studio/package';
import { requiredPhrases } from '../../../studio/phrases';
import { getLastDeploy } from '../../../studio/storage';
import { voiceClipKey } from '../../../voice-scripts/clipKey';
import { Badge, Button, Card, IssueList } from '../ui';
import type { PanelProps, TabId } from './types';

export default function OverviewPanel({ config, clips, device, go, accountId, backendReady, modeCleared }: PanelProps) {
  const issues = useMemo(() => validateConfig(config), [config]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const phrases = useMemo(() => requiredPhrases(toDeviceAssistant(config)), [config]);
  const recorded = phrases.filter((p) => clips.has(voiceClipKey(config.identity.voicePackId, p.id))).length;
  const enabled = config.intents.filter((i) => i.enabled).length;
  const caps = Object.values(config.capabilities).filter(Boolean).length;
  const last = getLastDeploy(accountId);
  const name = config.identity.name.trim() || 'Your assistant';

  const rows: { label: string; value: string; ok: boolean; tab: TabId; action: string }[] = [
    { label: 'Your profile', value: config.profile.preferredName.trim() ? `Hello, ${config.profile.preferredName.trim()}` : 'No name saved yet', ok: !!config.profile.preferredName.trim(), tab: 'profile', action: 'Edit' },
    { label: 'Identity', value: `${name} · wake word “${config.identity.wakeWord}”`, ok: !!config.identity.name.trim(), tab: 'identity', action: 'Edit' },
    { label: 'Intelligence', value: modeDefinition(config.intelligenceModeId).title + (modeCleared ? ' · MSS checked' : ' · clearance pending'), ok: modeCleared, tab: 'intelligence', action: 'Change' },
    { label: 'Hardware', value: `${caps} capabilit${caps === 1 ? 'y' : 'ies'} requested${device ? ' · device connected' : ''}`, ok: caps > 0, tab: 'hardware', action: 'Review' },
    { label: 'Voice', value: config.identity.voicePackId ? `${recorded} of ${phrases.length} configured responses available` : 'Choose a developer voice pack', ok: !!config.identity.voicePackId && recorded === phrases.length, tab: 'voice', action: 'Open' },
  ];

  return (
    <>
      <Card title={`${name} studio`} subtitle={`AISDK ${studioEvidence.sdk} · ${backendReady ? "Account connected" : "Browser draft"} · Device activation pending`}>
        <div className="flex flex-wrap items-center gap-2">
          {errors === 0 ? <Badge tone="ok">Ready to build</Badge> : <Badge tone="bad">{errors} problem{errors === 1 ? '' : 's'} to fix</Badge>}
          <Badge tone={device ? 'ok' : 'neutral'}>{device ? `Device: ${device.hw}` : 'No device connected'}</Badge>
          {last && <Badge tone="info">Last install: v{last.packageVersion}</Badge>}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => go('test')}>Test it</Button>
          <Button onClick={() => go('deploy')}>Review transfer</Button>
          <Button onClick={() => go('identity')}>Customize Ale-X</Button>
        </div>
      </Card>

      <section aria-label="Ale-X status" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Ale-X ID', value: config.id.slice(0, 8).toUpperCase(), detail: 'Unique to this configuration' },
          { label: 'Profile name', value: config.profile.preferredName.trim() || 'Not set', detail: 'Set in Your profile' },
          { label: 'Configuration', value: `v${config.packageVersion}`, detail: `${enabled} configured commands` },
          { label: 'NeuralSpine', value: device ? 'Connected' : 'Not connected', detail: device ? `${device.hw} · firmware ${device.fw}` : 'Connect during transfer' },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-[rgba(11,18,32,0.08)] bg-white p-4 shadow-[0_1px_2px_rgba(11,18,32,0.04)]">
            <div className="text-[0.76rem] font-semibold uppercase tracking-wide text-[rgba(11,18,32,0.5)]">{item.label}</div>
            <div className="mt-2 truncate text-[1.05rem] font-bold text-[#0B1220]">{item.value}</div>
            <div className="mt-1 truncate text-[0.78rem] text-[rgba(11,18,32,0.55)]">{item.detail}</div>
          </div>
        ))}
      </section>

      <Card title="Setup checklist">
        <ul className="divide-y divide-[rgba(11,18,32,0.07)]">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center gap-3">
                {r.ok ? <CircleCheck size={18} className="text-[#0E9F6E]" /> : <TriangleAlert size={18} className="text-[#B7791F]" />}
                <div>
                  <div className="text-[0.9rem] font-semibold">{r.label}</div>
                  <div className="text-[0.82rem] text-[rgba(11,18,32,0.58)]">{r.value}</div>
                </div>
              </div>
              <Button small variant="ghost" onClick={() => go(r.tab)}>{r.action}</Button>
            </li>
          ))}
        </ul>
      </Card>

      {issues.length > 0 && (
        <Card title="Things to look at" subtitle="Problems block building. Warnings are worth a glance.">
          <IssueList issues={issues} />
        </Card>
      )}
    </>
  );
}
