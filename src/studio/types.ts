// Shared types for the Anthony assistant studio.

export type IntelligenceMode = 'basic' | 'advanced' | 'connected';
export type IntelligenceModeId = 'basic' | 'spindle_0_2' | 'spindle_0_3';
export type OperatingSystemProfile = 'unselected' | 'windows' | 'macos' | 'linux' | 'android' | 'ipados';
export type KeyboardLayoutId = 'en_us_qwerty' | 'de_de_qwertz';
export type SensorName = 'heart_rate' | 'spo2';
export type CapabilityId = 'biometric' | 'haptics' | 'radar' | 'led' | 'navigation' | 'emergency';
export type IntentGroup = 'conversation' | 'profile' | 'biometric' | 'hardware' | 'custom';

export interface CustomField {
  id: string;
  label: string;
  value: string;
  onDevice: boolean;
}

export type ProfileKey =
  | 'preferredName'
  | 'language'
  | 'interests'
  | 'preferences'
  | 'occupation'
  | 'routines';

export interface OwnerProfile {
  preferredName: string;
  /** Studio-only registered name for the isolated MAV demo; excluded from cloud and device data. */
  registeredLegalName: string;
  language: string;
  interests: string;
  preferences: string;
  occupation: string;
  routines: string;
  custom: CustomField[];
  /** Per-field privacy control: is this field copied onto the device? */
  onDevice: Record<ProfileKey, boolean>;
  /** Connected mode only: may the profile be sent to the cloud assistant? */
  shareWithCloud: boolean;
}

export interface AssistantIdentity {
  name: string;
  voiceGender: 'feminine' | 'masculine' | 'neutral';
  voicePackId: string;
  voicePackVersion: string;
  voiceType: 'calm' | 'bright' | 'deep' | 'warm' | 'crisp';
  personality: 'calm' | 'friendly' | 'professional' | 'playful' | 'direct';
  communicationStyle: 'concise' | 'balanced' | 'detailed';
  speakingSpeed: number; // 0.75 - 1.5
  wakeWord: string;
}

export interface IntentAction {
  type: 'haptics' | 'led' | 'status' | 'sensors';
  value?: 'on' | 'off';
}

export interface Intent {
  id: string;
  group: IntentGroup;
  label: string;
  enabled: boolean;
  phrases: string[];
  responses: string[];
  /** Variables that must have a real value, otherwise `unavailable` is spoken. */
  requires?: string[];
  unavailable?: string;
  action?: IntentAction;
  capability?: CapabilityId;
  /** Set when the feature is intentionally answered honestly instead of calculated. */
  locked?: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  sensor: SensorName;
  op: '>' | '<';
  value: number;
  action: 'haptic' | 'led' | 'say';
  /** haptic: pattern name; led: colour name; say: response template */
  param: string;
  cooldownSec: number;
}

export interface ConnectedSettings {
  backendUrl: string;
  timeoutMs: number;
}

export interface AssistantConfig {
  schema: 2;
  /** Permanent Ale-X identifier; never changes when preferences or roles change. */
  id: string;
  ownership: AleXOwnership;
  packageVersion: string;
  identity: AssistantIdentity;
  profile: OwnerProfile;
  /** Role package selection and per-role settings; core identity remains shared. */
  role: RoleConfiguration;
  intelligence: IntelligenceMode;
  intelligenceModeId: IntelligenceModeId;
  intelligenceModeVersion: string;
  vinPolicyVersion: number;
  analyticsConsent: { status: 'unset' | 'granted' | 'denied'; updatedAt: string | null };
  deviceControl: DeviceControlConfig;
  capabilities: Record<CapabilityId, boolean>;
  intents: Intent[];
  rules: Rule[];
  connected: ConnectedSettings;
}

