# Data Flow Map

_Part of the [Ovumcy security policy](../../../SECURITY.md). Field-level detail: [DATA_INVENTORY.csv](DATA_INVENTORY.csv). Threats per flow: [THREAT_MODEL.md](THREAT_MODEL.md)._

Every flow below leaves the device or is stored by a server. The state is that of the baseline revisions in the [protocol specification](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md). Local tracking, predictions and local export send nothing and are not listed.

```mermaid
flowchart LR
  APP["App (device)"]
  PARTNER["Partner device"]
  SYNC["Sync server (self-hosted or hosted)"]
  ACC["Account service (Ovumcy Cloud)"]
  STORE["App store"]
  BK["Operator backup storage"]
  APP -- "DF-1 blob, DF-2 package, DF-3 devices, DF-4 sign-in" --> SYNC
  APP -- "DF-2 package (hosted), DF-4 sign-in, DF-6 purchase, DF-8 invite, DF-9 projection" --> ACC
  ACC -- "DF-7 entitlement token" --> APP
  ACC -- "DF-5 bridge" --> SYNC
  APP -- "DF-6 store reference" --> STORE
  STORE -- "DF-6 purchase state" --> ACC
  APP -- "DF-8 invite link: token in query, secret in fragment" --> PARTNER
  ACC -- "DF-9 projection" --> PARTNER
  SYNC -- "DF-10" --> BK
  ACC -- "DF-10" --> BK
```

| Flow | From → to | What travels | Confidentiality | Who can read it |
| --- | --- | --- | --- | --- |
| DF-1 Blob upload and download | app ↔ sync server | whole-database snapshot; generation; size; checksum | snapshot is ciphertext under the master key; the rest is plaintext | snapshot: devices holding the master key; metadata: operator |
| DF-2 Recovery package | app ↔ sync server (hosted: via the account service) | master key wrapped under the phrase; phrase fingerprint; package metadata | wrapped key is ciphertext; fingerprint and metadata plaintext | key: phrase holder; metadata: operator |
| DF-3 Device registry | app ↔ sync server | device id, user-entered label, first and last seen | plaintext | operator; the account's other sessions |
| DF-4 Sign-in, step-up, password reset, TOTP | app ↔ sync server or account service | login, recovery code, TOTP code, and a proof or a record of the password, at a sign-in to a self-hosted sync server also the id of this device if that address already has it; session and refresh tokens back | TLS only; stored as an OPAQUE record, bcrypt or SHA-256 hashes; TOTP secret encrypted under an operator key | operator sees the codes when they are used, and never the password |
| DF-5 Sync-session mint | account service → sync server | account id, authorization time, expected phrase fingerprint, entitlement state; session token back | bearer-authenticated internal call | operator of both services |
| DF-6 Store purchase | app → store → account service | random store reference; purchase token; subscription state | TLS; token kept hashed, with an encrypted copy while needed | store; operator |
| DF-7 Entitlement token | account service → app | account id, premium features, expiry, composite signature | signed, not encrypted | the device; the issuer |
| DF-8 Partner invite and accept | owner app → account service; link → partner | invite token (URL query); invite secret (URL fragment); grant ids back | the secret never reaches a server | token: operator and link holder; secret: link holder |
| DF-9 Partner projection | owner app → account service → partner app | projection of shared records; size step; keyed digest | ciphertext under the grant key | content: owner and partner; metadata: operator |
| DF-10 Server backups | each server → operator storage | the server database | Ovumcy Cloud: encrypted; self-hosted: the operator's choice; contains only what the database holds | operator |
| DF-11 Transport metadata | every request | source address, timing, sizes | visible to the TLS terminator | operator and its network |

What never leaves the device: the recovery phrase, the master key in clear, the local-data key, the device's private keys, partner keys `K_invite` and `K_grant`, and any health record in clear. The app sends no analytics, advertising identifier, custom User-Agent, app-version header or device-id header; the platform's HTTP stack adds its own default User-Agent.

Changes planned by stage (see [REMEDIATION_ROADMAP.md](REMEDIATION_ROADMAP.md)): DF-1 gains padding, a counter instead of wall-clock time, a device signature and a header chain (C, M); DF-2 becomes the recovery package v2 sealed to a phrase-derived public key, sent directly to the sync server also for hosted accounts, together with the backup key sealed to each listed device (R); DF-3 becomes the signed registry with encrypted labels and device public keys (D, M); DF-5 first gains the newest registry entry's hash, the new recovery-key tag and a one-use permission for a phrase change or a start-over (D, R); DF-5, DF-6 and DF-7 are then replaced by unlinkable tokens redeemed at the sync server (U); DF-8 and DF-9 get partner-share decorrelation and padding (M).

## Where the app uses the account password

Every request that proves or sets the account password (DF-4). To a self-hosted sync server and to the account service the app sends a proof or a record and never the password; the last column says which. A proof begins with `POST /auth/opaque/start` and goes out in the header `Ovumcy-Proof`; a record begins with `POST /auth/opaque/register` and goes out in the body ([specification](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md), section 2.6.1). `src/sync/password-uses.test.ts` calls every method of both API clients and holds the two tables to what they send. No other code of the app sends a password.

### Self-hosted sync server

