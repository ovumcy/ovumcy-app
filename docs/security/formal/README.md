# Formal models

Models of the sync protocol v2 for the TLA+ model checker, TLC. What was checked, within which bounds, and what was not is in [FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md).

| Model | Content | Configurations |
| --- | --- | --- |
| `StateWrite.tla` | How a phone stores, sends, repeats and replaces its one pending change of the device list ("State write" in section 2.5 of the [specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md)), between two honest phones | `old-*`, `now-*`, `weak-*` |
| `HostilePhone.tla` | What a hostile phone can do that is, or was, on the list, alone or together with a server that shows any signed object | `phone-old-*`, `phone-now-*`, `phone-weak-*` |

| Name | Expected result |
| --- | --- |
| `old` | The text as it was before a correction. The checker has to find a fault; if it finds none, the model has lost its value |
| `weak` | The present text with one rule weakened. The checker has to find a fault |
| `now` | The present text. No fault is expected, except in the four questions below |

These `now` runs have to fail, because each only shows that a case occurs: `now-name-decides` (`now-name-three-backups` shows that it does not occur with fewer backups), `now-place-freed`, `now-replaced-commits` and `phone-now-fork`.

## Run a model

Needed: Java 11 or later, and `tla2tools.jar` from the [releases of TLA+](https://github.com/tlaplus/tlaplus/releases). The jar is not in this repository. The recorded results come from this one:

| Version | Size | SHA-256 |
| --- | --- | --- |
| v1.8.0, published 2026-12-27 | 4,515,185 bytes | `660e7b331afbf57249801377f8352d12d953c838bf94e1dedd6b4c42bc6766c8` |

In `docs/security/formal`, with the path of the jar in `TLA`:

```sh
java -XX:+UseParallelGC -Xmx4g -cp "$TLA" tlc2.TLC -workers 2 -metadir /tmp/tlc \
  -noGenerateSpecTE -config now-restore.cfg StateWrite.tla
```

A `phone-*` configuration goes with `HostilePhone.tla`.

`-metadir` and `-noGenerateSpecTE` keep the working files out of the repository. The first lines of each configuration say what it is for and which property has to fail, if one has to. "Model checking completed. No error has been found." is the only line that means a complete run. A run that was stopped has shown nothing about the part it did not reach.

A run that finds a fault prints the steps that lead to it. With `-workers 1` the list is the shortest one; with more workers it can be a little longer.

## Change a model

- The model follows the text and not the code. The report names the revision of the specification.
- After a change run the `old` and `weak` files first.
- A fault found in a `now` run is a question to the specification. Do not change the model to make it go away.
- A rule that a correction adds gets a switch in the model, so that the text before it can still be run. A switch with a usual value is defined in the model, and a configuration replaces it with `<-`.
- A new property gets a weakened rule that makes it fail.
