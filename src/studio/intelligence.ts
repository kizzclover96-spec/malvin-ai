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
  available: string[];
  planned: string[];
}

/** Website defaults; the Supabase catalog can supersede these without a build. */
export const INTELLIGENCE_MODES: IntelligenceModeDefinition[] = [
  {
    id: 'basic', title: 'Basic', legacyEngine: 'basic', localBenchmark: 20_000, cloudAllowance: 0,
    connectivity: 'Standalone NeuralSpine; no phone or internet required for implemented commands.',
    summary: 'Deterministic local commands and supported device functions.',
    available: ['Configured offline intents', 'Bounded calculations', 'Packaged voice clips', 'Supported sensor and hardware responses'],
    planned: ['Local timers and routines', 'Native USB keyboard and mouse control'],
  },
  {
    id: 'spindle_0_2', title: 'Spindle 0.02', legacyEngine: 'advanced', localBenchmark: 40_000, cloudAllowance: 0,
    connectivity: 'Smartphone local services and resources are required for phone-based features.',
    summary: 'Basic plus the local intelligence services actually available to the connected phone.',
    available: ['Basic offline capabilities', 'Configured follow-ups and sensor rules', 'Saved profile and role lookups'],
    planned: ['Offline dictionary and local language model', 'Smartphone speech recognition and synthesis', 'Advanced routines and phone-to-Spine bridge'],
  },
  {
    id: 'spindle_0_3', title: 'Spindle 0.3', legacyEngine: 'connected', localBenchmark: 0, cloudAllowance: INITIAL_CLOUD_ALLOWANCE,
    connectivity: 'Cloud features require internet, a signed-in Malvin account and the secured Supabase cloud service.',
    summary: 'Spindle 0.02 plus authenticated cloud intelligence; offline features remain available when cloud is unavailable.',
    available: ['All implemented local capabilities', 'Cloud AI in the Creation Centre when Supabase is configured'],
    planned: ['Online research integrations', 'Cloud-powered computer workflows', 'Ale-X Desktop Bridge'],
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
