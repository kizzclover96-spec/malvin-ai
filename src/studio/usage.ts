import type { EngineOutput } from './engine';
import type { DeviceAssistant, IntelligenceModeId } from './types';
import { VIN_POLICY_VERSION } from './intelligence';

const STORAGE_KEY = 'malvin.alex.local-usage.v1';
const scopedUsageKey = (ownerId = 'local-demo') => `${STORAGE_KEY}:${encodeURIComponent(ownerId)}`;
const MAX_EVENTS = 10_000;

export type VinCategory = 'local' | 'cloud' | 'zero-essential';
export interface VinPolicy {
  operationId: string;
  category: VinCategory;
  vins: number;
  success?: boolean;
}

/** Local weights are measurement units, not provider tokens or a price. */
export const DEFAULT_LOCAL_VIN_POLICY: Record<string, number> = {
  wake_word_activation: 0,
  basic_greeting: 1,
  predefined_offline_command: 2,
  basic_calculation: 2,
  offline_dictionary_lookup: 3,
  ir_device_control: 2,
  basic_usb_command: 3,
  reminder_creation: 3,
  personal_memory_retrieval: 5,
  role_specific_assistance: 5,
  offline_contextual_response: 10,
  advanced_offline_reasoning: 20,
  supported_computer_workflow: 25,
  unsuccessful_local_request: 1,
  emergency_or_safety: 0,
};

export interface LocalUsageEvent {
  eventId: string;
  period: string;
  day: string | null;
  modeId: IntelligenceModeId;
  roleId: string;
  operationId: string;
  capability: string;
  vins: number;
  success: boolean;
  policyVersion: number;
}

export interface UsageSummary {
  period: string;
  localVins: number;
  cloudVins: number;
  combinedVins: number;
  localInteractions: number;
  cloudInteractions: number;
  successfulInteractions: number;
  failedInteractions: number;
  activeDays: number;
  localByOperation: Record<string, number>;
  localInteractionCounts: Record<string, number>;
  localByMode: Record<string, number>;
  localByRole: Record<string, number>;
  policyVersions: number[];
  reportingStatus: 'estimated_local_clock' | 'unassigned';
}

