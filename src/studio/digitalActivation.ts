/** Actionable messages shared by activation and connection creation. */
export function digitalActivationMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Activation failed. Retry when the service is available.';
  const remedies: Record<string, string> = {
    stale_or_missing_mode_clearance: 'Security authorization expired or is missing. Open AI mode, complete security clearance, then retry.',
    security_session_expired: 'Your security session expired. Sign in again and complete AI mode clearance.',
    security_session_invalid: 'Reopen Studio and complete AI mode security clearance.',
    account_restricted: 'Your account is restricted. Resolve the restriction with Malvin support before activating.',
    malvin_account_not_active: 'Your account is unavailable or restricted. Sign in again or contact Malvin support.',
    digital_activation_restricted: 'Digital access is suspended or revoked. Contact Malvin support; activation cannot restore restricted access.',
    digital_activation_unavailable: 'Digital access is suspended or revoked. Contact Malvin support before creating another connection.',
    assistant_identity_not_owned: 'This Ale-X is missing, archived or belongs to another account. Select your current eligible identity and sync Studio.',
    assistant_not_eligible: 'Activate your owned Ale-X for digital use before creating a connection.',
    assistant_creation_limit: 'Your account has reached its active assistant limit. Manage existing assistants or contact Malvin support.',
    package_export_rate_limited: 'The shared activation/export rate limit was reached. Wait for the limit window to reset before retrying.',
    valid_alex_configuration_required: 'Complete AI mode clearance and wait for Studio account sync before activating this mode.',
    verified_email_required: 'Verify your account email, sign in again, and retry.',
    age_requirement_not_met: 'Complete the required age verification in AI mode. Activation is unavailable if no approved verification method is offered.',
    totp_step_up_required: 'Open AI mode and verify a fresh TOTP code before retrying.',
    agreement_not_accepted: 'Read and accept the current agreement in AI mode before retrying.',
    request_id_reuse: 'This request belongs to a different activation. Refresh the status and start a new activation request.',
  };
  return remedies[message] ?? message;
}