export type AleXLifecycleStatus = 'created_not_installed' | 'awaiting_device_association' | 'installed_on_neuralspine' | 'awaiting_smartphone_verification' | 'associated_authorized_smartphone' | 'ownership_revoked' | 'ownership_transferred';
export interface AleXOwnership {
  ownerAccountId: string;
  ownerAccountType: 'development' | 'production';
  ownerAssociationStatus: 'development_unverified' | 'awaiting_verification' | 'verified' | 'revoked' | 'transferred';
  deviceId: string | null;
  deviceAssociationStatus: 'awaiting_device_association' | 'associated' | 'revoked' | 'transferred';
  smartphoneAuthorizationStatus: 'not_authorized' | 'awaiting_verification' | 'authorized' | 'revoked';
  lifecycleStatus: AleXLifecycleStatus;
  configurationVersion: number;
  packageSchemaVersion: 1;
  createdAt: string;
  lastConfigurationUpdateAt: string;
  installationStatus: 'not_installed' | 'installed' | 'unknown';
  installedAt: string | null;
}

export interface DeviceControlConfig {
  enabled: boolean;
  operatingSystem: OperatingSystemProfile;
  keyboardLayout: KeyboardLayoutId;
  permissions: {
    keyboardTextEntry: boolean;
    mouseNavigation: boolean;
    browserSearch: boolean;
    applicationShortcuts: boolean;
    mediaPresentation: boolean;
    multiStepWorkflows: boolean;
  };
  sessionTimeoutMinutes: number;
  /** Required by policy and intentionally not user-toggleable. */
  requireVerbalAuthorization: true;
  requireAdditionalConfirmation: true;
}

export interface RoleSettingValue {
  value: string;
  onDevice: boolean;
  shareWithCloud: boolean;
}

export interface RoleConfiguration {
  id: string;
  version: string;
  /** Kept per role so switching specialisations never discards prior setup. */
  settingsByRole: Record<string, Record<string, RoleSettingValue>>;
  proactivity: 'disabled' | 'minimal' | 'balanced' | 'active';
  enabledTriggers: string[];
}

/** What the device actually receives (no cloud-only or disabled content). */
export interface DeviceAssistant {
  name: string;
  wakeWord: string;
  personality: AssistantIdentity['personality'];
  style: AssistantIdentity['communicationStyle'];
  speed: number;
  voice: { gender: AssistantIdentity['voiceGender']; type: AssistantIdentity['voiceType']; packId: string; packVersion: string };
  language: string;
  owner: Partial<Record<ProfileKey, string>> & { custom: { label: string; value: string }[] };
  role: {
    id: string;
    version: string;
    settings: Record<string, string>;
    proactivity: RoleConfiguration['proactivity'];
    enabledTriggers: string[];
    /** Compact developer guidance the firmware can consume without the phone. */
    offlineInstructions: { focus: string; principles: string[]; boundaries: string[]; knowledgeSummary: string } | null;
  };
  intelligence: IntelligenceMode;
  intelligenceModeId: IntelligenceModeId;
  intelligenceModeVersion: string;
  capabilities: CapabilityId[];
  intents: Intent[];
  rules: Rule[];
  connected: (ConnectedSettings & { sendProfile: boolean }) | null;
}

export interface SensorState {
  /** null = no real measurement available. Never substitute a guess. */
  heart_rate: number | null;
  spo2: number | null;
}

export interface DeviceStatus {
  sensorsOk: boolean;
  heartRateSensorOk: boolean;
}

export interface VoiceClip {
  id: string;
  name: string;
  rate: number;
  channels: 1;
  /** Raw little-endian PCM16 samples. */
  pcm: ArrayBuffer;
  /** Original compressed mono MP3, retained for the Spine package. */
  mp3?: ArrayBuffer;
  adpcm?: ArrayBuffer;
}

export interface ResourceEntry {
  id: string;
  kind: 'voice';
  voicePackId: string;
  offset: number;
  size: number;
  sha256: string;
  rate: number;
  channels: 1;
  bits: 16;
  format: 'pcm_s16le' | 'mp3' | 'adpcm_ima_wav';
}

