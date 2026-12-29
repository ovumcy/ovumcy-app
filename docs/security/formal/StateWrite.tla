----------------------------- MODULE StateWrite -----------------------------
(***************************************************************************)
(* "State write" of protocol v2: how a phone stores, sends, repeats and    *)
(* replaces its one pending change of the device list. Follows section 2.5 *)
(* of ../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md; the revision,   *)
(* the assumptions and the bounds are in FORMAL_VERIFICATION_REPORT.md.    *)
(*                                                                         *)
(* Cryptography is ideal. The hash of an entry is the list that ends with  *)
(* it, so equal hashes mean equal lists. Keys and backups are fresh        *)
(* numbers. A model "phone" knows a hash only to compare it with a list it *)
(* was shown.                                                              *)
(*                                                                         *)
(* A behaviour has two phases. In "run" anything within the bounds can     *)
(* happen at any moment. "settle" starts at an arbitrary point: requests   *)
(* on their way are dropped, both apps restart, no further fault happens,  *)
(* and the person opens the phones in turn and answers what they ask. If   *)
(* that does not end with both phones on one list, one key and one backup, *)
(* the point it started from is a dead end.                                *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS
  A, B,              \* the two phones
  None,              \* "nothing stored"
  MaxLen,            \* longest list that a change in "run" may build
  MaxKey,            \* epoch keys drawn in "run", the first one included
  MaxBlob,           \* backups made in "run", the first one included
  MaxNet,            \* requests on their way at once
  MaxRestore,        \* times the server goes back to an older copy
  MaxLoss,           \* times a phone loses its local database
  MaxLeave,          \* times a phone leaves its list to join as a new device
  SlowReads,         \* TRUE: an answer to a read can arrive late
  Uploads,           \* TRUE: ordinary uploads in "run"
  MaxAnswers,        \* requests "settle" may take before it counts as endless
  SlotRule,          \* "now", or an old rule: "anyread", "none"
  PrevRule,          \* "now", or the old rule: "own"
  JoinClearsTrust,   \* TRUE: the old trusted entry goes before a join is stored
  FreshForeignList,  \* TRUE: a list is foreign only if read after the trusted entry
  EndNeedsRead,      \* TRUE: a list ends the record only if read after it was stored
  NamesBackup,       \* TRUE: a request also names the backup it replaces
  SendCurrentGen     \* TRUE: a request may carry a lower generation than the record

(* Switches with a usual value. A configuration replaces them with `<-` and one of
   the names below. *)
Yes == TRUE
AllRequests == "all"
AnyState == "any"

KeepsExpected == "last"  \* the expected list a record holds: that of its last request,
                         \* or those of AllRequests
Silent == "empty"        \* a waiting start-over goes out again without a new answer:
                         \* over a server that stores nothing, or over AnyState
Urgent == FALSE          \* Yes: a phone that has begun to store something goes on at once
OnlyReplaced == FALSE    \* Yes: "settle" starts only after the server took an entry that
                         \* another one had replaced on the phone

Phones == {A, B}
Other(p) == IF p = A THEN B ELSE A

VARIABLES
  srv,     \* [chain, blob]: what the server stores
  snap,    \* the older copy an operator can restore
  db,      \* per phone, local database: [chain, pend, nb]
  sec,     \* per phone, secure store, one value: [n, trust, key, pend]
  vol,     \* per phone, memory: [seen, slow, bad, todo, chk]; chk is TRUE when
           \* a backup was read and verified after the record was stored
  net,     \* requests on their way
  cnt,     \* [key, blob, restore, loss]
  unsaid,  \* operations that replaced a backup the sender did not know
  ctl      \* [phase, turn, quiet]

vars == <<srv, snap, db, sec, vol, net, cnt, unsaid, ctl>>

-----------------------------------------------------------------------------
(* Lists and backups *)

Last(s) == s[Len(s)]
IsPrefix(s, t) == Len(s) <= Len(t) /\ SubSeq(t, 1, Len(s)) = s
IsStrictPrefix(s, t) == Len(s) < Len(t) /\ IsPrefix(s, t)
Max(x, y) == IF x > y THEN x ELSE y

Scope(c) == c[1].key
Ctr(b) == IF b = None THEN 0 ELSE b.ctr
Bid(b) == IF b = None THEN 0 ELSE b.id
Dev(p) == <<p, sec[p].n>>
Listed(d, c) == c # <<>> /\ d \in Last(c).devs

NothingStored == [chain |-> <<>>, blob |-> None]
EmptyVol ==
  [seen |-> None, slow |-> None, bad |-> None, todo |-> None, chk |-> FALSE]

Entry(epoch, key, devs, by, kind) ==
  [epoch |-> epoch, key |-> key, devs |-> devs, by |-> by, kind |-> kind]

Blob(id, c, ctr, prev, author) ==
  [id |-> id, scope |-> Scope(c), epoch |-> Last(c).epoch, key |-> Last(c).key,
   ctr |-> ctr, prev |-> prev, author |-> author, rseq |-> Len(c)]

(* The newest verified backup counts only inside the scope of the list. *)
Nb(p, c) ==
  IF db[p].nb # None /\ c # None /\ c # <<>> /\ db[p].nb.scope = Scope(c)
  THEN db[p].nb ELSE None

(* What a reader with list c and newest verified backup nb says about b. *)
Judge(c, nb, b) ==
  IF b.scope # Scope(c) \/ b.epoch > Last(c).epoch \/ b.rseq > Len(c)
  THEN "reread"
  ELSE IF \/ b.epoch < Last(c).epoch
          \/ b.key # Last(c).key
          \/ ~Listed(b.author, c)
  THEN "refused"
  ELSE IF nb = None THEN "ok"
  ELSE IF \/ b.rseq < nb.rseq
          \/ b.epoch < nb.epoch
          \/ b.ctr < nb.ctr
          \/ b.ctr = nb.ctr /\ b.id # nb.id
          \/ b.ctr = nb.ctr + 1 /\ b.prev # nb.id
  THEN "refused"
  ELSE "ok"

(* `prev_head` of a backup that takes the place of a refused one. *)
PrevOf(nb, bad) ==
  IF nb = None THEN Bid(bad)
  ELSE IF PrevRule = "own" THEN nb.id
  ELSE IF Ctr(bad) >= nb.ctr THEN Bid(bad) ELSE nb.id

-----------------------------------------------------------------------------
(* Rule 5: which lists a phone accepts without the phrase. *)

StandsIn(p, c) ==
  /\ sec[p].pend # None
  /\ IsPrefix(sec[p].pend.hash, c)
  /\ Len(sec[p].pend.hash) = 1 \/ sec[p].trust = None

Accepts(p, c) ==
  /\ c # <<>>
  /\ \/ sec[p].trust # None /\ IsPrefix(sec[p].trust, c)
     \/ StandsIn(p, c)

EntryLost(p) == sec[p].pend # None /\ db[p].pend # sec[p].pend.hash

(* The end of the pending record. `c` is an accepted list. *)
IsSettledBy(p, c) == sec[p].pend # None /\ IsPrefix(sec[p].pend.hash, c)

IsEndedBy(p, c) ==
  /\ sec[p].pend # None
  /\ ~IsPrefix(sec[p].pend.hash, c)
  /\ \A exp \in {sec[p].pend.exp} \cup sec[p].pend.was :
       /\ exp # <<>>
       /\ \/ /\ IsStrictPrefix(exp, c)
             /\ EndNeedsRead =>
                  /\ vol[p].seen # None
                  /\ vol[p].seen.chain = c
                  /\ vol[p].seen.afterRec
          \/ /\ c = exp
             /\ Ctr(Nb(p, c)) > sec[p].pend.gen
             /\ vol[p].seen # None
             /\ vol[p].seen.afterBlob
             /\ vol[p].seen.chain = c
             /\ EndNeedsRead => vol[p].seen.afterRec /\ vol[p].chk

(* Whether another entry may take the pending place, by the list in memory. *)
SlotFree(p, starts) ==
  LET pend == sec[p].pend
      seen == vol[p].seen
  IN IF pend = None \/ SlotRule = "none" THEN TRUE
     ELSE /\ seen # None
          /\ ~IsPrefix(pend.hash, seen.chain)
          /\ SlotRule = "now" => seen.afterRec
          /\ \/ EntryLost(p)
             \/ /\ seen.chain \notin {pend.exp} \cup pend.was
                /\ starts \/ SlotRule = "now"

-----------------------------------------------------------------------------
(* Reading *)

Snapshot(s) ==
  [chain |-> s.chain, blob |-> s.blob,
   afterRec |-> TRUE, afterBlob |-> TRUE, afterTrust |-> TRUE]

Read(p) ==
  /\ vol' = [vol EXCEPT ![p].seen = Snapshot(srv)]
  /\ UNCHANGED <<srv, snap, db, sec, net, cnt, unsaid>>

BeginSlowRead(p) ==
  /\ SlowReads
  /\ vol[p].slow = None
  /\ vol' = [vol EXCEPT ![p].slow = Snapshot(srv)]
  /\ UNCHANGED <<srv, snap, db, sec, net, cnt, unsaid>>

EndSlowRead(p) ==
  /\ vol[p].slow # None
  /\ vol' = [vol EXCEPT ![p].seen = vol[p].slow, ![p].slow = None]
  /\ UNCHANGED <<srv, snap, db, sec, net, cnt, unsaid>>

NotAfterBlob(s) == IF s = None THEN None ELSE [s EXCEPT !.afterBlob = FALSE]
NotAfterRec(s) == IF s = None THEN None ELSE [s EXCEPT !.afterRec = FALSE]
NotAfterTrust(s) == IF s = None THEN None ELSE [s EXCEPT !.afterTrust = FALSE]

(* First store: the accepted list goes to the local database. *)
CanWriteChain(p) ==
  /\ vol[p].seen # None
  /\ Accepts(p, vol[p].seen.chain)
  /\ db[p].chain # vol[p].seen.chain

WriteChain(p) ==
  /\ CanWriteChain(p)
  /\ db' = [db EXCEPT ![p].chain = vol[p].seen.chain]
  /\ UNCHANGED <<srv, snap, sec, vol, net, cnt, unsaid>>

(* Second store: trusted entry, epoch key and the end of the record are one
   write. After a stop between the two it is finished from the database. *)
DeliveryAtHand(p, c) ==
  /\ vol[p].seen # None
  /\ vol[p].seen.chain = c
  /\ Listed(Dev(p), c)

KeyAfter(p, c) ==
  IF DeliveryAtHand(p, c) THEN Last(c).key
  ELSE IF IsSettledBy(p, c) THEN sec[p].pend.key
  ELSE sec[p].key

CanSettleRecord(p) ==
  LET c == db[p].chain
  IN /\ c # None
     /\ Accepts(p, c)
     /\ \/ c # sec[p].trust
        \/ IsSettledBy(p, c)
        \/ IsEndedBy(p, c)
        \/ KeyAfter(p, c) # sec[p].key

SettleRecord(p) ==
  LET c == db[p].chain
  IN /\ CanSettleRecord(p)
     /\ sec' = [sec EXCEPT
          ![p].trust = c,
          ![p].key = KeyAfter(p, c),
          ![p].pend = IF IsSettledBy(p, c) \/ IsEndedBy(p, c) THEN None ELSE @]
     /\ vol' = IF c = sec[p].trust THEN vol
               ELSE [vol EXCEPT
                 ![p].slow = NotAfterTrust(@),
                 ![p].seen = IF @ # None /\ @.chain # c THEN NotAfterTrust(@) ELSE @]
     /\ UNCHANGED <<srv, snap, db, net, cnt, unsaid>>

HasKey(p) ==
  /\ sec[p].trust # None
  /\ Listed(Dev(p), sec[p].trust)
  /\ sec[p].key = Last(sec[p].trust).key

(* The backup is fetched and checked. A result "reread" is repeated once with
   a newly read list; only if that list is the trusted one is it a refusal. *)
Verdict(p) ==
  LET v == Judge(sec[p].trust, Nb(p, sec[p].trust), srv.blob)
  IN IF v = "reread" /\ srv.chain = sec[p].trust THEN "refused" ELSE v

CanVerifyBlob(p) ==
  /\ HasKey(p)
  /\ srv.blob # None
  /\ srv.blob # db[p].nb
  /\ srv.blob # vol[p].bad

VerifyBlob(p) ==
  /\ CanVerifyBlob(p)
  /\ \/ /\ Verdict(p) = "ok"
        /\ db' = [db EXCEPT ![p].nb = srv.blob]
        /\ vol' = [vol EXCEPT ![p].bad = None,
                              ![p].chk = sec[p].pend # None,
                              ![p].seen = NotAfterBlob(@),
                              ![p].slow = NotAfterBlob(@)]
     \/ /\ Verdict(p) = "refused"
        /\ vol' = [vol EXCEPT ![p].bad = srv.blob]
        /\ UNCHANGED db
  /\ UNCHANGED <<srv, snap, sec, net, cnt, unsaid>>