const uuid = () => globalThis.crypto?.randomUUID?.() ?? `u${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
const periodFor = (now: Date) => Number.isFinite(now.getTime()) && now.getUTCFullYear() >= 2020
  ? now.toISOString().slice(0, 7)
  : 'unassigned';

export function classifyLocalInteraction(output: EngineOutput, assistant: DeviceAssistant): VinPolicy | null {
  if (!output.matched) return { operationId: 'unsuccessful_local_request', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.unsuccessful_local_request, success: false };
  const intent = assistant.intents.find((item) => item.id === output.matched);
  if (/emergency|sos|safety|battery|sensor\.warning/i.test(output.matched)) {
    return { operationId: 'emergency_or_safety', category: 'zero-essential', vins: 0, success: true };
  }
  if (output.matched === 'offline.calculate') return { operationId: 'basic_calculation', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.basic_calculation, success: true };
  if (output.reason === 'unknown' || output.reason === 'unavailable' || output.reason === 'unsupported') {
    return { operationId: 'unsuccessful_local_request', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.unsuccessful_local_request, success: false };
  }
  if (output.matched === 'chat.hello') return { operationId: 'basic_greeting', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.basic_greeting, success: true };
  if (output.matched.startsWith('role.setting.')) return { operationId: 'role_specific_assistance', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.role_specific_assistance, success: true };
  if (intent?.group === 'profile') return { operationId: 'personal_memory_retrieval', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.personal_memory_retrieval, success: true };
  const actionType = (output.actions[0] as unknown as { type?: string } | undefined)?.type;
  const hardware = actionType === 'ir' ? 'ir_device_control' : actionType === 'keyboard' || actionType === 'mouse' ? 'basic_usb_command' : null;
  if (hardware) return { operationId: hardware, category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY[hardware], success: true };
  return { operationId: 'predefined_offline_command', category: 'local', vins: DEFAULT_LOCAL_VIN_POLICY.predefined_offline_command, success: true };
}

function readEvents(ownerId = 'local-demo'): LocalUsageEvent[] {
  try {
    const raw = localStorage.getItem(scopedUsageKey(ownerId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((row): row is LocalUsageEvent => !!row && typeof row === 'object' && typeof (row as LocalUsageEvent).eventId === 'string') : [];
  } catch { return []; }
}

export function recordLocalInteraction(
  policy: VinPolicy,
  modeId: IntelligenceModeId,
  roleId: string,
  now = new Date(),
  eventId: string = uuid(),
  ownerId = 'local-demo',
): LocalUsageEvent | null {
  if (policy.category === 'cloud') return null;
  const rows = readEvents(ownerId);
  const old = rows.find((event) => event.eventId === eventId);
  if (old) return old;
  const period = periodFor(now);
  const day = period === 'unassigned' ? null : now.toISOString().slice(0, 10);
  const row: LocalUsageEvent = {
    eventId, period, day, modeId, roleId, operationId: policy.operationId,
    capability: policy.category === 'zero-essential' ? 'safety' : policy.operationId,
    vins: Math.max(0, Math.floor(policy.vins)), success: policy.success !== false, policyVersion: VIN_POLICY_VERSION,
  };
  rows.push(row);
  try { localStorage.setItem(scopedUsageKey(ownerId), JSON.stringify(rows.slice(-MAX_EVENTS))); } catch { /* local browser storage may be disabled or full */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('alex:usage-updated'));
  return row;
}

export function summarizeLocalUsage(period = periodFor(new Date()), ownerId = 'local-demo'): UsageSummary {
  const rows = readEvents(ownerId).filter((event) => event.period === period);
  const localByOperation: Record<string, number> = {};
  const localByMode: Record<string, number> = {};
  const localByRole: Record<string, number> = {};
  const localInteractionCounts: Record<string, number> = {};
  const policies = new Set<number>();
  const days = new Set<string>();
  let successfulInteractions = 0;
  for (const event of rows) {
    localByOperation[event.operationId] = (localByOperation[event.operationId] ?? 0) + event.vins;
    localInteractionCounts[event.operationId] = (localInteractionCounts[event.operationId] ?? 0) + 1;
    localByMode[event.modeId] = (localByMode[event.modeId] ?? 0) + event.vins;
    if (event.roleId) localByRole[event.roleId] = (localByRole[event.roleId] ?? 0) + event.vins;
    if (event.day) days.add(event.day);
    policies.add(event.policyVersion);
    if (event.success) successfulInteractions++;
  }
  const localVins = rows.reduce((total, event) => total + event.vins, 0);
  return {
    period,
    localVins,
    cloudVins: 0,
    combinedVins: localVins,
    localInteractions: rows.length,
    cloudInteractions: 0,
    successfulInteractions,
    failedInteractions: rows.length - successfulInteractions,
    activeDays: days.size,
    localByOperation,
    localInteractionCounts,
    localByMode,
    localByRole,
    policyVersions: [...policies].sort((a, b) => a - b),
    reportingStatus: period === 'unassigned' ? 'unassigned' : 'estimated_local_clock',
  };
}

export function clearLocalUsage(ownerId = 'local-demo'): void {
  try { localStorage.removeItem(scopedUsageKey(ownerId)); } catch { /* ignore */ }
}

export function buildAnalyticsReport(summary: UsageSummary, reportId: string = uuid()) {
  // Explicit whitelist: no transcript, personal setting, sensor value, device name or timestamp.
  return {
    reportId,
    period: summary.period,
    localVins: summary.localVins,
    localInteractions: summary.localInteractions,
    successfulInteractions: summary.successfulInteractions,
    failedInteractions: summary.failedInteractions,
    activeDays: summary.activeDays,
    byMode: summary.localByMode,
    byRole: summary.localByRole,
    byCapability: summary.localInteractionCounts,
    policyVersions: summary.policyVersions,
    reportingStatus: summary.reportingStatus,
  };
}
