import Foundation

// Interface preparation only: no iOS runtime, TLS provider or trusted store is implemented here.
// These ports adapt the EXISTING Phase1BleStream, Phase1Bootstrap and TLS binding contract.
// They must remain native-only; JavaScript/ANTP fields cannot construct trusted session facts.
// Android equivalents are Phase1Identity, Phase1BootstrapStore, Phase1AndroidTrustedClock,
// Phase1GattTransport and Phase1TlsSession. The firmware verifier/storage ports are portable C++.

enum Phase1TransportProfile {
    static let version: UInt8 = 1
    static let service = UUID(uuidString: "a13d0000-6ea4-4d19-99db-a1e3ca000001")!
    static let receive = UUID(uuidString: "a13d0001-6ea4-4d19-99db-a1e3ca000001")!
    static let transmit = UUID(uuidString: "a13d0002-6ea4-4d19-99db-a1e3ca000001")!
    static let status = UUID(uuidString: "a13d0003-6ea4-4d19-99db-a1e3ca000001")!
    static let maximumFrameBytes = 244
    static let frameHeaderBytes = 16
    static let bufferBytes = 18_432
    static let maximumMessageBytes = 1_024
    static let maximumReceiveFrames = 8_192
    static let maximumReceiveBytes = 1_048_576
    static let idleMilliseconds: UInt64 = 15_000
    static let lifetimeMilliseconds: UInt64 = 120_000
    // TLS 1.3, P-256, ECDSA/SHA-256, AES-128-GCM/SHA-256; mutual exact-leaf pins.
    // No resumption, 0-RTT, TLS downgrade, unverified clock or legacy fallback.
    // Framing is big-endian: version(1), flags=0(1), channel(8), sequence(4), length(2).
    // Inner binding: BE32 length + kind(1) + owner(16) + device(16) + epoch(8) + nonce(32).
    // Reply kind=2 echoes the binding and adds a fresh 32-byte server nonce (105-byte body).
}

struct Phase1NativeScope {
    // Must originate in verified native storage, never request parameters. IDs are opaque 16 bytes,
    // epoch is positive; peer pin is SHA-256 of the exact enrolled DER leaf certificate.
    let owner: Data
    let device: Data
    let epoch: UInt64
    let peerCertificateSHA256: Data
}

struct Phase1UTCInterval {
    let lowerMilliseconds: Int64
    let upperMilliseconds: Int64
}

protocol Phase1OpaqueIdentity: AnyObject {
    // Keychain/Secure Enclave adapter: use the existing enrollment key or fail on loss.
    // TLS provider consumes an opaque native key handle; no raw private-key export/signing bridge.
    func publicCredentialDER() throws -> Data
}

protocol Phase1ProtectedOwnershipStore: AnyObject {
    // BOOTSTA1 is the existing 224-byte canonical record, not a new iOS enrollment format.
    // Verify encoding, protected root pins and current revision before returning it.
    func readCanonicalState() throws -> Data
    // Called ONLY by the verified core after owner proof and a native physical confirmation.
    // Atomic durable CAS; reject stale revision, epoch rollback and silent ownership replacement.
    func compareAndCommit(expectedRevision: UInt64, verifiedCanonicalState: Data) throws
}

protocol Phase1NativeAuthority: AnyObject {
    // Re-read durable owner/epoch/pins on handshake, message release and sensitive operation.
    // Missing, revoked, stale, unavailable or inconsistent state throws; there is no default grant.
    func requireCurrent(_ scope: Phase1NativeScope) throws
    // A boot-scoped monotonic interval derived from independently signed BOOTTIM1/BOOTSED1.
    // Require the authority signature over the DEVICE'S fresh challenge and bounded round trip.
    // Neither Date(), a phone timestamp nor a cached anchor establishes a fresh trusted ESP clock.
    func trustedUTC(_ scope: Phase1NativeScope) throws -> Phase1UTCInterval
}

