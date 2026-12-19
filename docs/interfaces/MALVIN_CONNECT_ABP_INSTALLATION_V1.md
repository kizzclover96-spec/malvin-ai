# Malvin Connect ABP Installation Contract v1

## Package format and trust

An `.abp` file is canonical UTF-8 JSON, not a ZIP or another archive. It contains bounded configuration strings and versioned asset references only. The validator rejects non-canonical JSON, unknown properties, invalid bindings, oversized input and unsupported runtime ranges. No package field is executable and the installer does not extract files.

The package SHA-256 covers the content before integrity/signature fields. Ed25519 signs canonical JSON including the integrity record and excluding only the signature value. Signing private keys are backend-only; the trusted key registry publishes active and retired public keys. Retired keys remain valid for existing packages until explicitly revoked.

## New installation

1. The supported application creates an Ed25519 installation key pair and a UUID `requestId`. It submits the reference ID, one-time activation API key, application ID, supported runtime version, client identifier and raw public key over HTTPS from an approved application origin.
2. The backend checks the connection, application and policy, credential verifier, expiration, owner binding, installation key shape and granted permissions. A database transaction consumes the initial credential and creates a `downloading` installation and a 10-minute delivery authorization. Repeating the same request ID with the same activation credential is an idempotent retry; different requests cannot replay the used credential.
3. The application retrieves the package using the short-lived delivery authorization. The backend pins the selected package revision to that delivery, verifies the server signature and connection/application binding, and permits bounded retries.
4. The installed trusted runtime independently obtains signing public keys and verifies the canonical JSON, SHA-256, Ed25519 signature, app/connection/reference IDs, package version and runtime range.
5. The runtime stages the configuration atomically. It acknowledges the exact package digest by signing `malvin-abp-install-ack:v1:<requestId>:<packageSha256>` with the installation private key.
6. Malvin validates the staged delivery and installation-key signature before marking the installation installed. Only then does it return a 12-hour session credential. Session verifiers, not raw credentials, are persisted.

## Update and rollback

Studio generates a new signed package when the owner updates the connection's Ale-X configuration. An installed runtime starts an update using its scoped session credential, current installation ID and a fresh idempotency request ID. The backend verifies the session's `package.install` lifecycle scope, keeps the previous package pinned while the update is staged, and accepts only a matching signed acknowledgement. Failed updates restore the prior installed state and runtime version.

Package generation does not grant capabilities. Public capabilities are recomputed by the server from the current application policy and include only operational entries. Permission grants remain the authority for application operations.

## Shared speech assets and limitations

ABPs carry a voice identifier and immutable shared-runtime reference, never voice model bytes. `docs/examples/alex-shared-speech-assets-v1.json` intentionally contains no distributable assets. Sophie/Kokoro distribution is blocked while its licensing review is pending. This phase implements neither speech recognition nor speech synthesis.

## Revocation

Suspension and revocation block new delivery and update authorizations and revoke server-side sessions. A device that is disconnected cannot receive revocation immediately; offline data and local behavior remain available until it reconnects or its local application policy expires. The supported runtime must check online authorization before protected or central services and fail closed.

## Reasoning gateway

`docs/schemas/alex-reasoning-gateway-v1.schema.json` defines the source-phase request, response, signed action and installation-proof contracts. The `alex-malvin-reasoning` Edge Function authenticates the short-lived installation session, resolves app identity, mode and grants server-side, verifies the installed signed ABP and applies the private backend policy. The client cannot provide conversation history, mode, permissions, capability definitions or system instructions.

The gateway currently authorizes cloud inference only for `spindle_0_3`, an application policy that explicitly supports that mode, and a live `intelligence.cloud` grant. Basic and Spindle 0.02 are rejected by this endpoint and remain the responsibility of their existing local reasoning services. Gather's registered profile supports only those local modes and all of its application capabilities remain non-operational; no Gather action adapter or runtime was implemented.

An application may expose `conversation.history` through its developer-managed optional permissions; Studio displays the owner opt-in only when that policy grants it. Gather does not currently expose the permission. When enabled for a supported application, history is scoped to the installation and conversation, limited to 12 turns sent to the model, retained for at most 30 days and capped at 200 stored messages per conversation. Revoking the grant immediately deletes server-stored messages for that connection and blocks future history reads/writes; the app can also delete a conversation through the authenticated delete operation. The migration schedules hourly retention cleanup when `pg_cron` is available. Completed application action results are sent as context only while history consent is active. The server does not retrieve or import local AMI memory.

The model may return only structured response text and bounded capability proposals. The backend checks each proposal against the active server policy and grants, stores it as pending, and signs the app/connection/installation/conversation-bound envelope with an active registered Ed25519 key. The installed runtime must independently verify the signature, expiry, bindings and public trust-key status, obtain explicit confirmation when required, execute only through a trusted application adapter and sign each transition/result with its installation key. The server records results but never executes application actions or treats a proposal as completed.

An action envelope signature covers canonical JSON of every envelope field except `keyId` and `signature`. For confirm/start/cancel, the installation signature covers canonical JSON `{protocol:"malvin-action-transition-v1",actionId,operation,requestId,sentAt,payloadSha256}`; `payloadSha256` is SHA-256 of UTF-8 `"true"` or `"false"` for confirmation and UTF-8 `"null"` for start/cancel. For a result, compute SHA-256 over canonical JSON `{status,result,errorCode}`, then sign canonical JSON `{protocol:"malvin-action-result-v1",actionId,status,resultSha256,requestId,sentAt,errorCode}`. Signatures are Ed25519 over UTF-8 bytes. `requestId` and `sentAt` are fresh per transition; requests outside the short timestamp window are rejected.

Cloud requests reserve and settle Vins through the existing monthly ledger. Provider token/cost metadata is reported when available; ambiguous provider failures are settled conservatively rather than silently refunded. Identical completed request IDs can replay their stored response for 24 hours; altered IDs, in-flight replays and failed requests are rejected. Requests are bounded and rate-limited. If an Edge process disappears while a request is processing, the optional `pg_cron` job marks it failed after five minutes and settles any still-open reservation at its reserved amount with unavailable cost metadata rather than leaving allowance locked indefinitely.

Conversation deletion and server-side revocation cannot erase data held by a disconnected offline installation. Protected central reasoning is rejected after server-side session, account, Ale-X identity, connection, installation or permission revocation; offline application data remains until the device reconnects and applies the revocation.

## Deployment requirements

Before any live activation, operators must securely configure the ABP/action signing key ID, matching Ed25519 PKCS#8 private key and raw public key; insert the public key in `malvin_abp_signing_keys`; configure the delivery HMAC secret and Gemini provider/model; register the real supported application origins and client requirements; configure an active Cloud Vin policy for any cloud-enabled application; ensure `pg_cron` is available for automatic message-retention and stale-request cleanup (or provide an equivalent scheduler); and apply migrations only through the approved deployment process. No deployment or live backend verification was performed as part of this source phase.
