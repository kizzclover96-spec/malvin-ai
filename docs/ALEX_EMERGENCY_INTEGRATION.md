# Ale-X emergency integration contract

This document defines the Studio/ANTP interface for future NeuralSpine and smartphone implementation. It does not claim that call, SMS, location or SOS services work in current firmware or the current phone app.

## Authority and privacy

- The authorized smartphone app is the source of truth for emergency assignments.
- The future Safety & Emergency section selects and manages contacts from the phone's native contact list, including primary/secondary/additional order, enablement, call/SMS/location authorization and safe testing.
- Resolve the currently assigned contact on every operation. Confirm that the contact still exists and has a usable telephone number; verify the relevant phone OS permission and service availability before starting the action.
- Store assignments securely on the authorized phone. Do not upload contact data to Malvin, put assignments/contact IDs/phone numbers into ANTP, or expose them through unrestricted Bluetooth diagnostics.
- Contact changes take effect on the phone without recreating or reinstalling Ale-X on NeuralSpine.

## ANTP policy version 2

Every package carries universal emergency instructions and a machine-readable version 2 contract. It is independent of personality, role, mode, subscription and Vin allowance. The contract contains logical destinations (`primary`, `secondary`, `all_assigned_contacts`), operation and permission names, readiness/status states, safeguards, phone requirements, truthful acknowledgements and disconnected-phone behavior. It contains no personalized contacts or contact routing IDs.

The emergency policy, core operational policy and configuration sync contract are version 2. ANTP file format remains version 1 and extension configuration version remains 2. Consumers must reject an unsupported required schema without applying partial configuration.

## Request and response envelope

Each authorized phone operation request includes:

- `requestId`: unique idempotency key.
- `alexId` and `ownerId`: identity and owner association context.
- `authorizedSessionContext`: proof that the phone session is authorized for this Ale-X and owner.
- `operationType`: one of the defined emergency operations.
- `logicalDestination`: e.g. `primary` or `secondary`; never a contact ID or phone number.
- `requiredPermissions`: the specific call, SMS or location permission needed.
- `destination`: the Smartphone app operation endpoint.

Responses echo the request ID and return `status`, `success`, `result` and `errorCode`. A repeated request ID returns the original outcome and never repeats the external action. Require the phone service acknowledgement before reporting success.

Supported operation types include manual assistance, verbal SOS, physical SOS, call primary/secondary, send emergency SMS, share authorized location, get readiness, cancel operation and report status.

## Activation and safeguards

Recognized phrases may include “Ale-X, SOS,” “Ale-X, call my emergency contact,” “Ale-X, I need emergency assistance” and “Ale-X, cancel SOS.” These are command examples only; recognizer coverage is not guaranteed by this contract.

Manual and verbal emergency requests require confirmation. Physical SOS requires a deliberate 2-second hold and allows cancellation for 5 seconds. Firmware must resolve conflicts with the existing BOOT-button actions (answer, reject, hang up and speed dial) without this Studio change assigning another behavior or changing GPIO. Heart rate, HRV, radar, posture, experimental fall detection and other unvalidated sensor interpretations must never initiate calls or messages automatically; they may warn locally or request confirmation.

## Readiness, reporting and offline behavior

Readiness covers disconnected phone, connected but unauthorized phone, no assignment, unavailable assigned contact, denied telephone/SMS/location permission, unavailable telephone service, ready, in progress, failed and cancelled.

Report these distinctions truthfully: request received; awaiting confirmation; call initiated; call connected only if verifiable; SMS submitted; SMS sent only when handed to the carrier; SMS delivered only with a delivery receipt; failed; cancelled. If the phone is unavailable, state that nobody was contacted and use only supported local audio, LED or haptic alerts. Never redirect emergency requests silently to cloud intelligence.

## Availability and dependencies

Emergency assistance and ordinary authorized smartphone system services remain available in Basic, Spindle 0.02 and Spindle 0.3. Basic restrictions on extended AI do not block Bluetooth, configuration/sensor synchronization, authorized telephone actions, supported SMS or essential hardware. Emergency operations do not consume Local or Cloud Vins and do not require Gemini, cloud intelligence or a subscription.

Firmware dependencies: authenticated owner-bound phone session, request replay protection, SOS hold/cancel handling, BOOT-button arbitration, local alert support, operation/readiness acknowledgements and version 2 contract enforcement. Smartphone dependencies: native contact picker, secure local assignments, live contact and number validation, OS permission checks, call/SMS/location service adapters, idempotent request handling and truthful service receipts. None of those integrations were implemented or hardware-tested in this Studio-only phase.
