export type MavScreeningStatus = 'screening_successful' | 'insufficient_age' | 'owner_name_mismatch' | 'unsupported_document' | 'insufficient_image_quality' | 'document_inconsistency' | 'ocr_uncertainty' | 'unable_to_verify' | 'further_action_required' | 'expired' | 'cancelled';

export type MavDocumentProfile = {
  id: string;
  countryCode: string;
  category: 'national_identity_card' | 'passport' | 'residence_permit';
  displayName: string;
  supportedVersions: string[];
  recognitionEnabled: false;
  officialReferenceUrl: string;
  note: string;
};

// Reference metadata only. There are deliberately no logo images, document
// templates, camera capture, upload endpoint, or enabled recognition profile.
export const MAV_DOCUMENT_PROFILES: MavDocumentProfile[] = [{
  id: 'de-national-id', countryCode: 'DE', category: 'national_identity_card',
  displayName: 'German national identity card', supportedVersions: [], recognitionEnabled: false,
  officialReferenceUrl: 'https://www.personalausweisportal.de/',
  note: 'Profile reserved for a future approved synthetic-document test suite; real document capture is disabled.',
}];

export function calculateAge(dateOfBirth: string, asOf = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (dob.getUTCFullYear() !== year || dob.getUTCMonth() !== month - 1 || dob.getUTCDate() !== day) return null;
  const current = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()));
  if (dob > current) return null;
  let age = current.getUTCFullYear() - year;
  const currentMonth = current.getUTCMonth() + 1;
  // A 29 February birthday is treated as reaching the new year on 1 March.
  const anniversaryMonth = month === 2 && day === 29 && !isLeapYear(current.getUTCFullYear()) ? 3 : month;
  const anniversaryDay = month === 2 && day === 29 && !isLeapYear(current.getUTCFullYear()) ? 1 : day;
  if (currentMonth < anniversaryMonth || (currentMonth === anniversaryMonth && current.getUTCDate() < anniversaryDay)) age -= 1;
  return age;
}

function isLeapYear(year: number) { return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0); }

function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

export function normalizeOwnerName(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('und')
    .replace(/[’'`]/g, '').replace(/[^\p{L}\p{N},\s-]/gu, ' ').replace(/[-,]/g, ' ')
    .trim().split(/\s+/).filter(Boolean).join(' ');
}

export function matchOwnerNames(registeredName: string, documentName: string): { matches: boolean; reason: string } {
  const registered = normalizeOwnerName(registeredName).split(' ').filter(Boolean).sort();
  const document = normalizeOwnerName(documentName).split(' ').filter(Boolean).sort();
  if (!registered.length || !document.length) return { matches: false, reason: 'name_missing' };
  if (registered.length !== document.length || registered.some((part, index) => part !== document[index])) return { matches: false, reason: 'name_mismatch' };
  return { matches: true, reason: 'normalized_exact_match' };
}

export function evaluateMavScreening(input: {
  syntheticFixture: boolean;
  profileId: string;
  imageQuality: number;
  logoMatch: boolean;
  layoutMatch: boolean;
  ocrConfidence: number;
  registeredName: string;
  extractedName: string;
  dateOfBirth: string;
  documentExpiry?: string;
  minimumAge: 16 | 18;
  asOf?: Date;
}): { status: MavScreeningStatus; ageThreshold?: number; nameMatch?: boolean; reason: string; demoOnly: true } {
  // Only test harnesses may pass a labelled synthetic fixture. This evaluator
  // cannot create or update an MSS age attestation and is not an API endpoint.
  if (!input.syntheticFixture || !MAV_DOCUMENT_PROFILES.some((profile) => profile.id === input.profileId && !profile.recognitionEnabled)) return { status: 'unsupported_document', reason: 'real_document_processing_disabled', demoOnly: true };
  if (input.imageQuality < 0.8) return { status: 'insufficient_image_quality', reason: 'fixture_quality_below_threshold', demoOnly: true };
  if (!input.logoMatch || !input.layoutMatch) return { status: 'document_inconsistency', reason: 'fixture_reference_checks_failed', demoOnly: true };
  if (input.ocrConfidence < 0.95) return { status: 'ocr_uncertainty', reason: 'fixture_ocr_confidence_low', demoOnly: true };
  const name = matchOwnerNames(input.registeredName, input.extractedName);
  if (!name.matches) return { status: input.registeredName && input.extractedName ? 'owner_name_mismatch' : 'further_action_required', nameMatch: false, reason: name.reason, demoOnly: true };
  const age = calculateAge(input.dateOfBirth, input.asOf);
  if (age === null) return { status: 'unable_to_verify', nameMatch: true, reason: 'date_of_birth_invalid_or_ambiguous', demoOnly: true };
  const expiry = input.documentExpiry ? parseIsoDate(input.documentExpiry) : null;
  if (input.documentExpiry && (!expiry || expiry < new Date(Date.UTC((input.asOf ?? new Date()).getUTCFullYear(), (input.asOf ?? new Date()).getUTCMonth(), (input.asOf ?? new Date()).getUTCDate())))) return { status: 'document_inconsistency', nameMatch: true, ageThreshold: age, reason: 'document_expired_or_invalid', demoOnly: true };
  if (age < input.minimumAge) return { status: 'insufficient_age', nameMatch: true, ageThreshold: age, reason: 'minimum_age_not_met', demoOnly: true };
  return { status: 'screening_successful', nameMatch: true, ageThreshold: age, reason: 'synthetic_fixture_only', demoOnly: true };
}
