// Offline intent engine. This file is the executable specification of what the
// firmware must do; keep it small and deterministic so it can be ported to C++.
//
// Matching algorithm (see docs/ASSISTANT_STUDIO.md):
//   1. normalize: lowercase, keep a-z 0-9 and spaces, collapse spaces
//   2. strip a leading wake word / assistant name
//   3. score each example phrase: exact match = 1.0, otherwise
//        0.5 * coverage + 0.5 * jaccard   (over tokens minus a tiny stop list)
//   4. best intent score >= 0.6 wins; ties go to the earlier intent

import { ENUMS, SYSTEM_PHRASES, VARIABLES } from './defaults.ts';
import { numberKeys, numberWord, parseTemplate, textKey, MAX_SPOKEN_NUMBER } from './phrases.ts';
import { expression as boundedArithmetic } from './ale/expression.ts';
import type {
  DeviceAssistant,
  DeviceStatus,
  Intent,
  IntentAction,
  Rule,
  SensorState,
} from './types';

export const MATCH_THRESHOLD = 0.6;
// Ignore common conversational padding while retaining meaningful words such
// as "my", "heart", "rate" and device actions for intent disambiguation.
const STOP = new Set(['the', 'a', 'an', 'please', 'could', 'would', 'can', 'you', 'tell', 'show', 'me', 'what', 'whats', 'is', 'are', 's']);
const FOLLOW_UPS = new Set(['again', 'and now', 'one more time', 'repeat that', 'check again']);

export interface SpeechPart {
  key: string;
  text: string;
}

export interface EngineInput {
  text: string;
  sensors: SensorState;
  status: DeviceStatus;
  lastIntent?: string | null;
  /** Which response variant to use; the firmware can rotate or randomise. */
  variant?: number;
}

export type Reason = 'matched' | 'unknown' | 'unavailable' | 'locked' | 'unsupported' | 'followup';

export interface EngineOutput {
  matched: string | null;
  score: number;
  reason: Reason;
  reply: string;
  speech: SpeechPart[];
  actions: IntentAction[];
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const tokens = (s: string): string[] => normalize(s).split(' ').filter((t) => t && !STOP.has(t));

export function stripWakeWord(text: string, wakeWord: string, name: string): string {
  let t = normalize(text);
  for (const w of [normalize(wakeWord), normalize(name)]) {
    if (w && (t === w || t.startsWith(w + ' '))) {
      t = t.slice(w.length).trim();
      break;
    }
  }
  return t;
}

export function scorePhrase(utterance: string, phrase: string): number {
  const u = normalize(utterance);
  const p = normalize(phrase);
  if (!u || !p) return 0;
  if (u === p) return 1;
  const a = new Set(tokens(u));
  const b = new Set(tokens(p));
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of b) if (a.has(t)) inter++;
  const union = a.size + b.size - inter;
  return 0.5 * (inter / b.size) + 0.5 * (inter / union);
}

export function matchIntent(
  a: DeviceAssistant,
  utterance: string,
): { intent: Intent; score: number } | null {
  let best: { intent: Intent; score: number } | null = null;
  for (const intent of a.intents) {
    if (!intent.enabled) continue;
    for (const phrase of intent.phrases) {
      const s = scorePhrase(utterance, phrase);
      if (s > (best?.score ?? 0)) best = { intent, score: s };
    }
  }
  return best && best.score >= MATCH_THRESHOLD ? best : null;
}

