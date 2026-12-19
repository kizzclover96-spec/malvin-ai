export type MssPresentationRequirement = {
  id: string;
  label: string;
  action: 'email' | 'eligibility' | 'captcha' | 'mav' | 'agreement' | 'totp';
  description: string;
  minimumAge?: 16 | 18;
};

export type MssBackendConnection = 'checking' | 'connected' | 'unavailable';
export type MssRequirementStatus = 'pending' | 'in_progress' | 'verified' | 'demonstration_passed' | 'failed' | 'expired' | 'unavailable' | 'action_required';
export type MssRequirementState = { complete: boolean; available: boolean; status?: string };

export function getMssRequirementStatus(item: MssRequirementState, connection: MssBackendConnection): MssRequirementStatus {
  if (connection === 'checking') return 'pending';
  if (connection === 'unavailable') return 'unavailable';
  const status = (item.status ?? '').toLowerCase();
  if (status.includes('expir')) return 'expired';
  if (status.includes('revok')) return 'expired';
  if (['failed', 'rejected', 'denied', 'insufficient_age', 'ineligible'].some((value) => status.includes(value))) return 'failed';
  if (item.complete) return 'verified';
  if (['pending', 'submitted', 'under_review', 'awaiting_verification', 'processing', 'manual_review'].some((value) => status.includes(value))) return 'in_progress';
  if (!item.available || ['unable_to_verify', 'method_unavailable'].some((value) => status.includes(value))) return 'unavailable';
  return 'action_required';
}

export const MSS_PRESENTATION_POLICY_VERSION = 'mss-clearance-presentation-v1';

const COMMON: MssPresentationRequirement[] = [
  { id: 'email', label: 'Email verification', action: 'email', description: 'Verify the email address on your Malvin account.' },
  { id: 'eligibility', label: 'Account eligibility', action: 'eligibility', description: 'Malvin checks account eligibility and risk status.' },
  { id: 'captcha', label: 'MHV human verification', action: 'captcha', description: 'Complete Malvin’s authoritative human verification workflow.' },
];

export const MSS_PRESENTATION_POLICIES = {
  basic: { modeId: 'basic', requirements: [...COMMON] },
  spindle_0_2: {
    modeId: 'spindle_0_2',
    requirements: [...COMMON, { id: 'age', label: 'MAV age verification and legal name match', action: 'mav', description: 'An approved method must verify age 16+ and match the registered legal owner name.', minimumAge: 16 }, { id: 'agreement', label: 'MPC Spindle 0.02 agreement', action: 'agreement', description: 'Review and accept the current Spindle 0.02 agreement.' }],
  },
  spindle_0_3: {
    modeId: 'spindle_0_3',
    requirements: [...COMMON, { id: 'age', label: 'MAV age verification and legal name match', action: 'mav', description: 'An approved method must verify age 18+ and match the registered legal owner name.', minimumAge: 18 }, { id: 'agreement', label: 'MPC Spindle 0.3 agreement', action: 'agreement', description: 'Review and accept the current Spindle 0.3 agreement.' }, { id: 'totp', label: 'Mandatory TOTP two-factor authentication', action: 'totp', description: 'Enroll an authenticator and verify a current one-time code.' }],
  },
} as const;

export type MssPresentationModeId = keyof typeof MSS_PRESENTATION_POLICIES;

export function getMssPresentationPolicy(modeId: string): { modeId: MssPresentationModeId; requirements: readonly MssPresentationRequirement[] } {
  return MSS_PRESENTATION_POLICIES[modeId as MssPresentationModeId] ?? MSS_PRESENTATION_POLICIES.basic;
}
