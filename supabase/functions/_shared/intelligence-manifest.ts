// Pure provisioning contract shared by Studio and official export validation.
// No credentials, runtime initialization or security attestations belong here.
export const AIM_RESOURCE_IDS = [
  'qwen2.5-0.5b-instruct-q4-k-m',
  'qwen2.5-1.5b-instruct-q4-k-m',
  'smollm2-1.7b-instruct-q4-k-m',
] as const;
export type AimMode = 'basic' | 'spindle_0_2' | 'spindle_0_3';

export function createIntelligenceManifest(mode: AimMode) {
  const extended = mode !== 'basic';
  return {
    schema: 'malvin.ale-x-intelligence',
    schemaVersion: 1 as const,
    minimumReaderVersion: 1,
    bindings: {
      identity: '/aleXIdentity',
      configurationRevision: '/aleXIdentity/configurationVersion',
      role: '/assistant/role',
      personality: '/assistant/personality',
      communication: ['/assistant/style', '/assistant/speed', '/assistant/language'],
      voice: '/assistant/voice',
      mode: '/assistant/intelligenceModeId',
      personalDirectives: ['/assistant/intents', '/assistant/rules'],
      roleDirectives: '/assistant/role/offlineInstructions',
      enabledCapabilities: '/assistant/capabilities',
      deviceControlPreferences: '/extensions/deviceControl',
      resourceRequirements: '/extensions/operationalPolicy/smartphoneResources',
      memoryActivation: '/extensions/memoryActivation',
      synchronization: '/extensions/configurationSync',
    },
    runtime: { interface: 'alex.aic', minimumVersion: '1.0.0', phoneContractVersion: 1 },
    localReasoning: {
      enabled: extended, adapter: 'gguf-local-inference', minimumAdapterVersion: '1.0.0',
      selection: 'measured_device_compatibility',
      candidateResourceIds: extended ? [...AIM_RESOURCE_IDS] : [],
      modelRequiredForDeterministicCommands: false,
    },
    web: {
      enabled: extended, minimumAdapterVersion: '1.0.0',
      providerPolicy: 'approved_documented_interfaces',
      maxResults: 5, maxPages: 3, timeoutMs: 15_000, retries: 1,
      sourceAttributionRequired: true, personalMemoryInQueries: false,
    },
    memory: {
      enabled: extended, minimumAdapterVersion: '1.0.0', storage: 'phone_private',
      categories: ['working', 'episodic', 'semantic', 'procedural', 'external_knowledge'],
      preserveOnConfigurationUpdate: true,
    },
    adaptive: {
      enabled: extended, minimumAdapterVersion: '1.0.0',
      observationsAreConfirmedFacts: false, suggestionsGrantPermissions: false,
      inspectCorrectDisableDeleteRequired: true,
    },
    knowledge: {
      enabled: extended, minimumAdapterVersion: '1.0.0', requestedSchemaVersion: 1,
      resourceIds: extended ? ['dictionary', 'general_knowledge', 'everyday_activities', 'practical_knowledge', 'role_intelligence_library'] : [],
    },
    speech: {
      minimumAdapterVersion: '1.0.0',
      wearableVoiceManifest: '/voiceManifest',
      phoneRecognition: extended ? 'approved_offline_engine' : 'essential_services_only',
      dynamicSynthesis: extended ? 'matching_selected_voice_required' : 'not_requested',
      substituteVoiceSilently: false,
    },
    cloud: { requested: mode === 'spindle_0_3', authorization: 'separate_backend_authorization' },
    resources: {
      catalogId: 'malvin.intelligence', catalogVersion: '1.0.0',
      trust: 'independent_app_approved_catalog', downloadConsentRequired: true,
      universalResourcesEmbedded: false,
    },
    compatibility: {
      unknownRequiredVersion: 'reject_without_mutation',
      unavailableResource: 'report_and_keep_deterministic_services',
      manifestGrantsPermissions: false,
    },
  };
}
export type AleXIntelligenceManifest = ReturnType<typeof createIntelligenceManifest>;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => JSON.stringify(key) + ':' + canonical(child)).join(',') + '}';
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('AIM must contain JSON values.');
  return encoded;
}
/** v1 is a closed contract. Reject extra fields and altered mode/permission policies. */
export function validIntelligenceManifest(value: unknown, mode: unknown): value is AleXIntelligenceManifest {
  if (mode !== 'basic' && mode !== 'spindle_0_2' && mode !== 'spindle_0_3') return false;
  try { return canonical(value) === canonical(createIntelligenceManifest(mode)); }
  catch { return false; }
}
export const AIM_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'urn:malvin:ale-x-intelligence:1',
  title: 'Ale-X Intelligence Manifest v1',
  description: 'Closed declarative extension. Canonical personalization is resolved from the enclosing ANTP manifest.',
  oneOf: (['basic', 'spindle_0_2', 'spindle_0_3'] as const).map(mode => ({ const: createIntelligenceManifest(mode) })),
};
