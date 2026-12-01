# Knowledge management standard

This standard defines how humans and agents read, add, update, review, move,
deprecate, and generate MDK knowledge. It applies to every knowledge module,
while domain schemas and validators add stricter rules where needed.

The [manifest](../manifest#knowledge-structure) defines the knowledge boundary.
This standard owns the detailed maintenance contract. The layout identifier
remains `knowledgeVersion: "0.4"`; it is independent of the manifest version.

## Authority and audiences

`knowledge/` is the canonical MDK retrieval layer for reusable,
evidence-backed Mezo facts. Canonical means maintained owner; it does not mean
that a record proves itself. The evidence cited by a claim remains the proof
for the scope it establishes.

Humans and agents use the same facts and lifecycle:

| Need                            | Start here                  | Responsibility                                     |
| ------------------------------- | --------------------------- | -------------------------------------------------- |
| Understand a domain             | module `README.md`          | Purpose, subjects, relevant limits, and next steps |
| Find machine-readable content   | module `index.json`         | Stable resource IDs and physical resolution        |
| Learn maintenance policy        | this standard               | Human-neutral repository workflow                  |
| Receive automatic agent rules   | `knowledge/AGENTS.md`       | Short subtree constraints and routing              |
| Perform repeated maintenance    | knowledge and domain skills | Agent procedures, not facts                        |
| Check record shape              | JSON Schema                 | Local structural contract                          |
| Check meaning and relationships | semantic validator          | Cross-record and domain invariants                 |

Follow the [knowledge README standard](documentation.md#knowledge-readmes) for explanation, navigation,
human/agent separation, and references. Human maintenance follows the
[authoring guide](../guides/KNOWLEDGE_AUTHORING.md). Skills route agents through
this policy without copying it or the protocol facts.

## Universal module contract

Every knowledge module requires:

```text
README.md    human entry point
index.json   machine entry point and physical resolver
```

Add only the role directories the module actually needs:

```text
records/     canonical machine-readable facts
sources/     source catalogs and pinned source metadata
evidence/    bounded observations and reproductions
fixtures/    deterministic test and validation inputs
schema/      domain structural schemas
review/      candidates, gaps, conflicts, and review packets
artifacts/   canonical raw inputs that are not record envelopes, such as ABIs
generated/   derived output only when it must be colocated with the module
```

The organization is universal by **role**, not by identical content. Networks,
contracts, protocols, workflows, and troubleshooting may define different
record kinds inside the contract. Do not create empty role directories.

Most JSON therefore leaves the module root, but the goal is not a `json/`
bucket. `records/model.json` and `evidence/probe.json` have different authority
even though both are JSON. `index.json` intentionally remains at the root so a
human or tool can find the module without guessing. `README.md` is the only
required Markdown root document; review Markdown belongs in `review/` when it
is not necessary for basic orientation.

### Resource roles

Every maintained content file, excluding the required `README.md` and
`index.json` control files and any applicable `AGENTS.md`, is indexed with a
stable resource ID and one role:

- `canonical-record` — maintained facts queried by consumers;
- `source-catalog` — authoritative-source identity and what each source can
  establish;
- `evidence` — bounded observations or reproductions;
- `fixture` — deterministic input used to test behavior or validation;
- `schema` — structural contract;
- `review` — non-canonical candidates, gaps, conflicts, and decisions awaiting
  promotion;
- `artifact` — canonical raw input such as an ABI or source bundle;
- `generated` — reproducible projection of indexed canonical inputs.

A file has one primary role. If one file appears to need two roles, split it or
choose the owner whose lifecycle actually governs it.

The contract was checked against the repository's domain shapes:

| Domain shape    | v0.4 specialization                                                       |
| --------------- | ------------------------------------------------------------------------- |
| Networks        | Chain and endpoint records; short-lived probe evidence                    |
| Contracts       | Deployment records plus ABI/source-bundle `artifacts/`                    |
| Protocols       | Semantic/model records, governed-state evidence, and calculation fixtures |
| Workflows       | Lifecycle/requirement records and end-to-end observation evidence         |
| Troubleshooting | Issue records, reproduction evidence, and review-only unresolved leads    |

These differences extend record kinds and semantic checks; they do not require
different human, index, evidence, lifecycle, or stable-reference contracts.

## Common record envelope

Every v0.4 maintained JSON record, module index included, uses the common
envelope. Raw artifacts, JSON Schemas, and generated outputs are exempt because
their formats have separate owners.

| Field           | Meaning                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `schemaVersion` | Positive integer version of that record kind                                                                 |
| `kind`          | Stable machine-readable record kind                                                                          |
| `id`            | Stable identity within the owning module                                                                     |
| `owner`         | Team/domain responsible for maintenance                                                                      |
| `status`        | Evidence maturity: `candidate`, `unverified`, `verified`, `conflicting`, or `superseded`                     |
| `supportStatus` | MDK promise: `none`, `proposed`, `supported`, `historical`, or `deprecated`                                  |
| `reviewStatus`  | Approval: `unreviewed`, `pending-architecture-review`, `pending-qualified-review`, `accepted`, or `rejected` |
| `verifiedAt`    | Last completed evidence check, or `null` when not verified                                                   |
| `reviewAfter`   | Freshness/review trigger, or `null` when governed another way                                                |
| `scope`         | Explicit networks, versions, deployments, blocks, or other applicability                                     |
| `limitations`   | What must not be inferred from the record                                                                    |

The three status fields are independent. In particular, `verified` does not
mean `supported`, and `accepted` review does not waive a future freshness
check. A semantic validator must reject impossible combinations, such as
`status: verified` with no `verifiedAt`, when the domain contract requires a
timestamp.

The [reader's guide to evidence, review, and support](../../knowledge/README.md#evidence-review-and-support)
explains these distinctions in plain language. [Qualified human review](../../CONTRIBUTING.md#qualified-human-review)
defines reviewer expectations. Keep these shared explanations in their owners;
module READMEs describe the consequences for their subject and route exact
operation availability to package documentation.

`schemaVersion` versions a record kind. The module index separately declares
`knowledgeVersion: "0.4"`, which identifies this repository-wide layout and
coordination contract.

The executable common shapes are in `knowledge/schema/v0.4/`. Domain record
schemas may add fields and narrower enums but must not redefine these fields
with conflicting meanings.

## Indexes and logical references

The module index declares:

- `knowledgeVersion: "0.4"` and `kind: knowledge-module-index`;
- a stable `moduleId` equal to its envelope `id`;
- one resource entry for every maintained module resource;
- named structural, semantic, generation, or drift checks.

A resource containing multiple addressable records declares both `recordIds`
and `recordCollectionPointer`. The pointer identifies the array containing
those records, such as `/records`, `/sources`, or `/observations`. A resource
whose root object is the addressed record declares `recordIds` without a
collection pointer. This keeps resolution explicit without forcing every
domain to rename its established collection field.

Resource IDs are stable even when paths change. A logical reference has:

```json
{
  "moduleId": "networks",
  "resourceId": "network-records",
  "recordId": "mezo-mainnet",
  "pointer": "/values/evmChainId"
}
```

`recordId` and `pointer` are optional. The pointer follows RFC 6901. Resolve the
module and resource through indexes before reading a path. `recordId` selects
the root record or an indexed collection item; `pointer` is then evaluated
relative to that selected record. Never use a relative file path as a
cross-domain identity. Repository paths may still appear inside evidence
locators when the path is part of the pinned artifact description.

Module and resource IDs use the conservative lowercase path-like grammar.
Record IDs additionally permit `@` and `#` as stable domain delimiters, for
example `musd.token@mezo-mainnet` and a later `#deployment-key` suffix. These
characters are part of record identity; they do not alter module/resource
resolution.

When moving a file, keep its stable IDs, update its index mapping, repair
legacy path-based references, and run reference checks. A move is not a reason
to change the fact or silently refresh its verification timestamp.

### Economic relationship collections

Economic relationships belong to the domain that owns their accounting or
authority rule. Index them as `economic-relationship-collection` canonical
records with stable per-domain record IDs and `/records` as the collection
pointer. The common [relationship schema](../../knowledge/schema/v0.4/economic-relationships.schema.json)
defines endpoints, quantity categories, accounting ownership, basis references
and qualification. Endpoint labels name economic actors or positions; their
logical references point to the model that explains them. Labels do not create
another deployment or token registry.

Keep asset movements, receipt claims, voting influence and authority distinct.
Reference formulas, units, addresses, rates and detailed conditions in their
existing owners. Classify a relationship as a recorded model, published
description or unqualified gap; this classification does not override its
collection's review state or the cited evidence's generation and freshness.
An unqualified relationship needs an explicit owned limitation, not an invented
deployment. Candidate collections stay candidates until their required review.

The root generated relationship reference composes these owners without owning
their economic facts. Its table is a coverage and retrieval surface; the human
economic explanation supplies context. Economic cycles are valid and have no
effect on package dependency rules. Semantic validation checks references,
ownership and quantity categories; it does not prove source truth, conservation
of a live balance, completeness of the whole economy or current SDK support.

## Structural and semantic validation

A deployment record can contain a valid-looking reference to an ABI that
belongs to a different contract. Checking that record takes two kinds of validation.

1. JSON Schema checks local shape: required fields, data types, enums, and
   simple formats.
2. Semantic validators check relationships and evidence: uniqueness across
   files, logical-reference resolution, digests, bytecode identity, activation
   ranges, time comparisons, evidence sufficiency, domain invariants, and
   generated drift.

The dependency-free repository conformance check is:

```bash
node scripts/checks/validate-knowledge-structure.ts
```

It validates every v0.4 index it finds. Use `--module <module-id>` for one
module and `--require-all-v0.4` for the required repository-wide production
gate. The validator rejects unindexed maintained files and unresolved generated
references.

The conformance check does not replace domain validators. Run every check named
by the module index plus relevant repository validators. Passing validation
does not supply missing evidence, review, or a support promise.

The contract's five-domain fixture and negative cases run with:

```bash
node scripts/tests/test-knowledge-structure.ts
```

## Human maintenance workflows

### Read or use knowledge

1. Identify the requested claims, material unknowns and useful first-answer depth.
   Classify each claim as an explanation, historical fact, current observation,
   or execution prerequisite. Apply [contribution scope](../../CONTRIBUTING.md#before-starting)
   before setup; a question does not itself require a numbered task or written plan.
2. Choose the owning domain. For human orientation, start at `knowledge/README.md`.
   For a focused lookup, use the known module or discover it through the catalog.
3. Resolve resources through the module index. Agents use the relevant skill
   and `pnpm context` catalog/search to select resources without loading entire
   indexes or references.
4. Read only the records, fields, and evidence needed for the question. Include
   the selected resource's scope and limitations when interpreting a field.
5. Check status, support, review, freshness, scope, and limitations before use.
6. Follow the cited evidence for any protocol-sensitive decision, then stop once
   each requested claim has sufficient support or a clearly stated gap.

Knowledge READMEs explain subjects for humans; they are optional context for a
routine agent lookup. Read them when editing or reviewing the page, when their
explanation helps answer the task, or when the selected sources leave essential
context unclear. Agent instructions route retrieval; they do not replace the
facts and evidence in the selected resources. This distinction applies to
knowledge READMEs, not package documentation that defines supported APIs.

For whole-system questions, start with
[how Mezo's Bitcoin economy fits together](../architecture/mezo-economic-system-composition.md),
then follow the relevant domain owners. Explain the economic relationships before
the SDK coverage limits. The map is a sourced explanation, not a second fact
registry. Keep published design, observed deployment behavior, and supported
operations distinct. Module/catalog completeness describes maintained resources;
it does not prove that every Mezo asset, bridge route, or economic relationship
has been indexed. Report and resolve the specific coverage gap instead of
treating missing records or unsupported APIs as absent protocol functionality.

Reuse previously loaded, unchanged instructions, command syntax and evidence.
A cross-reference is a pointer, not a requirement to restart setup or reload a
manual. Read only missing or changed sections; a failed heading lookup calls for
heading discovery, not a guessed replacement. Maintenance verification applies
when maintaining or re-verifying inputs, not to every lookup.

When an interpretation changes the product, network or integration path, state
the assumption and ask for the material input while continuing independent work.
An ambiguous integration question starts with the conditional path and smallest
verified public entrypoint. Expand into implementation, writer composition or
additional domains when the request or supplied context needs them. Uncertainty
does not justify a blanket refusal or an unsolicited full implementation.

Discover paths from catalog results or file listing, collection shapes from
indexes/schema, and exact methods, overloads and parameters from the matching
ABI or package reference. Never probe a guessed API or endpoint to discover
its existence. The offline [contributor retrieval manual](../../scripts/agents/CONTEXT.md)
describes bounded search, record/field selection, reference following, source
inspection, and supporting memory retrieval. Search results are discovery;
read the selected record and its applicable evidence before relying on it.
For related reads, use [bounded batches](../../scripts/agents/CONTEXT.md#batch-related-selections)
to share source metadata and select fields, sections or declarations. Expand
only for a remaining evidence gap; keep continuation and failed selections visible.

For explanations, begin with accepted indexed semantics and canonical interfaces.
Before another source or online request, identify the unanswered claim, freshness
question, citation need or higher-priority requirement it will resolve and why
that source can resolve it. Follow the authoritative reference already found;
broaden only for a named coverage gap. After a failed request, distinguish a
retryable access failure from a source that cannot answer the question. Use a
specific fallback or report the missing evidence; avoid repeated navigation that
does not narrow the gap. Stop when each claim is supported or has a precise gap
and next input/source. There is no fixed call quota: difficult claims may need
more evidence. Empty search and unavailable sources cannot prove absence.
Preserve partial coverage and failures. Use retained source before downloading
it, and a bounded live read for missing current state. Explanations do not inherit execution's
live-state, simulation or compiler-reproduction checks; current operations retain
their deployment, network, freshness and exact-call requirements. Do not renew
unrelated evidence for one missing field.

Prefer exact discovered identities and scoped search over repository-wide scans.
Use compact discovery and exact identity filtering when the identity is known;
the retrieval manual owns the flags. Select only fields needed for the claim,
while retaining their evidence envelopes and applicable support/limitations.
Select record fields and named ABI entries; a canonical full ABI is the source,
not a requirement to print every entry. If output truncates, narrow the selection
instead of repeating the full read. Use retained artifacts through indexed identity.
Distinguish a full response digest from a source-content digest according to
the owning module's procedure.

When an action log is requested, use the [research artifact location](../guides/BRANCH_WORKFLOW.md#local-artifact-order)
unless it already belongs to a contribution task. Start capture with the first
action when possible; identify any reconstructed entries or uncaptured interval.
Append completed actions as they occur: event identity, tool/command, requested
source or selection, concise result and remaining gap (or explicitly none).
Use one compact event per actual tool invocation, with linked selections for a
batch; distinguish research, administration and logging. Concurrent tool calls
get separate events even when one orchestration call starts them. Preserve errors,
interruptions and partial results; never infer all subcommands succeeded from the
last shell exit status. Prefer
the existing native CLI trace for CLI calls and link its event IDs from a
full-session log covering skill/file reads and web/other tools. Do not count a
parent shell call and its linked CLI invocation as independent research actions.
Keep raw output out of the main timeline; retain a bounded excerpt or linked
artifact when needed to substantiate a finding or failure. A reference to
"native output" is insufficient unless that output is retained and locatable.
Resolve web click/search handles to source URLs and give selected local paths,
record IDs or source spans. Record unavailable receipts explicitly. Use the
CLI's optional output receipts for exact emitted selections, including failures;
the retrieval manual owns their command and integrity fields. Do not add a
dependency merely to log or claim that CLI capture intercepts host tools.
For performance measurements, capture start/end timestamps, parallel batch IDs
and available token/cache telemetry; mark missing metrics unavailable. Parallel
events need unique IDs and shared batch identity; completion order is not start
order. State the capture boundary and omitted logger calls. File sizes
and log-entry counts are not token usage or call counts. Avoid repeated recaps
and recursive entries about writing the log. Logging is task-specific, not a
prerequisite for knowledge retrieval.

### Add or update a fact

1. Identify the single owning module and stable record ID.
2. Inspect the relevant module index entries, schema, semantic validator, and
   active task if the change is significant. Review the README or other
   explanations when the changed fact affects their meaning or guidance.
3. Locate and pin authoritative evidence. State exactly what it establishes.
4. Update evidence/source metadata before or with the canonical record.
5. Preserve explicit scope, limitations, lifecycle fields, and review gate.
6. Update the index only when a resource is added, removed, or moved.
7. Regenerate declared outputs; never patch generated facts by hand.
8. Run structural, semantic, drift, and relevant link checks.
9. Obtain the risk-appropriate human review before promotion or release.

### Store information for retrieval

Store authoritative information in its existing owner first. Memory may retain
a useful route, investigation context or rationale pointer; it must not become
a second copy of maintained facts. The [memory guide](../guides/MEMORY_MANAGEMENT.md#write-for-future-retrieval)
owns memory-specific capture and lifecycle instructions.

For a new or revised knowledge record:

1. Keep one coherent subject and stable identity. Use the owning schema's
   supported fields and the terminology a future caller will search for;
   include exact method/error names where they describe the evidenced fact.
   Do not add undocumented fields or maintain a separate handwritten synonym
   database. Discovery indexes are derived from canonical bytes.
2. Preserve network/version/coordinate, units, boundaries, uncertainty and
   applicability beside the claim. Separate a recorded observation from a
   general rule. A successful historical call does not establish current
   eligibility.
3. Link to precise source/evidence resources through logical references and
   applicable locators. Retain source captures under indexed artifacts when
   required to reproduce the claim; record the owning digest procedure and
   what those bytes establish. Do not leave sole proof in a temporary file or
   provider-only record.
4. Declare the resource and record IDs in the module index, including the
   actual `recordCollectionPointer` for a collection. Preserve incoming IDs
   across moves. Update related records/projections instead of leaving two
   competing current explanations.
5. Validate the owning module and exercise retrieval: search a realistic
   phrase/identifier without supplying the answer's path, read the returned
   record/field, and follow its evidence. Confirm the result preserves scope
   and limitations without loading the whole artifact.
6. Apply the normal review/promotion process. Retrieval success is not evidence
   acceptance. Keep unresolved gaps explicit and retire superseded records
   through their lifecycle rather than silently replacing history.

### React to an observed change

An observation can arrive during any task: a user correction, changed official
page or source release, chain read, failed test, troubleshooting investigation,
or memory pointer. Route it to the affected fact or procedure owner. A signal
does not become accepted knowledge merely because it is new or official.

1. **Capture and classify.** In the owning task and existing evidence/review
   stores, identify the expected claim, observed difference, source, retrieval
   date, and applicable network/deployment/version/block. Distinguish new
   information, changed behavior, a corrected interpretation, conflicting
   sources, expiry and a presentation-only edit. Preserve historical evidence.
2. **Verify the claim.** Follow the domain's bounded capture and review
   procedure. A changed page can establish a published claim without proving
   deployed behavior. A failed request establishes an unavailable observation,
   not a protocol failure. Hold back dependent claims whose evidence cannot be
   resolved; continue independent work. Do not renew dates on unrelated records.
3. **Trace impact.** Use `pnpm context impact` for declared reverse dependencies
   and explicit guidance references, then review unmodeled semantic consumers.
   Inspect unresolved references and coverage limits. Review the economic
   relationships and human explanation, package behavior, examples, contributor
   and consumer skills, evaluations and distribution as relevant. A new asset,
   product or authority can require ownership review even when existing
   references remain valid. The [retrieval manual](../../scripts/agents/CONTEXT.md#trace-change-impact)
   owns the tool's exact coverage.
4. **Record dispositions.** For each affected owner, record `updated`,
   `reviewed-unaffected` with a reason, or `unresolved` with the affected claim
   held back and a next action. Use the task's existing Deliverables,
   Verification and Dependencies sections; do not create another status store.
   Update canonical facts before derived consumers. Change the economic map
   when relationships change; change the manifest or package architecture only
   when their governed decisions change. Skills change when retrieval, routing,
   assumptions or procedures change, not merely to repeat a new parameter.
5. **Verify and distribute together.** Regenerate declared outputs, run impacted
   domain checks and meaningful behavior scenarios, then refresh contributor
   discovery and the affected versioned consumer corpus. Installed applications
   retain their selected version until their supported update workflow runs;
   a repository edit does not update those installations. Preserve application
   ownership and distinguish source, packaged, installed and verified states.

Do not call a change coherent while a known affected consumer has no disposition.
An explicitly unresolved consumer cannot continue making the invalidated claim.
Structural checks, an empty impact report and agreement between agents are not
proof that every semantic dependency has been discovered. Reuse current user
authorization; existing scope, qualified-review and release gates still apply.

Detection coverage is separate from propagation:

| Signal                                                          | Existing detection boundary                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Changed maintained bytes, broken references or generated output | Explicit local checks; passing them does not inspect external sources    |
| Review deadline                                                 | Owning domain freshness check when invoked; the date is a review trigger |
| Chain/source/provider behavior                                  | A named read-only capture or investigation with its recorded scope       |
| Official documentation or new ecosystem feature                 | Targeted source review; no repository-wide external watcher is provided  |
| User report, failed workflow or memory observation              | Task-time triage and authoritative verification                          |

For any maintained source without a detector or capture recipe, record the
coverage gap in its existing review owner. Adding scheduled monitoring,
notifications or CI/CD is separately scoped work; do not imply that the local
impact command runs in the background or notices every external change.

### Reverify stale knowledge

`reviewAfter` is a trigger to inspect the claim, not an expiry mutation. Repeat
the bounded verification against current authoritative evidence, append or
replace evidence according to the domain policy, update `verifiedAt` and the
next `reviewAfter`, then regenerate and review affected outputs. Preserve old
evidence when it is needed for activation history or discrepancy analysis.

### Handle a conflict

Do not average sources or edit evidence to match a preferred narrative. Set the
record to `conflicting` when the conflict affects its claim, preserve each
source and exact scope, record the issue under `review/`, and stop promotion if
the conflict is protocol-sensitive or changes a support promise.

### Deprecate or supersede

Do not delete a referenced stable ID as the first step. Mark the knowledge
`superseded` and/or its support `deprecated`, name the replacement with a
logical reference, define the compatibility or removal boundary, and update
derived consumers. Remove only after the repository's deprecation policy and
reference checks permit it.

### Move or migrate files

Migration is a controlled structural transformation, not manual re-research.
Preserve content, evidence coordinates, and stable IDs; update the module index
and path-based legacy references; run both old domain validators and the v0.4
check. Reprocess a record only if its evidence is stale, conflicting, missing,
or invalidated. Migrate one module per reviewed task so failures remain bounded.

## Generated human reference

Generate a human reference when canonical records are too fragmented or
technical for the intended reader. A generated page must identify its canonical
inputs and generator, be reproducible, and carry a drift check. Explanations
and how-to guides may be hand-authored when they teach concepts or procedures;
they link to facts rather than restating volatile values.

Use these documentation roles:

- README: orientation and routing;
- how-to: steps toward a concrete outcome;
- reference: exact consumer-facing facts, preferably generated;
- explanation: concepts, reasoning, and tradeoffs.

## Agent maintenance workflow

An agent working under `knowledge/` follows `knowledge/AGENTS.md` and the relevant
domain skill. Maintenance also uses
`agents/skills/mdk-knowledge-maintenance/SKILL.md`; an ordinary lookup does not
load a maintenance procedure. Follow the selective
[retrieval workflow](#read-or-use-knowledge) above and stop at evidence,
architecture, scope, dependency, or qualified-review gates. Keep reusable
routing in existing instructions and skills; do not maintain condensed agent
copies of human READMEs or introduce protocol facts into instruction files.

## Module conformance checklist

Before declaring a module v0.4-conformant, verify:

- [ ] `README.md` explains the subject and its main relationships, routes learning,
      lookup and integration, and states relevant limits in plain language under
      the [knowledge README standard](documentation.md#knowledge-readmes).
- [ ] The module index identifies the owner, lifecycle fields, resources and
      exact checks; README prose agrees with those owners without copying their
      inventories or becoming a second status store.
- [ ] `index.json` conforms to the v0.4 schema and has stable module/resource
      IDs.
- [ ] Every maintained content resource is indexed once with the correct
      semantic role.
- [ ] Machine-readable content is in the appropriate role directory; no
      catch-all file-type directory or empty placeholder directory exists.
- [ ] Maintained JSON records use the common envelope; exemptions are explicit.
- [ ] Cross-domain references are logical; legacy physical references are
      accounted for during migration.
- [ ] Source catalogs say what each source establishes and evidence is bounded.
- [ ] Schema and semantic validator responsibilities do not overlap or leave a
      critical invariant unenforced.
- [ ] Generated outputs declare canonical inputs and pass drift checks.
- [ ] Candidate/gap/review material cannot be mistaken for canonical facts.
- [ ] Existing protocol-sensitive evidence, statuses, and review gates were not
      weakened by the structural migration.
- [ ] Common conformance, domain validators, links, and `git diff --check` pass.

## Cutover state

The module-by-module migration preserved semantic equivalence. The all-module
cutover completed and received architecture and qualified Level 3 acceptance
on 2026-08-21. This is migration history, not a new evidence observation.
`knowledge/index.json` now catalogs every maintained module. The required
production gate is:

```bash
node scripts/checks/validate-knowledge-structure.ts --require-all-v0.4
node scripts/checks/validate-knowledge-catalog.ts
node scripts/checks/validate-markdown-links.ts
```

No legacy module index or empty planned knowledge domain remains. Historical
migration notes stay under module `review/` directories and migration reports;
they are not active schemas or canonical facts.
