import type { EmergencyOperationalContract, IntelligenceModeId } from './types';

const ALL_MODES: IntelligenceModeId[] = ['basic', 'spindle_0_2', 'spindle_0_3'];

/** Universal policy only. The smartphone resolves logical destinations locally. */
export const EMERGENCY_OPERATION_CONTRACT: EmergencyOperationalContract = {
  schemaVersion: 2,
  enabled: true,
  vinExempt: true,
  modeIndependent: {
    supportedModes: ALL_MODES, extendedIntelligenceRequired: false,
    subscriptionRequired: false, localVinsRequired: false, cloudVinsRequired: false,
  },
  connectivityPolicy: {
    smartphoneRequiredForExternalContact: true, cloudIntelligenceRequired: false,
    disconnectedPhoneBehavior: 'record_local_request_and_report_no_contact_notified', noCloudFallback: true,
  },
  logicalDestinations: ['primary', 'secondary', 'all_assigned_contacts'],
  executionDestination: 'Smartphone app',
  readinessStates: [
    'smartphone_disconnected', 'smartphone_connected_unauthorized', 'no_contact_assigned',
    'assigned_contact_unavailable', 'telephone_permission_denied', 'sms_permission_denied',
    'location_permission_denied', 'telephone_service_unavailable', 'ready', 'in_progress', 'failed', 'cancelled',
  ],
  statusValues: [
    'request_received', 'awaiting_confirmation', 'call_initiated', 'call_connected',
    'sms_submitted', 'sms_sent', 'sms_delivered', 'failed', 'cancelled',
  ],
  operationTypes: [
    'manual_assistance', 'verbal_sos', 'physical_sos', 'call_primary_contact', 'call_secondary_contact',
    'send_emergency_sms', 'share_authorized_location', 'get_emergency_readiness',
    'cancel_emergency_operation', 'report_emergency_status',
  ],
  operationPermissions: {
    manual_assistance: 'emergency.request', verbal_sos: 'emergency.voice_sos', physical_sos: 'emergency.device_sos',
    call_primary_contact: 'emergency.call', call_secondary_contact: 'emergency.call',
    send_emergency_sms: 'emergency.sms', share_authorized_location: 'emergency.location.share',
    get_emergency_readiness: 'emergency.readiness.read', cancel_emergency_operation: 'emergency.cancel',
    report_emergency_status: 'emergency.status.read',
  },
  operationEnvelope: {
    requestRequired: ['requestId', 'alexId', 'ownerId', 'authorizedSessionContext', 'operationType', 'logicalDestination', 'requiredPermissions', 'destination'],
    responseRequired: ['requestId', 'status', 'success', 'result', 'errorCode'],
    idempotency: 'request_id', duplicateRequestsRepeatOperation: false, acknowledgeBeforeSuccess: true,
  },
  safeguards: {
    manualConfirmationRequired: true, verbalSosConfirmationRequired: true,
    physicalSosHoldMilliseconds: 2000, cancellationWindowMilliseconds: 5000,
    noBiometricOrRadarAutoActivation: true, noSuccessClaimBeforeServiceAcknowledgement: true,
    callConnectedRequiresVerifiableState: true, smsDeliveredRequiresDeliveryReceipt: true,
    diagnosticsExposeContactDetails: false, requiresAuthorizedSmartphoneSession: true,
  },
  operationStatuses: {
    requestReceivedMeans: 'accepted_by_alex', callInitiatedMeans: 'phone_service_acknowledged_call_start',
    callConnectedRequires: 'verifiable_call_state', smsSubmittedMeans: 'accepted_by_messaging_service',
    smsSentMeans: 'handed_to_carrier', smsDeliveredRequires: 'delivery_receipt',
    cancellationRequires: 'service_acknowledgement',
  },
  verbalActivationExamples: [
    'Ale-X, SOS.', 'Ale-X, call my emergency contact.', 'Ale-X, I need emergency assistance.', 'Ale-X, cancel SOS.',
  ],
  phraseRecognitionGuaranteed: false,
  localFallback: {
    smartphoneUnavailable: 'report_no_external_contact_and_use_supported_local_alerts', neverRedirectToCloud: true,
  },
};