(* The backup that the phone knows already, read again for a waiting record. *)
CheckAgain(p) ==
  /\ sec[p].pend # None
  /\ ~vol[p].chk
  /\ HasKey(p)
  /\ srv.blob # None
  /\ srv.blob = db[p].nb
  /\ Verdict(p) = "ok"
  /\ vol' = [vol EXCEPT ![p].chk = TRUE,
                        ![p].seen = NotAfterBlob(@),
                        ![p].slow = NotAfterBlob(@)]
  /\ UNCHANGED <<srv, snap, db, sec, net, cnt, unsaid>>

-----------------------------------------------------------------------------
(* Building a change. `todo` is what the phone holds in memory between the
   two writes. *)

Record(hash, key, exp, blob) ==
  [hash |-> hash, key |-> key, exp |-> exp,
   was |-> {},           \* lists that earlier requests expected, if they are kept
   gen |-> Ctr(blob),    \* stored expected_generation, never lowered
   cur |-> Ctr(blob),    \* generation the next request carries
   told |-> Bid(blob),   \* backup that the next request of a start-over names
   \* what the person was told that a start-over replaces; not stored by the app
   agreed |-> IF Len(hash) = 1 THEN [chain |-> exp, id |-> Bid(blob)] ELSE None]

(* A member in step with the list and the backup that it has read. *)
MayChange(p) ==
  /\ vol[p].todo = None
  /\ vol[p].seen # None
  /\ HasKey(p)
  /\ db[p].chain = sec[p].trust
  /\ vol[p].seen.chain = sec[p].trust
  /\ vol[p].seen.blob # None
  /\ vol[p].seen.blob = db[p].nb

