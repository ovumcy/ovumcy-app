# Threat Model: Sync, Recovery, Partner Share and Ovumcy Cloud

_Part of the [Ovumcy security policy](../../../SECURITY.md). Protocol: [CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md). Data flows: [DATA_FLOW_MAP.md](DATA_FLOW_MAP.md)._

This model covers the app (Android, iOS), the sync server (`ovumcy-sync-community`, self-hosted or hosted) and the Ovumcy Cloud account service, at the baseline revisions named in the protocol specification. It is organised as STRIDE per component and LINDDUN per data flow, and ties each threat to an invariant (`INV-n`, defined in the specification, section 2.1) and to the hardening stage that addresses it. It is the project's own analysis, not an independent audit or a certification.

The sync server's own adversary-oriented model, [`docs/security/threat-model.md` in ovumcy-sync-community](https://github.com/ovumcy/ovumcy-sync-community/blob/main/docs/security/threat-model.md), remains the reference for that server's internal controls; this document covers the system across the three components.

Status values: **Mitigated** (a control exists at baseline), **Partial** (a control exists with a stated gap), **Open** (no control at baseline; the stage named addresses it), **Accepted** (a residual risk the design keeps, with the reason).

## Scope and assumptions

- In scope: the protocol, authentication, device authorization, recovery, partner sharing, billing linkage, metadata, server storage and backups, release artifacts.
- Out of scope: `ovumcy-web` (separate product and model); an attacker who controls the unlocked phone or the OS (the app's own policy places this outside its boundary); availability against the operator (an operator can always refuse service or delete data).
- Assumptions: the platform CSPRNG and OS secure storage behave as documented; the cryptographic libraries are correct; the user keeps the recovery phrase offline.

## Assets

| Id | Asset | Where it lives |
| --- | --- | --- |
| AS-1 | Health records (cycle, symptoms, notes, pregnancy and screening data) | device; ciphertext on the sync server; partner projection ciphertext on Ovumcy Cloud |
| AS-2 | Master key / epoch key | device secure storage; wrapped in the recovery package; in v2 also sealed to each listed device on the sync server |
| AS-3 | Recovery phrase | user's offline copy only |
| AS-4 | Account credentials: password, recovery code, TOTP secret, session tokens | user; server (hashes, encrypted TOTP secret) |
| AS-5 | Device set (which devices may hold keys) | server registry at baseline; signed registry in v2 |
| AS-6 | Sync history integrity (which snapshot is current) | server blob and generation; device floor |
| AS-7 | Identity and relationship metadata: account ids, device ids and labels, partner graph, sync timing, blob size | servers |
| AS-8 | Payment linkage: store purchase, subscription state | Ovumcy Cloud; the app store |
| AS-9 | Release artifacts and their provenance | build pipelines, registries, app stores |

## Actors

| Id | Actor | Capabilities assumed |
| --- | --- | --- |
| T-OP | Malicious or compromised server operator | Full control of a server: database, environment keys, code it runs, TLS termination, what it returns to each client and when. For Ovumcy Cloud, both the account service and the sync server. |
| T-PH | Holder of an old recovery phrase | Knows a phrase that was valid before a phrase change; may also hold earlier data. |
| T-RD | Revoked device | Kept every key and token it held when it was removed; may still know the account password. |
| T-NET | Network attacker | Reads and modifies traffic between client and server; may obtain a publicly trusted certificate for a hostname under some conditions. |
| T-CO | Co-hosted service | Runs beside a server on the same host; can reach services not exposed to the internet. |
| T-SC | Compromised client or supply chain | Tampered dependency, build step, signing key or distributed binary of the app or a server. |
| T-AC | Outside account attacker | Holds a stolen password, recovery code, session token or invite link; no server access. |
| T-PA | Partner | Legitimately accepted a share; may try to read more than granted or after revocation. |

## Components

| Id | Component |
| --- | --- |
| C-APP | App on the device: local store, key storage, sync client, partner client |
| C-SYNC | Sync server API |
| C-SDB | Sync server database and its backups |
| C-ACC | Ovumcy Cloud account service API (auth, billing, partner, entitlements) |
| C-ADB | Account service database and its backups |
| C-BR | Bridge from the account service to the sync server |
| C-STORE | App store billing integration |
| C-INV | Invite host serving the partner link landing page |
| C-REL | Build, signing and release pipeline of all three components |

## STRIDE per component

### C-APP

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| S: a server-supplied device set or key is accepted as genuine | T-OP | Open | none: device membership is a server row | INV-2 / D |
| T: an older genuine snapshot is restored as current | T-OP | Partial | per-device floor and generation in the AAD; nothing on a device with no floor | INV-4 / C |
| T: two devices are shown different histories | T-OP | Open | none | INV-5 / F |
| T: protocol or feature downgrade by the server | T-OP, T-NET | Partial | unknown algorithms and newer schemas refused; capability flags are server-asserted | INV-10 / all |
| R: the user cannot tell which device made a change | T-OP | Open | none | INV-4 / C |
| I: keys extracted from a device at rest | T-RD | Accepted | OS secure storage, this-device-only; device compromise is outside the boundary | n/a |
| I: unused secret material stored beside the master key | n/a | Open | none | INV-7 / H |
| T: upload ordering depends on client-chosen time | T-OP | Partial | generation sealed in the AAD | INV-4 / C (counter) |
| E: UI-only gate on sensitive actions bypassed on a compromised device | T-SC | Accepted | OS authentication prompt; device compromise is outside the boundary | n/a |
| S: a device that joins with the phrase is shown an old list that still names a removed device | T-OP, T-RD | Open | none: device membership is a server row. In v2 the list is shown and the person chooses; a removed device kept by mistake is a residual risk | INV-2, INV-3 / P |
| I: a backup copied today is opened with a future quantum computer | T-OP | Mitigated | the key is wrapped symmetrically under the phrase; v2 keeps this with a combined post-quantum and classical KEM | INV-1 / R |
| D: a key change leaves a device or the phrase without a usable key | n/a | Open | no key change exists; in v2 one transaction, the device opens what it seals before sending, and the new key is kept as pending | INV-3 / R |
| D: a key change replaces another device's newer backup | n/a | Open | no key change exists; in v2 the server's current blob is re-encrypted, with the expected generation | INV-4 / R |
| D: starting over erases the last copy of a diary | n/a | Open | not offered yet; in v2 one write, never erase and then upload; over a v1 backup, not offered on a device with no records, and elsewhere only after a warning that the old backup may hold more than this device | P |

### C-SYNC

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| S: session minted without the user | T-OP | Accepted at baseline; bounded in v2 | none against the operator; in v2 a session grants no device authority | INV-8 / A, D |
| S: stolen password or session used | T-AC | Partial | bcrypt, TOTP, rate limits, session revocation | INV-8 / A |
| T: blob replaced or rolled back | T-OP, T-AC | Partial | AEAD integrity, strictly-greater generation, optional compare-and-swap | INV-4 / C |
| T: recovery package replaced | T-OP, T-AC | Partial | step-up on the self-hosted route, compare-and-swap on the hosted route; no device signature | INV-8 / R, A |
| R: server-side changes leave no verifiable trace | T-OP | Open | none | INV-4, INV-5 / C, F |
| I: password seen at sign-in | T-OP, T-NET | Open | TLS only. In v2 the password stays on the phone (OPAQUE, specification 2.6.1) | INV-8 / A |
| I: the sign-in shows which names have an account | T-AC | Partial | one answer and equal work for a wrong password and an unknown name. In v2 one stored record answers for every unknown name; registration still shows a taken name | INV-8 / A |
| T: a proof of the password is moved to another action, or a new record is swapped on the way | T-NET | Partial | TLS only towards the account service. Towards a self-hosted server, and in v2 everywhere, `confirm` covers the purpose and the exact body, a ticket works once, and `registration_mac` covers the server's half of a password change | INV-8 / A |
| T: a server or a party inside TLS sends a crafted point, message or profile | T-OP, T-NET | Open | no such messages yet; in v2 the list of checks in specification 2.6.1, each with a test that removes it | INV-8, INV-10 / A |
| I: a password is guessed through a route that the sign-in limits do not count | T-AC | Open | no such route yet; in v2 every evaluation under the key of a name counts, the one for a registration included (specification 2.6.1, "Guessing") | INV-8 / A |
| S: a stolen session is used with the proof of another account | T-AC | Open | no such proof yet; in v2 the account of the ticket has to be the account of the session | INV-8 / A |
| D: the server loses the keys of the sign-in | n/a | Open | no such keys yet; in v2 the server does not start and names the missing variable, and after new keys each person resets with the recovery code | A |
| I: metadata (device labels, sizes, timing) | T-OP | Partial | no IP or User-Agent stored; no access log | INV-6 / M |
| D: data withheld or deleted | T-OP | Accepted | local-first app keeps working; local export | non-goal |
| E: a server account takeover authorizes a device | T-OP, T-AC | Open | none | INV-2, INV-8 / D, A |
| D: a stolen session fills the append-only registry with rubbish | T-AC | Open | no registry yet; in v2 signatures and sizes are checked on arrival, and starting over is the way out | D |
| D: a stolen session replaces the account's state | T-AC | Partial | a changed package needs the password; the blob can be overwritten. In v2 the server admits no registry entry, package or blob without a listed device's signature, and a phrase change or start-over needs fresh credentials | INV-8 / R |
| D: an erase or an old database restored loses the registry | T-OP | Open | no registry yet; in v2 each device keeps the full chain and sends it again | INV-2 / P |

### C-SDB

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| I: database or backup disclosed | T-OP, T-CO | Partial | health data is client ciphertext; credentials hashed; TOTP secret encrypted under an operator key. In v2 the record of a password can be guessed against only with the server keys, which are encrypted under the same kind of key | INV-1, INV-8 / A (also TOTP custody) |
| T: rows edited directly | T-OP | Partial | client AEAD detects ciphertext edits; device rows and generations are not signed | INV-2, INV-4 / D, C |

### C-ACC

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| S: stolen password, recovery code or session | T-AC | Partial | bcrypt, TOTP, rotating refresh tokens, rate limits | INV-8 / A |
| I: password seen at sign-in; the other sign-in rows of C-SYNC | T-OP, T-NET | Open | as for C-SYNC | INV-8 / A |
| I: second-factor secrets readable | T-OP | Open | encrypted under an operator-held key (protects database-only exposure) | A |
| I: payment, identity, partner graph and sync timing joinable | T-OP | Open | email removed; store purchase bound by a random reference, not the account id | INV-9 / U, M |
| T: entitlement forged | T-AC | Mitigated | composite post-quantum signature; release builds trust only build-time keys | n/a |
| R: operator actions | T-OP | Partial | operator audit log held by the operator | B (verifiability) |
| E: guest partner account gains owner rights | T-PA | Mitigated | guest accounts are bearer-only and scoped to the grant | n/a |

### C-ADB

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| I: database or backup disclosed | T-OP, T-CO | Partial | backups are encrypted; the field key is not stored with them | A, M |

### C-BR

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| S: a party other than the account service mints sync sessions or re-keys accounts | T-CO | Partial | service-authenticated calls; no per-account authorization | A (bridge authorization) |
| E: a permission for a phrase change or start-over is used for something else | T-AC, T-CO | Open | no such permission yet; in v2 one use, short-lived, bound to the account, the operation and the new `recovery_key_id`; it gives no authority over devices | INV-8 / R |
| I: one account id shared across both services | T-OP | Open | billing identity does not cross the bridge; the account id does | INV-9 / U |

### C-STORE

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| S: purchase replayed to another account | T-AC | Mitigated | purchase bound to a random per-account store reference; first binding wins | n/a |
| I: store learns the storage account | store | Mitigated | the store sees only the random reference | n/a |
| I: account service links purchase to storage | T-OP | Open | same as C-ACC | INV-9 / U |

### C-INV

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| I: invite secret exposed | T-NET, T-OP | Partial | secret travels in the URL fragment, never sent to a server; token in the query is single-use | M (partner decorrelation) |
| S: a link observer accepts first | T-AC | Accepted | single-use token; owner sees the grant and can revoke | n/a |

### C-REL

| Threat | Actor | Status | Control at baseline | Invariant / stage |
| --- | --- | --- | --- | --- |
| T: tampered server image | T-SC | Partial | signed images with provenance and SBOM for the sync server; hosted service unverifiable by users | B |
| T: tampered app build | T-SC | Partial | store signing, dependency verification; build not reproducible | B |
| T: a malicious server build captures passwords | T-SC, T-OP | Partial | the account service: none beyond release signing. A self-hosted server, and in v2 both, has no password to capture; a web build that it serves itself still could | INV-8 / A, B |
| T: an error in the project's own sign-in code | T-OP, T-NET, T-AC | Open | in use towards a self-hosted server in builds from source, in no release; fixed vectors, 300 cases judged by a third implementation, removed checks, a second look by a session that wrote none of it. No independent review | INV-8 / A |

## LINDDUN per data flow

Categories: **L**inking, **I**dentifying, **N**on-repudiation, **D**etecting, **D**ata disclosure, **U**nawareness, **N**on-compliance. Only the categories with a finding are listed.

| Flow | Category | Finding | Status | Stage |
| --- | --- | --- | --- | --- |
| DF-1 Blob upload and download | Linking, Detecting | Blob size tracks data volume closely; generation and update time reveal when the user logs data | Partial | M, C |
| DF-1 | Data disclosure | Content is ciphertext under a key the server never holds | Mitigated | n/a |
| DF-2 Recovery package | Identifying | The package tag is a deterministic function of the phrase (safe at 128-bit entropy) | Accepted | R keeps the property explicit |
| DF-3 Device registry | Identifying, Linking | User-entered device labels and per-device first and last seen times are server-visible | Open | M (DEC-1) |
| DF-3 | Linking, Detecting | In v2 the operator sees how many devices an account has, their public keys, and when one is added or removed | Accepted | D |
| DF-4 Sign-in and step-up | Data disclosure | The password reaches the account service inside TLS; a self-hosted server gets a proof | Partial | A |
| DF-4 | Linking | Session activity times per session | Partial | M |
| DF-5 Sync-session mint over the bridge | Linking | Account service records when sync is used | Open | U, M |
| DF-6 Store purchase and verification | Linking, Identifying | Purchase, subscription and account id joinable by the operator | Open | U |
| DF-7 Entitlement token | Linking | `sub` equals the sync account id | Open | U |
| DF-8 Partner invite and accept | Linking | Operator sees who shares with whom, access level and when the partner last read | Open | M |
| DF-8 | Unawareness | The owner cannot cryptographically confirm which person accepted | Accepted | documented in the trust model |
| DF-9 Partner projection | Detecting | Projection size step and update times visible | Partial | M |
| All flows | Identifying | Network address and timing visible to each server and its TLS terminator | Accepted | user's choice of network |
| All flows | Non-compliance | Public claims must match these statuses; drift is tracked in the program | Partial | every stage updates docs |

## Invariants by stage

Every hardening stage starts from this table: the stage's threat model is the rows that name it, its tests are positive, negative and adversarial cases for the invariant, and its residual risks are written back here.

| Invariant | Threats it closes | Adversarial test it needs |
| --- | --- | --- |
| INV-2 | device set or key accepted from the server; account takeover authorizes a device | malicious-server harness serves a forged registry entry and an unsigned device |
| INV-3 | old phrase or revoked device reads later data; so does a device that it let in, or a phrase that it set | revoke, rotate, then attempt to open the next epoch with the old phrase and the revoked device's keys; let in a second device and set a phrase from a device before it is removed, and show that the removal asks about both; stop the rotation at every step and show that the current phrase and each listed device still open the backup |
| INV-4 | rollback; server-chosen clock wedge; unattributed change; lost update | serve an older signed head; skip a link; reorder headers; upload from a second device during a key change |
| INV-5 | split view | serve two devices diverging chains, then relay one checkpoint |
| INV-6 | size and timing leakage | measure ciphertext length distribution before and after; check no client clock value on the wire |
| INV-7 | unkeyed or reused hash inputs; unused secrets | inventory test over labels; secrets-record shape test |
| INV-8 | password capture; takeover authority | capture the server's view of a sign-in and of every action with a password, and find no field for one; swap the body, the purpose, the new record and the server's half of a password change behind a proxy; remove each check of specification 2.6.1 alone; compare an unknown name with a wrong password in answer and time; perform a takeover and attempt each data-affecting change |
| INV-9 | payment–storage linkage | join the two services' data sets on every shared field and show no per-user key joins them |
| INV-10 | downgrade | strip capability flags and reject fields; serve legacy formats to a v2 client; report no registry for an account that has one |

## Residual risks kept by design

- The operator can always withhold, delay or delete data. The app stays fully usable offline and keeps local export.
- Network address and coarse timing are visible to whoever terminates TLS.
- Data that a device or phrase holder already had before revocation stays exposed to them.
- A single-device user gets no fork detection. Recovery from the phrase alone cannot know the newest state: the server can show an older genuine list that still names a removed device. The person sees the list and chooses; a removed device kept by mistake receives the new keys (see the specification, section 2.9).
- Whoever can open a listed device's lock can remove the other devices. The phrase survives a removal that does not change it, so its holder can come back and remove that device.
- A removed device can have let in another device or set a phrase of its own. The removal asks about both, and the answers are the person's. When such a phrase is changed only later, its holder can read what is uploaded until then, can come back, and can fill the list so that only a start-over is left (specification, 2.5).
- A phrase that was shown or typed on a phone in somebody else's control is known to them. The app cannot see this.
- Removing a device does not change partner-share keys. A share known to the lost device has to be ended and started again.
- Device keys are software keys, encrypted at rest by the platform and not bound to a hardware chip. Device signatures are classical.
- A backup made in v1 cannot be opened by a v2 client. The project accepts this because the app has no release (specification, DEC-8).
- The TOTP factor protects against outsiders, not against the operator.
- The operator holds both the database and its key and can guess passwords offline. The key stretching makes each guess cost one run of scrypt; a long password is what protects.
- Registration and reset trust the server that TLS leads to. A party inside the TLS connection can also take the session token that follows a sign-in.
- The protocol code of the sign-in is the project's own and has no independent review (specification, DEC-20).
- The password rules are checked in the app only, so a changed app can set a weak password for its own account.
- A self-hosted server without `FIELD_ENCRYPTION_KEY` keeps the keys of the sign-in unencrypted. Its database alone is then enough to guess offline.
- A compromised, unlocked device is outside the boundary.
