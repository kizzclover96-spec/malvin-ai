import { AIM_RESOURCE_IDS } from '../../../supabase/functions/_shared/intelligence-manifest.ts';

const definitions = [
  { repo: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF', revision: '9217f5db79a29953eb74d5343926648285ec7e67',
    file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf', sizeBytes: 491400032,
    sha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db', profile: 'lightweight' },
  { repo: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF', revision: '91cad51170dc346986eccefdc2dd33a9da36ead9',
    file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf', sizeBytes: 1117320736,
    sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e', profile: 'standard' },
  { repo: 'HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF', revision: '2d4a76a30b4af41ecd395c35725ac11688d4cfe4',
    file: 'smollm2-1.7b-instruct-q4_k_m.gguf', sizeBytes: 1055609536,
    sha256: 'decd2598bc2c8ed08c19adc3c8fdd461ee19ed5708679d1c54ef54a5a30d4f33', profile: 'enhanced' },
];

/** Pinned evaluation catalog. Desktop execution is documented; Android/distribution approval remains false. */
export const INTELLIGENCE_RESOURCES = definitions.map((entry, index) => ({
  id: AIM_RESOURCE_IDS[index], version: '1.0.0', kind: 'local_reasoning_model',
  scope: 'universal_smartphone_resource', status: 'evaluation',
  approvedForPhoneDownload: false,
  profile: entry.profile,
  license: { id: 'Apache-2.0', url: `https://huggingface.co/${entry.repo}/blob/${entry.revision}/${entry.repo.startsWith('HuggingFaceTB/') ? 'README.md' : 'LICENSE'}` },
  artifact: { ...entry, url: `https://huggingface.co/${entry.repo}/resolve/${entry.revision}/${entry.file}` },
  compatibility: { format: 'gguf', quantization: 'Q4_K_M', nativeAdapter: 'gguf-local-inference',
    minimumAdapterVersion: '1.0.0', androidAbiCandidate: 'arm64-v8a', androidApiCandidate: 28,
    androidPerformanceValidated: false, pinnedNativeRuntime: null },
  memory: { selectionRequiresBenchmark: true, concurrentSpeechBudgetRequired: true },
}));
