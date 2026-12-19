import type { IntelligenceMode, IntelligenceModeId } from './types';

export const INTELLIGENCE_MODE_VERSION = '1.0.0';
export const INITIAL_CLOUD_ALLOWANCE = 60_000;
export const VIN_POLICY_VERSION = 1;

export interface IntelligenceModeDefinition {
  id: IntelligenceModeId;
  title: string;
  legacyEngine: IntelligenceMode;
  localBenchmark: number;
  cloudAllowance: number;
  connectivity: string;
  summary: string;
}

/** Mode identities and display benchmarks. The account ledger supplies actual usage. */
export const INTELLIGENCE_MODES: IntelligenceModeDefinition[] = [
  {
    id: 'basic', title: 'Basic', legacyEngine: 'basic', localBenchmark: 20_000, cloudAllowance: 0,
    connectivity: 'Standalone NeuralSpine; no phone or internet required for implemented commands.',
    summary: 'Deterministic local commands and supported device functions.',
  },
  {
    id: 'spindle_0_2', title: 'Spindle 0.02', legacyEngine: 'advanced', localBenchmark: 40_000, cloudAllowance: 0,
    connectivity: 'Smartphone local services and resources are required for phone-based features.',
    summary: 'Local reasoning, knowledge, memory and speech on a compatible phone.',
  },
  {
    id: 'spindle_0_3', title: 'Spindle 0.3', legacyEngine: 'connected', localBenchmark: 0, cloudAllowance: INITIAL_CLOUD_ALLOWANCE,
    connectivity: 'Cloud features require internet, a signed-in Malvin account and the secured Supabase cloud service.',
    summary: 'Extends local features with optional, authorized cloud reasoning.',
  },
];

export function legacyModeFor(id: IntelligenceModeId): IntelligenceMode {
  return INTELLIGENCE_MODES.find((mode) => mode.id === id)?.legacyEngine ?? 'basic';
}

export function modeIdForLegacy(value: unknown): IntelligenceModeId {
  if (value === 'advanced') return 'spindle_0_2';
  if (value === 'connected') return 'spindle_0_3';
  return 'basic';
}

export function modeDefinition(id: IntelligenceModeId) {
  return INTELLIGENCE_MODES.find((mode) => mode.id === id) ?? INTELLIGENCE_MODES[0];
}