export interface PackageManifest {
  format: 'anthony-package';
  formatVersion: 1;
  packageVersion: string;
  createdAt: string;
  assistantId: string;
  aleXIdentity: {
    aleXId: string;
    ownerAccount: { id: string; environment: 'development' | 'production'; associationStatus: AleXOwnership['ownerAssociationStatus'] };
    neuralSpine: { deviceId: string | null; associationStatus: AleXOwnership['deviceAssociationStatus'] };
    smartphoneAuthorizationStatus: AleXOwnership['smartphoneAuthorizationStatus'];
    configurationVersion: number;
    packageSchemaVersion: 1;
    createdAt: string;
    lastConfigurationUpdateAt: string;
    installationStatus: AleXOwnership['installationStatus'];
    installedAt: string | null;
    lifecycleStatus: AleXLifecycleStatus;
  };
  requires: {
    protocol: 1;
    minFirmware: string;
    hardware: string[];
    capabilities: CapabilityId[];
  };
  optional: { audioOut: boolean };
  voiceManifest: { version: number; external?: import('../voice-scripts/sharedVoice').VoiceReference; responses: { id: string; file: string; format: 'mp3' | 'pcm_s16le' | 'adpcm_ima_wav' }[] };
  assistant: DeviceAssistant;
  /** Versioned website-to-device contract; current firmware may ignore newer fields. */
  extensions?: {
    configurationVersion: 2;
    vinPolicyVersion: number;
    vinAccounting: {
      policyVersion: number;
      modeId: IntelligenceModeId;
      localBenchmarkVins: number;
      localEnforcement: 'report_only';
      localOperationVins: Record<string, number>;
      cloudAllowanceIncluded: false;
    };
    deviceControl: DeviceControlConfig;
    neuralFrame?:import('../../supabase/functions/_shared/neuralframe').NeuralFramePreferences;
    requiredVoiceResponseIds: string[];
    privacy: { analyticsConsent: 'unset' | 'granted' | 'denied' };
    memoryActivation: {
      conversationMemoryIncluded: false;
      state: 'inactive_until_all_gates';
      requiredGates: ['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized'];
    };
    operationalPolicy: OperationalPolicy;
    configurationSync: ConfigurationSyncContract;
    emergency: EmergencyOperationalContract;
    /** Optional for existing ANTP v1 installations; required to request new phone intelligence. */
    intelligenceManifest?: import('../../supabase/functions/_shared/intelligence-manifest').AleXIntelligenceManifest;
    neuralFrame?:import('../../supabase/functions/_shared/neuralframe').NeuralFramePreferences;
  };
  resources: ResourceEntry[];
  /** Destination catalogue. App resources are referenced, never embedded in ANTP. */
  resourceAudit: PackageResourceAudit[];
}