(* A removal (keep is smaller) or a phrase change (keep is the same). *)
BuildRotation(p, keep, kind) ==
  LET c == sec[p].trust
      k == cnt.key + 1
      h == Append(c, Entry(Last(c).epoch + 1, k, keep, Dev(p), kind))
  IN /\ MayChange(p)
     /\ SlotFree(p, FALSE)
     /\ db' = [db EXCEPT ![p].pend = h]
     /\ vol' = [vol EXCEPT ![p].todo =
          [n |-> sec[p].n, trust |-> c, rec |-> Record(h, k, c, vol[p].seen.blob)]]
     /\ cnt' = [cnt EXCEPT !.key = k]
     /\ UNCHANGED <<srv, snap, sec, net, unsaid>>

(* A start-over, or the first entry of an account that stores nothing. The
   person is told which list and which backup it replaces. *)
CanBuildStart(p) ==
  /\ vol[p].todo = None
  /\ vol[p].seen # None
  /\ SlotFree(p, TRUE)

BuildStart(p) ==
  LET k == cnt.key + 1
      h == <<Entry(1, k, {Dev(p)}, Dev(p), "start")>>
  IN /\ CanBuildStart(p)
     /\ db' = [db EXCEPT ![p].pend = h]
     /\ vol' = [vol EXCEPT ![p].todo =
          [n |-> sec[p].n, trust |-> sec[p].trust,
           rec |-> Record(h, k, vol[p].seen.chain, vol[p].seen.blob)]]
     /\ cnt' = [cnt EXCEPT !.key = k]
     /\ UNCHANGED <<srv, snap, sec, net, unsaid>>

