# Formal verification report

What the models in this folder check, and what they do not. A result here means "checked within these bounds". It is not a proof that the protocol or the app is secure, and it is no audit.

## State write

Model: `StateWrite.tla`. Source: section 2.5 of the [specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md), "State write" and the rules it refers to. The `now-*` runs follow the text in the same change as this report. The `old-*` runs put one earlier rule back, or one reading that the text at commit `e76a0bea` allowed. The `weak-*` run weakens one rule of the present text.

### What is modelled

One account, two honest phones, one server. Both phones begin as members of one list of two entries, with one backup.

- The server stores the list and one backup. It commits a request whole or not at all.
- A phone has two stores: the local database (list, signed pending entry, newest verified backup) and the secure store (trusted entry, epoch key, pending record). What it has read is in memory and is lost when the app stops.
- The app can stop between any two steps of the model. A request can arrive late or never, its answer can be lost, and in some runs an answer to a read can arrive after newer ones.
- The person can remove the other phone, change the phrase, start over, and join again with the phrase.
- The server can go back to an older copy, or lose everything; in some runs twice, so that it can lose everything and then be restored. A phone can lose its local database.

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
- 1 is checked only without a restore and without a lost database. After a lost database, when the server went back and another change followed, or when it took a replaced entry after all, the text accepts the phrase as the way back. After a restore to a first part of the list it promises that no phrase is needed. No run checks that promise: the other properties allow a new join with the phrase.

### Assumptions

- Cryptography is ideal: no forged signature, no equal hashes for different entries or backups, no key read from a sealed object. This model has no attacker; every fault is an honest one.
- A phone that reads a list which names it also gets the current epoch key. Deliveries and the recovery package are not modelled, so a missing, old or wrong one is not either.
- The person always has the phrase that is in force, and can hold both phones at the same time to copy a code from one to the other.
- The newest verified backup is stored in the local database and is lost with it. The specification does not name the store.
- Sending missing entries again needs no pending place, because it brings no new entry.
- A read returns the list and the backup of one moment. The check of the backup is a step of its own. A phone that joins takes the backup it was shown as its newest verified one.
- Two steps change both stores at once, so a stop between their two writes is not checked: leaving the old list (trusted entry, key, record and local database), and the repeated request for a newer backup (record and newest verified backup).
- The answer to a write comes at once or never.

### Faults in earlier text

The checker finds each of these. Every run stops at the first violation. With two workers the count of states can differ a little from run to run.

| Run | Property that fails | What happens | States |
| --- | --- | --- | --- |
| `old-prev-head` | `NoDeadEnd` | After a restore two phones refuse each other's backups without end | 18,023 |
| `old-slot-none` | `NoKeyLoss` | A new change replaces the waiting one. The first is committed, and the phone takes its own list for a foreign one | 3,372 |
| `old-slot-any-read` | `NoKeyLoss` | The same, because a read that began before the record was stored freed the place | 113,754 |
| `old-unseen-start-over` | `NoStartOverUnseen` | After a restore two backups share a number. A start-over agreed to for one replaces the other | 297,435 |
| `old-unseen-change` | `NoChangeUnseen` | The same with a removal or a phrase change | 298,709 |
| `old-unseen-upload` | `NoUploadUnseen` | The same with an ordinary upload | 49,936 |
| `old-trust-kept` | `OwnEntryNotForeign` | A join is pending beside the old trusted entry. When the answer is lost, the phone takes its own join for a foreign list | 10,560 |
| `old-late-foreign-list` | `NoKeyLoss` | A late answer brings the old list after a start-over. The app calls it foreign, and the person can leave the own new list | 25,875 |
| `old-stored-list-ends-record` | `NoDeadEnd` | A removed phone starts over on a shortened list. Its own stored list ends the record each time, so nothing is sent | 1,037,893 |
| `old-highest-generation` | `NoDeadEnd` | After a restore a waiting start-over is refused every time, because it carries a generation the server no longer has | 30,185 |

The first three are rules that had been corrected before the model was written. They show that the model can fail. The other seven were found while the model was written or run. In the last four the text at `e76a0bea` left the point open, and the run shows the reading that goes wrong.

### A start-over that is sent again without a new answer