/** Small, bounded arithmetic evaluator for requests the Spine can answer locally. */
export function calculateOffline(text: string): number | null {
  let expression = text.toLowerCase().replace(/['’]/g, '').replace(/[?,!]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(please )?(calculate|compute|work out) /, '')
    .replace(/^(what is|how much is) /, '')
    .replace(/multiplied by|times|\binto\b/g, '*')
    .replace(/divided by|over/g, '/')
    .replace(/plus|\badd\b/g, '+')
    .replace(/minus|\bsubtract\b/g, '-');
  if (!expression || !/^[0-9+*/().\s-]+$/.test(expression)) return null;
  const tokens = expression.match(/\d+(?:\.\d+)?|[()+*/-]/g) ?? [];
  if (!tokens.length || tokens.length > 40 || tokens.join('') !== expression.replace(/\s/g, '')) return null;
  try {const result=boundedArithmetic(expression,40,Number.MAX_VALUE,64);
    return Number.isSafeInteger(result)&&result>=0&&result<=MAX_SPOKEN_NUMBER?result:null;
  } catch {return null;}
}

interface Resolved {
  text: string;
  parts: SpeechPart[];
}

/** Returns null when there is no real value. Never invents a reading. */
export function resolveVariable(
  name: string,
  a: DeviceAssistant,
  sensors: SensorState,
  status: DeviceStatus,
): Resolved | null {
  const info = VARIABLES[name];
  if (!info) return null;

  if (name === 'heart_rate' || name === 'spo2') {
    const v = sensors[name];
    const [lo, hi] = name === 'heart_rate' ? [30, 230] : [50, 100];
    if (v === null || !Number.isFinite(v)) return null;
    const n = Math.round(v);
    if (n < lo || n > hi || n > MAX_SPOKEN_NUMBER) return null;
    return {
      text: String(n),
      parts: numberKeys(n).map((key) => ({ key, text: numberWord(key) })),
    };
  }

  if (info.kind === 'enum') {
    const value =
      name === 'device_status'
        ? status.sensorsOk ? 'ok' : 'degraded'
        : status.heartRateSensorOk ? 'ok' : 'fault';
    const text = ENUMS[name][value];
    return { text, parts: [{ key: `enum_${name}_${value}`, text }] };
  }

  const text = (
    name === 'assistant_name'
      ? a.name
      : {
          owner_name: a.owner.preferredName,
          owner_language: a.owner.language,
          owner_occupation: a.owner.occupation,
          owner_interests: a.owner.interests,
          owner_preferences: a.owner.preferences,
          owner_routines: a.owner.routines,
        }[name] ?? ''
  ).trim();
  if (!text) return null;
  return { text, parts: [{ key: 'var_' + name, text }] };
}

export function renderTemplate(
  template: string,
  a: DeviceAssistant,
  sensors: SensorState,
  status: DeviceStatus,
): { reply: string; speech: SpeechPart[] } | null {
  const speech: SpeechPart[] = [];
  const pieces: string[] = [];
  for (const seg of parseTemplate(template)) {
    if (seg.type === 'text') {
      pieces.push(seg.text);
      speech.push({ key: textKey(seg.text), text: seg.text });
    } else {
      const r = resolveVariable(seg.name, a, sensors, status);
      if (!r) return null;
      pieces.push(r.text);
      speech.push(...r.parts);
    }
  }
  return { reply: pieces.join(' ').replace(/\s+([.,!?])/g, '$1'), speech };
}

function fixed(key: string): { reply: string; speech: SpeechPart[] } {
  const text = SYSTEM_PHRASES[key];
  return { reply: text, speech: [{ key, text }] };
}

export function respond(a: DeviceAssistant, input: EngineInput): EngineOutput {
  const empty: EngineOutput = {
    matched: null, score: 0, reason: 'unknown', ...fixed('sys_unknown'), actions: [],
  };

  const rawText = input.text.trim();
  const rawWake = [a.wakeWord, a.name].filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const withoutWake = rawWake ? rawText.replace(new RegExp(`^\\s*(?:${rawWake})[\\s,:-]*`, 'i'), '') : rawText;
  const calculated = calculateOffline(withoutWake);
  if (calculated !== null) {
    const prefix = 'The answer is';
    return {
      matched: 'offline.calculate', score: 1, reason: 'matched',
      reply: `${prefix} ${calculated}.`,
      speech: [{ key: textKey(prefix), text: prefix }, ...numberKeys(calculated).map((key) => ({ key, text: numberWord(key) }))],
      actions: [],
    };
  }

  const text = stripWakeWord(input.text, a.wakeWord, a.name);
  if (!text) return empty;

  let intent: Intent | undefined;
  let score = 0;
  let reason: Reason = 'matched';

  if (a.intelligence !== 'basic' && input.lastIntent && FOLLOW_UPS.has(text)) {
    intent = a.intents.find((i) => i.id === input.lastIntent && i.enabled);
    score = 1;
    reason = 'followup';
  }
  if (!intent) {
    const m = matchIntent(a, text);
    if (!m) return empty;
    intent = m.intent;
    score = m.score;
  }

  const base = { matched: intent.id, score, actions: [] as IntentAction[] };

  if (intent.capability && !a.capabilities.includes(intent.capability)) {
    return { ...base, reason: 'unsupported', ...fixed('sys_unsupported') };
  }

  const pick = (list: string[]) => list[(input.variant ?? 0) % list.length];

  if (intent.locked) {
    const r = renderTemplate(pick(intent.responses), a, input.sensors, input.status);
    return { ...base, reason: 'locked', ...(r ?? fixed('sys_unavailable')) };
  }

  for (const name of intent.requires ?? []) {
    if (!resolveVariable(name, a, input.sensors, input.status)) {
      const r = intent.unavailable
        ? renderTemplate(intent.unavailable, a, input.sensors, input.status)
        : null;
      return { ...base, reason: 'unavailable', ...(r ?? fixed('sys_unavailable')) };
    }
  }

  const rendered = renderTemplate(pick(intent.responses), a, input.sensors, input.status);
  if (!rendered) return { ...base, reason: 'unavailable', ...fixed('sys_unavailable') };

  return {
    ...base,
    reason,
    ...rendered,
    actions: intent.action ? [intent.action] : [],
  };
}

export interface RuleFire {
  rule: Rule;
  say?: { reply: string; speech: SpeechPart[] };
}

/** Advanced mode: threshold rules on real sensor readings only. */
export function evaluateRules(
  a: DeviceAssistant,
  sensors: SensorState,
  status: DeviceStatus,
  nowMs: number,
  lastFired: Record<string, number>,
): RuleFire[] {
  if (a.intelligence === 'basic') return [];
  const fired: RuleFire[] = [];
  for (const rule of a.rules) {
    if (!rule.enabled) continue;
    const v = sensors[rule.sensor];
    if (v === null || !Number.isFinite(v)) continue; // no reading, no rule
    const hit = rule.op === '>' ? v > rule.value : v < rule.value;
    if (!hit) continue;
    const last = lastFired[rule.id];
    if (last !== undefined && nowMs - last < rule.cooldownSec * 1000) continue;
    lastFired[rule.id] = nowMs;
    fired.push({
      rule,
      say: rule.action === 'say' ? renderTemplate(rule.param, a, sensors, status) ?? undefined : undefined,
    });
  }
  return fired;
}
