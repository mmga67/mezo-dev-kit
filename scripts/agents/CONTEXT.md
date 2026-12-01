# Retrieve contributor context locally

Use `pnpm context` from the MDK repository root to find and inspect canonical
knowledge and relevant provider-neutral memory. The command reads the current
checkout, including uncommitted inputs. It makes no network requests, writes no
persistent cache and requires no external memory account. Search indexing happens
within the process; a later invocation reads changed files again. `--trace` opts
into a local event file; ordinary retrieval writes nothing.

Install the root-pinned dependencies first. Most commands need only Node and
the checkout. To see the commands and discover available modules, run:

```sh
pnpm context --help
pnpm context catalog
```

Before inspecting an ABI with `pnpm context abi`, also run
`pnpm --filter @mezo-dev-kit/evm build`.

`code` and file-symbol selections use the root-pinned TypeScript compiler, loaded
only for code navigation. The EVM package is loaded through its declared public ESM export, rather
than a guessed build path or a transitive dependency path. It supplies representation
validation and Keccak hashing; the tool does not invent another ABI authority.

## Find, select, verify

```sh
pnpm context find --query 'permanent' --module protocols/incentives --limit 3 --compact
pnpm context read --module protocols/incentives --resource incentives-operations \
  --record return-permanent-lock-to-timed --pointer /preconditions
pnpm context links --module contracts --resource contract-abis --record incentives.ve-btc
```

Copy module/resource/record IDs from results. The existing indexed
`recordCollectionPointer` selects collections; callers do not need to guess
whether an input uses `records`, `operations`, `items` or another field.
Use a pointer only after seeing that record's shape. Empty arrays and `null`
remain data; an unknown record or missing pointer is an error.

Exact record identities and names rank before incidental substring mentions.
Ranking is discovery, never evidence acceptance or a resolution of ambiguity.

Use `find --compact` for discovery: it returns the same hits, excerpts and
continuation with shared module/resource metadata in `sources`. Each knowledge
hit's `source` points to that table; its `metadata` contains the selected record's
own envelope, so a proposed record cannot overwrite an accepted resource's status.
Module scope is available through its `scopeLocator`. Metadata-only hits still
declare `contentSearched: false`; memory keeps its supporting-authority metadata.
Default output remains unchanged for existing callers. Compact output is minified;
metadata sharing also reduces repetition independently of whitespace.
Small result sets may grow because compact output also exposes module evidence;
compare equivalent selections and evidence before claiming a size improvement.

When the requested identity or name is known, add `--exact`. It uses the existing
case/punctuation-normalized identity matching (including identity components),
excluding incidental body mentions. It does not mean exact byte equality or
prove an absent feature. Search without `--exact` when identity is not known.

For an address and capability question, discover the contract, then select its
deployment fields, ABI reference and the relevant domain operations. For example:

```sh
pnpm context find --module contracts --query BorrowerOperations --compact --exact
```

After resolving the returned deployment and its shape, a record batch can use
`pointers` such as `/address`, `/contractType`, `/validity`,
`/proxy/currentImplementationAddress`, `/abi`, `/runtime/observedAt` and
`/evidenceReference`. Keep enclosing evidence and inspect operation `support`,
preconditions and state changes. Full proxy histories and unrelated network claims
are unnecessary unless they answer a remaining question. Select the named ABI
methods through the discovered artifact reference; an absent `mint` name does not
establish absence of minting behavior. If a public citation is needed, follow the
official documentation reference before fetching a large deployment artifact.
Stop when the address and requested behavior are supported within the stated scope.

## Batch related selections

After discovering identities, combine the needed evidence into one bounded
request. This avoids repeating source metadata and serializing JSON values as
escaped text. For example, using the discovered BorrowerOperations ABI:

```sh
pnpm context batch --request '[
  {"id":"methods","kind":"abi","reference":{"moduleId":"contracts","resourceId":"abi.musd.borrower-operations"},"names":["openTrove","withdrawMUSD","mint"]},
  {"id":"policy","kind":"file","path":"docs/standards/knowledge-management.md","section":"Read or use knowledge"}
]'
```

