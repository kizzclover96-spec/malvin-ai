import type { ConfigurationSyncContract, OperationalPolicy } from './types';

/** Developer-managed routing contract embedded with every personalised ANTP. */
export const CORE_OPERATIONAL_POLICY: OperationalPolicy = {
  version: 2,
  storageDestinations: {
    deviceConfiguration: 'NeuralSpine', extendedMemory: 'Smartphone app',
    cloudAccounting: 'Malvin backend', universalResources: 'Smartphone app',
  },
  informationRetrieval: {
    localCommands: 'NeuralSpine', personalAndHistoricalRecords: 'Smartphone app',
    universalKnowledge: 'Smartphone app', cloudServices: 'Malvin backend', noFabrication: true,
  },
  processingDestinations: {
    hardwareAndSupportedStandalone: 'NeuralSpine', extendedOfflineAndPhone: 'Smartphone app',
    authorizedOnlineIntelligence: 'Malvin backend',
  },
  connectionRules: {
    smartphoneRequiredForExtendedMemory: true, internetRequiredForCloudMode: true,
    cloudVinExhaustion: 'deny_cloud_keep_local', deniedPermission: 'deny_and_explain',
  },
  modeRouting: [
    { modeId: 'basic', allowNeuralSpine: true, allowSmartphoneOffline: false, allowMalvinCloud: false, fallback: 'NeuralSpine_only' },
    { modeId: 'spindle_0_2', allowNeuralSpine: true, allowSmartphoneOffline: true, allowMalvinCloud: false, fallback: 'NeuralSpine_then_Smartphone' },
    { modeId: 'spindle_0_3', allowNeuralSpine: true, allowSmartphoneOffline: true, allowMalvinCloud: true, fallback: 'NeuralSpine_then_Smartphone_then_authorized_Cloud' },
  ],
  // These are smartphone/NeuralSpine system services, not extended AI features.
  // Basic mode disables offline intelligence on the phone but must not block
  // authorized phone connectivity, sync, sensors, emergency or hardware I/O.
  modeIndependentSmartphoneServices: {
    availableModes: ['basic', 'spindle_0_2', 'spindle_0_3'],
    extendedIntelligenceRequired: false,
    subscriptionRequired: false,
    vinsRequired: false,
    services: ['bluetooth_communication', 'configuration_synchronization', 'sensor_synchronization', 'authorized_telephone_operations', 'emergency_assistance', 'supported_sms_operations', 'essential_hardware_functionality'],
  },
  privacy: {
    neverCloudFallbackForPrivateData: true, deviceControlPreferencesAreAuthorization: false,
    confirmDestructiveMemoryOperations: true,
  },
  fallback: {
    disconnectedSmartphone: 'supported_spine_operations_only', unavailableResource: 'report_unavailable',
    cloudUnavailable: 'local_fallback_if_supported', doNotInventResults: true,
  },
  memory: {
    destination: 'Smartphone app', conversationHistoryOnNeuralSpine: false,
    activeOnlyAfterAllGates: true,
    gates: ['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized'],
  },
  operationEnvelope: {
    requestRequired: ['requestId', 'assistantId', 'ownerId', 'operation', 'requiredPermissions', 'destination', 'payload'],
    statuses: ['accepted', 'in_progress', 'succeeded', 'failed', 'denied'],
    responseRequired: ['requestId', 'status', 'success', 'result', 'errorCode'],
    retryRule: 'same_request_id_returns_original_result_without_duplicate_mutation',
    acknowledgeBeforeConfirmation: true,
  },
  smartphoneResources: [
    'dictionary', 'vocabulary', 'grammar', 'general_knowledge', 'everyday_activities',
    'practical_knowledge', 'role_intelligence_library', 'mathematical_processing',
    'memory_engine', 'routine_engine', 'speech_processing', 'device_control_engine',
    'local_vin_accounting_engine',
  ].map((id) => ({
    id, provider: 'Smartphone app', schemaVersion: 1 as const, minimumAppVersion: '1.0.0',
    supportedModes: ['spindle_0_2', 'spindle_0_3'] as OperationalPolicy['smartphoneResources'][number]['supportedModes'],
    integrity: 'sha256_required' as const,
  })),
  operations: [
    ['create', 'memory.write'], ['retrieve', 'memory.read'], ['search', 'memory.read'],
    ['update', 'memory.write'], ['delete', 'memory.delete'], ['list', 'memory.read'],
    ['record_conversation', 'conversation.write'], ['retrieve_conversation_context', 'conversation.read'],
    ['create_reminder', 'reminders.write'], ['manage_routine', 'routines.write'],
    ['retrieve_personal_record', 'personal_records.read'],
  ].map(([operation, permission]) => ({
    operation: operation as OperationalPolicy['operations'][number]['operation'],
    permission: permission!, destination: 'Smartphone app', acknowledgementRequired: true,
    idempotency: 'request_id',
  })),
};