(* A phone whose code can be scanned: it trusts an entry of this list. *)
CanKeep(q, c) ==
  /\ sec[q].trust # None
  /\ IsPrefix(sec[q].trust, c)
  /\ Listed(Dev(q), c)

(* A list the phone is no member of: it neither contains the own list nor is a
   first part of it, or it contains it without this device. A phone that lost
   its list cannot tell a first part from a foreign one. Rule 6 accepts the
   list by the phrase. *)
MayJoin(p) ==
  LET seen == vol[p].seen
      trust == sec[p].trust
  IN /\ vol[p].todo = None
     /\ seen # None
     /\ seen.chain # <<>>
     /\ seen.blob # None
     /\ IF Accepts(p, seen.chain) THEN ~Listed(Dev(p), seen.chain)
        ELSE /\ FreshForeignList => seen.afterTrust
             /\ IF trust = None THEN TRUE
                ELSE IsStrictPrefix(seen.chain, trust) => db[p].chain = None
     /\ SlotFree(p, FALSE)

(* Rule 4: a device that a list has named never returns to it. *)
NeedsNewKeys(p) ==
  \/ JoinClearsTrust /\ sec[p].trust # None
  \/ \E i \in 1..Len(vol[p].seen.chain) : Dev(p) \in vol[p].seen.chain[i].devs

(* After the backup was opened with the phrase and the person has confirmed,
   the old membership goes first. A stop after this leaves a new device. *)
LeaveOldList(p) ==
  /\ MayJoin(p)
  /\ NeedsNewKeys(p)
  /\ sec' = [sec EXCEPT ![p] =
       [n |-> sec[p].n + 1, key |-> 0, pend |-> None,
        trust |-> IF JoinClearsTrust THEN None ELSE sec[p].trust]]
  /\ db' = [db EXCEPT ![p] = [chain |-> None, pend |-> None, nb |-> None]]
  /\ UNCHANGED <<srv, snap, vol, net, cnt, unsaid>>

BuildJoin(p, keepOther) ==
  LET c == vol[p].seen.chain
      b == vol[p].seen.blob
      kept == IF keepOther THEN {Dev(Other(p))} ELSE {}
      adds == kept = Last(c).devs /\ Judge(c, None, b) = "ok"
      k == IF adds THEN Last(c).key ELSE cnt.key + 1
      h == Append(c, Entry(IF adds THEN Last(c).epoch ELSE Last(c).epoch + 1,
                           k, kept \cup {Dev(p)}, Dev(p), "join"))
  IN /\ MayJoin(p)
     /\ ~NeedsNewKeys(p)
     /\ keepOther => CanKeep(Other(p), c)
     /\ db' = [db EXCEPT ![p] = [chain |-> c, pend |-> h, nb |-> b]]
     /\ vol' = [vol EXCEPT ![p].todo =
          [n |-> sec[p].n, trust |-> sec[p].trust, rec |-> Record(h, k, c, b)]]
     /\ cnt' = IF adds THEN cnt ELSE [cnt EXCEPT !.key = k]
     /\ UNCHANGED <<srv, snap, sec, net, unsaid>>

(* The record replaces the one before, in the secure store. A list from a read
   that began before this moment no longer frees the place. *)
WriteRecord(p) ==
  LET t == vol[p].todo
  IN /\ t # None
     /\ sec' = [sec EXCEPT ![p] =
          [n |-> t.n, trust |-> t.trust, pend |-> t.rec, key |-> sec[p].key]]
     /\ vol' = [vol EXCEPT ![p] =
          [EmptyVol EXCEPT !.slow = NotAfterRec(vol[p].slow)]]
     /\ UNCHANGED <<srv, snap, db, net, cnt, unsaid>>

-----------------------------------------------------------------------------
(* Sending *)

IsStart(rec) == Len(rec.hash) = 1

NeedsBlob(rec) ==
  \/ IsStart(rec)
  \/ Last(rec.hash).epoch > Last(rec.exp).epoch

(* The entry of the record, with a backup made anew. A change that re-encrypts
   needs the backup it builds on. *)
CanSend(p) ==
  LET rec == sec[p].pend
  IN /\ rec # None
     /\ ~EntryLost(p)
     /\ NeedsBlob(rec) /\ ~IsStart(rec) =>
          /\ db[p].nb # None
          /\ db[p].nb.scope = Scope(rec.exp)
          /\ db[p].nb.ctr = rec.cur

RequestOf(p, id) ==
  LET rec == sec[p].pend
  IN [op |-> IF IsStart(rec) /\ rec.exp # <<>> THEN "start_over" ELSE "append",
      chain |-> rec.hash, exp |-> rec.exp, gen |-> rec.cur,
      old |-> IF IsStart(rec) THEN rec.told ELSE Bid(db[p].nb),
      phone |-> p, agreed |-> rec.agreed,
      blob |-> IF ~NeedsBlob(rec) THEN None
               ELSE IF IsStart(rec) THEN Blob(id, rec.hash, 1, 0, Dev(p))
               ELSE Blob(id, rec.hash, rec.cur + 1, db[p].nb.id, Dev(p))]

