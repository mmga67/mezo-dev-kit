# Automation tests

[Scripts manual](../README.md) · Run from the repository root with dependencies
installed. Use the table below to choose a test command. To run one file,
look it up under [Vitest suites](#vitest-suites) or [standalone checks](#standalone-checks)
to find its runner.

## Normal commands

| Command             | Coverage and prerequisites                                                                                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:quality` | The automation Vitest suites explicitly selected by [vitest.quality.config.ts](../../vitest.quality.config.ts)                                                                                                                           |
| `pnpm test`         | Quality suites, then workspace packages' test commands                                                                                                                                                                                   |
| `pnpm test:shuffle` | Quality and package suites with the repository's reproducible shuffle seed                                                                                                                                                               |
| `pnpm test:built`   | Built-package/public-entrypoint checks plus examples; run `pnpm build` first                                                                                                                                                             |
| `pnpm test:browser` | Optional packed SDK qualification in Chromium, Firefox and WebKit, browser declarations, Node imports and bundle budgets; build and [provision browsers](../../docs/guides/BROWSER_APPLICATIONS.md#complete-browser-qualification) first |
| `pnpm test:clean`   | Copies source to a temporary workspace, installs from the local pnpm store offline, typechecks, builds, tests entrypoints/examples, and verifies both skill audiences                                                                    |

`pnpm test:browser:container` runs the same optional suite with browser engines and
system libraries in Docker; it requires an available local Docker engine and built
packages, but no native browser installation.

`pnpm check` runs the default checks without browser execution or browser system
libraries. `pnpm check:browser` opts into the default checks plus the full browser
suite; `pnpm check:browser:container` selects the container path. Missing
prerequisites fail the selected qualification rather than skipping tests.

Target one Vitest suite:

```sh
pnpm test:quality scripts/tests/test-local-tasks.test.ts
```

The [refresh recipe regressions](test-refresh-recipes.test.ts) cover historical
ABI boundaries, Native configuration changes, provider failure/redaction, changed
anchors and stale review packets. They use injected providers and perform no live RPC.

## Vitest suites

The compiler container suite checks checksum rejection, self-contained inputs,
Standard JSON error handling and runtime isolation without requiring Docker.
Run it with `pnpm test:quality scripts/tests/test-solc-container.test.ts`.
Actual compiler reproduction is an opt-in evidence operation described in the
[evidence tools manual](../evidence/README.md#source-inspection-and-build-comparison).

| Suites                                                                                                                                                                                                 | Contract under test                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| [test-local-tasks.test.ts](test-local-tasks.test.ts)                                                                                                                                                   | Local task creation, guidance, lifecycle structure, and invalid trees                                             |
| [test-context-retrieval.test.ts](test-context-retrieval.test.ts)                                                                                                                                       | Bounded offline record, ABI, source and memory retrieval                                                          |
| [test-browser-container.test.ts](test-browser-container.test.ts)                                                                                                                                       | Container version, loopback exposure and cleanup without requiring Docker                                         |
| [test-source-boundary.test.ts](test-source-boundary.test.ts)                                                                                                                                           | Source/history boundaries and Git fixtures                                                                        |
| [test-coding-gates.test.ts](test-coding-gates.test.ts)                                                                                                                                                 | Type/lint/boundary rejection of deliberately invalid fixtures                                                     |
| [test-capability-fixtures.test.ts](test-capability-fixtures.test.ts)                                                                                                                                   | Synthetic capability-fixture preparation                                                                          |
| [test-pool-source.test.ts](test-pool-source.test.ts)                                                                                                                                                   | Retained source resolution and digest validation                                                                  |
| [test-explorer-build.test.ts](test-explorer-build.test.ts)                                                                                                                                             | Explorer and Standard JSON bytecode comparison, immutable handling and RPC response selection                     |
| [test-evidence-promotion.test.ts](test-evidence-promotion.test.ts)                                                                                                                                     | Evidence proposal, reviewed apply, concurrent edits and recovery                                                  |
| [test-voting-interfaces.test.ts](test-voting-interfaces.test.ts)                                                                                                                                       | Generated voting interface evidence                                                                               |
| [test-third-party-incentives.test.ts](test-third-party-incentives.test.ts)                                                                                                                             | Retained source/gauge evidence, direct-vote boundaries, recipient distinctions and unsupported delivery rejection |
| [test-evidence-scope.test.ts](test-evidence-scope.test.ts)                                                                                                                                             | Network scope, freshness, and import failure boundaries                                                           |
| [test-incentive-topology-generation.test.ts](test-incentive-topology-generation.test.ts)                                                                                                               | Historical topology after implementation restoration; reject gaps, ambiguity and incompatible generations         |
| [test-historical-incentive-abi.test.ts](test-historical-incentive-abi.test.ts)                                                                                                                         | Retained ABI acceptance, exact digests, closed generation ranges and source/runtime observation binding           |
| [test-current-price-state.test.ts](test-current-price-state.test.ts)                                                                                                                                   | Current-price-state evidence parsing/validation                                                                   |
| [test-indexing-reconciliation.test.ts](test-indexing-reconciliation.test.ts)                                                                                                                           | Bounded indexing and reconciliation cases                                                                         |
| [test-foundational-package-generation.test.ts](test-foundational-package-generation.test.ts)                                                                                                           | Chains/Contracts generation and malformed input rejection                                                         |
| [test-savings-generation.test.ts](test-savings-generation.test.ts), [test-lending-generation.test.ts](test-lending-generation.test.ts), [test-vault-generation.test.ts](test-vault-generation.test.ts) | Projection drift and evidence failures in temporary repositories                                                  |
| [test-knowledge-authoring-example.test.ts](test-knowledge-authoring-example.test.ts)                                                                                                                   | Executable synthetic authoring example and invalid cases                                                          |

## Standalone checks

`pnpm check:inventory` assigns every `scripts/tests/*.test.ts` file to exactly
one of the quality config, optional browser config or documented Node runner.
Register new suites before running `pnpm check`. The quality suite includes
regressions for Markdown file/heading targets, dependency direction,
incentive fixture diagnostics and inventory omissions.

These are separate from the quality Vitest selection. Run them explicitly when
changing their owning automation or when a module index requires them:

| Script                                                     | Command / purpose                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [test-agent-skills.test.ts](test-agent-skills.test.ts)     | `node --test scripts/tests/test-agent-skills.test.ts` — established Node test runner for skill validation/materialization |
| [test-contract-provenance.ts](test-contract-provenance.ts) | `node scripts/tests/test-contract-provenance.ts` — provenance negative cases                                              |
| [test-network-profiles.ts](test-network-profiles.ts)       | `node scripts/tests/test-network-profiles.ts` — network capability profile cases                                          |
| [test-knowledge-structure.ts](test-knowledge-structure.ts) | `node scripts/tests/test-knowledge-structure.ts` — synthetic v0.4 modules and invalid references                          |
| [test-manifest-version.ts](test-manifest-version.ts)       | `node scripts/tests/test-manifest-version.ts` — manifest/changelog rules                                                  |

## Built artifacts and clean checkout

`pnpm test:built` invokes these scripts in its declared order:

- [test-foundational-built-packages.ts](test-foundational-built-packages.ts)
- [test-savings-built-package.ts](test-savings-built-package.ts)
- [test-lending-built-package.ts](test-lending-built-package.ts)
- [test-vault-built-package.ts](test-vault-built-package.ts)
- [test-borrowing-built-package.ts](test-borrowing-built-package.ts)
- [test-sdk-references.ts](test-sdk-references.ts)
- [test-writer-built-packages.ts](test-writer-built-packages.ts)
- [test-native-built-package.ts](test-native-built-package.ts)
- [test-cli-built-package.ts](test-cli-built-package.ts)

To isolate a failure, run `pnpm build` and then `node scripts/tests/<filename>`.
These checks exercise imports, declarations, SDK reference examples, or
deterministic operation fixtures through built entrypoints. They do not submit
live transactions.

The CLI built check additionally generates a reference bundle under
`packages/cli/dist/assets`, packs the prebuilt packages, and verifies an external
consumer in a temporary directory with offline installation and retrieval.
It also upgrades between different builds sharing one version, restores an
interrupted real installation, and verifies batch additions after upgrading.
It requires the local pnpm store and the current CLI distribution inputs.

[test-clean-workspace.ts](test-clean-workspace.ts) backs `pnpm test:clean`.
It excludes local/private roots and build/install output from the copied source,
requires the pinned dependencies in the local store, and removes its temporary
workspace after success or failure. See the
[testing standard](../../docs/standards/testing.md) before adding a suite.
