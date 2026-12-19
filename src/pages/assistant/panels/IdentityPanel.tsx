import CommandsPanel from './CommandsPanel';
import { studioEvidence } from '../../../studio/capabilities';
import { Bot, ShieldCheck } from 'lucide-react';
import type { AssistantIdentity } from '../../../studio/types';
import { ROLE_PACKS, rolePack } from '../../../roles/registry';
import { Badge, Card, Field, Select, TextInput, Toggle } from '../ui';
import type { PanelProps } from './types';

export default function IdentityPanel({ config, update }: PanelProps) {
  const id = config.identity;
  const set = <K extends keyof AssistantIdentity>(k: K, v: AssistantIdentity[K]) =>
    update((c) => ({ ...c, identity: { ...c.identity, [k]: v } }));
  const activeRole = rolePack(config.role.id);
  const roleSettings = config.role.settingsByRole[config.role.id] ?? {};
  const saveRoleSetting = (key: string, value: string) => update((c) => ({
    ...c,
    role: {
      ...c.role,
      settingsByRole: {
        ...c.role.settingsByRole,
        [c.role.id]: {
          ...(c.role.settingsByRole[c.role.id] ?? {}),
          [key]: { value, onDevice: c.role.settingsByRole[c.role.id]?.[key]?.onDevice ?? false, shareWithCloud: c.role.settingsByRole[c.role.id]?.[key]?.shareWithCloud ?? false },
        },
      },
    },
  }));
  const saveRolePermission = (key: string, permission: 'onDevice' | 'shareWithCloud', value: boolean) => update((c) => ({
    ...c,
    role: {
      ...c.role,
      settingsByRole: {
        ...c.role.settingsByRole,
        [c.role.id]: {
          ...(c.role.settingsByRole[c.role.id] ?? {}),
          [key]: { value: c.role.settingsByRole[c.role.id]?.[key]?.value ?? '', onDevice: c.role.settingsByRole[c.role.id]?.[key]?.onDevice ?? false, shareWithCloud: c.role.settingsByRole[c.role.id]?.[key]?.shareWithCloud ?? false, [permission]: value },
        },
      },
    },
  }));

  return (
    <>
      <Card title="Ale-X identity" icon={<Bot size={18} />} subtitle="Choose Ale-X’s name, wake word and personality. Select a recorded voice in Voice & speech.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Assistant name" hint="Up to 24 characters.">
            <TextInput value={id.name} maxLength={24} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="Wake word" hint="What you say to get its attention. Current Spine firmware wakes on “Hey Alex”. Custom wake words need a matching speech model; this setting is saved in Ale-X for later device support.">
            <TextInput value={id.wakeWord} maxLength={32} onChange={(e) => set('wakeWord', e.target.value)} />
          </Field>
          <Field label="Personality">
            <Select value={id.personality} onChange={(e) => set('personality', e.target.value as AssistantIdentity['personality'])}>
              <option value="calm">Calm</option>
              <option value="friendly">Friendly</option>
              <option value="professional">Professional</option>
              <option value="playful">Playful</option>
              <option value="direct">Direct</option>
            </Select>
          </Field>
          <Field label="Communication style">
            <Select value={id.communicationStyle} onChange={(e) => set('communicationStyle', e.target.value as AssistantIdentity['communicationStyle'])}>
              <option value="concise">Concise</option>
              <option value="balanced">Balanced</option>
              <option value="detailed">Detailed</option>
            </Select>
          </Field>
        </div>
      </Card>
      <Card title="Identity and ownership" icon={<ShieldCheck size={18} />} subtitle={studioEvidence.ownership}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-[#F5F8FC] p-3"><p className="text-[0.74rem] text-[rgba(11,18,32,0.55)]">Permanent Ale-X ID</p><p className="mt-1 break-all font-mono text-[0.82rem]">{config.id}</p></div>
          <div className="rounded-xl bg-[#F5F8FC] p-3"><p className="text-[0.74rem] text-[rgba(11,18,32,0.55)]">Development owner ID</p><p className="mt-1 break-all font-mono text-[0.82rem]">{config.ownership.ownerAccountId}</p></div>
          <div className="rounded-xl bg-[#F5F8FC] p-3"><p className="text-[0.74rem] text-[rgba(11,18,32,0.55)]">Configuration and package schema</p><p className="mt-1 text-[0.84rem]">v{config.ownership.configurationVersion} · ANTP schema {config.ownership.packageSchemaVersion}</p></div>
          <div className="rounded-xl bg-[#F5F8FC] p-3"><p className="text-[0.74rem] text-[rgba(11,18,32,0.55)]">Installation and associations</p><p className="mt-1 text-[0.84rem]">{config.ownership.lifecycleStatus.replaceAll('_', ' ')} · owner {config.ownership.ownerAssociationStatus.replaceAll('_', ' ')} · device {config.ownership.deviceAssociationStatus.replaceAll('_', ' ')} · phone {config.ownership.smartphoneAuthorizationStatus.replaceAll('_', ' ')}</p></div>
          <div className="sm:col-span-2 text-[0.78rem] text-[rgba(11,18,32,0.58)]">Created {new Date(config.ownership.createdAt).toLocaleString()} · last configuration update {new Date(config.ownership.lastConfigurationUpdateAt).toLocaleString()}{config.ownership.installedAt ? ` · installed ${new Date(config.ownership.installedAt).toLocaleString()}` : ''}</div>
        </div>
        {config.ownership.deviceId && <p className="mt-3 text-[0.82rem]">NeuralSpine device ID: <code>{config.ownership.deviceId}</code></p>}
        <p className="mt-3"><Badge tone="warn">Bluetooth bonding does not verify ownership</Badge></p>
      </Card>
      <Card title="Specialisation" subtitle="Choose one interchangeable role package. Ale-X keeps the same identity, voice, universal commands, and memories when you switch roles.">
        <div className="space-y-5">
          <Field label="Role package" hint="Role selection changes Ale-X’s focus, not its core engine or identity.">
            <Select value={config.role.id} onChange={(e) => {
              const next = rolePack(e.target.value);
              update((c) => ({ ...c, role: { ...c.role, id: next?.manifest.id ?? '', version: next?.manifest.version ?? '' } }));
            }}>
              <option value="">General Ale-X (no specialisation)</option>
              {ROLE_PACKS.map((pack) => <option key={pack.manifest.id} value={pack.manifest.id}>{pack.manifest.name}</option>)}
            </Select>
          </Field>
          {activeRole && <>
            <div className="rounded-xl bg-[#F5F8FC] p-4">
              <p className="font-semibold text-[#0B1220]">{activeRole.manifest.focus}</p>
              <p className="mt-1 text-[0.84rem] leading-relaxed text-[rgba(11,18,32,0.62)]">{activeRole.manifest.description}</p>
            </div>
            {activeRole.onboarding.fields.length > 0 && <div className="space-y-4">
              <h4 className="text-[0.9rem] font-semibold text-[#0B1220]">Optional role setup</h4>
              {activeRole.onboarding.fields.map((field) => {
                const setting = roleSettings[field.key] ?? { value: '', onDevice: false, shareWithCloud: false };
                return <div key={field.key} className="space-y-3 rounded-xl border border-[rgba(11,18,32,0.08)] p-4">
                  <Field label={field.label} hint={field.help}>
                    <TextInput value={setting.value} maxLength={field.maxLength} onChange={(e) => saveRoleSetting(field.key, e.target.value)} placeholder={field.prompt} />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Toggle checked={setting.onDevice} onChange={(value) => saveRolePermission(field.key, 'onDevice', value)} label="Store on NeuralSpine" description="Needed for offline lookup on the device." />
                    <Toggle checked={setting.shareWithCloud} onChange={(value) => saveRolePermission(field.key, 'shareWithCloud', value)} label="Share in connected mode" description="Include this value with online requests." />
                  </div>
                </div>;
              })}
            </div>}
            <Field label="Proactivity preference" hint="This records your preference. Automatic scheduled nudges are not implemented yet; Ale-X still responds whenever you ask.">
              <Select value={config.role.proactivity} onChange={(e) => update((c) => ({ ...c, role: { ...c.role, proactivity: e.target.value as typeof c.role.proactivity } }))}>
                <option value="disabled">Disabled</option><option value="minimal">Minimal</option><option value="balanced">Balanced</option><option value="active">Active</option>
              </Select>
            </Field>
          </>}
        </div>
      </Card>
      <CommandsPanel config={config} update={update} />
      <p className="px-1 text-[0.82rem] leading-relaxed text-[rgba(11,18,32,0.55)]">
        Personality shapes local behavior and expressive phone speech. Role selection prioritizes relevant knowledge. Adaptive preferences require permission and initialized memory.
        Offline speech uses the selected developer-recorded voice pack. Voice type and speed settings do not alter prerecorded clips.
      </p>
    </>
  );
}
