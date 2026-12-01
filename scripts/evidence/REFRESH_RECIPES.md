# Bounded evidence refresh recipes

Use this tool when you have a saved observation and want to compare its result
with the same read-only calls at a selected mainnet block. The review packet
keeps the expected bytes and what the provider returned. It handles current Contracts generations, the public historical
observation catalog, and accepted indexed historical incentive ABI bindings.
It compares Native membership/minima independently of runtime identity. The output
is a local review packet; it never renews a deadline or imports canonical evidence.

Build the workspace with `pnpm build` and check generated inputs with
`pnpm generate:check` first. The tool resolves the installed Evidence and foundation
packages through their public export maps; it needs the existing workspace install.
No provider, key, endpoint ranking or new dependency is bundled.

## Prepare and capture

Resolve the owning indexed observation, deployment and ABI before preparing a
recipe. Copy exact `eth_call` calldata and expected result bytes from that retained
observation, then select an explicit block number/hash on the same network.
The expected bytes remain a historical comparison baseline, not a current claim.
The tool checks their ABI shape but does not authenticate their origin. Record the
indexed baseline reference in the owning task and verify it during domain review.
Create the task-owned output directory first.

The JSON input has exactly these fields:

| Field         | Meaning                                                                     |
| ------------- | --------------------------------------------------------------------------- |
| `networkId`   | Registered mainnet network; historical testnet is excluded                  |
| `blockNumber` | Decimal string for block-end state                                          |
| `blockHash`   | Expected 32-byte block hash                                                 |
| `reads`       | 1–100 unique reads with `id`, `contractId`, `calldata`, `expected`, `kind`  |
| Read `id`     | Lowercase identifier, letters/digits/hyphens, at most 80 characters         |
| Read `kind`   | `configuration`, evolving `state`, Native `membership`, or Native `minimum` |

`membership` requires `erc20Mappings()` on `bridge.native-assets-precompile`;
`minimum` requires `ERC20Tokens(address)` on `bridge.native-mezo-bridge`.
Resolve the token universe from the owning baseline; a bounded list of minima
cannot establish every possible token's state. Membership and minimum results are
exact ABI byte comparisons. Interpret removed mappings, zero entries and maximum
integer minima through the [Native bridge owner](../../knowledge/workflows/bridges/review/gaps.md#native-bridge).
A matching runtime is not a configuration or transfer-eligibility claim.

Supply URLs through existing environment variables. The following paths and
variable names are placeholders for the active task and its injected providers:

```sh
node scripts/evidence/capture-refresh-recipe.ts capture \
  local/task-NNN/recipe.json local/task-NNN/packet.json \
  PRIMARY_RPC_URL ARCHIVE_RPC_URL
```

One to three explicitly selected providers are tried in order, once each. The CLI
uses Evidence's HTTP adapter with a 30-second timeout and 4 MiB response cap per
request. It disables redirects and supplies no wallet. Credentials stay in the
injected request implementation/environment; output uses numbered providers and
failure phases, never URLs or raw provider exceptions. Use the existing private
provider setup only within its authorization; do not copy it into a recipe.

Each attempt verifies chain identity and the exact block hash, checks address and
implementation runtime, selects view/pure functions from the correct ABI, decodes
results, then rechecks the anchor. A failed attempt remains in the packet. An
alternate provider must reproduce the same coordinate; it cannot repair a failure
by choosing a newer block. The first complete attempt supplies all comparisons.
If no attempt completes, every comparison is `unavailable` and the CLI exits 1
while retaining the packet. A complete capture can still contain `changed` values.

## Generation and review boundaries

The current public Contracts resolver is used only within its generation range.
The separate historical API covers retained observations, not arbitrary blocks.
The tool additionally qualifies accepted historical incentive bindings against
their indexed ABI bytes, source/runtime provenance and closed implementation
range. Missing, ambiguous or unsupported bindings fail before RPC. Built current
ABI/runtime identities are checked against canonical records to detect stale builds.

Only block-end observations are representable. A transaction index, log index or
other extra input field is rejected. Intermediate generations in the same
transaction require ordered upgrade receipts and trace evidence under the
[Contracts procedure](../../agents/skills/mdk-contract-knowledge/SKILL.md);
this tool does not fabricate intermediate storage or extend historical coverage.
For continuous proxy history use the separately scoped
[indexing procedure](../../docs/guides/INDEXING_RECONCILIATION.md). These recipes
are not range scans, network capability probes, explorer/source reproduction or
whole-system renewal tools.

Packets include the recipe, selected generation provenance, expected runtime
identities, per-provider coverage, comparisons, canonical input hashes and a
capture digest. Read tracing hashes the actual loaded bytes and rejects concurrent
changes. Inspect the packet and record the required qualified domain review under
[CONTRIBUTING](../../CONTRIBUTING.md#qualified-human-review).

Before consuming a reviewed packet, verify its exact SHA-256:

```sh
node scripts/evidence/capture-refresh-recipe.ts verify \
  local/task-NNN/packet.json REVIEWED_SHA256
```

Verification rejects different bytes, incomplete captures, changed canonical
inputs, future timestamps and captures at least 24 hours old. It performs no RPC
and no writes. Verification is not acceptance: the owning domain must still
review changes, select a scoped importer or prepare a separate canonical proposal,
preserve original observations, regenerate projections and run required checks.
This packet is not an input to the oracle importer; the
[oracle workflow](../../docs/guides/oracle-evidence-refresh.md) keeps its own full
capture format and digest-bound application gates. No generic apply command is
provided here.

The TypeScript functions in [refresh-recipe.ts](refresh-recipe.ts) accept injected
requests, clock and binding resolver for deterministic tests. Production uses
[refresh-binding.ts](refresh-binding.ts); a caller replacing that port owns its
qualification and cannot claim canonical generation selection from a fake.
