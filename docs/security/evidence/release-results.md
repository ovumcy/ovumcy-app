# Results file of a release

Every release of an Ovumcy product is to carry one JSON file that says which version it is, what it
was built from, which checks ran for it and where each requirement of the pinned standards stands.
This page describes the format and the generator. No release carries a file yet, and signing is not
part of this directory: the release pipeline of each product adds it.

The file is a self-assessment by the developer. It says so in its `notice`.

| File | What it holds |
|---|---|
| `release-results.v1.schema.json` | The format. Strict: no unknown field, no field that takes free text |
| `release-products.json` | Per product: repository, where its register lives, components, standards and their scope |
| `samples/INVENTED-VALUES.release-results.v1.json` | A sample. Every value in it is invented, the requirement identifiers included |
| `scripts/security-evidence/release-results.mjs` | The generator, Node built-ins only |

One file covers one product at one release. Android and iOS get separate files.

## Two sides that never mix

**The pipeline** gives the release, the run, artifacts, component lists, check results, results of
the mapped tests and the list of documents.

**The register** is typed by people, in two files that are committed together: the evidence register
(`EVIDENCE_REGISTER.json`, same schema as here) and the requirement table below. A register that
carries a pipeline field or a computed one is refused.

**The generator** computes the rest: `level`, `rechecked`, `outdated`, `summary`, `gaps`, document
hashes, and the commits of the generator and of the register.

### Requirement table

```json
{
 "product": "web",
 "requirements": [
  {
   "standard": "ASVS",
   "id": "V0.0.2",
   "component": "web-server",
   "status": "PARTIAL",
   "assessed": { "commit": "<40 hex>", "date": "2029-12-20", "method": "internal-ai-assisted" },
   "evidence": [
    { "kind": "ci_test", "ref": "internal/api.TestExample" },
    { "kind": "recorded_run", "ref": "EV-0001" },
    { "kind": "document", "ref": "docs/limits.md#your-part-as-operator" }
   ],
   "reason": "operator_duty",
   "reason_ref": "docs/limits.md#your-part-as-operator",
   "finding_ids": [],
   "notes": "never copied into the file"
  }
 ],
 "findings": { "as_of": "2030-01-01", "open": { "critical": 0, "high": 0, "medium": 1, "low": 3, "info": 2 } }
}
```

- `assessed` says who judged the status and on what code. `null` only for a row that nobody checked.
- An evidence item is only a reference. The result, commit and date of a `ci_test` come from the
  pipeline, those of a `recorded_run` from the evidence register. A `document` has no result and
  takes the commit and date of the assessment.
- `finding_ids` and `notes` are optional and stay in the register. The table is public too:
  [PUBLICATION_POLICY.md](PUBLICATION_POLICY.md) applies to them.

| Status | Reason | Evidence |
|---|---|---|
| `PASS` | `null` | at least one test or run that passed, none with another result; a document alone is not enough |
| `FAIL` | `operator_duty`, `known_limit`, `withheld_until_fixed` | at least one item |
| `PARTIAL` | the three above, `no_environment`, `not_run` | at least one item |
| `BLOCKED` | `no_environment` | optional |
| `NOT APPLICABLE` | `out_of_scope` | optional |
| `NOT TESTED` | `not_run`, or `expired` (computed, never typed) | none |

## What is computed

`rechecked` tells whether the evidence is about this release:

- `yes`: every item is a mapped test that passed on the release commit, or a recorded run on a commit
  that differs from the release only in documents;
- `partly`: some items are;
- `no`: none is. A `document` never counts, nor does a run that ended as `blocked` or `error`.

Documents are Markdown files at the top level, under `docs/` and under `changelog.d/`, and everything
in `docs/security/evidence/`. Their changes are taken as harmless, which is wrong for a requirement
about a document itself: a recorded run that read the document would count although the document has
changed since. Such a row needs a mapped test as its evidence.

`outdated` is true when the assessment, or a recorded run the row rests on, is older than twelve
months or was made on a commit that a release of an earlier major version already contains. An
outdated `PASS` or `NOT APPLICABLE` becomes `NOT TESTED` with the reason `expired`; its evidence is
dropped and `assessed` stays, so the date of the last check is visible. A `FAIL`, `PARTIAL` or
`BLOCKED` keeps its status, reason and evidence whatever its age, because a known weakness must not
turn into "not checked".