While the server stores neither a list nor a backup, a waiting start-over goes out again, with nothing expected, and the person is not asked a second time. In the runs with a restore the server can lose everything, so they cover this rule: no backup is replaced unseen, because the server commits such a request only while it is still empty. `weak-silent-start-over` drops the condition that nothing is stored. `NoStartOverUnseen` then fails after 16,792 states.

On a hosted account the app asks there as well (protocol specification, 2.5). The model has no account service and keeps the weaker rule of a self-hosted server. A further question only takes steps away from the model, so what the runs say about lost or replaced backups holds for both.

### A replaced entry that the server takes after all

The record holds only the list that its last request expected. With two restores this frees the place too early:

1. A phone sends a start-over for one list. The server loses everything, and the phone sends the same start-over again with nothing expected.
2. The server is restored to the first list. The phone reads it, finds that its record does not name it, and stores another change in the place.
3. The first request arrives and is committed. The phone no longer has the key of its own list.

`now-place-freed` finds step 2 after 148,235 states. `now-replaced-commits` finds step 3 after 70,369 states even when the record holds the lists of all its requests, so a larger record would not prevent it. `now-replaced-entry` checks what follows: the person sets things right only from states in which step 3 has happened. From each of them there is a way on, and no backup is replaced unseen. The way on can need the phrase, or one more start-over.

### Results for the present text

Bounds of every run: two phones and one request on its way. "Changes" are the changes with a new epoch key that both phones together begin while faults happen. "Entries" is the longest list that such a change may build. "Backups" counts those made while faults happen, the first one included. The steps after the faults may add more of each. All runs in the table ended with every state visited and no violation.

| Run | Checks | Faults | Changes | Entries | Backups | States |
| --- | --- | --- | --- | --- | --- | --- |
| `now-no-key-loss` | 1, 2 | stops, lost and late requests, late answers | 2 | 3 | 3 | 8,312,578 |
| `now-no-key-loss-three-changes` | 1, 2 | as before | 3 | 2 | 3 | 2,814,630 |
| `now-no-fault` | all but `SettleEnds` | as before | 1 | 3 | 3 | 93,796 |
| `now-two-changes` | 1 to 4, 6 | stops, lost and late requests | 2 | 3 | 3 | 126,190 |
| `now-lost-database` | 2 to 6 | as before, one lost database | 2 | 3 | 3 | 784,850 |
| `now-restore` | 2 to 6 | stops, lost and late requests, one restore | 1 | 3 | 3 | 1,039,062 |
| `now-restore-four-backups` | 2 to 6 | as before | 1 | 3 | 4 | 2,560,760 |
| `now-settle-ends` | only `SettleEnds` | as before | 1 | 3 | 2 | 53,166 |
| `now-restore-two-changes` | 2 to 6 | stops outside a write to the stores, lost and late requests, one restore | 2 | 3 | 3 | 1,081,155 |
| `now-two-restores` | 2 to 6 | as before, two restores | 1 | 3 | 3 | 3,258,473 |
| `now-replaced-entry` | 2 to 6 | as before | 2 | 3 | 3 | 13,422,201 |

- `now-no-key-loss` has the bounds in which `old-slot-none`, `old-trust-kept` and `old-late-foreign-list` fail, and `now-no-key-loss-three-changes` those of `old-slot-any-read`. A run with only one change can meet only the third of these four faults.
- `now-no-key-loss-three-changes` never makes the first list longer. In it only start-overs happen, and phrase changes after them; no phone is removed or joins.
- `now-replaced-entry` checks 3 and 4 only from the states in which a replaced entry was committed. Two restores together with two changes are not checked for them otherwise.
- In `now-restore-two-changes`, `now-two-restores` and `now-replaced-entry` a phone that has begun to store something finishes it before anything else happens. `now-restore` covers a stop between two writes, with one restore and one change.
- Ordinary uploads happen only in `now-restore`, `now-restore-four-backups`, `now-settle-ends` and `now-two-restores`. In the others a new backup comes only with a change of the list.
- Each phone can leave its list once to join as a new device while faults happen, except in `now-no-key-loss-three-changes`, `now-restore-four-backups`, `now-restore-two-changes` and `now-replaced-entry`.
- `now-restore-four-backups` is the run that says something about the name of the replaced backup. With three backups the server never refuses a write only for that name (`now-name-three-backups`, every state visited); `now-name-decides` shows that with four it does. In that run only one backup besides the first is made before the restore.
- Two wider runs with earlier versions of the model were stopped, and neither is a result. Four backups without the two limits above: 28 minutes, 5.5 million states, 1.2 million waiting. Three changes with lists of three entries: 25 minutes, 13 million states, 3.4 million waiting. Neither had met a violation.

