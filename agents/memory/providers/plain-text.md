# Plain-text memory provider

The filesystem is MDK's baseline memory provider. It requires no account,
service, index database, or external dependency.

## Stores

| Scope  | Index                           | Git state | Allowed content                                    |
| ------ | ------------------------------- | --------- | -------------------------------------------------- |
| Shared | `agents/memory/seed/index.json` | tracked   | reviewed, durable, export-safe context             |
| Local  | `.mdk/memory/index.json`        | ignored   | observations, unfinished investigation, sync state |

Each index entry points to one sibling JSON file whose name is
`<stable-memory-id>.json`. Index metadata duplicates only the fields needed to
select an entry without loading its summary.

## Retrieval

Use `pnpm context find --query '<topic>' --memory-domain <domain>` for selected
shared memory alongside canonical knowledge. Add `--local-memory` only when
local context is relevant. To open one indexed entry, run
`pnpm context memory-read --scope shared --id <id>` with the entry’s ID.
Use `--scope local` for an entry in the local index. See the [command manual](../../../scripts/agents/CONTEXT.md)
for exact syntax, coverage and bounded output.

1. Classify the task by domain.
2. Read the two small indexes when they exist.
3. Select entries by `domain`, `title`, and lifecycle `status`.
4. Open only the selected files.
5. Follow `sources` and verify important claims before use.

An absent local index means the local store is empty. An empty shared index is
valid. Provider tooling must not require either store to contain an entry.

## Capture and lifecycle

Write a new observation to the local store unless it has already passed the
shared-memory criteria in `agents/memory/README.md`. Keep summaries under the
schema limit and use `sources` and `related` as pointers rather than copying
source content.

When an entry changes, update both its `updated` date and the matching index
metadata. IDs remain stable across lifecycle changes. Shared entries may be
`verified`, `promoted`, or `deprecated`; a `discovered` entry remains local.

Provider-specific databases, embeddings, hashes, credentials, caches, and
remote IDs belong below ignored local storage and are derived from these files.

Run `pnpm context memory-check` after shared changes; add `--local-memory` for
local changes. Schema/index validity is separate from source truth, privacy,
review and promotion. Follow [memory authoring](../../../docs/guides/MEMORY_MANAGEMENT.md#write-for-future-retrieval)
to make entries discoverable without duplicating canonical information.
