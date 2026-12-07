export type MavRecognitionProfile = {
  id: string;
  countryId: string;
  countryName: string;
  documentType: 'synthetic_demo' | 'national_identity_card' | 'passport' | 'residence_permit';
  version: string;
  enabled: boolean;
  isSynthetic: boolean;
  logoAsset: string | null;
  emblemAsset: string | null;
  expectedLayoutLabels: string[];
  fieldRatios: { legalName: [number, number]; dateOfBirth: [number, number]; expiryDate: [number, number] };
  nameRule: 'exact_normalized_tokens';
  dateRule: 'dmy_or_iso';
  threshold: number;
  referenceSource: string;
  assetLicense: string;
};