### Not covered

- A dishonest phone and a dishonest server; the other model has them, without lost requests and restores. A stolen session is in neither.
- What the diaries contain. When a person puts the own diary in the place of a refused backup, records of the other phone can be lost, and the app has to say so. The rule that a later upload asks for a restore first is not modelled, and neither is an empty diary after a lost database.
- A removal that puts the own diary in the place of a backup that cannot be used.
- More than two restores, a restore together with a lost database, and late answers to reads together with either.
- A request that arrives after the faults have stopped.
- More than two phones or one request on its way, the size and length limits of a list, the 64 places kept for removals, later formats, v1 backups, hosted accounts and their permissions, checkpoints and the header list.
- A read of a store that fails for a moment. The app then does nothing, which the model does not show as a step.
- Property 6 is a weak check here: with honest phones and an honest server nobody tries to get a key.

### Distance between model and code

The model was written from the text, and no tool connects it to the code. The rules of the pending record are in `src/sync/device-registry-state.ts`, and reading and writing in `src/sync/sync-state-read.ts` and `src/sync/sync-state-write.ts`; tests check them, not this model. Since `416affa0` a request names the backup it replaces, and the pending record holds that name and two generations. No screen of the app uses these files yet.

## A hostile phone, alone and with the server

Model: `HostilePhone.tla`. Source: rules 4 to 10 of the device registry, the commitment to the epoch key, "Removing a device", "When the stored backup cannot be used", the rules for reading a backup and section 2.9 of the [specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md). The `phone-now-*` runs follow the text in the same change as this report. The `phone-old-*` runs follow the text at commit `682327f5`. The `phone-weak-*` runs weaken a rule that the text has had all along.

### What is modelled

One account, two honest phones A and B of one person, and a hostile phone M. All three begin on one list, with one backup.

- **With an honest server** M signs entries that let in a further device of its own, remove others, set a phrase of its own, or only change the key. It seals useless keys for chosen devices or for the recovery key. Its backups are empty or do not open, carry a counter far ahead, name an entry beyond the list, or name a wrong predecessor.
- **With a lying server** every signed object that ever existed can be shown to any phone at any time, in any combination, and to each phone another one. M can continue every list that names it, also one from before its removal. The server commits what it likes and does not ask for credentials.
- The honest phones read, remove M, change the phrase, write records, upload, restore a backup, and join again with the phrase after they were removed.

### Properties

| No. | Name in the model | Meaning |
| --- | --- | --- |
| H1 | `LaterKeysStaySecret` | M does not get a key that an honest phone draws after that phone has removed M or seen the removal |
| H2 | `NothingLostUnasked` | No diary is replaced without a question, and no backup with records that the own diary lacks |
| H3 | `WayOn`, `ListedNeverStartsOver`, `SettleEnds` | From every reached state the person has a next step on each phone, a phone that is still listed never has to start over, and the steps end with both phones on one list without M |
| H4 | `BlameIsRight`, `BlamedCanBeRemoved` | A wrong key is blamed on M, never on an honest phone or on the phrase, and the device that is named is still listed, so it can be removed |
| H5 | `NeverGoesBack` | A phone never goes back behind the newest list and backup it has verified, unless the person joins or starts over with the phrase |
| H6 | `HonestBackupsPass` | With an honest server no backup of an honest phone is refused |

For H3 M stops at an arbitrary moment, and the person sets things right on both phones in turn.

### Assumptions

- Cryptography is ideal, as above. M does not know the phrase of the person.
- The person holds A and B, knows which devices are their own when the app asks about a named one, and enters codes only of phones that they hold.
- The person passes the check of the account credentials when a phrase change or a start-over needs it.
- An honest phone reads or writes in one step, and its writes are answered. The pending record, lost requests and restores belong to `StateWrite.tla`; no run combines them with M.
- A new phrase of the person and the old one are one value, so an old paper copy opens more here than it would. The model errs on the strict side.