protocol Phase1GattCarrier: AnyObject {
    // CoreBluetooth adapter: serialized acknowledged RX writes, TX indications and STATUS reads.
    // STATUS is 10 bytes: version, availability code, BE64 fresh channel. It is not authentication.
    // Use OS-reported maximum write size, capped at 244; require room for header + payload.
    var maximumFrameBytes: Int { get }
    func writeAcknowledged(_ frame: Data) throws
    // Disconnect cancels callbacks/queued work and wipes volatile buffers, preserving ownership.
    func disconnect()
}

protocol Phase1TLSBytePump: AnyObject {
    // A future PUBLIC iOS provider must prove the same bounded TLS profile before activation.
    // CoreBluetooth pairing alone does not establish Malvin ownership or application authority.
    // No iOS TLS-over-BLE provider has been selected or validated by this declaration.
    func begin(scope: Phase1NativeScope, identity: any Phase1OpaqueIdentity,
               authority: any Phase1NativeAuthority) throws
    func receiveCiphertext(_ bytes: Data) throws
    func drainCiphertext() throws -> Data
    // Return only after mutual TLS and owner/device/epoch/nonce binding AND current native checks.
    // Channel authorization is separate from operation-specific AIC permissions/confirmation.
    func takeAuthorizedMessage() throws -> Data?
    func close()
}

struct Phase1SignedEnvelope {
    // Same P-256 SPKI (91 bytes) and DER ECDSA/SHA-256 envelope as the existing bootstrap.
    let body: Data
    let publicKeySPKI: Data
    let signatureDER: Data
}

protocol Phase1EnrollmentCoordinator: AnyObject {
    // BOOTPHY1: tag(8), device(16), BE64 epoch, fresh physical nonce(32). Exactly 64 bytes.
    // Verify against the factory-pinned DER device certificate, never a discovered BLE name.
    func begin(verifiedDeviceChallenge: Phase1SignedEnvelope) throws
    // Existing BOOTGRN1/BOOTTIM1/BOOTSED1/BOOTOWN1 envelopes. Staging grants no authority.
    func stage(grant: Phase1SignedEnvelope, anchor: Phase1SignedEnvelope,
               seed: Phase1SignedEnvelope, ownerProof: Phase1SignedEnvelope,
               operation: UInt8) throws
    // BOOTREV1: tag(8), device(16), owner(16), BE64 epoch, physical nonce(32): 80 bytes.
    // Require current administrator/recovery signature, trusted time and a second device event.
    func stageRevocation(ownerProof: Phase1SignedEnvelope) throws
    // BOOTACK1: tag(8), device(16), owner(16), BE64 next epoch, nonce(32), digest(32): 112 bytes.
    // Device-signed digest covers canonical BOOTSTA1 with floor AND local revision zeroed.
    // Local bookkeeping revisions are independent; device identity, roles and epoch are bound.
    // Commit protected local ownership only after this receipt verifies; reject replay.
    func commit(deviceReceipt: Phase1SignedEnvelope) throws
    func cancel()
}

enum Phase1ApplicationPurpose: UInt8 {
    case hardwareRead = 1, audioListen = 2, audioSpeak = 3, installation = 4, aimRead = 5
}
// Inside existing kind=3 TLS messages: ALEXAPP1(8), BE64 consecutive sequence,
// purpose(1), BE16 payload length, payload. No security data is added to ANTP or AIM.
// Application availability/permissions must be revalidated before dispatch AND response release.
// A generic installation permission is insufficient: package-bound native approval is required.

// All ports run on one bounded native crypto queue. Native lifecycle events cancel pending work.
// Reconnection uses a fresh channel/handshake/nonces and revalidates the persistent owner epoch.
// Revocation commits an increased epoch before closing sessions; old credentials cannot reconnect.
// No iOS adapter may reset ownership when an OS key is lost or synthesize physical confirmation.
// Full power loss without fresh authenticated time remains blocked under the existing trust model.
// OS background/permission restrictions must be returned as unavailable, never bypassed.
