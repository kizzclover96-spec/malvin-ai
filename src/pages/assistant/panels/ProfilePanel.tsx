import { studioEvidence } from '../../../studio/capabilities';
import { useState } from 'react';
import { Plus, ShieldCheck, Trash2, User } from 'lucide-react';
import { defaultProfile, newId } from '../../../studio/defaults';
import type { ProfileKey } from '../../../studio/types';
import { Button, Card, Field, TextArea, TextInput } from '../ui';
import type { PanelProps } from './types';

const FIELDS: { key: ProfileKey; label: string; placeholder: string; long?: boolean }[] = [
  { key: 'preferredName', label: 'Preferred name', placeholder: 'What should Ale-X call you?' },
  { key: 'language', label: 'Language', placeholder: 'English' },
  { key: 'occupation', label: 'Occupation', placeholder: 'e.g. Software developer' },
  { key: 'interests', label: 'Interests', placeholder: 'e.g. climbing, electronics, jazz', long: true },
  { key: 'preferences', label: 'Preferences', placeholder: 'e.g. short answers, metric units', long: true },
  { key: 'routines', label: 'Personal routines', placeholder: 'e.g. up at 6, gym on Mondays', long: true },
];

export default function ProfilePanel({ config, update, resetAll }: PanelProps) {
  const p = config.profile;
  const [confirmWipe, setConfirmWipe] = useState(false);

  const setField = (key: ProfileKey, value: string) =>
    update((c) => ({ ...c, profile: { ...c.profile, [key]: value } }));
  return (
    <>
      <Card
        title="Your profile"
        icon={<User size={18} />}
        subtitle="Everything here is optional. It helps Ale-X answer questions about you."
      >
        {import.meta.env.DEV && import.meta.env.VITE_MSS_RECOGNITION_DEMO === 'true' && <div className="mb-5 rounded-xl border border-[#E8D59D] bg-[#FFF9E8] p-4">
          <Field label="Registered legal owner name (local demo only)">
            <TextInput autoComplete="name" value={p.registeredLegalName ?? ''} placeholder="Enter the name for the synthetic MAV demo" onChange={(e) => update((c) => ({ ...c, profile: { ...c.profile, registeredLegalName: e.target.value } }))} />
          </Field>
          <p className="mt-2 text-[0.74rem] leading-relaxed text-[#6A541E]">Separate from your preferred name and Ale-X name. Kept in this browser for the local recognition demo; it is not sent to cloud chat or included in Ale-X packages.</p>
        </div>}
        <div className="space-y-5">
          {FIELDS.map((f) => (
            <div key={f.key} className="rounded-xl border border-[rgba(11,18,32,0.07)] p-4">
              <Field label={f.label}>
                {f.long ? (
                  <TextArea rows={2} value={p[f.key]} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} />
                ) : (
                  <TextInput value={p[f.key]} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} />
                )}
              </Field>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Other information"
        subtitle="Add anything else you want Ale-X to know."
        action={
          <Button small onClick={() => update((c) => ({ ...c, profile: { ...c.profile, custom: [...c.profile.custom, { id: newId(), label: '', value: '', onDevice: true }] } }))}>
            <Plus size={14} /> Add
          </Button>
        }
      >
        {p.custom.length === 0 && <p className="text-[0.88rem] text-[rgba(11,18,32,0.55)]">Nothing added yet.</p>}
        <div className="space-y-3">
          {p.custom.map((f) => (
            <div key={f.id} className="grid gap-3 rounded-xl border border-[rgba(11,18,32,0.07)] p-4 sm:grid-cols-[1fr_2fr_auto]">
              <TextInput
                aria-label="Label" placeholder="Label (e.g. Birthday)" value={f.label}
                onChange={(e) => update((c) => ({ ...c, profile: { ...c.profile, custom: c.profile.custom.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) } }))}
              />
              <TextInput
                aria-label="Value" placeholder="Value" value={f.value}
                onChange={(e) => update((c) => ({ ...c, profile: { ...c.profile, custom: c.profile.custom.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)) } }))}
              />
              <div className="flex items-center gap-3">
                <Button small variant="danger" aria-label="Remove field" onClick={() => update((c) => ({ ...c, profile: { ...c.profile, custom: c.profile.custom.filter((x) => x.id !== f.id) } }))}>
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="How Ale-X uses your profile" icon={<ShieldCheck size={18} />} subtitle="Your profile and your conversation memory are separate.">
        <div className="space-y-4">
          <p className="text-[0.82rem] leading-relaxed text-[rgba(11,18,32,0.6)]">
            Your browser stores these details. Saved fields support offline lookups in the NeuralSpine package. The phone’s AIM projection excludes your profile. Authorized Spindle 0.3 cloud replies can use shared fields. Account preference sync excludes the profile.
            <br />Private conversation memory stays on your phone. Required checks · {studioEvidence.memory}.
          </p>
          <div className="flex flex-wrap gap-3 border-t border-[rgba(11,18,32,0.07)] pt-4">
            <Button variant="danger" onClick={() => update((c) => ({ ...c, profile: defaultProfile() }))}>Clear my profile</Button>
            {!confirmWipe ? (
              <Button variant="danger" onClick={() => setConfirmWipe(true)}>Delete all studio data…</Button>
            ) : (
              <span className="flex items-center gap-2 text-[0.85rem]">
                This removes your profile, assistant settings and cached voice previews from this browser.
                <Button small variant="danger" onClick={async () => { await resetAll(); setConfirmWipe(false); }}>Yes, delete</Button>
                <Button small onClick={() => setConfirmWipe(false)}>Cancel</Button>
              </span>
            )}
          </div>
          <p className="text-[0.78rem] text-[rgba(11,18,32,0.5)]">
            Data already installed on a device stays there until you install a new package or erase the device.
          </p>
        </div>
      </Card>
    </>
  );
}