### Faults in earlier text

| Run | Property that fails | What happens | States |
| --- | --- | --- | --- |
| `phone-old-added-device` | `LaterKeysStaySecret` | M lets in a second device before it is removed. The app does not say who let it in, and the removal seals the new key for it | 233 |
| `phone-old-thief-phrase` | `LaterKeysStaySecret` | M sets a phrase of its own. The removal leaves it in force and seals the new key for it. An honest server asks M for the account credentials first, a dishonest one does not | 250 |

### A phrase that the removed phone set

- **Typing it is not enough.** The model has no step in which a person types a phrase, only the entry that follows. If a correct phrase alone were enough to keep it, that entry would be the one of `phone-old-thief-phrase`: M knows the phrase that it set, whoever else does. So the text also asks whether the person set the phrase themselves. If a stranger watched or controlled the phone at that moment, the phrase stays known to them; the app cannot see this and says so.
- **Without the account credentials.** The removal may go first and the change of the phrase later. Until then M can read what is uploaded and can come back with the phrase, as it could if the removal waited; what it loses at once is its device key. H1 leaves out the keys drawn while the app shows this, and holds from the change on. Two conditions are needed, and each has a run that fails without it: the later change asks about devices that were let in meanwhile, and the list has a place left for it.

### Weakened rules

Each of these runs has to fail; it shows that the property can.

| Run | Without this rule | Property that fails | States |
| --- | --- | --- | --- |
| `phone-weak-signer-only` | A phrase that M set counts as letting in | `LaterKeysStaySecret` | 1,690 |
| `phone-weak-restore-unasked` | A question before the diary is replaced | `NothingLostUnasked` | 108 |
| `phone-weak-one-value` | Two values: newest backup, and backup the diary is based on | `NothingLostUnasked` | 1,292 |
| `phone-weak-no-seq-bound` | `registry_seq` not beyond the list | `HonestBackupsPass` | 1,297 |
| `phone-weak-no-counter-bound` | The server's limit for a jump of the counter | `ListedNeverStartsOver` | 432 |
| `phone-weak-no-kept-places` | The last places of a list kept for removals | `ListedNeverStartsOver` | 14,375 |
| `phone-weak-no-commitment` | The comparison of a key with the entry | `BlameIsRight` | 171 |
| `phone-weak-blame-epoch` | Blame for the sender, not for the signer of the epoch | `BlameIsRight` | 416 |
| `phone-weak-any-valid-list` | A list has to contain the trusted entry | `LaterKeysStaySecret` | 926 |
| `phone-weak-keep-by-name` | Devices are kept by code | `LaterKeysStaySecret` | 50 |
| `phone-weak-later-unasked` | The later change of the phrase asks about devices let in meanwhile | `LaterKeysStaySecret` | 30,346 |
| `phone-weak-later-no-place` | A removal goes first only while the list has a place for that change | `ListedNeverStartsOver` | 735 |

### Results for the present text

"Moves" are those of M, "changes" those of the honest phones before the person sets things right; reading is not counted. M can have two devices, in `phone-now-removal` three. All runs ended with every state visited and no violation.

| Run | Checks | Server | Tricks of M | Moves | Changes | States |
| --- | --- | --- | --- | --- | --- | --- |
| `phone-now-one-move` | H1 to H6 | honest | all | 1 | 2 | 163,038 |
| `phone-now-two-moves` | H1 to H6 | honest | keys, backups that are empty or do not open, further devices, removals | 2 | 1 | 344,441 |
| `phone-now-removal` | H1 to H6 | honest | further devices, removals, own phrase | 2 | 2 | 521,114 |
| `phone-now-full-list` | H1, H3, H4 | honest | further devices, removals; room for 4 more entries, 3 of them kept | 4 | 1 | 75,599 |
| `phone-now-settle-ends` | only `SettleEnds` | honest | keys, backups, further devices, removals, own phrase | 1 | 1 | 20,155 |
| `phone-now-lying-server` | H1, H4, H5 | lying | false keys, further devices, removals, own phrase | 1 | 1 | 12,972 |
| `phone-now-lying-two-changes` | H1, H4, H5 | lying | the same without false keys | 1 | 2 | 320,405 |
| `phone-now-lying-two-moves` | H1, H4, H5 | lying | further devices, own phrase | 2 | 1 | 104,084 |
| `phone-now-phrase-later` | H1 to H6 | honest | further devices, own phrase; a removal can go first | 2 | 3 | 711,198 |
| `phone-now-phrase-later-drop` | H1 to H6 | honest | further devices, removals, own phrase; a removal can go first | 2 | 2 | 537,652 |
| `phone-now-phrase-later-full` | H1, H3 | honest | own phrase; room for 4 more entries, 3 of them kept; a removal can go first | 1 | 2 | 3,408 |

