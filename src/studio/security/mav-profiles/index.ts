import type { MavRecognitionProfile } from './types.ts';

export const MAV_RECOGNITION_PROFILES: MavRecognitionProfile[] = [
  {
    id: 'synthetic-testland-id-v1', countryId: 'ZZ', countryName: 'Testland (fictional)', documentType: 'synthetic_demo', version: '1.0.0', enabled: true, isSynthetic: true,
    logoAsset: '/mss-recognition/templates/demo-logo.svg', emblemAsset: '/mss-recognition/templates/demo-emblem.svg',
    expectedLayoutLabels: ['DEMO COUNTRY', 'DEMO CARD', 'LEGAL NAME', 'DATE OF BIRTH', 'VALID UNTIL'],
    fieldRatios: { legalName: [0.13, 0.58], dateOfBirth: [0.13, 0.72], expiryDate: [0.53, 0.72] },
    nameRule: 'exact_normalized_tokens', dateRule: 'dmy_or_iso', threshold: 16,
    referenceSource: 'Malvin-generated fictional test artwork', assetLicense: 'Project-owned synthetic vector assets; not an official identity document.',
  },
  {
    id: 'de-national-id-unconfigured', countryId: 'DE', countryName: 'Germany', documentType: 'national_identity_card', version: 'unverified', enabled: false, isSynthetic: false,
    logoAsset: null, emblemAsset: null, expectedLayoutLabels: [], fieldRatios: { legalName: [0, 0], dateOfBirth: [0, 0], expiryDate: [0, 0] },
    nameRule: 'exact_normalized_tokens', dateRule: 'dmy_or_iso', threshold: 16,
    referenceSource: 'No official reference assets configured.', assetLicense: 'Unavailable; enable only after source, licence and permitted use are confirmed.',
  },
];

export const enabledSyntheticProfiles = () => MAV_RECOGNITION_PROFILES.filter((profile) => profile.enabled && profile.isSynthetic);
