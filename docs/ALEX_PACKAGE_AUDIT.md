# Ale-X unified package and ownership audit

## Architecture and identity

Malvin Studio creates one personalised ANTP installation package. NeuralSpine stores Ale-X identity and device configuration; the smartphone app owns extended intelligence, future emergency contact assignments and evolving memories. Emergency contact assignments are managed only in the smartphone app using its native contacts. Malvin Studio and Malvin servers do not collect or provision those assignments.

Each Studio configuration has an immutable Ale-X UUID and a separate development owner ID. Preference, personality, voice, role and intelligence mode updates preserve the Ale-X ID. The development owner is explicitly `development_unverified`; a name, email or Bluetooth address cannot establish production ownership. Identity metadata keeps owner association, NeuralSpine association, phone authorization and lifecycle separate. Production account binding is not implemented.

## ANTP contents and versioning

ANTP includes identity metadata, assistant settings, role/mode/capability selection, offline commands, Vin policy, ownership and configuration sync requirements, universal emergency policy, and selected voice resources. The integrity trailer covers the package; each voice resource also has its own hash. The smartphone does not receive a personalized ANTP binary or hardware-specific audio from this package.

Malvin Security System (MSS) is outside the Ale-X package boundary. ANTP retains the existing selected intelligence mode as ordinary configuration, but contains no CAPTCHA result, age/identity verification, authentication factor, recovery code, clearance/policy record, risk result, security session/token, signed entitlement or administrative security data. MSS must not add ANTP fields or change its file format. Eligibility belongs to Malvin backend operations.

| Resource / contract | Destination | ANTP content | Current status |
| --- | --- | --- | --- |
| Ale-X identity, development owner ID, configuration/schema versions, timestamps and lifecycle | NeuralSpine | `aleXIdentity` | Included; development owner is unverified. Device UUID and production proof are unavailable from current firmware/backend. |
| Personality, communication preferences, selected role/mode, commands, capabilities, routines, Device Control preferences | NeuralSpine | Assistant manifest and extensions | Included. Device Control preferences are not authorization. |
| Selected voice pack, response manifest and recordings | NeuralSpine | Selected-pack audio resources | Included when assets exist. Current validator finds zero complete `*-Voice` packs. No recordings were created or changed for this task. |
| Operational policy, resource identifiers and memory gates | NeuralSpine | Versioned manifest extensions | Included as contracts; enforcement requires compatible future firmware and phone app. Memory stays inactive until transfer, verified phone authorization, config validation and local memory initialization. |
| Configuration sync contract | NeuralSpine ↔ Smartphone app | Version 2 authenticated sync and ownership requirements | Included as a contract; no BLE configuration service is implemented. |
| Emergency operational policy | NeuralSpine → Smartphone app | Version 2 universal policy with logical destinations, request/response semantics, permissions, readiness/status, safeguards and Vin exemption | Included for every package; it contains no contact assignments, contact IDs, phone numbers, names, priorities or personal permissions. |
| Emergency contacts and assignments | Smartphone app | Not in ANTP | Future phone implementation only. The app must use its native contacts and securely store local assignments. There is no Studio provisioning or backend storage requirement. |
| Dictionary, vocabulary, universal knowledge, role libraries and phone engines | Smartphone app | Resource identifiers and version/hash requirements only | Datasets and most engines are missing; resource declarations do not imply operational support. |
| Cloud intelligence and Cloud Vin accounting | Malvin backend | No endpoint, credentials or allowance in ANTP | Account functions remain separate; this change adds no backend integration. |

The emergency policy distinguishes smartphone system services from extended intelligence. Bluetooth communication, configuration/sensor synchronization, authorized telephone actions, emergency assistance, supported SMS and essential hardware functions are mode-independent across Basic, Spindle 0.02 and Spindle 0.3. Emergency operations need no Local or Cloud Vins, subscription, Gemini or cloud intelligence. The existing mode routing still controls extended offline/online intelligence.

## Emergency and SOS contract

Schema versions are explicit: the emergency policy is version 2, the core operational policy is version 2, and configuration synchronization is version 2. ANTP file format remains version 1 and the ANTP extension configuration version remains 2. Consumers that cannot support these versioned contracts must reject unsupported required fields without applying a partial update.

