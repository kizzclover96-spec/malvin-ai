import { AISDK_MANIFEST } from './aisdk/manifest.ts';
import { CORE_OPERATIONAL_POLICY } from './operations.ts';
import { BUNDLED_KNOWLEDGE_CATALOG } from './ake/bundled.ts';
import { INTELLIGENCE_RESOURCES } from './intelligence/resources.ts';
import type { IntelligenceModeId } from './types';

// Presentation evidence only. Authorization is always checked by MSS and the native host.
// The portable SDK describes modules, not installed phone providers.
const standard = INTELLIGENCE_RESOURCES.find(r => r.profile === 'standard');
const knowledge = BUNDLED_KNOWLEDGE_CATALOG.length;
const policy = CORE_OPERATIONAL_POLICY;
export const studioEvidence = {
  sdk: AISDK_MANIFEST.sdkVersion,
  memory: policy.memory.gates.map(g => g.replaceAll('_', ' ')).join(' · '),
  phone: policy.modeIndependentSmartphoneServices.services.map(s => s.replaceAll('_', ' ')),
  hardware: 'Candidate drivers cover pulse, orientation, radar, LED feedback, haptics, infrared and audio. Calibration and posture feedback passed controlled tests. Physical operation is unverified. Blood oxygen, falls and battery readings are unconfirmed.',
  control: 'Desktop Bridge and scoped control sessions passed controlled Windows and Android tests. Live control is locked. USB keyboard and mouse execution remains planned.',
  speech: 'Android tests covered offline Vosk recognition, local synthesis and expressive delivery. A compatible voice and microphone permission are required. BLE audio passed controlled tests only.',
  ownership: 'The browser holds an unverified development identity. Firebase sign-in does not establish hardware ownership. Device enrollment and physical approval are still required.',
  preview: 'Browser preview uses local commands and sample sensors. Persistent memory and live hardware remain locked.',
};
type Entry = { id: string; label: string; state: string; detail: string };
export function modeEvidence(mode: IntelligenceModeId, backend: boolean): Entry[] {
  const route = policy.modeRouting.find(r => r.modeId === mode);
  if (!route) return [];
  const advanced = route.allowSmartphoneOffline;
  const rows: Entry[] = [];
  function add(id: string, label: string, state: string, detail: string) { rows.push({id,label,state,detail}); }
  add('commands','Commands','Studio preview','Configured replies and bounded calculations');
  if (advanced) {
    for (const module of AISDK_MANIFEST.portable) {
      switch (module) {
        case 'aic': add('AIC','Routing','Implemented','Uses local results first'); break;
        case 'ale': add('ALE','Logic','Studio preview','Math, conversions and dates'); break;
        case 'ake': add('AKE','Knowledge',knowledge ? 'Studio preview' : 'Missing resources',knowledge + ' compact packs. Phone resources install separately'); break;
        case 'ami': add('AMI','Private memory','Security locked','Encrypted Android storage tested. All memory checks must pass'); break;
        case 'adaptive': add('AAI','Adaptive behavior','Permission required','Needs approved memory and consent'); break;
        case 'awi': add('AWI','Web retrieval','Phone only','Approved public sources and a separate cache. No cloud inference required'); break;
        case 'speech': add('speech','Offline speech','Android tested','Needs an installed recognizer and local voice'); break;
        case 'behavior': case 'aisdk': break;
        default: add(module,module,'SDK module','Host availability unverified');
      }
    }
    if (AISDK_MANIFEST.hostAdapters.includes('local_inference')) {
      add('ALR','Local reasoning','Model required', standard ? standard.artifact.repo.split('/').pop() + ' tested on Android emulator' : 'No standard model listed');
    }
  }
  if (AISDK_MANIFEST.portable.includes('behavior')) add('ABE','Personality','Studio preview','Tone and expression never change permissions');
  add('ACD','Core directives','Implemented','Essential phone services are independent of intelligence level');
  if (AISDK_MANIFEST.hostAdapters.includes('native_tools')) add('ADC','Device control','Security locked','Preferences only. Live actions require separate approval');
  add('cloud','Cloud inference',route.allowMalvinCloud ? (backend ? 'Separate authorization' : 'Backend offline') : 'Mode restricted',
    route.allowMalvinCloud ? 'Requires MSS, provider configuration and server Vins' : 'No cloud model requests');
  return rows;
}
