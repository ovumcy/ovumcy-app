# Formal verification report

What the models in this folder check, and what they do not. A result here means "checked within these bounds". It is not a proof that the protocol or the app is secure, and it is no audit.

## State write

Model: `StateWrite.tla`. Source: section 2.5 of the [specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md), "State write" and the rules it refers to. The `now-*` runs follow the text in the same change as this report, on top of commit `652d7c8a`. The `old-*` runs put one earlier rule back, or one reading that the text at commit `e76a0bea` allowed.

### What is modelled

One account, two honest phones, one server. Both phones begin as members of one list of two entries, with one backup.

- The server stores the list and one backup. It commits a request whole or not at all.
- A phone has two stores: the local database (list, signed pending entry, newest verified backup) and the secure store (trusted entry, epoch key, pending record). What it has read is in memory and is lost when the app stops.
- The app can stop between any two steps of the model. A request can arrive late or never, its answer can be lost, and in some runs an answer to a read can arrive after newer ones.
- The person can remove the other phone, change the phrase, start over, and join again with the phrase.
- The server can go back to an older copy, also to an empty one. A phone can lose its local database.

### Properties

| No. | Name in the model | Meaning |
| --- | --- | --- |
| 1 | `NoKeyLoss` | When the server has committed an entry of a phone that is still listed, the phone is still that device and gets the epoch key without the phrase |
| 2 | `OwnEntryNotForeign` | A phone accepts the list of the server when it contains its pending or its trusted entry |
| 3 | `NoDeadEnd`, `SettleEnds` | From every reached state the app has a next step, and the steps come to an end |
| 4 | `OneHistory` | They end with both phones on one list, with its key and the same backup |
| 5 | `NoStartOverUnseen`, `NoChangeUnseen`, `NoUploadUnseen` | A write replaces only the backup that the phone knew or the person was shown |
| 6 | `OnlyMembersHoldKeys` | A phone holds an epoch key of the server's list only when an entry with that key lists it |
| – | `BackupFitsList` | The stored backup is sealed under the key of the newest entry |

- For 3 and 4 the model stops all faults at an arbitrary moment, restarts both apps, drops the requests on their way and lets the person open the phones in turn. The person agrees to every offer. The steps that need the person are: put the own diary in the place of a refused backup, send a waiting start-over again after a new answer, join again with the phrase, and start over when the server stores no list or only the first part of the one the phone trusts, and the other phone does not send the rest.
- The model says that it has ended only when both phones are on one list. So 4 follows from the steps coming to an end, and `OneHistory` alone shows nothing more. `now-settle-ends` checks that they do, in one small space. The other runs that check 3 find a phone without a next step, and an exchange that makes more than eight new keys or eight new backups, but not a loop that sends nothing.
- After the faults the app does not read a backup again that it knows already. Where the text would end a waiting record by such a backup, the model sends the entry again.
- In the `now-*` runs 5 is a rule of the server and not a result: it refuses a request that names another backup. The runs show that within their bounds this rule leaves no dead end. The `old-unseen-*` runs show what happens without it.
- 1 is checked only without a restore and without a lost database. After a lost database, or when the server went back and another change followed, the text accepts the phrase as the way back. After a restore to a first part of the list it promises that no phrase is needed. No run checks that promise: the other properties allow a new join with the phrase.

### Assumptions

- Cryptography is ideal: no forged signature, no equal hashes for different entries or backups, no key read from a sealed object. This model has no attacker; every fault is an honest one.
- A phone that reads a list which names it also gets the current epoch key. Deliveries and the recovery package are not modelled, so a missing, old or wrong one is not either.
- The person always has the phrase that is in force, and can hold both phones at the same time to scan a code.
- The newest verified backup is stored in the local database and is lost with it. The specification does not name the store.
- Sending missing entries again needs no pending place, because it brings no new entry.
- A read returns the list and the backup of one moment. The check of the backup is a step of its own. A phone that joins takes the backup it was shown as its newest verified one.
- Two steps change both stores at once, so a stop between their two writes is not checked: leaving the old list (trusted entry, key, record and local database), and the repeated request for a newer backup (record and newest verified backup).
- The answer to a write comes at once or never.

### Faults in earlier text

The checker finds each of these. Every run stops at the first violation. With two workers the count of states can differ a little from run to run.