The contract defines manual assistance, verbal SOS, physical SOS, calls to logical `primary` and `secondary` destinations, emergency SMS, authorized location sharing, readiness lookup, cancellation and status reporting. Each request includes a unique request ID, Ale-X and owner identity, authorized session context, operation type, logical destination, required permissions and destination. The phone resolves a current, enabled assignment from its native contact list and rechecks that it exists, has a usable number and has the required OS permissions before acting. Repeated request IDs return the original result and must not repeat a call or message.

Verbal phrases in the contract are examples, not claims about current recognizer coverage. Manual and verbal requests require confirmation. A deliberate physical SOS hold is 2 seconds with a 5-second cancellation window. Firmware must resolve BOOT-button conflicts without changing GPIO assignments in this Studio phase. Biometrics, radar, posture and experimental fall detection cannot start external emergency actions automatically.

Readiness and response states distinguish disconnection, unauthorized pairing, missing/unavailable contacts, denied permissions, unavailable telephone service, ready/in-progress/failed/cancelled, request received, awaiting confirmation, call initiated/connected where verifiable, and SMS submitted/sent/delivered only with evidence. When the phone is unavailable Ale-X must report that external assistance was not contacted and may use supported local alerts. Requests never fall back silently to cloud intelligence. Unrestricted Bluetooth diagnostics must not expose contact data or assignments.

## Resource and package validation

Universal phone resource IDs include `dictionary`, `vocabulary`, `grammar`, `general_knowledge`, `everyday_activities`, `practical_knowledge`, `role_intelligence_library`, `mathematical_processing`, `memory_engine`, `routine_engine`, `speech_processing`, `device_control_engine` and `local_vin_accounting_engine`. Each declaration identifies provider, schema, minimum app version, supported modes and SHA-256 integrity requirements.

ANTP size is calculated from the actual serialized manifest, audio payload, alignment, header and integrity trailer. The build UI checks the total against the firmware-reported free/max configuration storage; nominal 16 MB flash is not treated as package capacity. The synthetic self-test fixture for this correction measured **96,832 bytes**. This is not a production voice asset size or live device measurement. Zero complete developer voice packs are currently available.

## Remaining implementation requirements

**NeuralSpine firmware:** support policy and sync versions 2; enforce authorized/idempotent operation envelopes and truthful acknowledgements; implement the 2-second SOS hold and 5-second cancel; resolve BOOT-button conflicts without assuming GPIO changes; hand logical operations to an authenticated phone session; return readiness and operation status; keep contact assignments out of diagnostics; maintain memory gates; reject unsupported required schemas without mutation. Current firmware has not been changed or tested for these operations.

**Smartphone app:** add the Safety & Emergency section using the native contact picker; manage primary/secondary/additional assignments, priorities, enabled state and call/SMS/location authorization locally; verify contact existence and usable numbers at operation time; verify OS permissions and phone service; execute supported call/SMS/location actions and return truthful acknowledged states; secure assignments on the authorized phone; support safe configuration testing; do not require ANTP recreation, server provisioning or a cloud connection for local readiness. The app is not implemented in this phase.

**Backend:** no emergency contact or assignment storage, provisioning, or cloud fallback is required. Existing Ale-X owner registration, device verification, revocation and transfer infrastructure remains future work. MSS's new account-security records are unrelated and stay outside ANTP.

## Security boundary and validation scope

Cloud keys, passwords, tokens, private keys and provider credentials are not included in ANTP. Device flash encryption and physical hardware operations have not been verified. Studio self-tests passed **34 checks**; all **5 role packs** validated; the production Vite build succeeded. Voice validation found **0 complete packs**. The production build reported existing mixed dynamic/static-import and large-chunk warnings. This Studio-only update does not change firmware, smartphone app, voice assets or cloud infrastructure.

## MSS official export boundary

Malvin Studio's official build authorization, package download, manifest download and USB-install actions now call the protected `alex-mss-authorized-export` edge function. It verifies authenticated mode clearance, ANTP framing, mode agreement, MSS field exclusion and the package SHA-256 integrity trailer, records an idempotent server-side export request, and returns the same ANTP bytes. This does not change ANTP format or add MSS fields. Since the builder code remains available in the browser, a modified client can still construct an unofficial package outside Malvin; the official gate does not claim to prevent that.

The MSS schema migration and edge functions are currently source-only and undeployed. Therefore this report describes the official export gate implementation, not a live operational authorization service. See [MALVIN_SECURITY_SYSTEM_IMPLEMENTATION_PLAN.md](MALVIN_SECURITY_SYSTEM_IMPLEMENTATION_PLAN.md) for deployment prerequisites and limitations.