export interface EmergencyOperationalContract {
  schemaVersion: 2;
  enabled: true;
  vinExempt: true;
  modeIndependent: { supportedModes: IntelligenceModeId[]; extendedIntelligenceRequired: false; subscriptionRequired: false; localVinsRequired: false; cloudVinsRequired: false };
  connectivityPolicy: { smartphoneRequiredForExternalContact: true; cloudIntelligenceRequired: false; disconnectedPhoneBehavior: 'record_local_request_and_report_no_contact_notified'; noCloudFallback: true };
  logicalDestinations: ['primary', 'secondary', 'all_assigned_contacts'];
  executionDestination: 'Smartphone app';
  readinessStates: ['smartphone_disconnected', 'smartphone_connected_unauthorized', 'no_contact_assigned', 'assigned_contact_unavailable', 'telephone_permission_denied', 'sms_permission_denied', 'location_permission_denied', 'telephone_service_unavailable', 'ready', 'in_progress', 'failed', 'cancelled'];
  statusValues: ['request_received', 'awaiting_confirmation', 'call_initiated', 'call_connected', 'sms_submitted', 'sms_sent', 'sms_delivered', 'failed', 'cancelled'];
  operationTypes: ['manual_assistance', 'verbal_sos', 'physical_sos', 'call_primary_contact', 'call_secondary_contact', 'send_emergency_sms', 'share_authorized_location', 'get_emergency_readiness', 'cancel_emergency_operation', 'report_emergency_status'];
  operationPermissions: Record<EmergencyOperationalContract['operationTypes'][number], string>;
  operationEnvelope: { requestRequired: ['requestId', 'alexId', 'ownerId', 'authorizedSessionContext', 'operationType', 'logicalDestination', 'requiredPermissions', 'destination']; responseRequired: ['requestId', 'status', 'success', 'result', 'errorCode']; idempotency: 'request_id'; duplicateRequestsRepeatOperation: false; acknowledgeBeforeSuccess: true };
  safeguards: { manualConfirmationRequired: true; verbalSosConfirmationRequired: true; physicalSosHoldMilliseconds: number; cancellationWindowMilliseconds: number; noBiometricOrRadarAutoActivation: true; noSuccessClaimBeforeServiceAcknowledgement: true; callConnectedRequiresVerifiableState: true; smsDeliveredRequiresDeliveryReceipt: true; diagnosticsExposeContactDetails: false; requiresAuthorizedSmartphoneSession: true };
  operationStatuses: { requestReceivedMeans: 'accepted_by_alex'; callInitiatedMeans: 'phone_service_acknowledged_call_start'; callConnectedRequires: 'verifiable_call_state'; smsSubmittedMeans: 'accepted_by_messaging_service'; smsSentMeans: 'handed_to_carrier'; smsDeliveredRequires: 'delivery_receipt'; cancellationRequires: 'service_acknowledgement' };
  verbalActivationExamples: string[];
  phraseRecognitionGuaranteed: false;
  localFallback: { smartphoneUnavailable: 'report_no_external_contact_and_use_supported_local_alerts'; neverRedirectToCloud: true };
}