Send(p) ==
  /\ CanSend(p)
  /\ net' = net \cup {RequestOf(p, cnt.blob + 1)}
  /\ cnt' = [cnt EXCEPT !.blob = @ + 1]
  /\ UNCHANGED <<srv, snap, db, sec, vol, unsaid>>

(* The same entry for the state that the server shows now: another generation,
   or, for a start-over, another newest entry (first exception), or one that an
   earlier request expected. The person is asked again for a start-over, except
   where `Silent` says otherwise. *)
AsksAgain(blob, chain) == Silent = "empty" /\ (chain # <<>> \/ blob # None)

CanRearm(p) ==
  LET rec == sec[p].pend
      seen == vol[p].seen
      g == IF SendCurrentGen THEN Ctr(seen.blob) ELSE Max(rec.gen, Ctr(seen.blob))
  IN /\ rec # None
     /\ vol[p].todo = None
     /\ seen # None
     /\ ~EntryLost(p)
     /\ ~IsPrefix(rec.hash, seen.chain)
     /\ \/ /\ seen.chain = rec.exp
           /\ \/ g # rec.cur
              \/ Bid(seen.blob) # (IF IsStart(rec) THEN rec.told ELSE Bid(db[p].nb))
           /\ IsStart(rec) \/ sec[p].trust = None \/ db[p].nb = seen.blob
        \/ /\ IsStart(rec)
           /\ seen.chain # rec.exp
           /\ SlotFree(p, TRUE) \/ (seen.chain \in rec.was /\ seen.afterRec)

Rearm(p) ==
  LET rec == sec[p].pend
      seen == vol[p].seen
      top == Max(rec.gen, Ctr(seen.blob))
  IN /\ CanRearm(p)
     /\ sec' = [sec EXCEPT ![p].pend =
          [rec EXCEPT !.exp = seen.chain, !.gen = top,
                      !.cur = IF SendCurrentGen THEN Ctr(seen.blob) ELSE top,
                      !.told = Bid(seen.blob),
                      !.was = IF KeepsExpected = "all" /\ seen.chain # rec.exp
                              THEN @ \cup {rec.exp} ELSE @,
                      !.agreed = IF IsStart(rec) /\ AsksAgain(seen.blob, seen.chain)
                                 THEN [chain |-> seen.chain, id |-> Bid(seen.blob)]
                                 ELSE @]]
     /\ db' = IF IsStart(rec) THEN db ELSE [db EXCEPT ![p].nb = seen.blob]
     /\ vol' = [vol EXCEPT ![p].seen = NotAfterRec(@), ![p].slow = NotAfterRec(@),
                           ![p].chk = FALSE]
     /\ UNCHANGED <<srv, snap, net, cnt, unsaid>>

PutOf(p, id, ctr, prev, old) ==
  [op |-> "put", chain |-> <<>>, exp |-> <<>>, gen |-> Ctr(old), old |-> Bid(old),
   phone |-> p, agreed |-> None, blob |-> Blob(id, sec[p].trust, ctr, prev, Dev(p))]

(* An ordinary upload. *)
CanUpload(p) ==
  /\ HasKey(p)
  /\ vol[p].bad = None
  /\ Nb(p, sec[p].trust) # None

Upload(p) ==
  /\ CanUpload(p)
  /\ net' = net \cup {PutOf(p, cnt.blob + 1, db[p].nb.ctr + 1, db[p].nb.id, db[p].nb)}
  /\ cnt' = [cnt EXCEPT !.blob = @ + 1]
  /\ UNCHANGED <<srv, snap, db, sec, vol, unsaid>>

(* The own diary in the place of a refused backup, after the person agreed. *)
CanReplaceBlob(p) == vol[p].bad # None /\ HasKey(p)

ReplaceBlob(p) ==
  LET bad == vol[p].bad
      nb == Nb(p, sec[p].trust)
  IN /\ CanReplaceBlob(p)
     /\ net' = net \cup
          {PutOf(p, cnt.blob + 1, Max(bad.ctr, Ctr(nb)) + 1, PrevOf(nb, bad), bad)}
     /\ cnt' = [cnt EXCEPT !.blob = @ + 1]
     /\ vol' = [vol EXCEPT ![p].bad = None]
     /\ UNCHANGED <<srv, snap, db, sec, unsaid>>

(* The server holds nothing, or only the first part of the verified list. The
   missing entries are not a new change, so the pending place is not needed. *)
CanSendMissing(p) ==
  /\ vol[p].seen # None
  /\ HasKey(p)
  /\ db[p].chain = sec[p].trust
  /\ IsStrictPrefix(vol[p].seen.chain, sec[p].trust)

SendMissing(p) ==
  LET c == sec[p].trust
      old == vol[p].seen.blob
      nb == Nb(p, c)
      ctr == Max(Ctr(old), Ctr(nb)) + 1
  IN /\ CanSendMissing(p)
     /\ net' = net \cup
          {[op |-> "append", chain |-> c, exp |-> vol[p].seen.chain, gen |-> Ctr(old),
            old |-> Bid(old), phone |-> p, agreed |-> None,
            blob |-> Blob(cnt.blob + 1, c, ctr, PrevOf(nb, old), Dev(p))]}
     /\ cnt' = [cnt EXCEPT !.blob = @ + 1]
     /\ UNCHANGED <<srv, snap, db, sec, vol, unsaid>>