Each selection has a unique `id` and one of these shapes:

| Kind     | Required selection                                                   | Optional narrowing                                                                                      |
| -------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `record` | `reference`: `moduleId`, `resourceId`, optional `recordId`/`pointer` | `pointers`: JSON pointers relative to that selected value; absent means the whole value                 |
| `abi`    | `reference` to a discovered canonical ABI                            | `names` or `selector`; `view: "signatures"` for an interface inventory, otherwise full matching entries |
| `file`   | Discovered maintained `path`                                         | Exact `section`, exact `symbol`, or `start`/`lines`; choose one mode                                    |

The response has `items` keyed by your selection IDs and a shared `sources`
table. Resource entries link to module entries. Resource, record and nested
field envelopes retain their own status, scope, review dates and limitations;
they are not flattened into one apparently authoritative status. The module's
scope locator identifies the full scope when further interpretation needs it.
`evidenceVerification` remains `not-performed`.

Record fields preserve JSON types, including `null`, integer strings and empty
arrays. Nested field selections retain enclosing evidence envelopes. ABI matches
preserve overloads; `unmatchedNames` means no exact interface name, not absence
of protocol behavior. An inventory is navigation, not authorization evidence.

Requests accept 1–32 selections and at most 50,000 input characters. Unknown
fields and malformed plans fail before reading. Individual retrieval failures
remain in their item, while other requested selections can succeed; `hasErrors`
makes the command exit nonzero and `ok` false without discarding successful items.

The output is compact JSON bounded by `--max-output-chars` (default 24,000).
Whole selections are added until the next cannot fit. Resubmit the same request
with `--offset` equal to `nextOffset`; `requestSha256` identifies the normalized
plan. If even one selection cannot fit an empty page, its `SelectionTooLarge`
error asks you to narrow it or increase the budget. That failed selection is
explicit, and `nextOffset` advances past it to any remaining selections.
No structured field, ABI entry or declaration is silently cut. Line windows
retain their own existing completeness and continuation fields.

`complete` is true only when all selections were returned successfully from
offset zero. A later page ends with `nextOffset: null`; combine pages by IDs and
inspect errors. Source digests belong to each invocation: continuation is not a
cross-invocation atomic snapshot.

Within a batch, file bytes are reused and checked again before returning. A
concurrent edit fails the batch instead of mixing snapshots silently. There is
no persistent cache: later invocations observe dirty worktree changes, and
reading never renews evidence dates. This saves repeated retrieval within a
request; it does not claim model prompt-cache hits.

## Navigate code and select sections

```sh
pnpm context code --path scripts/lib/context-retrieval.ts --query readContext
pnpm context code --path packages/evm/src --limit 8
pnpm context batch --request '[
  {"id":"reader","kind":"file","path":"scripts/lib/context-retrieval.ts","symbol":"readContext"}
]'
```

`code` derives declaration names, bounded signature previews, line coordinates,
static import/re-export specifiers and nearest package export maps from current
files. Exact symbol matches rank first; `--limit` and `--offset` page matches.
Use `Class.member` for class/interface members. Selecting a function returns all
declarations with that exact name, including overloads and implementation. A
variable declared with other bindings retains its containing declaration.
This is syntax navigation, not typechecking, a resolved dependency graph or
proof that a declaration is a supported public API. Follow exports, imports or
tests only when the question needs them.

Scopes are explicit and limited to 200 TypeScript/TSX files, 2,000 filesystem
entries and 1 MiB per code file. Narrow an oversized scope. Hidden paths,
`node_modules`, `dist` and coverage directories are excluded. Private paths and
symlinks fail. No generated index or additional dependency is installed.

Markdown selection matches one exact ATX heading (`#` through `######`), includes
its subheadings and stops at the next peer/ancestor heading. Fenced-code headings
are ignored. Missing or duplicate headings fail explicitly; use discovered line
coordinates for ambiguous or other Markdown heading formats.