export type MemoryOperationType = 'create' | 'retrieve' | 'search' | 'update' | 'delete' | 'list' | 'record_conversation' | 'retrieve_conversation_context' | 'create_reminder' | 'manage_routine' | 'retrieve_personal_record';
export interface MemoryOperationContract {
  operation: MemoryOperationType;
  permission: string;
  destination: 'Smartphone app';
  acknowledgementRequired: true;
  idempotency: 'request_id';
}
export interface SmartphoneResourceRequirement {
  id: string;
  provider: 'Smartphone app';
  schemaVersion: 1;
  minimumAppVersion: string;
  supportedModes: IntelligenceModeId[];
  integrity: 'sha256_required';
}
export interface OperationalPolicy {
  version: 2;
  storageDestinations: { deviceConfiguration: 'NeuralSpine'; extendedMemory: 'Smartphone app'; cloudAccounting: 'Malvin backend'; universalResources: 'Smartphone app' };
  informationRetrieval: { localCommands: 'NeuralSpine'; personalAndHistoricalRecords: 'Smartphone app'; universalKnowledge: 'Smartphone app'; cloudServices: 'Malvin backend'; noFabrication: true };
  processingDestinations: { hardwareAndSupportedStandalone: 'NeuralSpine'; extendedOfflineAndPhone: 'Smartphone app'; authorizedOnlineIntelligence: 'Malvin backend' };
  connectionRules: { smartphoneRequiredForExtendedMemory: true; internetRequiredForCloudMode: true; cloudVinExhaustion: 'deny_cloud_keep_local'; deniedPermission: 'deny_and_explain' };
  modeRouting: { modeId: IntelligenceModeId; allowNeuralSpine: true; allowSmartphoneOffline: boolean; allowMalvinCloud: boolean; fallback: 'NeuralSpine_only' | 'NeuralSpine_then_Smartphone' | 'NeuralSpine_then_Smartphone_then_authorized_Cloud' }[];
  modeIndependentSmartphoneServices: { availableModes: IntelligenceModeId[]; extendedIntelligenceRequired: false; subscriptionRequired: false; vinsRequired: false; services: string[] };
  privacy: { neverCloudFallbackForPrivateData: true; deviceControlPreferencesAreAuthorization: false; confirmDestructiveMemoryOperations: true };
  fallback: { disconnectedSmartphone: 'supported_spine_operations_only'; unavailableResource: 'report_unavailable'; cloudUnavailable: 'local_fallback_if_supported'; doNotInventResults: true };
  memory: { destination: 'Smartphone app'; conversationHistoryOnNeuralSpine: false; activeOnlyAfterAllGates: true; gates: ['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized'] };
  operationEnvelope: {
    requestRequired: ['requestId', 'assistantId', 'ownerId', 'operation', 'requiredPermissions', 'destination', 'payload'];
    statuses: ['accepted', 'in_progress', 'succeeded', 'failed', 'denied'];
    responseRequired: ['requestId', 'status', 'success', 'result', 'errorCode'];
    retryRule: 'same_request_id_returns_original_result_without_duplicate_mutation';
    acknowledgeBeforeConfirmation: true;
  };
  smartphoneResources: SmartphoneResourceRequirement[];
  operations: MemoryOperationContract[];
}
export interface ConfigurationSyncContract {
  version: 2;
  transport: 'Bluetooth LE';
  direction: 'NeuralSpine to authorized smartphone';
  encryptedAuthenticatedChannelRequired: true;
  bondingAloneProvesOwnership: false;
  ownershipProof: 'challenge_response_bound_to_alex_and_owner';
  configurationFields: string[];
  compatibility: { schemaVersionRequired: true; packageIntegrityRequired: true; unsupportedRequiredField: 'reject_without_mutation' };
  interruption: { resumeByTransferId: true; verifyChunkAndFinalHash: true; applyAtomically: true };
  updateBehavior: 'preserve_existing_memory';
  ownershipChange: { revokePreviousSmartphoneAuthorization: true; neverExposePreviousOwnerMemory: true; requireExplicitTransferApproval: true; previousMemoryDisposition: 'retain_encrypted_until_owner_authorized_transfer_or_wipe' };
  identityLifecycle: {
    aleXIdImmutableAcrossPreferenceUpdates: true;
    developmentIdentitiesAreProductionVerified: false;
    configurationOwnershipSeparateFromDeviceAssociation: true;
    deviceAssociationSeparateFromSmartphoneAuthorization: true;
    supportedLifecycleStates: AleXLifecycleStatus[];
    ownerAssociationStatuses: AleXOwnership['ownerAssociationStatus'][];
    deviceAssociationStatuses: AleXOwnership['deviceAssociationStatus'][];
    smartphoneAuthorizationStatuses: AleXOwnership['smartphoneAuthorizationStatus'][];
  };
  emergencyAssignments: { authoritativeSource: 'authorized_smartphone_native_contacts'; assignmentsIncludedInAntp: false; personalizedAssignmentsIncludedInAntp: false; serverStorageRequired: false; diagnosticsExposeAssignments: false };
}

export interface PackageResourceAudit {
  id: string;
  destination: 'NeuralSpine' | 'Smartphone app' | 'Malvin backend' | 'None';
  status: 'included' | 'partial' | 'missing' | 'planned' | 'gated' | 'excluded';
  container: 'ANTP manifest' | 'ANTP audio data' | 'app-provided resource' | 'none';
  sizeBytes: number | null;
  detail: string;
}

export interface Issue {
  level: 'error' | 'warning';
  where: string;
  message: string;
}

export interface DeviceInfo {
  /** Present only when firmware exposes a non-MAC, verified device identifier. */
  deviceId?: string | null;
  proto: number;
  fw: string;
  hw: string;
  caps: CapabilityId[];
  audio: { out: boolean; in: boolean; codecs?: string[] };
  storage: { free: number; max: number };
  installed: { assistantId: string; packageVersion: string; sha256: string } | null;
}
