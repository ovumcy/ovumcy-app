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
| DF-4 Sign-in, step-up, password reset, TOTP | app ↔ sync server or account service | login, password, recovery code, TOTP code; session and refresh tokens back | TLS only; stored as bcrypt or SHA-256 hashes; TOTP secret encrypted under an operator key | operator sees the password and codes when they are used |
| DF-5 Sync-session mint | account service → sync server | account id, authorization time, expected phrase fingerprint, entitlement state; session token back | bearer-authenticated internal call | operator of both services |
| DF-6 Store purchase | app → store → account service | random store reference; purchase token; subscription state | TLS; token kept hashed, with an encrypted copy while needed | store; operator |
| DF-7 Entitlement token | account service → app | account id, premium features, expiry, composite signature | signed, not encrypted | the device; the issuer |
| DF-8 Partner invite and accept | owner app → account service; link → partner | invite token (URL query); invite secret (URL fragment); grant ids back | the secret never reaches a server | token: operator and link holder; secret: link holder |
| DF-9 Partner projection | owner app → account service → partner app | projection of shared records; size step; keyed digest | ciphertext under the grant key | content: owner and partner; metadata: operator |
| DF-10 Server backups | each server → operator storage | the server database | Ovumcy Cloud: encrypted; self-hosted: the operator's choice; contains only what the database holds | operator |
| DF-11 Transport metadata | every request | source address, timing, sizes | visible to the TLS terminator | operator and its network |

What never leaves the device: the recovery phrase, the master key in clear, the local-data key, the device's private keys, partner keys `K_invite` and `K_grant`, and any health record in clear. The app sends no analytics, advertising identifier, custom User-Agent, app-version header or device-id header; the platform's HTTP stack adds its own default User-Agent.

Changes planned by stage (see [REMEDIATION_ROADMAP.md](REMEDIATION_ROADMAP.md)): DF-1 gains padding, a counter instead of wall-clock time, a device signature and a header chain (C, M); DF-2 becomes the recovery package v2 sealed to a phrase-derived public key, sent directly to the sync server also for hosted accounts, together with the backup key sealed to each listed device (R); DF-3 becomes the signed registry with encrypted labels and device public keys (D, M); DF-4 moves to OPAQUE (A); DF-5 first gains the newest registry entry's hash, the new recovery-key tag and a one-use permission for a phrase change or a start-over (D, R); DF-5, DF-6 and DF-7 are then replaced by unlinkable tokens redeemed at the sync server (U); DF-8 and DF-9 get partner-share decorrelation and padding (M).