## Capture requested CLI traces

Add `--trace local/research/<purpose>/context.jsonl` to a requested research run,
or use `local/task-NNN/` when it belongs to an existing contribution task.
The CLI appends one version-2 JSON event for each parsed invocation, including
failures. Each event has a unique `eventId`; optional `--trace-run ID` and
`--trace-batch ID` correlate a research run and its parallel calls. They require
`--trace`, and accept 1–100 letters/digits/dots/dashes/underscores/colons starting
with a letter or digit. IDs are labels, not counters or evidence of complete capture.

```sh
pnpm context find --module contracts --query BorrowerOperations --compact --exact \
  --trace local/research/contract-lookup/context.jsonl \
  --trace-run contract-lookup --trace-batch discovery
```

It records UTC start/end, elapsed milliseconds after module loading, selection
arguments, batch outcomes, stdout/stderr bytes and available invocation-local read reuse.
Read metrics count files in the snapshot, reused reads and verification rereads
through this reader; they do not count all filesystem calls made by dependencies.
It excludes result payloads; malformed batch JSON is represented by its digest.
`result` records returned/failed selection counts or returned search matches and
available completeness/continuation fields. `result.emitted` means result data was
returned, not merely a diagnostic. A mixed-success batch has `outcome: "partial"`
and still exits nonzero; an error-free page has `outcome: "success"` even when
`result.complete` is false. Follow its continuation rather than assuming all data
was returned. Existing version-1 trace lines remain historical records; readers
must not infer the new fields for those lines.

Tracing creates only the explicitly selected local artifact and its directories.
It rejects traversal, symlinks and multiply linked output files. A trace-write
failure is reported separately and exits nonzero; it is not silently ignored.
This trace covers this CLI, not other shell tools, web requests or agent reasoning.
Option-parser failures before tracing is configured cannot produce a CLI event;
retain them in the caller's log. Concurrent invocations append in completion order:
use event IDs, correlation and timestamps instead of line numbers as execution order.
Model and cached-model token counts are `null`, not inferred from output size.
Compare matched environments and answer/evidence coverage before drawing a token
or end-to-end latency conclusion. Full-session telemetry belongs to the host.

Add `--trace-output` only when the requested audit needs the exact emitted
selection or diagnostic. It requires `--trace` and writes one immutable sibling
`context-output-<eventId>.json` with `stdout` and `stderr` strings, including empty
streams. The trace's `outputArtifact` records its repository-relative path, UTF-8
byte count and SHA-256 of the complete artifact bytes. `outputCapture` is
`retained`, `failed` or `not-requested`; it is additive to version 2. A receipt
contains only emitted output, not discarded oversized results or sources beyond
the selected window. It may include explicitly selected local memory: retain it
under the same local ownership and review it before sharing.

Output artifacts are capped at 1 MiB and never overwrite an existing path.
Receipt failure reports `OutputArtifactWriteFailed`, makes the invocation fail
and still attempts the timeline append. Final trace-write diagnostics belong to
the caller's capture; the receipt does not recursively capture its own writes.
Without `--trace-output`, no response artifact is written. Neither mode captures
parser failures before configuration, forced termination, other tools or host
usage. A missing terminal event/receipt is a capture gap, not successful work.