`gaps` names what is missing: a standard without rows, a requirement in scope without a row, a check
that did not run, a component list, a document topic.

## What stops the generator

No file is written when one of these holds:

- an unknown field, a pipeline field in the register, a value of the wrong form;
- a requirement outside the product's scope, or listed twice;
- PASS without a test or run that passed, evidence that is not in the register, a run on another
  repository;
- a commit the product's repository does not know, or one with code that is not in the release. A
  rebase merge gives commits new identifiers, so record the commit on `main`, not the one of the
  branch;
- a date in the future;
- a mapped test that failed, did not run, or ran on another commit;
- a document or a heading that does not exist at the release commit or, for a document used as
  evidence, at the assessed commit;
- a tag that does not point to the release commit, or a check that ran on another commit.

A known `FAIL`, `PARTIAL`, `BLOCKED` or `NOT TESTED`, and a pipeline check with the result `fail`, do
not stop it. They are written as they are; stopping a release on them is the pipeline's job.

## Use from another repository

The generator, the schema, the catalog and the pinned standards are used together, from one commit of
ovumcy-app. Fetch that commit by its full SHA into a directory of its own, never a branch or a tag:

```bash
git init -q results-generator
git -C results-generator fetch -q --depth 1 https://github.com/ovumcy/ovumcy-app "$GENERATOR_COMMIT"
git -C results-generator checkout -q --detach FETCH_HEAD
```

The file records the commit in `generated.generator`. The generator reads it from its own checkout
and refuses to build when its files differ from that commit.

In a pull request, check the register against the code it is committed with:

```bash
node results-generator/scripts/security-evidence/release-results.mjs check \
  --product web --repo . \
  --table docs/security/evidence/RELEASE_REQUIREMENTS.json \
  --evidence docs/security/evidence/EVIDENCE_REGISTER.json
```

This does not run the mapped tests and does not look at major versions: both need a release.

In the release run, build the file:

```bash
node results-generator/scripts/security-evidence/release-results.mjs build \
  --product web --repo . \
  --table docs/security/evidence/RELEASE_REQUIREMENTS.json \
  --evidence docs/security/evidence/EVIDENCE_REGISTER.json \
  --pipeline pipeline.json --out "ovumcy-web_${TAG}_results.json"
```

`--repo` needs the full history **and all tags** (`fetch-depth: 0`). A shallow checkout is refused.
Missing tags cannot be noticed, and without them a result from an earlier major version would not
expire. The register is read from its commit, not from the working tree.

`pipeline.json` has the fields `release`, `generated` (`at`, `kind`, `supersedes`, `workflow`,
`run_url`), `artifacts`, `components` and `pipeline_checks` in the form of the schema, and two more:

```json
{
 "documents": [{ "topic": "known-limits", "path": "docs/limits.md" }],
 "test_results": [
  { "ref": "internal/api.TestExample", "result": "pass", "commit": "<40 hex>", "finished_at": "2030-01-02T08:00:00Z" }
 ]
}
```

A test result is `pass`, `fail` or `not_run`. A skipped test is `not_run`.

### Preview before the approval

With `generated.kind` set to `preview` and no artifacts, the same command builds a preview for the
person who approves the release. All other rules hold. The preview says in its `notice` that it is not
a results file, and it does not fit the published schema.

### Before signing

```bash
node results-generator/scripts/security-evidence/release-results.mjs verify \
  --file "ovumcy-web_${TAG}_results.json" --tag "$TAG" --commit "$COMMIT"
```

Sign only a file that passes. The command refuses a preview, a file that does not fit the schema, and
a file about another tag or commit.

## Changing the format

- A new optional field makes version `1.1`. A reader ignores fields it does not know.
- A removed field or a changed meaning, a new status included, makes `2.0` in a new schema file
  beside this one.
- A published file is never rewritten. A wrong one is followed by a new file with the kind
  `correction` and the sha256 of the old one in `supersedes`.
