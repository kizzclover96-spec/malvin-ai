const opaqueId = /^[a-f0-9]{32}$/;
const digest = /^[a-f0-9]{64}$/;

export interface OwnerAssignment {
  ownerId: string;
  adminCredential: string;
  recoveryCredential: string;
  phoneCredential: string | null;
}

export interface OwnerState {
  deviceId: string;
  epoch: number;
  assignment: OwnerAssignment | null;
}

export interface OwnerPresenceChallenge {
  nonce: string;
  openedAtMs: number;
  expectedEpoch: number;
}

export interface VerifiedOwnerChange {
  // Produced by the native credential verifier. Never decode external input as this type.
  deviceId: string;
  expectedEpoch: number;
  nonce: string;
  signer: string;
  kind: 'enroll' | 'revoke' | 'transfer' | 'recover' | 'reset';
  replacement: OwnerAssignment | null;
}

/** Pure precommit transition. The host must verify signatures and atomically consume the challenge and epoch. */
export function planOwnerChange(
  current: OwnerState, challenge: OwnerPresenceChallenge, nowMs: number,
  initialAuthority: string, change: VerifiedOwnerChange,
): OwnerState | null {
  if (!opaqueId.test(current.deviceId) || !digest.test(challenge.nonce) ||
      !Number.isSafeInteger(challenge.openedAtMs) || challenge.openedAtMs < 0 ||
      !Number.isSafeInteger(nowMs) || nowMs < challenge.openedAtMs ||
      nowMs - challenge.openedAtMs >= 120_000 ||
      !Number.isSafeInteger(current.epoch) || current.epoch < 0 || current.epoch === Number.MAX_SAFE_INTEGER ||
      challenge.expectedEpoch !== current.epoch || change.deviceId !== current.deviceId ||
      change.expectedEpoch !== current.epoch ||
      change.nonce !== challenge.nonce || !digest.test(change.signer)) return null;

  const assignment = current.assignment;
  let next: OwnerAssignment | null;
  switch (change.kind) {
    case 'enroll':
      if (assignment || current.epoch !== 0 || change.signer !== initialAuthority) return null;
      next = change.replacement;
      break;
    case 'transfer':
      if (!assignment || change.signer !== assignment.adminCredential) return null;
      next = change.replacement;
      break;
    case 'recover':
      if (!assignment || change.signer !== assignment.recoveryCredential ||
          change.replacement?.ownerId !== assignment.ownerId ||
          change.replacement.adminCredential !== assignment.adminCredential ||
          change.replacement.recoveryCredential !== assignment.recoveryCredential) return null;
      next = change.replacement;
      break;
    case 'revoke':
    case 'reset':
      if (!assignment || change.replacement !== null ||
          (change.signer !== assignment.adminCredential && change.signer !== assignment.recoveryCredential)) return null;
      // Preserve the established owner/recovery anchor while dropping phone authority.
      next = {...assignment, phoneCredential: null};
      break;
    default:
      return null;
  }
  if (!next || !opaqueId.test(next.ownerId) || !digest.test(next.adminCredential) ||
      !digest.test(next.recoveryCredential) || next.adminCredential === next.recoveryCredential) return null;
  if (change.kind !== 'revoke' && change.kind !== 'reset' &&
      (!next.phoneCredential || !digest.test(next.phoneCredential) ||
       next.phoneCredential === next.adminCredential || next.phoneCredential === next.recoveryCredential)) return null;
  return {deviceId: current.deviceId, epoch: current.epoch + 1, assignment: {...next}};
}
