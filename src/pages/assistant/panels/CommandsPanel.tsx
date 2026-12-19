import { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { newId, VARIABLES } from '../../../studio/defaults';
import type { Intent } from '../../../studio/types';
import { Badge, Button, Card, Field, Pill, TextArea, TextInput } from '../ui';
import type { PanelProps } from './types';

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
      </div>

      {open && (
        <div className="space-y-4 border-t border-[rgba(11,18,32,0.07)] px-4 py-4">
          {intent.locked && (
            <p className="rounded-lg bg-[rgba(183,121,31,0.1)] px-3 py-2 text-[0.8rem] text-[#7A500F]">
              {intent.locked} Until one is built and validated, this command can only explain that it cannot calculate the value.
            </p>
          )}
          <Field label="Command name">
            <TextInput value={intent.label} onChange={event => onChange({ label: event.target.value })} />
          </Field>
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

export default function CommandsPanel({ config, update }: Pick<PanelProps, 'config' | 'update'>) {
  const patch = (id: string, p: Partial<Intent>) =>
    update((c) => ({ ...c, intents: c.intents.map((i) => (i.id === id ? { ...i, ...p } : i)) }));

  const addCustom = () =>
    update((c) => ({
      ...c,
      intents: [...c.intents, { id: `custom.${newId().slice(0, 8)}`, group: 'custom', label: 'New command', enabled: true, phrases: ['example phrase'], responses: ['Example response.'] }],
    }));

  const custom = config.intents.filter(item => item.group === 'custom' && item.id.startsWith('custom.') && !item.locked && !item.action);
  return (
    <Card title="Your custom commands" subtitle="Add personal phrases and text replies. Built-in commands stay protected."
      action={<Button small onClick={addCustom}><Plus size={14} /> Add command</Button>}>
      <div className="space-y-2.5">
        {custom.map(i => <IntentEditor key={i.id} intent={i} onChange={p => patch(i.id, p)}
          onDelete={() => update(c => ({ ...c, intents: c.intents.filter(x => x.id !== i.id) }))} />)}
      </div>
    </Card>
  );
}
