---------------------------- MODULE HostilePhone ----------------------------
(***************************************************************************)
(* What a hostile phone can do that is, or was, on the signed list of an   *)
(* account, alone or together with the server. Follows section 2.5 of      *)
(* ../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md; the assumptions    *)
(* and the bounds are in FORMAL_VERIFICATION_REPORT.md.                    *)
(*                                                                         *)
(* Cryptography is ideal. The hash of an entry is the list that ends with  *)
(* it. A key is a fresh number, and the commitment of an entry is that     *)
(* number; 0 is a key that fits no commitment. The pending record of       *)
(* "State write" is not here (StateWrite.tla has it): an honest phone      *)
(* reads, or writes, in one step.                                          *)
(*                                                                         *)
(* A and B are honest and belong to one person, who holds both. M is the   *)
(* hostile phone; it can bring further devices of its own.                 *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS
  A, B, M,           \* the phones
  None,              \* "nothing"
  MaxMoves,          \* what M may do in "run"
  MaxWork,           \* what the honest phones may do in "run", reading apart
  MaxOwn,            \* devices that M may have, the first one included
  Tricks,            \* what M may try, see the actions of M
  Full,              \* entries that a list can hold
  KeptPlaces,        \* the last places, where a device only removes
  Clock,             \* highest counter that the server takes at once
  Top,               \* the counter after which there is none
  LyingServer,       \* TRUE: the server shows any signed object that exists
  Credentials        \* TRUE: M passes the check for a change of the phrase

(* The rules. To weaken one, a configuration replaces it with `<-` and No, or
   with the name in brackets. *)
No == FALSE
Valid == "valid"
Name == "name"
Epoch == "epoch"
One == "one"
Signed == "signed"

AcceptRule == "trusted"  \* a list has to contain the trusted entry (Valid)
KeepRule == "code"       \* who joins keeps a device by its code (Name)
Commitment == TRUE       \* a key is compared with the entry
BlameRule == "sender"    \* who signed the delivery is at fault (Epoch: the entry)
TwoValues == TRUE        \* newest backup, and backup that the diary is based on
AsksToRestore == TRUE    \* a diary is replaced only after a question
SeqBound == TRUE         \* a backup names no entry beyond the list
ClockBound == TRUE       \* the server bounds a jump of the counter
Removes == "family"      \* the devices that a removed one let in go with it (One: they
                         \* stay; Signed: only those whose entry it signed itself)
PhraseToo == TRUE        \* a phrase that the removed device set goes with it
PhraseLater == FALSE     \* Yes: without the credentials the removal may go first, and
                         \* the change of such a phrase follows
LaterAsks == TRUE        \* that change asks about devices let in meanwhile
LaterFits == TRUE        \* the removal goes first only while the change has a place
Yes == TRUE

Honest == {A, B}
Other(p) == IF p = A THEN B ELSE A

VARIABLES
  srv,     \* [chain, blob, dlv, pack]: what the server stores
  made,    \* [chains, blobs, dlv, packs]: every signed object, for a lying server
  ph,      \* per honest phone: [n, trust, key, nb, base, diary, bad, wrong, gone]
  thief,   \* [know, own, moves]: keys that M knows, devices that it has
  cnt,     \* [key, blob, work]
  hist,    \* [later, faults]: keys drawn after the removal of M; broken promises
  ctl      \* [phase, turn, quiet]

vars == <<srv, made, ph, thief, cnt, hist, ctl>>

-----------------------------------------------------------------------------
(* Lists *)

Last(s) == s[Len(s)]
IsPrefix(s, t) == Len(s) <= Len(t) /\ SubSeq(t, 1, Len(s)) = s
Max(x, y) == IF x > y THEN x ELSE y
Scope(c) == c[1].key
Listed(d, c) == d \in Last(c).devs
Dev(p) == <<p, ph[p].n>>
Thieves(c) == {d \in Last(c).devs : d[1] = M}

(* The recovery key, as a signer and as the one that a key is sealed for. *)
Rec == <<"phrase", 0>>

(* `phrase` is "own" for the phrase of the person and "thief" for one that M
   chose; `newp` marks the entry that brings it. `by` is a device or Rec. *)
Entry(epoch, key, devs, phrase, newp, by) ==
  [epoch |-> epoch, key |-> key, devs |-> devs, phrase |-> phrase, newp |-> newp, by |-> by]

(* Rules 9 and 10: who may still write what. *)
HasPlace(c, removes, adds, by) ==
  /\ Len(c) < Full
  /\ Len(c) >= Full - KeptPlaces /\ by # Rec => removes /\ ~adds

(* The device that let d in: the signer of the entry, or, for an entry signed with
   a phrase, the device that set this phrase. None: the phrase of the first entry. *)
FirstAt(d, c) == CHOOSE i \in 1..Len(c) :
  d \in c[i].devs /\ \A j \in 1..(i - 1) : d \notin c[j].devs

Setter(c, i) ==
  LET set == {j \in 2..i : c[j].newp}
  IN IF set = {} THEN None ELSE c[CHOOSE j \in set : \A k \in set : k <= j].by

LetInBy(d, c) ==
  LET i == FirstAt(d, c)
  IN IF c[i].by # Rec THEN c[i].by
     ELSE IF Removes = "signed" \/ i = 1 THEN None ELSE Setter(c, i - 1)

(* Devices that the app names together with the removed ones: let in by one of
   them, or by a device that is gone. *)
RECURSIVE Family(_, _)
Family(s, c) ==
  LET more == {d \in Last(c).devs \ s :
                 LET by == LetInBy(d, c)
                 IN by # None /\ (by \in s \/ by \notin Last(c).devs)}
  IN IF more = {} THEN s ELSE Family(s \cup more, c)

(* The person removes the lost phone by its name, or, when that device is gone,
   another one that is not theirs. Asked about a device that the app names, the
   person knows the own phones. *)
RemovalOf(c) ==
  LET t == Thieves(c)
      named == IF <<M, 1>> \in t THEN {<<M, 1>>} ELSE {CHOOSE d \in t : TRUE}
  IN IF Removes = "one" THEN named ELSE {d \in Family(named, c) : d[1] = M}

(* The phrase in force was set by a device that is not listed any more, or with
   another phrase. Every phone can read this from the list, and the app shows it
   until the phrase is changed. *)
Open(c) == LET by == Setter(c, Len(c)) IN by # None /\ ~Listed(by, c)

(* An honest phone has removed a device of M in this list. *)
DropsThief(c) ==
  \E i \in 2..Len(c) :
    /\ \E d \in c[i - 1].devs : d[1] = M /\ d \notin c[i].devs
    /\ c[i].by[1] \in Honest \/ (c[i].by = Rec /\ c[i - 1].phrase = "own")

-----------------------------------------------------------------------------
(* Backups and deliveries *)

Blob(id, c, ctr, prev, rseq, by, opens, has) ==
  [id |-> id, scope |-> Scope(c), epoch |-> Last(c).epoch, key |-> Last(c).key,
   ctr |-> ctr, prev |-> prev, rseq |-> rseq, by |-> by, opens |-> opens, has |-> has]

Verdict(c, k, nb, b) ==
  LET known == nb # None /\ nb.scope = Scope(c)
  IN IF \/ b.scope # Scope(c)
        \/ b.epoch # Last(c).epoch
        \/ ~Listed(b.by, c)
        \/ SeqBound /\ b.rseq > Len(c)
     THEN "refused"
     ELSE IF known /\ (\/ b.rseq < nb.rseq
                       \/ b.ctr < nb.ctr
                       \/ b.ctr = nb.ctr /\ b.id # nb.id
                       \/ b.ctr = nb.ctr + 1 /\ b.prev # nb.id)
     THEN "refused"
     ELSE IF ~b.opens \/ b.key # k THEN "closed" ELSE "ok"

(* `at` is the list whose newest entry the delivery names. *)
Delivery(to, key, by, at) == [to |-> to, key |-> key, by |-> by, at |-> at]

Fits(d, c) ==
  /\ d # None
  /\ IsPrefix(d.at, c)
  /\ Last(d.at).epoch = Last(c).epoch

Right(d, c) == Commitment => d.key = Last(c).key

(* The entry that began the current epoch. *)
EpochSigner(c) ==
  c[CHOOSE i \in 1..Len(c) :
      /\ c[i].epoch = Last(c).epoch
      /\ i = 1 \/ c[i - 1].epoch # c[i].epoch].by

Blamed(d, c) == IF BlameRule = "sender" THEN d.by ELSE EpochSigner(c)

HoldsKey(me, c) ==
  me.key # None /\ me.key.scope = Scope(c) /\ me.key.epoch = Last(c).epoch

-----------------------------------------------------------------------------
(* An honest phone reads. *)

Accepts(me, c) ==
  \/ IsPrefix(me.trust, c)
  \/ AcceptRule = "valid" /\ Scope(c) = Scope(me.trust)

(* What the phone knows after it was shown list c, delivery d and backup b. *)
After(p, c, d, b) ==
  LET me == ph[p]
      mine == Listed(Dev(p), c)
      had == HoldsKey(me, c)
      k == IF had \/ ~Fits(d, c) \/ ~Right(d, c) THEN me.key
           ELSE [scope |-> Scope(c), epoch |-> Last(c).epoch, id |-> d.key]
      reads == HoldsKey([me EXCEPT !.key = k], c) /\ b # None
      v == IF reads THEN Verdict(c, k.id, me.nb, b) ELSE "none"
      takes == ~AsksToRestore /\ v = "ok" /\ b.id # me.base
  IN IF ~Accepts(me, c) THEN me
     ELSE IF ~mine
     THEN [me EXCEPT !.trust = c, !.wrong = None, !.bad = 0, !.gone = @ \/ DropsThief(c)]
     ELSE [me EXCEPT
            !.trust = c,
            !.key = k,
            !.wrong = IF ~had /\ Fits(d, c) /\ ~Right(d, c) THEN Blamed(d, c) ELSE None,
            !.nb = IF v = "ok" THEN b ELSE @,
            !.bad = IF v \in {"refused", "closed"} THEN b.id ELSE 0,
            !.base = IF takes THEN b.id ELSE @,
            !.diary = IF takes THEN b.has ELSE @,
            !.gone = @ \/ DropsThief(c)]

DeliveriesTo(d, set) == {x \in set : x.to = d}

(* Backups worth showing beside list c: one of another epoch or list is refused in
   any case, and that says no more than showing none. *)
BlobsBeside(c) ==
  {b \in made.blobs : b.scope = Scope(c) /\ b.epoch = Last(c).epoch} \cup {None}

Shown(p) ==
  IF LyingServer
  THEN UNION {{c} \X ({d \in DeliveriesTo(Dev(p), made.dlv) : Fits(d, c)} \cup {None})
                  \X BlobsBeside(c) : c \in made.chains}
  ELSE {srv.chain} \X
       (IF DeliveriesTo(Dev(p), srv.dlv) = {} THEN {None} ELSE DeliveriesTo(Dev(p), srv.dlv))
       \X {srv.blob}

FaultsOf(p, next) ==
  LET me == ph[p]
  IN (IF ~(me.diary \subseteq next.diary) THEN {"diary"} ELSE {})
     \cup (IF ~IsPrefix(me.trust, next.trust) THEN {"back"} ELSE {})
     \cup (IF /\ me.nb # None /\ next.nb # None
              /\ me.nb.scope = next.nb.scope
              /\ next.nb.ctr < me.nb.ctr
           THEN {"back"} ELSE {})
     \cup (IF next.wrong # None /\ next.wrong[1] # M THEN {"blame"} ELSE {})

Sync(p) ==
  \E s \in Shown(p) :
    LET next == After(p, s[1], s[2], s[3])
    IN /\ next # ph[p]
       /\ ph' = [ph EXCEPT ![p] = next]
       /\ hist' = [hist EXCEPT !.faults = @ \cup FaultsOf(p, next)
            \cup (IF next.bad # 0 /\ s[3].by[1] # M THEN {"refused"} ELSE {})]
       /\ UNCHANGED <<srv, made, thief, cnt>>

-----------------------------------------------------------------------------
(* Writing *)

(* The server stores what fits; a lying one has every object in any case. *)
Store(c, blob, dlv, pack) ==
  /\ srv' = IF LyingServer THEN srv
            ELSE [chain |-> c, blob |-> blob, dlv |-> dlv, pack |-> pack]
  /\ made' = IF LyingServer
             THEN [chains |-> made.chains \cup {c}, blobs |-> made.blobs \cup {blob},
                   dlv |-> made.dlv \cup dlv, packs |-> made.packs \cup {pack}]
             ELSE made

(* The keys that M gets out of what was sent. *)
Learns(dlv, pack) ==
  {d.key : d \in {x \in dlv : x.to[1] = M}}
  \cup (IF Last(pack.at).phrase = "thief" THEN {pack.key} ELSE {})

(* The phone knows the state of the server; a lying one says that it does. *)
InTouch(p) ==
  /\ Listed(Dev(p), ph[p].trust)
  /\ LyingServer \/ (ph[p].trust = srv.chain /\ (ph[p].nb = srv.blob \/ ph[p].bad = srv.blob.id
                                                  \/ ph[p].wrong # None))

Usable(p) == HoldsKey(ph[p], ph[p].trust) /\ ph[p].bad = 0 /\ ph[p].nb # None

Stored(p) == IF LyingServer THEN ph[p].nb ELSE srv.blob
Counter(p) == Max(Stored(p).ctr, ph[p].nb.ctr) + 1
PrevOf(p) == IF Stored(p).ctr >= ph[p].nb.ctr THEN Stored(p).id ELSE ph[p].nb.id
CanCount(p) == Counter(p) < Top

(* An entry of an honest phone that begins an epoch. Without a usable backup the
   own diary takes its place, after a question. *)
Rotate(p, drop, setsPhrase) ==
  LET me == ph[p]
      k == cnt.key + 1
      c == Append(me.trust,
             Entry(Last(me.trust).epoch + 1, k, Last(me.trust).devs \ drop,
                   IF setsPhrase THEN "own" ELSE Last(me.trust).phrase, setsPhrase, Dev(p)))
      b == Blob(cnt.blob + 1, c, Counter(p), PrevOf(p), Len(c), Dev(p), TRUE,
                IF Usable(p) THEN me.nb.has ELSE me.diary)
      dlv == {Delivery(d, k, Dev(p), c) : d \in Last(c).devs}
      pack == Delivery(Rec, k, Dev(p), c)
      gone == me.gone \/ \E d \in drop : d[1] = M
  IN /\ InTouch(p)
     /\ CanCount(p)
     /\ HasPlace(me.trust, drop # {}, FALSE, Dev(p))
     /\ Store(c, b, dlv, pack)
     /\ ph' = [ph EXCEPT ![p] = [me EXCEPT
          !.trust = c, !.wrong = None, !.bad = 0, !.nb = b, !.gone = gone,
          !.key = [scope |-> Scope(c), epoch |-> Last(c).epoch, id |-> k],
          !.base = IF ~Usable(p) \/ me.base = me.nb.id \/ ~TwoValues THEN b.id ELSE @]]
     /\ thief' = [thief EXCEPT !.know = @ \cup Learns(dlv, pack)]
     /\ hist' = [hist EXCEPT !.later =
          IF gone /\ ~(PhraseLater /\ Open(c)) THEN @ \cup {k} ELSE @]
     /\ cnt' = [cnt EXCEPT !.key = k, !.blob = @ + 1, !.work = @ + 1]

CanRemove(p) == InTouch(p) /\ Thieves(ph[p].trust) # {} /\ CanCount(p)
                /\ HasPlace(ph[p].trust, TRUE, FALSE, Dev(p))

SetsPhrase(p, drop) ==
  PhraseToo /\ LET by == Setter(ph[p].trust, Len(ph[p].trust))
               IN by # None /\ (by \in drop \/ ~Listed(by, ph[p].trust))

Remove(p) ==
  /\ CanRemove(p)
  /\ LET drop == RemovalOf(ph[p].trust) IN Rotate(p, drop, SetsPhrase(p, drop))

(* The credentials are not at hand: the device goes, the phrase stays for now. The
   change needs an entry of its own later, and not one of the kept places. *)
RemoveFirst(p) ==
  /\ PhraseLater
  /\ CanRemove(p)
  /\ LaterFits => Len(ph[p].trust) + 1 < Full - KeptPlaces
  /\ LET drop == RemovalOf(ph[p].trust)
     IN SetsPhrase(p, drop) /\ Rotate(p, drop, FALSE)

(* A change that closes an open point also asks about the devices that the app
   names, as a removal does. *)
ChangePhrase(p) ==
  LET c == ph[p].trust
  IN Rotate(p, IF PhraseLater /\ LaterAsks /\ Open(c)
               THEN {d \in Family({}, c) : d[1] = M} ELSE {}, TRUE)

(* The own diary over the newest backup: without a question only when the diary
   is based on that backup. *)
Put(p, asked) ==
  LET me == ph[p]
      b == Blob(cnt.blob + 1, me.trust, Counter(p), PrevOf(p), Len(me.trust), Dev(p), TRUE, me.diary)
  IN /\ InTouch(p)
     /\ HoldsKey(me, me.trust)
     /\ me.nb # None
     /\ CanCount(p)
     /\ asked \/ (me.bad = 0 /\ me.base = me.nb.id)
     /\ IF LyingServer THEN made' = [made EXCEPT !.blobs = @ \cup {b}] /\ srv' = srv
        ELSE srv' = [srv EXCEPT !.blob = b] /\ made' = made
     /\ ph' = [ph EXCEPT ![p] = [me EXCEPT !.nb = b, !.base = b.id, !.bad = 0]]
     /\ hist' = [hist EXCEPT !.faults =
          IF ~asked /\ ~(me.nb.has \subseteq me.diary) THEN @ \cup {"backup"} ELSE @]
     /\ cnt' = [cnt EXCEPT !.blob = @ + 1, !.work = @ + 1]
     /\ UNCHANGED thief

(* The newest backup in the place of the own diary, after a question. *)
Restore(p) ==
  LET me == ph[p]
  IN /\ InTouch(p)
     /\ Usable(p)
     /\ me.base # me.nb.id
     /\ ph' = [ph EXCEPT ![p].diary = me.nb.has, ![p].base = me.nb.id]
     /\ cnt' = [cnt EXCEPT !.work = @ + 1]
     /\ UNCHANGED <<srv, made, thief, hist>>

(* A new record in the diary. *)
WriteDiary(p) ==
  /\ p \notin ph[p].diary
  /\ ph' = [ph EXCEPT ![p].diary = @ \cup {p}]
  /\ cnt' = [cnt EXCEPT !.work = @ + 1]
  /\ UNCHANGED <<srv, made, thief, hist>>

(* Joining with the phrase, as a new device. The codes of the kept phones are
   scanned: the list has to contain what they trust. *)
CanKeep(q, c) == IsPrefix(ph[q].trust, c) /\ Listed(Dev(q), c)

MayKeep(p, c) ==
  (IF CanKeep(Other(p), c) THEN {Dev(Other(p))} ELSE {})
  \cup (IF KeepRule = "name" THEN Thieves(c) ELSE {})

JoinOver(c, pack) ==
  /\ Last(c).phrase = "own"
  /\ Len(c) < Full
  /\ Fits(pack, c)

(* Not a member: removed, or shown a list that does not contain the trusted one. *)
Outside(p, c) == ~IsPrefix(ph[p].trust, c) \/ ~Listed(Dev(p), c)

Join(p, c, pack, b, keep) ==
  LET me == ph[p]
      id == <<p, me.n + 1>>
      right == Right(pack, c)
      opens == right /\ b # None /\ Verdict(c, pack.key, None, b) = "ok"
      adds == keep = Last(c).devs /\ opens
      k == IF adds THEN Last(c).key ELSE cnt.key + 1
      new == Append(c, Entry(IF adds THEN Last(c).epoch ELSE Last(c).epoch + 1, k,
                             keep \cup {id}, "own", FALSE, Rec))
      nb == IF adds THEN b
            ELSE Blob(cnt.blob + 1, new, (IF b = None THEN 0 ELSE b.ctr) + 1,
                      IF b = None THEN 0 ELSE b.id, Len(new), id, TRUE,
                      IF opens THEN b.has ELSE me.diary)
      dlv == IF adds THEN {Delivery(id, k, id, new)}
             ELSE {Delivery(d, k, id, new) : d \in keep \cup {id}}
      pk == IF adds THEN pack ELSE Delivery(Rec, k, id, new)
  IN /\ Outside(p, c)
     /\ JoinOver(c, pack)
     /\ IF b = None THEN TRUE ELSE b.ctr + 1 < Top
     /\ Store(new, nb, IF adds /\ ~LyingServer THEN srv.dlv \cup dlv ELSE dlv, pk)
     /\ ph' = [ph EXCEPT ![p] =
          [n |-> me.n + 1, trust |-> new, nb |-> nb, bad |-> 0, wrong |-> None,
           key |-> [scope |-> Scope(new), epoch |-> Last(new).epoch, id |-> k],
           base |-> IF opens THEN 0 ELSE nb.id, diary |-> me.diary, gone |-> TRUE]]
     /\ thief' = [thief EXCEPT !.know = @ \cup Learns(dlv, pk)]
     /\ hist' = [later |-> IF adds THEN hist.later ELSE hist.later \cup {k},
                 faults |-> hist.faults \cup
                   \* a backup that does not open looks like a wrong phrase
                   (IF right /\ pack.key # Last(c).key THEN {"phrase"} ELSE {}) \cup
                   (IF ~right /\ Blamed(pack, c)[1] # M THEN {"blame"} ELSE {})]
     /\ cnt' = [key |-> IF adds THEN cnt.key ELSE k, blob |-> cnt.blob + 1, work |-> cnt.work + 1]

(* A new list with a new phrase and the own diary. *)
StartOver(p) ==
  LET me == ph[p]
      id == <<p, me.n + 1>>
      k == cnt.key + 1
      new == <<Entry(1, k, {id}, "own", TRUE, Rec)>>
      nb == Blob(cnt.blob + 1, new, 1, 0, 1, id, TRUE, me.diary)
  IN /\ Store(new, nb, {Delivery(id, k, id, new)}, Delivery(Rec, k, id, new))
     /\ ph' = [ph EXCEPT ![p] =
          [n |-> me.n + 1, trust |-> new, nb |-> nb, bad |-> 0, wrong |-> None,
           key |-> [scope |-> k, epoch |-> 1, id |-> k],
           base |-> nb.id, diary |-> me.diary, gone |-> TRUE]]
     /\ hist' = [hist EXCEPT !.later = @ \cup {k}]
     /\ cnt' = [key |-> k, blob |-> cnt.blob + 1, work |-> cnt.work + 1]
     /\ UNCHANGED thief

-----------------------------------------------------------------------------
(* The hostile phone *)

(* Lists that M can continue, and with which signature. *)
Lists == IF LyingServer THEN made.chains ELSE {srv.chain}
Signers(c) == Thieves(c) \cup (IF Last(c).phrase = "thief" THEN {Rec} ELSE {})

(* A backup as M wants it: with nothing in it, or one that does not open. The
   newest one, sealed again, needs the key. *)
Contents(c) ==
  {[opens |-> TRUE, has |-> IF srv.blob.key \in thief.know THEN srv.blob.has ELSE {}]}
  \cup (IF "blob" \in Tricks THEN {[opens |-> FALSE, has |-> {}], [opens |-> TRUE, has |-> {}]}
        ELSE {})

(* An entry that begins an epoch: it removes devices, sets a phrase of M, or only
   changes the key. M chooses who gets the right key. *)
HostileEpoch ==
  \E c \in Lists : \E by \in Signers(c) :
  \E drop \in SUBSET (Last(c).devs \ {by}) : \E sets \in BOOLEAN :
    LET k == cnt.key + 1
        new == Append(c, Entry(Last(c).epoch + 1, k, Last(c).devs \ drop,
                               IF sets THEN "thief" ELSE Last(c).phrase, sets, by))
        owns == {d \in Last(new).devs : d[1] # M}
        \* a delivery is signed by a device, also when the entry is not
        from == IF by # Rec THEN by
                ELSE IF Thieves(new) = {} THEN None ELSE CHOOSE d \in Thieves(new) : TRUE
    IN /\ drop # {} => "drop" \in Tricks
       /\ sets => "phrase" \in Tricks /\ (Credentials \/ LyingServer)
       /\ Last(new).devs # {} /\ from # None
       /\ HasPlace(c, drop # {}, FALSE, by)
       /\ srv.blob.ctr + 1 < Top
       /\ \E cheated \in (IF "key" \in Tricks THEN SUBSET owns ELSE {{}}) :
          \E packKey \in (IF "pack" \in Tricks THEN {k, 0} ELSE {k}) :
          \E x \in Contents(c) :
            Store(new,
                  Blob(cnt.blob + 1, new, srv.blob.ctr + 1, srv.blob.id, Len(new), from,
                       x.opens, x.has),
                  {Delivery(d, IF d \in cheated THEN 0 ELSE k, from, new) : d \in Last(new).devs},
                  Delivery(Rec, packKey, from, new))
       /\ thief' = [thief EXCEPT !.know = @ \cup {k}, !.moves = @ + 1]
       /\ cnt' = [cnt EXCEPT !.key = k, !.blob = @ + 1]
       /\ UNCHANGED <<ph, hist>>

(* An entry that lets in a further device of M. *)
HostileAdd ==
  /\ "add" \in Tricks
  /\ thief.own < MaxOwn
  /\ \E c \in Lists : \E by \in Signers(c) :
       LET id == <<M, thief.own + 1>>
           new == Append(c, [Last(c) EXCEPT !.devs = @ \cup {id}, !.by = by, !.newp = FALSE])
           from == IF by = Rec THEN id ELSE by
           d == Delivery(id, Last(c).key, from, new)
       IN /\ HasPlace(c, FALSE, TRUE, by)
          /\ Last(c).key \in thief.know \/ Last(c).phrase = "thief"
          /\ IF LyingServer
             THEN made' = [made EXCEPT !.chains = @ \cup {new}, !.dlv = @ \cup {d}] /\ srv' = srv
             ELSE srv' = [srv EXCEPT !.chain = new, !.dlv = @ \cup {d}] /\ made' = made
          /\ thief' = [know |-> thief.know \cup {Last(c).key}, own |-> thief.own + 1,
                       moves |-> thief.moves + 1]
          /\ UNCHANGED <<ph, cnt, hist>>

(* A delivery with a useless key beside a genuine entry that lists M. The honest
   server takes deliveries only together with an entry. *)
HostileDelivery ==
  /\ LyingServer
  /\ "key" \in Tricks
  /\ \E c \in Lists : \E by \in Thieves(c) : \E d \in Last(c).devs \cup {Rec} :
       LET x == Delivery(d, 0, by, c)
       IN /\ d = Rec \/ d[1] # M
          /\ made' = IF d = Rec THEN [made EXCEPT !.packs = @ \cup {x}]
                     ELSE [made EXCEPT !.dlv = @ \cup {x}]
          /\ made' # made
          /\ thief' = [thief EXCEPT !.moves = @ + 1]
          /\ UNCHANGED <<srv, ph, cnt, hist>>

(* A backup alone: the counter goes far ahead, or the backup names an entry beyond
   the list, or a wrong one before it. *)
HostilePut ==
  /\ Tricks \cap {"blob", "counter", "seq", "prev"} # {}
  /\ \E c \in Lists : \E by \in Thieves(c) : \E x \in Contents(c) :
     \E ctr \in {srv.blob.ctr + 1} \cup
                (IF "counter" \in Tricks THEN {IF ClockBound THEN Clock ELSE Top - 1} ELSE {}) :
     \E rseq \in {Len(c)} \cup (IF "seq" \in Tricks THEN {Full + 1} ELSE {}) :
     \E prev \in {srv.blob.id} \cup (IF "prev" \in Tricks THEN {0} ELSE {}) :
       LET b == Blob(cnt.blob + 1, c, ctr, prev, rseq, by, x.opens, x.has)
       IN /\ ctr > srv.blob.ctr
          /\ ctr < Top
          /\ Last(c).key \in thief.know
          /\ IF LyingServer THEN made' = [made EXCEPT !.blobs = @ \cup {b}] /\ srv' = srv
             ELSE srv' = [srv EXCEPT !.blob = b] /\ made' = made
  /\ cnt' = [cnt EXCEPT !.blob = @ + 1]
  /\ thief' = [thief EXCEPT !.moves = @ + 1]
  /\ UNCHANGED <<ph, hist>>

-----------------------------------------------------------------------------
(* Phase "run". What the diaries hold is left to the runs with an honest server. *)

Work(p) ==
  \/ Remove(p)
  \/ RemoveFirst(p)
  \/ ChangePhrase(p)
  \/ Put(p, FALSE)
  \/ /\ ~LyingServer
     /\ \/ WriteDiary(p)
        \/ Restore(p)
        \/ Put(p, TRUE) /\ (ph[p].bad # 0 \/ ph[p].base # ph[p].nb.id)
  \/ \E s \in (IF LyingServer
               THEN UNION {{c} \X {k \in made.packs : Fits(k, c)} \X BlobsBeside(c)
                           : c \in made.chains}
               ELSE {<<srv.chain, srv.pack, srv.blob>>}) :
       \E keep \in SUBSET MayKeep(p, s[1]) : Join(p, s[1], s[2], s[3], keep)

Run ==
  /\ ctl.phase = "run"
  /\ \/ \E p \in Honest : Sync(p) \/ (cnt.work < MaxWork /\ Work(p))
     \/ /\ thief.moves < MaxMoves
        /\ HostileEpoch \/ HostileAdd \/ HostileDelivery \/ HostilePut
  /\ UNCHANGED ctl

-----------------------------------------------------------------------------
(* Phase "settle": M stops, the server is honest, and the person sets things right
   on both phones in turn. *)

BeginSettle ==
  /\ ctl.phase = "run"
  /\ ~LyingServer
  /\ \E p \in Honest : ctl' = [phase |-> "settle", turn |-> p, quiet |-> 0]
  \* What no longer matters gets one value, so that equal points are one state.
  /\ thief' = [know |-> {}, own |-> 0, moves |-> 0]
  /\ hist' = [later |-> {}, faults |-> {}]
  /\ cnt' = [cnt EXCEPT !.work = 0]
  /\ UNCHANGED <<srv, made, ph>>

Mine(p) == CHOOSE d \in DeliveriesTo(Dev(p), srv.dlv) \cup {None} :
             DeliveriesTo(Dev(p), srv.dlv) # {} => d # None

NextStep(p) ==
  LET me == ph[p]
      c == srv.chain
  IN IF After(p, c, Mine(p), srv.blob) # me THEN "sync"
     ELSE IF Outside(p, c)
     THEN IF JoinOver(c, srv.pack) /\ srv.blob.ctr + 1 < Top THEN "join" ELSE "start"
     ELSE IF ~InTouch(p) THEN "stuck"
     ELSE IF Thieves(c) # {} THEN IF CanRemove(p) THEN "remove" ELSE "start"
     ELSE IF Last(c).phrase # "own"
     THEN IF CanCount(p) /\ HasPlace(c, FALSE, FALSE, Dev(p)) THEN "phrase" ELSE "start"
     ELSE IF ~HoldsKey(me, c) THEN "stuck"
     ELSE IF me.bad # 0 THEN IF CanCount(p) THEN "replace" ELSE "start"
     ELSE "pass"

InStep(p) ==
  /\ ph[p].trust = srv.chain
  /\ Listed(Dev(p), srv.chain)
  /\ HoldsKey(ph[p], srv.chain)
  /\ ph[p].key.id = Last(srv.chain).key
  /\ ph[p].nb = srv.blob

Settle ==
  /\ ctl.phase = "settle"
  /\ cnt.work <= 8
  /\ LET p == ctl.turn
         s == NextStep(p)
     IN IF s = "pass"
        THEN /\ ctl' = [turn |-> Other(p), quiet |-> 1,
                        phase |-> IF \A q \in Honest : InStep(q) THEN "done" ELSE "settle"]
             /\ UNCHANGED <<srv, made, ph, thief, cnt, hist>>
        ELSE /\ \/ s = "sync" /\ Sync(p)
                \/ s = "remove" /\ Remove(p)
                \/ s = "phrase" /\ ChangePhrase(p)
                \/ s = "replace" /\ Put(p, TRUE)
                \/ s = "join" /\ Join(p, srv.chain, srv.pack, srv.blob,
                                      IF CanKeep(Other(p), srv.chain)
                                      THEN {Dev(Other(p))} ELSE {})
                \/ s = "start" /\ StartOver(p)
             /\ UNCHANGED ctl

-----------------------------------------------------------------------------
FirstChain ==
  <<Entry(1, 1, {<<A, 1>>}, "own", TRUE, Rec),
    Entry(1, 1, {<<A, 1>>, <<B, 1>>}, "own", FALSE, Rec),
    Entry(1, 1, {<<A, 1>>, <<B, 1>>, <<M, 1>>}, "own", FALSE, Rec)>>

FirstBlob == Blob(1, FirstChain, 1, 0, 1, <<A, 1>>, TRUE, {"old"})
FirstDeliveries == {Delivery(<<p, 1>>, 1, <<p, 1>>, FirstChain) : p \in {A, B, M}}
FirstPack == Delivery(Rec, 1, <<A, 1>>, SubSeq(FirstChain, 1, 1))

Init ==
  /\ srv = [chain |-> FirstChain, blob |-> FirstBlob, dlv |-> FirstDeliveries,
            pack |-> FirstPack]
  /\ made = IF LyingServer
            THEN [chains |-> {SubSeq(FirstChain, 1, i) : i \in 1..3}, blobs |-> {FirstBlob},
                  dlv |-> FirstDeliveries, packs |-> {FirstPack}]
            ELSE [chains |-> {}, blobs |-> {}, dlv |-> {}, packs |-> {}]
  /\ ph = [p \in Honest |->
       [n |-> 1, trust |-> FirstChain, key |-> [scope |-> 1, epoch |-> 1, id |-> 1],
        nb |-> FirstBlob, base |-> 1, diary |-> {"old"}, bad |-> 0, wrong |-> None,
        gone |-> FALSE]]
  /\ thief = [know |-> {1}, own |-> 1, moves |-> 0]
  /\ cnt = [key |-> 1, blob |-> 1, work |-> 0]
  /\ hist = [later |-> {}, faults |-> {}]
  /\ ctl = [phase |-> "run", turn |-> A, quiet |-> 0]

Next == Run \/ BeginSettle \/ Settle

Spec == Init /\ [][Next]_vars
SpecFair == Spec /\ WF_vars(Settle)
SpecRun == Init /\ [][Run]_vars

-----------------------------------------------------------------------------
(* Properties *)

(* H1. After an honest phone has removed the lost one, or seen the removal, M does
   not get a key that this phone draws. With PhraseLater a key drawn while the point
   is open is left out: the app says that the phrase still opens the diary. *)
LaterKeysStaySecret == hist.later \cap thief.know = {}

(* H2. No diary and no backup is replaced without a question where it would lose
   records. *)
NothingLostUnasked == hist.faults \cap {"diary", "backup"} = {}

(* H3. From every reached state each phone has a next step, the steps end, and a
   phone that is still listed never has to start over. *)
WayOn ==
  ctl.phase = "settle" =>
    /\ cnt.work <= 8
    /\ NextStep(ctl.turn) # "stuck"

ListedNeverStartsOver ==
  ctl.phase = "settle" /\ NextStep(ctl.turn) = "start" => Outside(ctl.turn, srv.chain)

SettleEnds == (ctl.phase = "settle") ~> (ctl.phase = "done")

(* H4. A wrong key is blamed on its sender: never on an honest phone, and never on
   the phrase. The sender is still listed, so it can be removed. *)
BlameIsRight == hist.faults \cap {"blame", "phrase"} = {}

BlamedCanBeRemoved ==
  \A p \in Honest : ph[p].wrong # None => Listed(ph[p].wrong, ph[p].trust)

(* H5. A phone never goes back behind what it has verified. *)
NeverGoesBack == "back" \notin hist.faults

(* H6. While the server is honest, no backup of an honest phone is refused. *)
HonestBackupsPass == "refused" \notin hist.faults

(* Questions, which have to fail: each shows that the case is reached. *)
NeverWrongKey == \A p \in Honest : ph[p].wrong = None
NeverRefused == \A p \in Honest : ph[p].bad = 0
NeverForked ==
  \/ IsPrefix(ph[A].trust, ph[B].trust)
  \/ IsPrefix(ph[B].trust, ph[A].trust)

=============================================================================