/** Contract for future authenticated Spine-to-phone configuration retrieval. */
export const CONFIGURATION_SYNC_CONTRACT: ConfigurationSyncContract = {
  version: 2,
  transport: 'Bluetooth LE',
  direction: 'NeuralSpine to authorized smartphone',
  encryptedAuthenticatedChannelRequired: true,
  bondingAloneProvesOwnership: false,
  ownershipProof: 'challenge_response_bound_to_alex_and_owner',
  configurationFields: [
    'aleXId', 'ownerAccountId', 'ownerAssociationStatus', 'deviceId', 'deviceAssociationStatus', 'smartphoneAuthorizationStatus',
    'configurationVersion', 'packageSchemaVersion', 'createdAt', 'lastConfigurationUpdateAt', 'installationStatus', 'lifecycleStatus',
    'operationalPolicyVersion', 'packageIntegrity', 'identity', 'personality', 'communicationPreferences',
    'selectedRole', 'intelligenceMode', 'enabledCommands', 'capabilities', 'routineConfiguration',
    'emergencyOperationalPolicy', 'deviceControlPreferences', 'localVinPolicy', 'packageVersion', 'intelligenceManifest',
  ],
  compatibility: { schemaVersionRequired: true, packageIntegrityRequired: true, unsupportedRequiredField: 'reject_without_mutation' },
  interruption: { resumeByTransferId: true, verifyChunkAndFinalHash: true, applyAtomically: true },
  updateBehavior: 'preserve_existing_memory',
  ownershipChange: {
    revokePreviousSmartphoneAuthorization: true,
    neverExposePreviousOwnerMemory: true,
    requireExplicitTransferApproval: true,
    previousMemoryDisposition: 'retain_encrypted_until_owner_authorized_transfer_or_wipe',
  },
  identityLifecycle: {
    aleXIdImmutableAcrossPreferenceUpdates: true,
    developmentIdentitiesAreProductionVerified: false,
    configurationOwnershipSeparateFromDeviceAssociation: true,
    deviceAssociationSeparateFromSmartphoneAuthorization: true,
    supportedLifecycleStates: ['created_not_installed', 'awaiting_device_association', 'installed_on_neuralspine', 'awaiting_smartphone_verification', 'associated_authorized_smartphone', 'ownership_revoked', 'ownership_transferred'],
    ownerAssociationStatuses: ['development_unverified', 'awaiting_verification', 'verified', 'revoked', 'transferred'],
    deviceAssociationStatuses: ['awaiting_device_association', 'associated', 'revoked', 'transferred'],
    smartphoneAuthorizationStatuses: ['not_authorized', 'awaiting_verification', 'authorized', 'revoked'],
  },
  emergencyAssignments: {
    authoritativeSource: 'authorized_smartphone_native_contacts',
    assignmentsIncludedInAntp: false,
    personalizedAssignmentsIncludedInAntp: false,
    serverStorageRequired: false,
    diagnosticsExposeAssignments: false,
  },
};