-----------------------------------------------------------------------------
(* The server *)

FitsBackup(r) == r.blob # None => Bid(srv.blob) = r.old

(* A start-over replaces nothing, or exactly what the person was told. *)
FitsAnswer(r) ==
  \/ r.agreed = None
  \/ srv = NothingStored
  \/ srv.chain = r.agreed.chain /\ Bid(srv.blob) = r.agreed.id

AdmitsWithoutName(r) ==
  /\ Ctr(srv.blob) = r.gen
  /\ IF r.op = "put"
     THEN /\ Listed(r.blob.author, srv.chain)
          /\ r.blob.scope = Scope(srv.chain)
          /\ r.blob.epoch = Last(srv.chain).epoch
          /\ r.blob.ctr > Ctr(srv.blob)
     ELSE srv.chain = r.exp

Admits(r) == AdmitsWithoutName(r) /\ (NamesBackup => FitsBackup(r))

(* The sender has another entry in the place of this one, and would refuse a list
   with it. *)
IsReplaced(r) ==
  /\ r.op # "put"
  /\ sec[r.phone].pend = None \/ sec[r.phone].pend.hash # r.chain
  /\ sec[r.phone].trust = None \/ ~IsPrefix(sec[r.phone].trust, r.chain)

(* `answered` is FALSE when the reply is lost. A refusal tells the phone only
   to read again, which it can do at any moment. *)
Arrive(r, answered) ==
  LET next == IF r.op = "put" THEN [srv EXCEPT !.blob = r.blob]
              ELSE [chain |-> r.chain, blob |-> IF r.blob = None THEN srv.blob ELSE r.blob]
      p == r.phone
  IN /\ net' = net \ {r}
     /\ IF Admits(r)
        THEN /\ srv' = next
             /\ unsaid' = unsaid
                  \cup (IF FitsBackup(r) /\ FitsAnswer(r) THEN {} ELSE {r.op})
                  \cup (IF IsReplaced(r) THEN {"replaced"} ELSE {})
             /\ vol' = IF answered THEN [vol EXCEPT ![p].seen = Snapshot(next)] ELSE vol
             /\ db' = IF answered /\ r.op = "put" /\ HasKey(p) /\ r.blob.author = Dev(p)
                      THEN [db EXCEPT ![p].nb = r.blob] ELSE db
        ELSE UNCHANGED <<srv, unsaid, vol, db>>
     /\ UNCHANGED <<snap, sec, cnt>>

-----------------------------------------------------------------------------
(* Faults *)

Crash(p) ==
  /\ vol[p] # EmptyVol
  /\ vol' = [vol EXCEPT ![p] = EmptyVol]
  /\ UNCHANGED <<srv, snap, db, sec, net, cnt, unsaid>>

LoseDatabase(p) ==
  /\ cnt.loss < MaxLoss
  /\ db' = [db EXCEPT ![p] = [chain |-> None, pend |-> None, nb |-> None]]
  /\ vol' = [vol EXCEPT ![p] = EmptyVol]
  /\ cnt' = [cnt EXCEPT !.loss = @ + 1]
  /\ UNCHANGED <<srv, snap, sec, net, unsaid>>

CopyServer ==
  /\ cnt.restore < MaxRestore
  /\ snap # srv
  /\ snap' = srv
  /\ UNCHANGED <<srv, db, sec, vol, net, cnt, unsaid>>

(* Back to the copy, or to nothing. The copy can be used more than once; after
   the last restore it is forgotten, so that equal points are one state. *)
RestoreServer ==
  /\ cnt.restore < MaxRestore
  /\ \E old \in {snap, NothingStored} : old # srv /\ srv' = old
  /\ cnt' = [cnt EXCEPT !.restore = @ + 1]
  /\ snap' = IF cnt.restore + 1 = MaxRestore THEN NothingStored ELSE snap
  /\ UNCHANGED <<db, sec, vol, net, unsaid>>

-----------------------------------------------------------------------------
(* Phase "run" *)

RoomToSend == Cardinality(net) < MaxNet /\ cnt.blob < MaxBlob

Change(p) ==
  /\ cnt.key < MaxKey
  /\ \/ /\ MayChange(p)
        /\ Len(sec[p].trust) < MaxLen
        /\ \/ BuildRotation(p, {Dev(p)}, "remove") /\ Last(sec[p].trust).devs # {Dev(p)}
           \/ BuildRotation(p, Last(sec[p].trust).devs, "phrase")
     \/ BuildStart(p)
     \/ /\ MayJoin(p)
        /\ Len(vol[p].seen.chain) < MaxLen
        /\ \E keep \in BOOLEAN : BuildJoin(p, keep)

RunPhone(p) ==
  \/ Read(p) /\ vol'[p] # vol[p]
  \/ BeginSlowRead(p)
  \/ EndSlowRead(p)
  \/ WriteChain(p)
  \/ SettleRecord(p)
  \/ VerifyBlob(p)
  \/ CheckAgain(p)
  \/ Change(p)
  \/ sec[p].n < MaxLeave + 1 /\ LeaveOldList(p)
  \/ WriteRecord(p)
  \/ Rearm(p)
  \/ RoomToSend /\ (Send(p) \/ ReplaceBlob(p) \/ SendMissing(p))
  \/ RoomToSend /\ Uploads /\ Upload(p)
  \/ Crash(p)
  \/ LoseDatabase(p)

