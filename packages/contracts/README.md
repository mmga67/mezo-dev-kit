# Contracts

`@mezo-dev-kit/contracts` resolves contract identities, deployment generations, and ABI interfaces at an explicit network and block. Use it to select the deployment and interface a reader or protocol workflow needs.

## Start here

For a separate application, use [MDK application setup](../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../docs/guides/SDK_DEVELOPMENT.md). Once installed, resolve a catalog
entry locally at an illustrative block:

```ts
import { resolveContract } from "@mezo-dev-kit/contracts";

const token = resolveContract({
  contractId: "musd.token",
  networkId: "mezo-mainnet",
  blockNumber: 12_000_000n,
});

console.log(token.deploymentId, token.address, token.readAbi);
```

The result identifies the retained deployment and its read interface. For a live read, use the
provider's selected block and verify runtime through the owning reader. The
[deployment lookup recipe](../../examples/contracts/README.md) accepts an application-selected ID;
the [API reference](REFERENCE.md) explains resolution failures and historical limits.

## Choose a lookup

`getNativeAssetProfile` also exposes the bounded BTC/MEZO native-asset candidate
metadata described in the [reference](REFERENCE.md#getnativeassetprofile--inspect-native-asset-candidates).
Its wrapper/source observations do not enable new pool, swap or bridge operations.

`getAtomicSwapRouterProfile` supplies the narrow router provenance and ABI used
by Swaps' [bounded atomic recipe](../swaps/REFERENCE.md#bounded-atomic-mixed-swap).
It does not expose a generic command executor or establish current runtime identity.

| Need                                            | API                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| A deployment and read-only ABI                  | `resolveContract`                                                                                 |
| A curated state-changing operation              | `resolveOperation`                                                                                |
| Expected runtime or a discovered-role interface | Runtime and interface helpers in the [API reference](REFERENCE.md#functions-and-registry-methods) |
| Decoding at a recorded historical coordinate    | `resolveHistoricalContractEvidence`                                                               |

The package reads generated data and makes no RPC calls. Core and protocol
packages use the returned identities and interfaces with an explicit transport.

ID validation and listing do not initialize the full resolver. Registry handles
share one validated, deeply immutable catalog, initialized on first construction
or resolution. Reuse a handle when injecting it into readers; additional handles
do not copy the ABI catalog. See [construction and failures](REFERENCE.md#createcontractregistry).

## Scope

This package is available through private MDK artifacts, not a public npm release.
A resolved ABI establishes its documented
registry scope; it does not grant permission to send a transaction. Current
operation resolution and [historical evidence](REFERENCE.md#historical-evidence)
are separate result types. Historical evidence cannot serve as a current writer target.

Missing, ambiguous, unsupported, or incompatible generations fail explicitly.
Dynamic pools, gauges, and vault roles must be discovered and verified through
their protocol roots. An open validity range is not an immutability guarantee.

The [Native Bridge generations](../../knowledge/contracts/records/native-bridge-upgrade-2026-11-11.json)
retain seven activation ranges. The two reproduced successors have deployment/ABI
admission, and current resolution selects the latest. MEZO NTT uses separate
1.3.1 identities from MUSD's 1.1.0 contracts. Admission establishes contract identity;
the owning workflow still checks current operation prerequisites.

[Contract knowledge](../../knowledge/contracts/README.md) owns deployments,
full ABIs, and provenance. See [canonical generation](REFERENCE.md#canonical-generation)
for updating the runtime projections.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/contracts check
```

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