| Run | Property that fails | What happens | States |
| --- | --- | --- | --- |
| `old-prev-head` | `NoDeadEnd` | After a restore two phones refuse each other's backups without end | 18,823 |
| `old-slot-none` | `NoKeyLoss` | A new change replaces the waiting one. The first is committed, and the phone takes its own list for a foreign one | 3,403 |
| `old-slot-any-read` | `NoKeyLoss` | The same, because a read that began before the record was stored freed the place | 116,359 |
| `old-unseen-start-over` | `NoStartOverUnseen` | After a restore two backups share a number. A start-over agreed to for one replaces the other | 317,406 |
| `old-unseen-change` | `NoChangeUnseen` | The same with a removal or a phrase change | 296,240 |
| `old-unseen-upload` | `NoUploadUnseen` | The same with an ordinary upload | 49,765 |
| `old-trust-kept` | `OwnEntryNotForeign` | A join is pending beside the old trusted entry. When the answer is lost, the phone takes its own join for a foreign list | 9,119 |
| `old-late-foreign-list` | `NoKeyLoss` | A late answer brings the old list after a start-over. The app calls it foreign, and the person can leave the own new list | 25,832 |
| `old-stored-list-ends-record` | `NoDeadEnd` | A removed phone starts over on a shortened list. Its own stored list ends the record each time, so nothing is sent | 1,075,246 |
| `old-highest-generation` | `NoDeadEnd` | After a restore a waiting start-over is refused every time, because it carries a generation the server no longer has | 29,709 |

The first three are rules that had been corrected before the model was written. They show that the model can fail. The other seven were found while the model was written or run. In the last four the text at `e76a0bea` left the point open, and the run shows the reading that goes wrong.

### Results for the present text

Bounds of every run: two phones and one request on its way. "Changes" are the changes with a new epoch key that both phones together begin while faults happen. "Entries" is the longest list that such a change may build. "Backups" counts those made while faults happen, the first one included. The steps after the faults may add more of each. All runs in the table ended with every state visited and no violation.

| Run | Checks | Faults | Changes | Entries | Backups | States |
| --- | --- | --- | --- | --- | --- | --- |
| `now-no-key-loss` | 1, 2 | stops, lost and late requests, late answers | 2 | 3 | 3 | 8,312,578 |
| `now-no-key-loss-three-changes` | 1, 2 | as before | 3 | 2 | 3 | 2,814,630 |
| `now-no-fault` | all but `SettleEnds` | as before | 1 | 3 | 3 | 93,796 |
| `now-two-changes` | 1 to 4, 6 | stops, lost and late requests | 2 | 3 | 3 | 126,190 |
| `now-lost-database` | 2 to 6 | as before, one lost database | 2 | 3 | 3 | 782,492 |
| `now-restore` | 2 to 6 | stops, lost and late requests, one restore | 1 | 3 | 3 | 1,076,856 |
| `now-restore-four-backups` | 2 to 6 | as before | 1 | 3 | 4 | 3,018,040 |
| `now-settle-ends` | only `SettleEnds` | as before | 1 | 3 | 2 | 53,166 |

- `now-no-key-loss` has the bounds in which `old-slot-none`, `old-trust-kept` and `old-late-foreign-list` fail, and `now-no-key-loss-three-changes` those of `old-slot-any-read`. A run with only one change can meet only the third of these four faults.
- `now-no-key-loss-three-changes` never makes the first list longer. In it only start-overs happen, and phrase changes after them; no phone is removed or joins.
- With a restore only one change begins while faults happen. Two changes that compete around a restore are not checked.
- Ordinary uploads happen only in the runs with a restore. In the others a new backup comes only with a change of the list.
- Each phone can leave its list once to join as a new device while faults happen, except in `now-no-key-loss-three-changes` and `now-restore-four-backups`.
- `now-restore-four-backups` is the run that says something about the name of the replaced backup. With three backups the server never refuses a write only for that name (`now-name-three-backups`, every state visited); `now-name-decides` shows that with four it does. In that run only one backup besides the first is made before the restore.
- Two wider runs with earlier versions of the model were stopped, and neither is a result. Four backups without the two limits above: 28 minutes, 5.5 million states, 1.2 million waiting. Three changes with lists of three entries: 25 minutes, 13 million states, 3.4 million waiting. Neither had met a violation.

### Not covered

- A dishonest phone that is listed, a dishonest server, also one that shows earlier genuine states, and a stolen session.
- What the diaries contain. When a person puts the own diary in the place of a refused backup, records of the other phone can be lost, and the app has to say so. The rule that a later upload asks for a restore first is not modelled, and neither is an empty diary after a lost database.
- A removal that puts the own diary in the place of a backup that cannot be used.
- More than one restore, a restore together with a lost database, and late answers to reads together with either.
- A request that arrives after the faults have stopped.
- More than two phones or one request on its way, the size and length limits of a list, the 64 places kept for removals, later formats, v1 backups, hosted accounts and their permissions, checkpoints and the header list.
- A read of a store that fails for a moment. The app then does nothing, which the model does not show as a step.
- Property 6 is a weak check here: with honest phones and an honest server nobody tries to get a key.

### Distance between model and code

The model was written from the text, and no tool connects it to the code. The rules of the pending record are in `src/sync/device-registry-state.ts`, and reading and writing in `src/sync/sync-state-read.ts` and `src/sync/sync-state-write.ts`; tests check them, not this model. At `652d7c8a` the code does not follow all corrections yet: a request does not name the backup it replaces, and the pending record holds one generation instead of two. No screen of the app uses these files yet.
