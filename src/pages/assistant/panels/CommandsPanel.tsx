import { useState } from 'react';
import { FlaskConical, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { defaultIntents, newId, VARIABLES } from '../../../studio/defaults';
import type { Intent, IntentGroup } from '../../../studio/types';
import { Badge, Button, Card, Field, Pill, TextArea, TextInput } from '../ui';
import type { PanelProps } from './types';

const GROUPS: { id: IntentGroup; title: string; blurb: string }[] = [
  { id: 'conversation', title: 'Conversation', blurb: 'Greetings and small talk.' },
  { id: 'profile', title: 'Personal information', blurb: 'Answers from your saved profile.' },
  { id: 'biometric', title: 'Biometrics', blurb: 'Only ever answered from real sensor readings.' },
  { id: 'hardware', title: 'Hardware', blurb: 'Control and check the device.' },
  { id: 'custom', title: 'Your own commands', blurb: 'Add simple question and answer pairs.' },
];

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function IntentEditor({ intent, onChange, onDelete }: { intent: Intent; onChange: (p: Partial<Intent>) => void; onDelete?: () => void }) {
  const [open, setOpen] = useState(false);
  const [phrases, setPhrases] = useState(intent.phrases.join('\n'));
  const [responses, setResponses] = useState(intent.responses.join('\n'));
  const [unavailable, setUnavailable] = useState(intent.unavailable ?? '');

  return (
    <div className="rounded-xl border border-[rgba(11,18,32,0.08)]">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="truncate text-[0.92rem] font-semibold">{intent.label}</span>
          {intent.locked && <Badge tone="warn"><Lock size={11} className="mr-1" /> Honest answer only</Badge>}
          {intent.action && <Badge tone="info">Action</Badge>}
        </button>
        <input type="checkbox" aria-label={`Enable ${intent.label}`} checked={intent.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
      </div>

      {open && (
        <div className="space-y-4 border-t border-[rgba(11,18,32,0.07)] px-4 py-4">
          {intent.locked && (
            <p className="rounded-lg bg-[rgba(183,121,31,0.1)] px-3 py-2 text-[0.8rem] text-[#7A500F]">
              {intent.locked} Until one is built and validated, this command can only explain that it cannot calculate the value.
            </p>
          )}
          <Field label="Things you might say" hint="One per line. The engine matches what you say against these.">
            <TextArea rows={4} value={phrases} onChange={(e) => setPhrases(e.target.value)} onBlur={() => onChange({ phrases: lines(phrases) })} />
          </Field>
          <Field
            label="Responses"
            hint={<>One per line (it can vary them). Placeholders: {Object.keys(VARIABLES).map((k) => <span key={k} className="mr-1 inline-block"><Pill>{`{${k}}`}</Pill></span>)}</>}
          >
            <TextArea rows={3} value={responses} onChange={(e) => setResponses(e.target.value)} onBlur={() => onChange({ responses: lines(responses) })} />
          </Field>
          {!!intent.requires?.length && (
            <Field label="If a value is missing" hint={<>Needs: {intent.requires.map((r) => <Pill key={r}>{r}</Pill>)}. Without it, this is said instead of guessing.</>}>
              <TextInput value={unavailable} onChange={(e) => setUnavailable(e.target.value)} onBlur={() => onChange({ unavailable: unavailable.trim() })} />
            </Field>
          )}
          {onDelete && (
            <Button small variant="danger" onClick={onDelete}><Trash2 size={14} /> Delete command</Button>
          )}
        </div>
      )}
    </div>
  );
}

export default function CommandsPanel({ config, update }: PanelProps) {
  const patch = (id: string, p: Partial<Intent>) =>
    update((c) => ({ ...c, intents: c.intents.map((i) => (i.id === id ? { ...i, ...p } : i)) }));

  const addCustom = () =>
    update((c) => ({
      ...c,
      intents: [...c.intents, { id: `custom.${newId().slice(0, 8)}`, group: 'custom', label: 'New command', enabled: true, phrases: ['example phrase'], responses: ['Example response.'] }],
    }));

  return (
    <>
      <Card
        title="Offline commands"
        icon={<FlaskConical size={18} />}
        subtitle="What Ale-X understands and says with no phone and no internet."
        action={
          <Button small variant="danger" onClick={() => { if (window.confirm('Reset every command to the defaults? Your edits will be lost.')) update((c) => ({ ...c, intents: defaultIntents() })); }}>
            <RotateCcw size={14} /> Reset
          </Button>
        }
      >
        <p className="text-[0.85rem] leading-relaxed text-[rgba(11,18,32,0.6)]">
          Biometric answers use real sensor readings only. If the sensor has no reading, Ale-X says so instead of guessing.
          Stamina and wellness scores stay disabled until a validated algorithm exists.
        </p>
      </Card>

      {GROUPS.map((g) => {
        const items = config.intents.filter((i) => i.group === g.id);
        if (g.id !== 'custom' && items.length === 0) return null;
        return (
          <Card
            key={g.id} title={g.title} subtitle={g.blurb}
            action={g.id === 'custom' ? <Button small onClick={addCustom}><Plus size={14} /> Add command</Button> : undefined}
          >
            <div className="space-y-2.5">
              {items.length === 0 && <p className="text-[0.88rem] text-[rgba(11,18,32,0.55)]">None yet.</p>}
              {items.map((i) => (
                <IntentEditor
                  key={i.id}
                  intent={i}
                  onChange={(p) => patch(i.id, p)}
                  onDelete={g.id === 'custom' ? () => update((c) => ({ ...c, intents: c.intents.filter((x) => x.id !== i.id) })) : undefined}
                />
              ))}
            </div>
          </Card>
        );
      })}
    </>
  );
}