(* A phone that has begun to store something. With `Urgent` nothing happens
   between its steps, not even a stop of the app: fewer states, and only for
   runs whose stops other runs cover. *)
IsStoring(p) == CanWriteChain(p) \/ CanSettleRecord(p) \/ vol[p].todo # None

Store(p) == WriteChain(p) \/ SettleRecord(p) \/ WriteRecord(p)

Run ==
  /\ ctl.phase = "run"
  /\ IF Urgent /\ \E p \in Phones : IsStoring(p)
     THEN Store(CHOOSE p \in Phones : IsStoring(p))
     ELSE \/ \E p \in Phones : RunPhone(p)
          \/ \E r \in net, answered \in BOOLEAN : Arrive(r, answered)
          \/ CopyServer
          \/ RestoreServer
  /\ UNCHANGED ctl

-----------------------------------------------------------------------------
(* Phase "settle" *)

BeginSettle ==
  /\ ctl.phase = "run"
  /\ ~(Urgent /\ \E p \in Phones : IsStoring(p))
  /\ OnlyReplaced => "replaced" \in unsaid
  /\ \E p \in Phones :
       ctl' = [phase |-> "settle", turn |-> p, quiet |-> 0]
  /\ net' = {}
  /\ vol' = [p \in Phones |-> EmptyVol]
  \* What no longer matters gets one value, so that equal points are one state.
  /\ snap' = NothingStored
  /\ cnt' = [key |-> MaxKey, blob |-> MaxBlob, restore |-> 0, loss |-> 0]
  /\ unsaid' = {}
  /\ UNCHANGED <<srv, db, sec>>

InStep(p) ==
  /\ sec[p].trust = srv.chain
  /\ HasKey(p)
  /\ srv.blob # None
  /\ db[p].nb = srv.blob

(* The person repeats the waiting change where the text allows it. *)
WaitsForServer(p) ==
  sec[p].pend # None /\ ~EntryLost(p) /\ sec[p].pend.exp = srv.chain

NeedsRead(p) ==
  \/ vol[p].seen = None
  \/ vol[p].seen.chain # srv.chain
  \/ vol[p].seen.blob # srv.blob
  \/ ~vol[p].seen.afterTrust
  \/ sec[p].pend # None /\ ~(vol[p].seen.afterBlob /\ vol[p].seen.afterRec)

(* The only two cases in which "settle" starts over: the server stores no list,
   or only the first part of the one the phone trusts. *)
ListIsShort(p) ==
  \/ vol[p].seen.chain = <<>>
  \/ sec[p].trust # None /\ IsStrictPrefix(vol[p].seen.chain, sec[p].trust)

(* What the app does, or offers, next; "stuck" when the text leaves nothing. A
   phone that cannot send a shortened list again, because it was removed or has
   no key, waits for the other phone once and then starts over. *)
NextStep(p) ==
  IF net # {} THEN "arrive"
  ELSE IF vol[p].todo # None THEN "record"
  ELSE IF NeedsRead(p) THEN "read"
  ELSE IF CanWriteChain(p) THEN "chain"
  ELSE IF CanSettleRecord(p) THEN "settle"
  ELSE IF sec[p].trust = srv.chain /\ HasKey(p) /\ ~InStep(p) THEN
    IF CanReplaceBlob(p) THEN "replace"
    ELSE IF CanVerifyBlob(p) THEN "verify" ELSE "stuck"
  ELSE IF WaitsForServer(p) THEN
    IF CanRearm(p) THEN "rearm"
    ELSE IF CanSend(p) /\ sec[p].pend.cur = Ctr(srv.blob) THEN "send"
    ELSE IF InStep(p) THEN "upload" ELSE "stuck"
  ELSE IF InStep(p) THEN IF SlotFree(p, FALSE) THEN "pass" ELSE "stuck"
  ELSE IF CanSendMissing(p) THEN "missing"
  ELSE IF MayJoin(p) THEN IF NeedsNewKeys(p) THEN "leave" ELSE "join"
  ELSE IF ctl.quiet = 0 /\ sec[p].trust # None THEN "pass"
  ELSE IF CanBuildStart(p) /\ ListIsShort(p) THEN "start"
  ELSE "stuck"

Pass(p) ==
  /\ ctl' = [turn |-> Other(p), quiet |-> 1,
              phase |-> IF \A q \in Phones : InStep(q) THEN "done" ELSE "settle"]
  /\ UNCHANGED <<srv, snap, db, sec, vol, net, cnt, unsaid>>

Settle ==
  /\ ctl.phase = "settle"
  /\ cnt.blob <= MaxBlob + MaxAnswers
  /\ LET p == ctl.turn
         s == NextStep(p)
     IN \/ s = "pass" /\ Pass(p)
        \/ /\ s # "pass"
           /\ \/ s = "arrive" /\ (\E r \in net : Arrive(r, TRUE))
              \/ s = "record" /\ WriteRecord(p)
              \/ s = "read" /\ Read(p)
              \/ s = "chain" /\ WriteChain(p)
              \/ s = "settle" /\ SettleRecord(p)
              \/ s = "verify" /\ VerifyBlob(p)
              \/ s = "replace" /\ ReplaceBlob(p)
              \/ s = "rearm" /\ Rearm(p)
              \/ s = "send" /\ Send(p)
              \/ s = "upload" /\ Upload(p)
              \/ s = "missing" /\ SendMissing(p)
              \/ s = "start" /\ BuildStart(p)
              \/ s = "leave" /\ LeaveOldList(p)
              \/ s = "join" /\ BuildJoin(p, CanKeep(Other(p), vol[p].seen.chain))
           /\ ctl' = [ctl EXCEPT !.quiet = IF s = "arrive" THEN 0 ELSE @]

