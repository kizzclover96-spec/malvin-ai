import { studioEvidence } from '../../../studio/capabilities';
import { Cpu, Keyboard, ShieldCheck } from 'lucide-react';
import { CAPABILITY_INFO } from '../../../studio/defaults';
import type { CapabilityId, DeviceControlConfig, KeyboardLayoutId, OperatingSystemProfile } from '../../../studio/types';
import NeuralFrameSettings from '../../../studio/NeuralFrameSettings';
import { Badge, Button, Card, Field, Select, TextInput, Toggle } from '../ui';
import type { PanelProps } from './types';

export default function HardwarePanel({ config, update, device, go }: PanelProps) {
  const ids = (Object.keys(CAPABILITY_INFO) as CapabilityId[]).filter((id) => id !== 'emergency');
  const control = config.deviceControl;
  const modeLimited = config.intelligenceModeId === 'basic';
  const permissionRows: { key: keyof DeviceControlConfig['permissions']; label: string; description: string; requiresAdvanced?: boolean }[] = [
    { key: 'keyboardTextEntry', label: 'Keyboard and text entry', description: 'Predefined text and approved keyboard actions.' },
    { key: 'mouseNavigation', label: 'Mouse and navigation', description: 'Pointer movement, click, scroll and navigation.' },
    { key: 'browserSearch', label: 'Browser search', description: 'Enter search text after a separately authorised request.' },
    { key: 'applicationShortcuts', label: 'Application shortcuts', description: 'Configured operating-system shortcuts.' },
    { key: 'mediaPresentation', label: 'Media and presentation', description: 'Playback, volume and presentation navigation.' },
    { key: 'multiStepWorkflows', label: 'Multi-step workflows', description: 'Validated workflow sequences; requires an advanced mode.', requiresAdvanced: true },
  ];

  return (
    <>
      <NeuralFrameSettings value={config.neuralFrame} onChange={neuralFrame=>update(c=>({...c,neuralFrame}))}/>
      <Card
        title="Hardware capabilities"
        icon={<Cpu size={18} />}
        subtitle={
          device
            ? `Checked against your connected device (${device.hw}, firmware ${device.fw}).`
            : 'Preferences request hardware support. Physical testing is paused.'
        }
        action={!device ? <Button small onClick={() => go('deploy')}>Connect device</Button> : undefined}
      >
        <p className="mb-3 text-sm text-slate-600">{studioEvidence.hardware}</p>
        <div className="divide-y divide-[rgba(11,18,32,0.07)]">
          {ids.map((id) => {
            const info = CAPABILITY_INFO[id];
            const unsupported = !!device && !device.caps.includes(id);
            return (
              <div key={id} className="py-4 first:pt-0 last:pb-0">
                <Toggle
                  checked={config.capabilities[id] && !unsupported}
                  disabled={unsupported}
                  onChange={(v) => update((c) => ({ ...c, capabilities: { ...c.capabilities, [id]: v } }))}
                  label={info.label}
                  description={
                    <span className="flex flex-wrap items-center gap-2">
                      {info.help}
                      {unsupported && <Badge tone="bad">Not supported by this device</Badge>}
                      {!device && <Badge>Unverified</Badge>}
                      {device && !unsupported && <Badge tone="ok">Reported by target</Badge>}
                      {!info.builtIn && <Badge tone="info">No built-in commands</Badge>}
                    </span>
                  }
                />
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Emergency assistance" icon={<ShieldCheck size={18} />} subtitle="Universal SOS policy is included in every Ale-X package and remains available across Basic and both Spindle modes.">
        <p className="text-[0.84rem] leading-relaxed text-[rgba(11,18,32,0.65)]">Emergency calls, supported SMS and authorized location sharing are smartphone system services. They do not require extended intelligence, an active subscription or Vins. Contact assignments belong in the future Ale-X smartphone app.</p>
      </Card>
      <Card title="Ale-X Device Control (ADC)" icon={<Keyboard size={18} />} subtitle="Choose requested permissions. Each session still requires authorization.">
        <div className="space-y-5">
          <div className="rounded-xl border border-[rgba(183,121,31,0.2)] bg-[rgba(183,121,31,0.07)] p-4 text-[0.82rem] leading-relaxed text-[#7A500F]">
            {studioEvidence.control}
          </div>
          <Toggle
            checked={control.enabled}
            onChange={(enabled) => update((c) => ({ ...c, deviceControl: { ...c.deviceControl, enabled } }))}
            label="Enable Device Control preferences"
            description="Stores preferences only. No desktop or USB session starts here."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Connected device profile" hint="USB HID does not reliably identify the operating system. Confirm this setting for each device.">
              <Select value={control.operatingSystem} onChange={(e) => update((c) => ({ ...c, deviceControl: { ...c.deviceControl, operatingSystem: e.target.value as OperatingSystemProfile } }))}>
                <option value="unselected">Choose a device profile</option><option value="windows">Windows</option><option value="macos">macOS</option><option value="linux">Linux</option><option value="android">Android</option><option value="ipados">iPadOS</option>
              </Select>
            </Field>
            <Field label="Keyboard layout" hint="Only these layouts are currently defined in the configuration contract.">
              <Select value={control.keyboardLayout} onChange={(e) => update((c) => ({ ...c, deviceControl: { ...c.deviceControl, keyboardLayout: e.target.value as KeyboardLayoutId } }))}>
                <option value="en_us_qwerty">English QWERTY</option><option value="de_de_qwertz">German QWERTZ</option>
              </Select>
            </Field>
          </div>
          <div className="divide-y divide-[rgba(11,18,32,0.07)] rounded-xl border border-[rgba(11,18,32,0.08)] px-4">
            {permissionRows.map(({ key, label, description, requiresAdvanced }) => (
              <div key={key} className="py-4 first:pt-4 last:pb-4">
                <Toggle
                  checked={control.permissions[key]}
                  disabled={!!requiresAdvanced && modeLimited}
                  onChange={(value) => update((c) => ({ ...c, deviceControl: { ...c.deviceControl, permissions: { ...c.deviceControl.permissions, [key]: value } } }))}
                  label={label}
                  description={<span>{description}{requiresAdvanced && modeLimited ? ' Select Spindle 0.02 or Spindle 0.3 to configure this preference.' : ''}</span>}
                />
              </div>
            ))}
          </div>
          <Field label="Control session inactivity timeout" hint="Requested idle timeout. Allowed configuration: 1 to 60 minutes.">
            <TextInput type="number" min={1} max={60} value={control.sessionTimeoutMinutes} onChange={(e) => update((c) => ({ ...c, deviceControl: { ...c.deviceControl, sessionTimeoutMinutes: Number(e.target.value) } }))} className="max-w-[180px]" />
          </Field>
          <div className="flex items-start gap-3 rounded-xl bg-[#F5F8FC] p-4 text-[0.83rem] leading-relaxed text-[rgba(11,18,32,0.68)]">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#2F6FE0]" />
            <span><strong>Required protections, locked on:</strong> verbal authorisation for each new session and separate physical-button or authenticated-phone confirmation. USB connection alone never grants access.</span>
          </div>
        </div>
      </Card>
      <p className="px-1 text-[0.82rem] leading-relaxed text-[rgba(11,18,32,0.55)]">
        A package only asks for the capabilities you switch on. The device refuses to install a package that needs hardware it does not have.
      </p>
    </>
  );
}
