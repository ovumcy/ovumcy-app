# Formal verification report

What the models in this folder check, and what they do not. A result here means "checked within these bounds". It is not a proof that the protocol or the app is secure, and it is no audit.

## State write

Model: `StateWrite.tla`. Source: section 2.5 of the [specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md), "State write" and the rules it refers to. The `old-*` runs start from the text at commit `e76a0bea` or from an earlier rule. The `now-*` runs follow the text in the same change as this report, which corrects the faults found.

### What is modelled

One account, two honest phones, one server. Both phones begin as members of one list, with one backup.

- The server stores the list and one backup. It commits a request whole or not at all.
- A phone has two stores that are written one after the other: the local database (list, signed pending entry, newest verified backup) and the secure store (trusted entry, epoch key, pending record). What it has read is in memory and is lost when the app stops.
- The app can stop between any two steps. A request can arrive late or never, its answer can be lost, and in some runs an answer to a read can arrive after newer ones.
- The person can remove the other phone, change the phrase, start over, and join again with the phrase.
- The server can go back to an older copy, also to an empty one. A phone can lose its local database.

### Properties

| No. | Name in the model | Meaning |
| --- | --- | --- |
| 1 | `NoKeyLoss` | When the server has committed an entry of a phone that is still listed, the phone is still that device and gets the epoch key without the phrase |
| 2 | `OwnEntryNotForeign` | A phone accepts a list that contains its pending or its trusted entry |
| 3 | `NoDeadEnd`, `SettleEnds` | From every reached state the app has a next step, and the steps come to an end |
| 4 | `OneHistory` | They end with both phones on one list, with its key and the same backup |
| 5 | `NoStartOverUnseen`, `NoChangeUnseen`, `NoUploadUnseen` | A write replaces only the backup that the phone knew or the person was shown |
| 6 | `OnlyMembersHoldKeys` | A phone holds an epoch key only when an entry with that key lists it |
| – | `BackupFitsList` | The stored backup is sealed under the key of the newest entry |

For 3 and 4 the model stops all faults at an arbitrary moment, restarts both apps and lets the person open the phones in turn. The person agrees to every offer. The steps that need the person are: put the own diary in the place of a refused backup, send a waiting start-over again after a new answer, join again with the phrase, and start over when a removed phone sees only a shortened list and the other phone does not send the rest.

Property 1 is checked only without a restore and without a lost database. With them the text itself accepts the phrase as the way back.

### Assumptions

- Cryptography is ideal: no forged signature, no equal hashes for different entries or backups, no key read from a sealed object. This model has no attacker; every fault is an honest one.
- The person always has the phrase that is in force, and can hold both phones at the same time to scan a code.
- The newest verified backup is stored in the local database and is lost with it. The specification does not name the store.
- Sending missing entries again needs no pending place, because it brings no new entry.
- A read returns the list and the backup of one moment. The check of the backup is a step of its own.

### Faults in earlier text

The checker finds each of these. Every run stops at the first violation.

| Run | Property that fails | What happens | States |
| --- | --- | --- | --- |
| `old-prev-head` | `NoDeadEnd` | After a restore two phones refuse each other's backups without end | 18,823 |
| `old-slot-none` | `NoKeyLoss` | A new change replaces the waiting one. The first is committed, and the phone takes its own list for a foreign one | 988 |
| `old-slot-any-read` | `NoKeyLoss` | The same, because a read that began before the record was stored freed the place | 507,354 |
| `old-unseen-start-over` | `NoStartOverUnseen` | After a restore two backups share a number. A start-over agreed to for one replaces the other | 264,089 |
| `old-unseen-change` | `NoChangeUnseen` | The same with a removal or a phrase change | 261,454 |
| `old-unseen-upload` | `NoUploadUnseen` | The same with an ordinary upload | 45,607 |
| `old-trust-kept` | `OwnEntryNotForeign` | A join is pending beside the old trusted entry. When the answer is lost, the phone takes its own join for a foreign list | 5,196 |
| `old-late-foreign-list` | `NoKeyLoss` | A late answer brings the old list after a start-over. The app calls it foreign, and the person can leave the own new list | 15,516 |
| `old-stored-list-ends-record` | `NoDeadEnd` | A removed phone starts over on a shortened list. Its own stored list ends the record each time, so nothing is sent | 765,455 |
| `old-highest-generation` | `NoDeadEnd` | After a restore a waiting start-over is refused every time, because it carries a generation the server no longer has | 28,597 |

The first three are rules that had been corrected before the model was written. They show that the model can fail. The other seven were found while the model was written or run. In the last four the text at `e76a0bea` left the point open, and the run shows the reading that goes wrong.

### Results for the present text

Bounds of every run: two phones, lists of up to 3 entries built while faults happen, one request on its way. "Keys" and "backups" count what exists while faults happen, the first one included; the steps afterwards may add more. All runs in the table ended with every state visited and no violation.

| Run | Faults | Keys | Backups | States |
| --- | --- | --- | --- | --- |
| `now-no-fault` | stops, lost and late requests, late answers | 2 | 3 | 54,908 |
| `now-lost-database` | stops, lost and late requests, one lost database | 3 | 3 | 510,590 |
| `now-restore` | stops, lost and late requests, one restore | 2 | 3 | 764,806 |
| `now-restore-four-backups` | as before | 2 | 4 | 2,117,440 |
| `now-settle-ends` (only `SettleEnds`) | as before | 2 | 2 | 39,170 |

- Ordinary uploads happen only in the runs with a restore. In the other two a new backup comes only with a change of the list.
- `now-restore-four-backups` is the run that says something about the name of the replaced backup. With three backups the server never refuses a write only for that name: the run has exactly as many states as the one without the rule. `now-name-decides` shows that with four backups it does.
- That run has two limits. At most two backups are made before the restore, and no phone leaves its list to join as a new device while faults still happen.
- An earlier run without these two limits was stopped after 28 minutes. It had visited 5.5 million states without a violation, and 1.2 million were waiting. It is not a result.

### Not covered

- A dishonest phone, a dishonest server, and a stolen session.
- What the diaries contain. When a person puts the own diary in the place of a refused backup, records of the other phone can be lost, and the app has to say so. The rule that a later upload asks for a restore first is not modelled, and neither is an empty diary after a lost database.
- A removal that puts the own diary in the place of a backup that cannot be used.
- More than one restore, a restore together with a lost database, and late answers to reads together with either.
- More than two phones or one request on its way, the size and length limits of a list, the 64 places kept for removals, later formats, v1 backups, hosted accounts and their permissions, checkpoints and the header list.
- A read of a store that fails for a moment. The app then does nothing, which the model does not show as a step.
- Property 6 is a weak check here: with honest phones and an honest server nobody tries to get a key.

### Distance between model and code

The model was written from the text, and no tool connects it to the code. The rules of the pending record are in `src/sync/device-registry-state.ts`; tests check them, not this model. At `e76a0bea` the code does not follow all corrections yet: requests and the pending record do not name the replaced backup, and a list read before the record was stored can still end it. Nothing in the app calls this code yet, and the callers that read, send and ask the person are not written.