-----------------------------------------------------------------------------
(* Both phones are listed and in step; the first backup is stored. *)
FirstChain ==
  <<Entry(1, 1, {<<A, 1>>}, <<A, 1>>, "start"),
    Entry(1, 1, {<<A, 1>>, <<B, 1>>}, <<B, 1>>, "join")>>

FirstBlob == [Blob(1, FirstChain, 1, 0, <<A, 1>>) EXCEPT !.rseq = 1]

Init ==
  /\ srv = [chain |-> FirstChain, blob |-> FirstBlob]
  /\ snap = NothingStored
  /\ db = [p \in Phones |-> [chain |-> FirstChain, pend |-> None, nb |-> FirstBlob]]
  /\ sec = [p \in Phones |-> [n |-> 1, trust |-> FirstChain, key |-> 1, pend |-> None]]
  /\ vol = [p \in Phones |-> EmptyVol]
  /\ net = {}
  /\ cnt = [key |-> 1, blob |-> 1, restore |-> 0, loss |-> 0]
  /\ unsaid = {}
  /\ ctl = [phase |-> "run", turn |-> A, quiet |-> 0]

Next == Run \/ BeginSettle \/ Settle

Spec == Init /\ [][Next]_vars

(* For the run that shows that "settle" always comes to an end. *)
SpecFair == Spec /\ WF_vars(Settle)

(* For runs that check only the states of "run". *)
SpecRun == Init /\ [][Run]_vars

-----------------------------------------------------------------------------
(* Properties, numbered as in FORMAL_VERIFICATION_REPORT.md *)

(* 1. The phone whose entry the server committed gets the epoch key without
   the phrase, from its record or its own delivery, while it is listed. *)
OwnEntryCommitted(p) ==
  \E i \in 1..Len(srv.chain) :
    /\ srv.chain[i].by[1] = p
    /\ Listed(srv.chain[i].by, srv.chain)

NoKeyLoss ==
  \A p \in Phones :
    OwnEntryCommitted(p) =>
      /\ Listed(Dev(p), srv.chain)
      /\ Accepts(p, srv.chain) \/ sec[p].key = Last(srv.chain).key

(* 2. *)
OwnEntryNotForeign ==
  \A p \in Phones :
    \/ sec[p].pend # None /\ IsPrefix(sec[p].pend.hash, srv.chain)
    \/ sec[p].trust # None /\ srv.chain # <<>> /\ IsPrefix(sec[p].trust, srv.chain)
    => Accepts(p, srv.chain)

(* 3 and 4. *)
NoDeadEnd ==
  ctl.phase = "settle" =>
    /\ cnt.key <= MaxKey + MaxAnswers
    /\ cnt.blob <= MaxBlob + MaxAnswers
    /\ NextStep(ctl.turn) # "stuck"

SettleEnds == (ctl.phase = "settle") ~> (ctl.phase = "done")

OneHistory == ctl.phase = "done" => \A p \in Phones : InStep(p)

(* 5. *)
NoStartOverUnseen == "start_over" \notin unsaid

(* 5, for the other writes that replace a stored backup: a change that begins a
   new epoch or sends missing entries again, and an upload. *)
NoChangeUnseen == "append" \notin unsaid
NoUploadUnseen == "put" \notin unsaid

(* Not a property but a question to a run with NamesBackup: does the server ever
   refuse a request only because it names another backup? It has to fail. *)
NameNeverDecides ==
  \A r \in net : AdmitsWithoutName(r) => FitsBackup(r)

(* Another entry takes the place of a waiting one only over a list that no
   request of the waiting one, still on its way, expects. *)
PlaceNotFreedEarly ==
  [][\A p \in Phones :
       /\ sec[p].pend # None
       /\ sec'[p].pend # None
       /\ sec'[p].pend.hash # sec[p].pend.hash
       => \A r \in net :
            r.phone = p /\ r.chain = sec[p].pend.hash => r.exp # sec'[p].pend.exp]_vars

(* Not promised either: the server never takes an entry that another one has
   replaced on the phone. *)
ReplacedNeverCommits == "replaced" \notin unsaid

(* A smaller space for four backups: at most two are made before the restore. *)
FewBeforeRestore ==
  ctl.phase = "run" /\ cnt.restore = 0 => cnt.blob <= 2

(* 6. A phone holds an epoch key only if an entry with that key lists it. *)
OnlyMembersHoldKeys ==
  \A p \in Phones, i \in 1..Len(srv.chain) :
    LET k == srv.chain[i].key
        lists(c) == \E j \in 1..Len(c) : c[j].key = k /\ \E d \in c[j].devs : d[1] = p
    IN sec[p].key = k => \/ lists(srv.chain)
                         \/ sec[p].trust # None /\ lists(sec[p].trust)

(* Not one of the six: the stored backup is sealed under the current key. *)
BackupFitsList ==
  srv.blob # None => srv.chain # <<>> /\ srv.blob.key = Last(srv.chain).key

=============================================================================