A wider run of "a removal can go first", with removals by M and three changes, was stopped after 15 minutes and 2.4 million states, 0.7 million waiting. It is not a result. It had not met a violation.

`SettleEnds` is checked only in its own run; the other runs with H3 find a phone without a next step or one that needs more than eight.

### What a lying server can do, and what the text claims

| Claim of the text | Here |
| --- | --- |
| A device that has verified the removal refuses a list without it (2.9) | checked: H1 and H5; fails in `phone-weak-any-valid-list` |
| Who joins with the phrase keeps a device by its code, because the shown list can be an old one (2.5) | checked: H1; fails in `phone-weak-keep-by-name` |
| A wrong key is the fault of its sender (2.5) | checked: H4; fails in `phone-weak-blame-epoch` |
| A device that has not seen the removal follows an older list that M continues. M can read what it uploads (2.9) | **accepted limit.** The model reaches it, and H1 leaves it out |
| Two phones can be kept on two lists until they compare checkpoints (INV-5, stage F) | **accepted limit.** `phone-now-fork` shows it; checkpoints are not modelled |
| Who has only the phrase cannot see that the list and the backup are old (2.9) | **accepted limit.** The model allows such a join |
| The server can withhold or delete everything (non-goal in 2.1) | not checked; H3 is claimed only for an honest server |

### Not covered

- M that goes on for ever: with an honest server it can win every race for the next entry until the list is nearly full. The runs stop it after a few moves.
- M that knows the phrase of the person, or two hostile phones that do not work together.
- Diaries and refused backups together with a lying server, and restores, lost requests or a pending record together with M.
- Backups of another epoch beside a list: the model leaves them out, because a phone refuses them by their epoch.
- An entry of M that does several things at once, apart from a removal together with a phrase.
- An entry of M that only rewrites a label. With a phrase of its own M can fill the list with such entries, before its removal or after it, and leave no device behind. The text names this limit; no run shows it.
- Checkpoints, the header list, the account service with its memory of the newest entry, partner shares, sizes, and later formats.

### Duties of the screens and their code

The registry accepts every entry that these rules are about, so nothing but the app can keep them. The model relies on it. All twelve are in the app's code with their screens. No build has any of it switched on.

**Joining**

1. A device that joins keeps others by their codes only, never by a name.
2. A key is compared with the entry before it is stored and before it is sealed for anyone. A wrong one names the sender of the delivery, and nobody calls it a wrong phrase.
3. A diary or a key on the device is replaced only after the backup was opened and the person has confirmed.

**Removing**

4. The removal names the devices that the removed one let in, directly, through another or with a phrase, and those let in by a device that is no longer listed. No answer is chosen beforehand, and closing the question sends nothing.
5. It is built on the list that is shown. When the server has a newer one, the devices are shown and asked about again.
6. Before the removal the app asks for a phrase that the removed device set, or one that is no longer listed, and whether the person set it themselves. A correct phrase alone is not enough.
7. Without the account credentials the removal goes first only while the list has a place for the change of the phrase after it. The app says that the phrase still opens the diary. The change that follows asks about devices as in 4.
8. A removal that cannot use the backup asks before the own diary takes its place, and moves both values: newest backup, and backup the diary is based on. Any other removal moves only the first one, unless the diary was based on that backup.
9. The screen asks to open the app on every device that stays, and says that a phrase shown or typed on a phone in foreign hands is known there.

**The list of devices and its notices**

10. The list comes from the chain and says for each device who let it in.
11. While a phrase of an unlisted device is in force and the person has not settled it, every device shows this.
12. A device that accepts a phrase change made by another device says so and names that device.
