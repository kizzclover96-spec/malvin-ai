export type ActivationFacts = {
  requestedApplicationId: string;
  registeredApplicationId: string;
  connectionApplicationId: string;
  connectionStatus: string;
  connectionExpiresAt: number | null;
  credentialStatus: string;
  credentialExpiresAt: number;
  now: number;
  requestId: string;
  previousRequestId?: string;
  previousDeliveryStatus?: string;
  previousDeliveryExpiresAt?: number;
};

function denied(message: string, code: string, status: number): never {
  throw Object.assign(new Error(message), { code, status });
}

export function assertConnectionOwner(connectionOwnerId: string, authenticatedOwnerId: string) {
  if (!connectionOwnerId || connectionOwnerId !== authenticatedOwnerId) {
    denied('Connection owner does not match the authenticated account.', 'CONNECTION_OWNER_MISMATCH', 403);
  }
}

export function assertActivationAllowed(facts: ActivationFacts) {
  if (facts.requestedApplicationId !== facts.registeredApplicationId
    || facts.connectionApplicationId !== facts.registeredApplicationId) {
    denied('Application binding mismatch.', 'APPLICATION_BINDING_MISMATCH', 401);
  }
  if (!['pending_activation', 'active'].includes(facts.connectionStatus)) {
    denied('Connection is not available for activation.', 'CONNECTION_NOT_ACTIVE', 403);
  }
  if (facts.connectionExpiresAt !== null && facts.connectionExpiresAt <= facts.now) {
    denied('Connection credentials have expired.', 'CONNECTION_EXPIRED', 401);
  }
  if (facts.previousRequestId) {
    if (facts.previousRequestId !== facts.requestId
      || !['pending', 'staged'].includes(facts.previousDeliveryStatus ?? '')
      || (facts.previousDeliveryExpiresAt ?? 0) <= facts.now) {
      denied('Activation request replay was rejected.', 'ACTIVATION_REPLAY_REJECTED', 409);
    }
    return 'retry' as const;
  }
  if (facts.credentialStatus !== 'active' || facts.credentialExpiresAt <= facts.now) {
    denied('Activation credential is invalid or expired.', 'ACTIVATION_CREDENTIAL_INVALID', 401);
  }
  return 'new' as const;
}

export function assertPermissionSubset(
  requestedPermissions: readonly string[],
  connectionGrants: readonly string[],
  approvedPermissions: readonly string[],
) {
  const connection = new Set(connectionGrants);
  const approved = new Set(approvedPermissions);
  if (requestedPermissions.some((permission) => !connection.has(permission) || !approved.has(permission))) {
    denied('Requested application permissions exceed the approved connection grants.', 'PERMISSION_ESCALATION_REJECTED', 403);
  }
}

export function assertDeliveryBinding(input: {
  ownerId: string;
  connectionOwnerId: string;
  applicationId: string;
  connectionApplicationId: string;
  installationConnectionId: string;
  connectionId: string;
  connectionStatus: string;
  installationStatus: string;
  deliveryExpiresAt: number;
  now: number;
}) {
  assertConnectionOwner(input.connectionOwnerId, input.ownerId);
  if (input.applicationId !== input.connectionApplicationId
    || input.installationConnectionId !== input.connectionId) denied('Delivery is bound to another application or connection.', 'DELIVERY_BINDING_MISMATCH', 401);
  if (input.connectionStatus === 'revoked' || input.installationStatus === 'revoked') {
    denied('Revoked installation cannot receive a package.', 'DELIVERY_REVOKED', 403);
  }
  if (input.connectionStatus === 'suspended' || input.installationStatus === 'suspended') {
    denied('Suspended installation cannot receive a package.', 'DELIVERY_SUSPENDED', 403);
  }
  if (input.deliveryExpiresAt <= input.now) denied('Delivery authorisation has expired.', 'DELIVERY_EXPIRED', 401);
}