For a full-session log, follow the canonical
[action-log procedure](../../docs/standards/knowledge-management.md#read-or-use-knowledge).
Keep one entry per actual host tool call with `eventId`, `tool`, `arguments`,
`startedAt`/`finishedAt`, `batchId`, selected/resolved `sources`, `outcome`,
`result`, `remainingGap`, and linked `receipts` or an explicit capture limitation.
Use `null` for unavailable timing; do not reconstruct precise measurements.
Link CLI event IDs as child evidence of their containing shell call, not extra
host calls. Store a correction against the original event ID if a failure was
initially missed. This is an action record, not a transcript of internal reasoning.

`find` matches every whitespace-separated query term, case-insensitively,
against identifiers/path and content. Identifier matches rank ahead of body
matches; equal scores sort by stable ID. Ranking is relevance, never authority.
It returns matching records with short excerpts, source hashes, scope and
lifecycle fields. Read the selected record and follow the applicable evidence
before relying on a claim. Hashes identify local bytes, not source provenance,
deployment identity, freshness, or qualified acceptance.

| Corpus                                                            | Search behavior                                                             |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Indexed canonical records and source catalogs                     | Record content and identifiers; envelopes are also searchable               |
| Other indexed knowledge, including ABI/source artifacts           | Metadata only; select explicitly with `read`, `source`, or `abi`            |
| Shared memory                                                     | Index metadata selects candidates; selected summaries are searched          |
| Local memory                                                      | Same selection, only with `--local-memory`                                  |
| Deprecated memory                                                 | Omitted unless `--include-deprecated` is supplied                           |
| Package docs, manuals and source code                             | Discover with file listing/scoped `rg`; use `read-file` for bounded reading |
| Ignored tasks, diagnostics, provider state and raw online sources | Outside automatic search                                                    |

An empty result means no match in the reported search coverage. It does not
prove a fact, ABI method, source file or memory absent from every store. A
missing indexed file or invalid index is an error, not an empty result.

To find package APIs or documentation, first list the relevant directory:

```sh
rg --files packages/evm scripts/agents docs/guides
pnpm context read-file --path packages/evm/REFERENCE.md --start 1 --lines 60
```

For installed consumer applications, use their `mdk docs search/show/fetch`
commands and declared corpus. This contributor tool does not expand consumer
distribution to include private records or retained raw evidence.

## Trace change impact

```sh
pnpm context impact --path docs/manifest --limit 10
pnpm context impact --module protocols/musd/savings --resource musd-savings-model
```

Use either a discovered maintained path or a logical reference. The report
follows reverse indexed logical references, `generatedFrom` dependencies and
explicitly local source-catalog digests and generated input manifests transitively. It reports direct
path/ID/owning-module/Markdown-link matches in maintained guidance and indexed
Markdown reviews as review candidates.
Navigation links do not make every linked document a semantic dependency.
Upstream repository source paths are not interpreted as local files.

`--limit` (1–30, default 10) and `--offset` page each of the dependent, candidate
and unresolved-reference lists; their totals and `nextOffset` remain explicit.
Record/field selection is validated, but impact conservatively covers the whole
resource. Cycles terminate. Missing references are reported as coverage gaps,
not silently repaired or treated as proof of no impact.

Lending, Vault, Bridges and Evidence emit manifests from their executed knowledge
and explicit input reads under `scripts/generated/input-dependencies/`. The same
generators check these manifests with `--check`; no separate path list is authored.
Run generation checks after editing a generator or changing its selected inputs.
For example, the Prices index affects Lending directly; Vault depends on its own
indexed inputs, including Contracts and Bridges. Evidence consumes generated
Contracts/Prices files. Imports and uninstrumented generators are not inferred,
so this does not yet connect every canonical input through that projection chain.

The command does not infer unmentioned prose assumptions, TypeScript imports,
runtime consumers, external installations or new domains. Raw artifacts are
inputs only when indexed consumers declare dependencies on them; their contents
are not searched for arbitrary dependency-like strings. Review the uncovered
areas under [observed-change maintenance](../../docs/standards/knowledge-management.md#react-to-an-observed-change).
No network requests, canonical writes, deadline refreshes or automatic
installation updates occur. The report guides review; it does not accept a fact
or certify a complete architecture.

## Inspect exact interfaces and retained source

```sh
pnpm context abi --module contracts --resource abi.incentives.ve-btc --name votedVoters
pnpm context abi --module contracts --resource abi.incentives.ve-btc --selector 0x7c9a1cf9
pnpm context source --module contracts --resource voting-validator-source
pnpm context source --module contracts --resource voting-validator-source \
  --file contracts/NonStakingVoter.sol --start 1 --lines 60
```

`abi` returns all matching overloads, exact entries, canonical signatures and
selectors/event topics. Selectors can collide. Resolve deployment/implementation
validity at the requested network and coordinate before applying an ABI;
availability alone does not prove authorization or writer support. This is
interface inspection, not transaction preparation or an automatic decoder.

`source` first lists exact embedded source paths. `--file` selects an entry
inside that bundle, never an arbitrary filesystem path. Both retained explorer
responses and the normalized pool source format are understood. It identifies
raw artifact bytes and reports that evidence verification was not performed.
Follow the owner for digest/build validation: for example, the existing
`read-pool-contract-source.ts` checks the accepted pool source digest. A raw
response hash and the canonical source-content digest are different.

A source catalog contains provenance and artifact locators, not an embedded
source bundle. Passing it to `source` fails with `UnsupportedSourceFormat` and a
`read` recovery command. An undeclared `--record` fails with `UndeclaredRecord`,
the declared collection and bounded examples. If that ID occurs in another
top-level array, the diagnostic provides its observed JSON pointer; read that
pointer without `--record`. This does not promote the artifact ID to a record ID,
download source, or verify its digest. Batch errors preserve these codes alongside
successful items.

## Retrieve memory when it can shorten the investigation

```sh
pnpm context find --query 'price' --module prices --memory-domain prices
pnpm context memory-read --scope shared --id price-selection-evidence-routing
pnpm context find --query 'price' --module prices --memory-domain prices --local-memory
pnpm context memory-check
pnpm context memory-check --local-memory
```

Without `--memory-domain`, at least one query term must match an entry's
ID/domain/title before its summary is read. Supplying a domain selects that
domain and its `/` children for summary search. The response reports the number
of indexed and searched entries, plus absent or unsearched stores. Separate
shared/local IDs prevent an identically named local note from silently
overriding reviewed shared context. Local discoveries remain explicitly
supporting context.

Memory checks validate against the owning JSON Schemas, index/entry agreement,
stable filenames, lifecycle restrictions and orphan JSON entries. Unknown
schema keywords fail instead of being silently ignored. Checks do not verify
source truth, privacy, source links or review acceptance. Source verification
and export review remain human/agent responsibilities.

Use the [memory management guide](../../docs/guides/MEMORY_MANAGEMENT.md) for
capture, searchable writing, verification, promotion and retirement. A missing
local store is normal. Provider indexes, credentials and synchronization state
are never traversed by this tool.

## Bounds, errors and continuation

- `catalog` lists modules first; `--module` lists resource metadata. It defaults
  to 20 entries. `find` defaults to eight. Both accept `--limit 1..30` and
  `--offset`; follow `nextOffset` until the relevant coverage is sufficient.
- Reads default to 80 lines and 8,000 characters, with `--start`, `--lines`
  (up to 300) and `--max-chars` (up to 30,000). Follow `nextStart`. Lines refer
  to the selected value/source, not necessarily the containing JSON file.
- An oversized single line is not silently cut. Select a field or source file
  instead. Search excerpts are deliberately partial and never full evidence.
- The final JSON response defaults to 24,000 characters. `OutputTooLarge`
  reports its size and how to narrow it; no broken partial JSON is emitted.
  `--max-output-chars` allows 2,000..60,000 when more context is necessary.
- Files above 32 MiB, traversal, symlinks, unsupported arguments and malformed
  inputs fail. Use the owning evidence reader for larger artifacts.
- Success exits 0 with `{ "ok": true, "data": ... }`. Errors exit 1 with
  structured error text. No failure triggers a network fallback.

`complete` describes the returned selection; search coverage separately states
what was searched. `reviewAfter` and verification dates are returned as recorded
and are never renewed by reading. The [knowledge standard](../../docs/standards/knowledge-management.md#read-or-use-knowledge)
owns when an online observation is required.
