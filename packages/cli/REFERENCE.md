# CLI API reference

Use `@mezo-dev-kit/cli` to validate project configuration, invoke MDK commands from Node, and build
private distribution artifacts. This reference covers the programmatic API for Node 24+. For
terminal commands and installation, start with the [CLI guide](../../docs/guides/MDK_CLI.md).

A **bundle** lists the SDK and documentation resources available to a project. A **lock** records
the exact guidance files MDK manages. A **recovery journal** records an interrupted file operation.
Use a parser such as [`parseLock`](#parselock) to validate an object you already have.
To run a CLI command against a project directory, use [`runCommand`](#command-orchestration).

Import these functions from the package root. For read-only evidence capture, see
[Evidence commands](#evidence-commands).

On this page:

- [Validated contracts](#validated-contracts)
- [Command orchestration](#command-orchestration)
- [Distribution tooling](#distribution-tooling)
- [Failures and limits](#failures-and-limits)
- [Canonical inputs](#canonical-inputs)
- [Verification scope](#verification-scope)
- [Evidence commands](#evidence-commands)

## Validated contracts

### `parseConfig`

Returns `ProjectConfig`; validates format, selected domains, one supported discovery root and
reference mode. Domain availability is subsequently checked against a bundle.

**Call:** `parseConfig(value: unknown)`

### `parseBundle`

Returns `ReferenceBundle`; validates metadata, contained resource paths, unique IDs,
dependency/domain resolution and manifest digest. Does not read or verify resource bytes.

**Call:** `parseBundle(value: unknown)`

### `bundleDigest`

Computes SHA-256 over the normalized manifest without its own `id`; object keys are normalized and
array order is significant.

**Call:** `bundleDigest(bundle)`

### `parseLock`

Returns `GuidanceLock`; validates configuration, bundle ID and managed-file inventory. Application
instructions cannot be lock-owned.

**Call:** `parseLock(value: unknown)`

### `parseArtifactSet`

Returns `ArtifactSet`; validates unique package names/tarball paths, declared versions, sizes,
digests and bundle identity. Does not unpack or install packages.

**Call:** `parseArtifactSet(value: unknown)`

### `parseRecoveryJournal`

Returns `RecoveryJournal`; validates format, process identity, bounded base64 before/after data and
allowable managed paths. Does not recover files or establish that a process has exited.

**Call:** `parseRecoveryJournal(value: unknown)`

### Configuration and artifact types

`ProjectConfig` selects `domains`, `skillsDirectory` and `references.mode`. `ReferenceBundle`
describes source input identity, exact SDK build inventories, consumer domains/skills,
application/starter templates, indexed resources, exclusions and an optional pinned HTTPS origin.
Its optional `sets` catalog contains IDs, titles, descriptions and domain selections.
Older v1 bundles without `sets` retain their original digest and remain readable;
they cannot offer cataloged set additions. New bundles require a matching CLI.
`GuidanceLock` records the bundle/configuration and hashes of files MDK manages. `ArtifactSet`
identifies the private tarballs; `RecoveryJournal` describes a pending filesystem operation.

Unknown fields, unsupported formats, unsafe paths and duplicate identities reject. Generated schemas
under `schema/` describe the structural shapes; runtime parsers enforce additional semantic
constraints. Content hashes detect drift; trusted artifact provenance separately establishes origin.

Validate a minimal project configuration before using its fields. This example performs no file
writes:

```ts
import { parseConfig } from "@mezo-dev-kit/cli";
import type { ProjectConfig } from "@mezo-dev-kit/cli";

const input: unknown = {
  formatVersion: 1,
  domains: ["typescript", "foundation"],
  skillsDirectory: ".agents/skills",
  references: { mode: "selected" },
};

const config: ProjectConfig = parseConfig(input);

if (config.references.mode !== "selected") {
  throw new Error("Unexpected configuration");
}
```

`config` has the validated `ProjectConfig` shape. Domain availability is checked later against the
selected bundle.

## Command orchestration

### `runCommand` — invoke a command from Node

`runCommand(args, context)` returns `Promise<CommandResult>` and implements the same argument
validation and filesystem behavior as the installed `mdk` binary. `CommandContext.cwd` is the
explicit application root. Optional `sourceRoot` points to generated bundle assets; `now` controls
diagnostic review comparisons and `fetch` injects reference retrieval. Optional
`runPnpm(cwd, args): Promise<void>` and `readPnpm(cwd, args): Promise<string>`
inject capability installation and bounded package-manager metadata reads.
Default mutation output goes to stderr, preserving command JSON on stdout.
None is an EVM provider or
signer. `CommandResult` contains `exitCode` and `data: unknown`; inspect/narrow the structured
result for the selected command.

`now` is a `Date`, not the bigint clock callback used by the portable Evidence
API. Evidence capture converts the supplied fixed date to Unix seconds; omitting
it uses the system clock. `signal` cancels evidence capture and is not a general
filesystem rollback mechanism. `DistributionInput.sourceRoot`, used below, has a
different meaning: it identifies the contributor checkout used to build a bundle.

Interactive menus are a binary-only presentation layer. `runCommand` remains noninteractive;
it never prompts, builds the workspace or runs application scripts. An explicit
`add` installs qualified private dependencies with pnpm and synchronizes guidance;
it accepts multiple positional set IDs and repeated `--skill` values in one
deduplicated operation. `upgrade --artifacts <manifest>` selects a complete local
kit and stages its target CLI outside `node_modules` before replacing dependencies
and synchronizing guidance. Both commands receive the injectable pnpm execution
and metadata ports. Other commands do not implicitly install dependencies. The console previews and
confirms additions before invoking the same command.

`create --complete` declares each SDK in the verified bundle as a direct
dependency and writes `mdk.config.json` with all bundled domains and reference
mode `all`. After installation, `init` uses that configuration to install every
portable consumer skill and bundled reference. Omitting the flag creates the
essentials starter. The create result's `next` field gives the initialization
command for the chosen starter.

Project commands that mutate files are `init`, `create`, `add`, `upgrade`, `sync`, `docs fetch`,
`memory save` and `recover`. Their
`--dry-run` path does not write or fetch. Local search/show and diagnostics do not implicitly
download. `sync --locked --check` verifies selected guidance without changing it. Applications own
AGENTS.md and configuration.

`sets` and `skills` return the catalog and selection status. `add <set>` and
`add --skill <name>` return selection, expanded domains, packages to install,
selected skills, changed paths, `dryRun` and `complete`; only an applied and
verified addition reports `complete: true`. `init --set <id>` selects guidance
without installing packages. The terminal guide owns exact flags and failure
recovery. Memory command results include scope and selected entry metadata or
validation/save results; application entries are never guidance-lock files.

Preview initialization in an explicit project directory using a local bundle-assets directory:

```ts
import { runCommand } from "@mezo-dev-kit/cli";
import type { CommandResult } from "@mezo-dev-kit/cli";

export async function previewProject(project: string, assets: string): Promise<CommandResult> {
  return runCommand(["init", "--domains", "typescript", "--dry-run", "--offline"], {
    cwd: project,
    sourceRoot: assets,
  });
}
```

The returned `CommandResult` contains an exit code and command-specific data. `--dry-run --offline`
lets the application inspect the proposed operation without writing files or downloading references.

## Distribution tooling

### `buildReferenceBundle` — generate reference assets

`buildReferenceBundle(input: DistributionInput)` returns `Promise<ReferenceBundle>`. It reads
canonical consumer/module/package inputs and built SDK artifacts from `sourceRoot`, then writes an
empty `outputRoot`. `revision` is a base Git SHA or null for exported source. `remoteBase`
optionally declares a pinned credential-free HTTPS directory. Generation does not renew evidence;
canonical knowledge bytes and skill directories remain unchanged. The pinned pnpm executable
interprets the existing root lockfile to derive starter dependency resolutions. No dependencies are
installed by generation.

A Git revision, when available, identifies the base checkout. Exported source may have no revision.
Input hashes identify the actual snapshot, including uncommitted changes; the base revision alone
does not identify those bytes. Generated starter tooling overrides preserve the root lockfile's
exact external dependency resolutions.

Markdown navigation links are rewritten for the bundle, while fenced, indented,
and inline code examples retain their literal text. Links mentioned only inside
examples do not add supporting-resource dependencies. Other links to excluded
documents retain explicit source pointers. Labels, warnings, units and evidence
or support qualifications remain in the document; hashes verify delivery of
those bytes, not current evidence or protocol support.

### `packPrivateArtifacts` — create private tarballs

`packPrivateArtifacts(sourceRoot, outputRoot)` returns `Promise<ArtifactSet>`. It requires built
SDK/CLI artifacts and a generated CLI bundle, invokes pnpm pack, and writes tarballs plus
`manifest.json` to an empty directory. It also copies the built console and assets into
`console/` and writes a `start.ts` launcher, module manifest, README and license, so the
directory is a portable private kit. Keep the complete directory together.
This function validates pnpm's actual packed-file report
against built files, license and reference docs (plus CLI schemas/assets). Contributor source and
tests are excluded. It performs no publication or dependency installation.

CLI artifacts include their generated assets, schemas and the locked production dependency closure
required by Evidence. Packing uses a temporary hoisted tree and the existing `tar` tool without
changing the workspace linker. The pinned pnpm 11 packer omits bundled dependency files, so the
packer appends the validated production closure and checks the final archive against its exact
file inventory. Multiple installed dependency versions retain their nested resolution paths.

## Failures and limits

`CliError` extends Error with a readonly `code: CliErrorCode` and optional cause. Codes are
`InvalidInput`, `Incompatible`, `Conflict`, `Unavailable`, `Integrity` and `RecoveryRequired`.
Command failures can throw; diagnostic commands can instead return a nonzero
`CommandResult.exitCode` with structured issues. The binary prints human summaries in interactive
terminals, preserves structured output with `--json`, and redacts unexpected internal failures.
Console cancellation exits with code 130 and preserves completed work.

| Code               | Caller action                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidInput`     | Correct command arguments or the versioned input before retrying.                                                               |
| `Incompatible`     | Reconcile the selected bundle, installed package bytes and artifact set. Matching version text alone is insufficient.           |
| `Conflict`         | Inspect application or managed-file changes; do not overwrite them to force synchronization.                                    |
| `Unavailable`      | Supply the missing local artifact or an explicitly configured retrieval source. Offline mode never invents a download fallback. |
| `Integrity`        | Stop using the mismatched content and restore it from the intended trusted artifact source.                                     |
| `RecoveryRequired` | Wait for the original process to exit, inspect recovery with `--dry-run`, and use one recovery process.                         |

Programmatic callers must catch rejections and inspect returned nonzero exit
codes. `CliError` messages and causes are diagnostics, not a versioned JSON
error schema; preserve codes for application decisions. The binary owns its
output envelope and redaction policy.

Compatibility compares installed target SDK metadata and exact built-file inventories. Equal private
version strings are insufficient. Cached references must match declared sizes/digests. Recovery
preserves subsequent edits and requires a single recovery process; normal project directories are
assumed. Individual atomic replacements do not imply universal multi-file or power-loss atomicity.
File discovery, live protocol evidence and public release approval remain distinct qualifications.
Rollback may leave empty generated directories. Hostile concurrent replacement of filesystem
ancestors is outside the private pilot's qualification.

## Canonical inputs

Consumer selections and templates belong to `agents/consumer`; package exports,
built inventories and references describe the APIs actually shipped. Knowledge
indexes select protocol evidence for the reference corpus. `buildReferenceBundle`
records source hashes and dependency links while preserving evidence dates and
limitations. It does not embed contributor procedures in application skills or
make the consuming application part of the MDK repository.

Schemas and parsers own persisted configuration, bundle, lock, artifact and
recovery contracts. Preserve their format versions and exact inventories across
round trips; the runtime parsers enforce semantics beyond JSON Schema. This
Node/filesystem tooling boundary intentionally differs from portable protocol
packages and needs no parallel Core transport or wallet abstraction.

## Verification scope

After building the workspace, `node scripts/tests/test-cli-built-package.ts` checks external packed
installation, unchanged canonical records and skills, deterministic generation, starter checks,
deeper retrieval, the declared offline corpus and locked restoration. Vitest covers malformed
inputs, conflicts, compatibility, recovery, path containment and download failures.

The recorded agent-host evaluation used Codex 0.154.0-alpha.6.1. Both consumer skills in that
evaluation were reported enabled at repository scope through the local app-server catalog; the
session retrieved the matching Core reference and exercised the installed starter. This is a
historical observation of that host, version and selection, not an evaluation of every current skill.
Further host/version evaluations and public release approval remain separate. These checks do not
establish writer support, deployment freshness or transaction authorization.

## Evidence commands

`runCommand(["evidence", ...args], context)` supports `capabilities`, `refresh`,
`inspect` and `recover` without project initialization. See the [evidence walkthrough](../../docs/guides/EVIDENCE_REFRESH.md).
`CommandContext` additionally accepts `signal`, `environment` (RPC URL variable lookup),
and `onEvidenceProgress`. Existing `fetch` and `now` injection apply to evidence capture.
A refresh result's `data` is the same `EvidenceReport` returned by the portable package;
exit codes distinguish findings, failure and cancellation. Filesystem failures remain CLI errors.