| Method of `sync-api-client` | Request | Where the password is typed | In its place |
| --- | --- | --- | --- |
| `register` | `POST /auth/register` | Backup & sync, new account | record |
| `login` | `POST /auth/login` | Backup & sync, sign-in, also with the recovery phrase | proof `sign-in` |
| `changePassword` | `POST /auth/change-password` | Account security; the present and the new one | proof `change-password` with a record |
| `resetPassword` | `POST /auth/reset-password` | Account security, after the recovery code | record, with the reset token |
| `cancelPendingPasswordReset` | `DELETE /account/pending-reset` | Account security, the warning of a waiting reset (on Ovumcy Cloud, also of a waiting account deletion) | proof `cancel-reset` |
| `regenerateRecoveryCode` | `POST /auth/recovery-code/regenerate` | Account security | proof `recovery-code` |
| `startTOTPEnrollment` | `POST /auth/totp/enroll` | Account security, two-factor on | proof `totp-enroll` |
| `disableTOTP` | `POST /auth/totp/disable` | Account security, two-factor off | proof `totp-disable` |
| `deleteAccount` | `DELETE /account` | Backup & sync, deletion of the account | proof `delete-account` |
| `removeDevice` | `DELETE /sync/devices/{device_id}` | the card under the device list, after the server has asked; the first try carries none | proof `remove-device` for that device |
| `putRecoveryKey` | `PUT /sync/recovery-key` | not typed again at a registration; at an upload in the card, after the server has asked | proof `recovery-key` |
| `rekey` | `PUT /sync/rekey` | the same card, at an upload under a new key | proof `rekey` |
| `writeState` | `POST /sync/state` | protocol 2: a new recovery phrase or a start-over; every other write carries none | proof `state-write` |

### Ovumcy Cloud account service

| Method of `managed-cloud-api-client` | Request | Where the password is typed | In its place |
| --- | --- | --- | --- |
| `register` | `POST /auth/register` | Backup & sync, new account | record; the service names the new Account ID with it |
| `login` | `POST /auth/login` | Backup & sync, sign-in, also with the recovery phrase | proof `sign-in` |
| `upgradeGuestAccount` | `POST /account/upgrade` | Backup & sync, a partner's guest account gets a password | record, with the guest's session |
| `changePassword` | `POST /auth/change-password` | Account security; the present and the new one | proof `change-password` with a record |
| `resetPassword` | `POST /auth/reset-password` | Account security, after the recovery code | record, with the reset token |
| `cancelPendingPasswordReset` | `DELETE /account/pending-reset` | Account security, the warning of a waiting reset (on Ovumcy Cloud, also of a waiting account deletion) | proof `cancel-reset` |
| `regenerateRecoveryCode` | `POST /auth/recovery-code/regenerate` | Account security | proof `recovery-code` |
| `startTOTPEnrollment` | `POST /auth/totp/enroll` | Account security, two-factor on | proof `totp-enroll` |
| `disableTOTP` | `POST /auth/totp/disable` | Account security, two-factor off | proof `totp-disable` |
| `deleteAccount` | `DELETE /account` | Backup & sync, deletion of the account; a guest has no password and sends none | proof `delete-account` |
| `replaceRecoveryKey` | `PUT /account/recovery-key` | Backup & sync, change of the recovery phrase | proof `recovery-key` |
| `issueStatePermission` | `POST /account/state-permission` | protocol 2: a new recovery phrase or a start-over | proof `state-permission` |

### What a refusal says to the person

For both servers, unless the line names one. A refused proof leaves the diary, the keys and the session on the phone as they were.

| What happened | What the app does | What the person reads |
| --- | --- | --- |
| The server's answer does not open with this password, at a sign-in | sends nothing more | name or password is wrong, and an account made with an earlier version needs one reset with the recovery code. The app cannot tell the two apart and says so |
| The same for an action while signed in | sends nothing more | the current password is wrong |
| The screen is closed during the first step | sends nothing more of what was begun on the account security screen, of a deletion of the account and of a removal of a device. A sign-in and a backup go on | the last two say so above whatever screen is open; the others end in silence |
| The screen is closed after the action went out | waits for the answer | the same two say how they ended |
| `password_reset_required` | nothing | this account needs one password reset with the recovery code; the diary stays on the phone |
| `proof_expired` | begins again by itself, once; the second time it stops. A registration, a reset, a password change, the deletion of the account and the cancelling of a reset are never begun again | it did not work, try again |
| `proof_used`, or no answer to the action | never repeats it by itself; reads the state where there is one to read | the action may have been done, and how to find out |
| The server did not prove itself | never repeats it | the server could not show that it is the right one; nothing was changed |
| `server_name_not_allowed` | nothing | self-hosted: the server does not accept this address, and which name its operator has to list; cloud: the service has a fault, try later |
| The session runs out between the two steps (cloud) | renews it and begins again with a new proof; an action that is never begun again after `proof_expired` is not begun again here either | the action may have been done, and how to find out |
| No such route, a page, or an answer of another form | nothing; there is no other way to sign in | the server has to be updated, or something else answered; never that the password is wrong |
| A page with an error of a proxy (502 and the like) | nothing | it did not work, try later |
| `opaque_not_configured` (cloud) | nothing | the service has a fault, try later |
| `rate_limited` | nothing | it is a wait, and how long. After a reset the app does not suggest another one, but the sign-in from a device that is attached, where there is one |
| Too little memory, or no key stretching on the phone | nothing | this phone could not do it now; never that the password is wrong |
| An unknown key-stretching profile | nothing | the app has to be updated |
| A missing or wrong code of the second factor | nothing; the next try makes a new proof | as today |
| `registration_failed` | cloud: begins again by itself, once, because the new Account ID was taken meanwhile | self-hosted: as today |

`scripts/release-account-smoke.mjs` checks the hosted service before a release and is no part of the app. It makes throwaway accounts of its own and proves their passwords with the code of the app.
