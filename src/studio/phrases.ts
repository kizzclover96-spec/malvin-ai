import { ENUMS, SYSTEM_PHRASES, VARIABLES } from './defaults.ts';
import type { DeviceAssistant } from './types';

export type Segment = { type: 'text'; text: string } | { type: 'var'; name: string };

/** Splits "Your heart rate is {heart_rate} beats per minute." into segments. */
export function parseTemplate(template: string): Segment[] {
  const out: Segment[] = [];
  const re = /\{([a-z_0-9]+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template)) !== null) {
    const before = template.slice(last, m.index).trim();
    if (before) out.push({ type: 'text', text: before });
    out.push({ type: 'var', name: m[1] });
    last = m.index + m[0].length;
  }
  const rest = template.slice(last).trim();
  if (rest) out.push({ type: 'text', text: rest });
  return out;
}

export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Stable voice-phrase id for a piece of dialogue. Editing the text changes the id. */
export const textKey = (text: string): string => 's_' + fnv1a(text.trim().replace(/\s+/g, ' '));

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS: Record<number, string> = {
  20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety',
};

export const MAX_SPOKEN_NUMBER = 299;

/** Voice-phrase keys that compose a spoken number, e.g. 76 -> n_70 n_6. */
export function numberKeys(n: number): string[] {
  if (!Number.isInteger(n) || n < 0 || n > MAX_SPOKEN_NUMBER) {
    throw new RangeError(`Cannot speak ${n}`);
  }
  const keys: string[] = [];
  let v = n;
  if (v >= 100) {
    keys.push('n_' + Math.floor(v / 100), 'n_100');
    v %= 100;
    if (v === 0) return keys;
  }
  if (v < 20) {
    keys.push('n_' + v);
    return keys;
  }
  keys.push('n_' + (v - (v % 10)));
  if (v % 10) keys.push('n_' + (v % 10));
  return keys;
}

export function numberWord(key: string): string {
  const n = Number(key.slice(2));
  if (n === 100) return 'hundred';
  return n < 20 ? ONES[n] : TENS[n];
}

export type PhraseKind = 'dialogue' | 'number' | 'personal' | 'enum' | 'system' | 'alphabet';

export interface PhraseSpec {
  id: string;
  text: string;
  kind: PhraseKind;
}

function numberPhrases(): PhraseSpec[] {
  const keys = [
    ...Array.from({ length: 20 }, (_, i) => 'n_' + i),
    ...Object.keys(TENS).map((t) => 'n_' + t),
    'n_100',
  ];
  return keys.map((id) => ({ id, text: numberWord(id), kind: 'number' as const }));
}

function personalValue(a: DeviceAssistant, name: string): string {
  if (name === 'assistant_name') return a.name;
  const map: Record<string, string | undefined> = {
    owner_name: a.owner.preferredName,
    owner_language: a.owner.language,
    owner_occupation: a.owner.occupation,
    owner_interests: a.owner.interests,
    owner_preferences: a.owner.preferences,
    owner_routines: a.owner.routines,
  };
  return (map[name] ?? '').trim();
}

/** Every audio clip the assistant could need, in a stable order. */
export function requiredPhrases(a: DeviceAssistant): PhraseSpec[] {
  const byId = new Map<string, PhraseSpec>();
  const add = (p: PhraseSpec) => {
    if (!byId.has(p.id)) byId.set(p.id, p);
  };

  const templates: string[] = [];
  for (const intent of a.intents) {
    if (!intent.enabled) continue;
    templates.push(...intent.responses);
    if (intent.unavailable) templates.push(intent.unavailable);
  }
  for (const rule of a.rules) {
    if (rule.enabled && rule.action === 'say') templates.push(rule.param);
  }

  let usesNumbers = false;
  for (const t of templates) {
    for (const seg of parseTemplate(t)) {
      if (seg.type === 'text') {
        add({ id: textKey(seg.text), text: seg.text, kind: 'dialogue' });
        continue;
      }
      const info = VARIABLES[seg.name];
      if (!info) continue;
      if (info.kind === 'number') usesNumbers = true;
      if (info.kind === 'text') {
        const value = personalValue(a, seg.name);
        if (value) add({ id: 'var_' + seg.name, text: value, kind: 'personal' });
      }
      if (info.kind === 'enum') {
        for (const [k, text] of Object.entries(ENUMS[seg.name] ?? {})) {
          add({ id: `enum_${seg.name}_${k}`, text, kind: 'enum' });
        }
      }
    }
  }

  for (const [id, text] of Object.entries(SYSTEM_PHRASES)) add({ id, text, kind: 'system' });
  if (usesNumbers) numberPhrases().forEach(add);
  for (let code = 97; code <= 122; code++) {
    const letter = String.fromCharCode(code);
    add({ id: `letter_${letter}`, text: letter.toUpperCase(), kind: 'alphabet' });
  }

  return [...byId.values()];
}
