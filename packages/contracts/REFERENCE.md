# Contracts SDK reference

Use `@mezo-dev-kit/contracts` to resolve a contract's deployment and ABI at a specific network and
block. Start with `resolveContract` for a single lookup, or inject `createContractRegistry()` into a
reader that needs repeated lookups.

A **deployment generation** identifies the code and interface valid for a recorded period. An
**ABI** describes how to encode calls and decode results. Resolution reads the generated catalog
without RPC; live runtime verification is a separate step. Use `readAbi` for read calls and the
curated operation resolver when an owning protocol needs an allowed transaction interface.

The Ethereum Native Bridge's [two successor generations](../../knowledge/contracts/records/native-bridge-upgrade-2026-11-11.json)
are in the registry with their ABIs. A current lookup selects the latest generation.
For historical lookups, the registry retains all seven activations and the earlier ABI evidence. MEZO NTT has
separate manager/transceiver identities and NTT 1.3.1 ABIs on Mezo and Ethereum.
Registry admission establishes identities, while Bridges owns route preparation,
recovery and delivery requirements.

See [application setup](../../docs/guides/MDK_CLI.md#guided-setup) for standalone artifacts, or
[workspace setup](../../docs/reference/sdk.md) for contributor usage. Protocol packages own
transaction preparation and execution requirements.

What do you need to look up?

| Need                                          | Entry point                            | What remains with the caller                                               |
| --------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------- |
| Registered deployment and read ABI at a block | `resolveContract`                      | Read at that coordinate and verify runtime/topology.                       |
| Curated transaction function or receipt event | `resolveOperation`, `resolveEvent`     | Use the owning protocol's preparation or receipt workflow.                 |
| Expected runtime or discovered-role template  | Runtime, role, pool and voting helpers | Discover and verify the actual instance; a template is not an address.     |
| Generic token call/event shapes               | `getTokenInterface`                    | Establish token, asset and spender identity.                               |
| Recorded older generation                     | `resolveHistoricalContractEvidence`    | Stay within observed coverage; the result cannot qualify a current writer. |

On this page:

- [Functions and registry methods](#functions-and-registry-methods)
- [Resolution input and result](#resolution-input-and-result)
- [Example](#example)
- [Errors and public types](#errors-and-public-types)
- [Operation and runtime interfaces](#operation-and-runtime-interfaces)
- [Basic pool interface profiles](#basic-pool-interface-profiles)
- [Voting interface profiles](#voting-interface-profiles)
- [Historical evidence](#historical-evidence)
- [Canonical generation](#canonical-generation)

## Functions and registry methods

### `resolveContract`

Resolve a registered contract's deployment and read interface at one exact network/block
coordinate. Supply stable MDK IDs, not addresses or numeric chain IDs, and a nonnegative bigint
block number. There is no default network or `"latest"` block; this function makes no RPC request.

**Call:** `resolveContract(input)`

**Input → result:** `ContractResolutionInput → Readonly<ResolvedContract>`

```ts
import { resolveContract } from "@mezo-dev-kit/contracts";

const token = resolveContract({
  contractId: "musd.token",
  networkId: "mezo-mainnet",
  blockNumber: 12_000_000n, // Illustrative catalog lookup, not a fresh provider observation.
});

console.log(token.address, token.deploymentId, token.readAbi);
```

Use `address` and `readAbi` together at the returned `blockNumber`. A matching deployment range
includes its start block and excludes its end block. The resolver requires accepted, supported
deployment and ABI records; it rejects an older implementation when the catalog's current ABI
does not apply. An open range means no recorded supersession, not that future code is known.

Missing deployment, unsupported lifecycle, overlapping supported records and incompatible older
generations have distinct [error codes](#errors-and-public-types). Handle those at the application
boundary rather than substituting another address, ABI or block. The [input-handling example](#example)
preserves the reason for an unavailable result.

### `listContractIds`

List generated stable contract IDs, without selecting a network or block. The frozen list can
include IDs that cannot resolve at a requested coordinate; it is not a list of live contracts.

**Call:** `listContractIds()`

**Input → result:** none → readonly `ContractId[]`

Use IDs as keys when presenting choices, then resolve the selection. Do not depend on list order
or a fixed count. When upgrading artifacts, revalidate persisted IDs; the generated `ContractId`
union follows the installed catalog.

### `isContractId`

Narrow an untrusted value to `ContractId` by exact generated membership. Non-strings and unknown
IDs return `false` without throwing. Membership does not establish network, deployment, ABI or
operation availability; the [example](#example) follows it with coordinate resolution.

**Call:** `isContractId(value)`

**Input → result:** `unknown → value is ContractId`

### `createContractRegistry`

Return an immutable local registry with `resolve(input)` and `listContractIds()`. Use this factory
when Core or a protocol reader requires a `ContractRegistry` port. Simple lookups can use the
top-level functions, which already share a default registry.

**Call:** `createContractRegistry()`

**Input → result:** none → `Readonly<ContractRegistry>`

The registry method is named `resolve`, while the top-level function is `resolveContract`. There is
no public custom-data constructor or arbitrary address fallback.

Construction takes no configuration and performs no I/O. Each call returns a separate frozen
handle backed by one shared, deeply immutable validated catalog. Once initialized, that catalog
remains for the lifetime of the loaded module; the first construction still pays its full cost.
The catalog initializes on the
first construction or `resolveContract` call, rather than module import; malformed generated data
can fail at that point. Returned ABI data may be shared across handles; never mutate it or depend
on reference identity. `isContractId` and `listContractIds` need only the generated ID list. Restore a matching artifact, or as
a contributor repair and regenerate canonical inputs; retrying an RPC cannot repair a catalog.

### `registry.resolve`

`registry.resolve(input)` has the same inputs, result and failures as `resolveContract(input)`.
For example, `createContractRegistry().resolve(input)` resolves the same coordinate locally.
The shorter method name is the existing injected-port contract; no rename or wrapper is required.
`registry.listContractIds()` likewise has the top-level listing behavior.

## Resolution input and result

`ContractResolutionInput` requires `contractId: ContractId`, `networkId: NetworkId` from Chains, and
`blockNumber: bigint`.

| Result fields                                                          | Meaning                                                                |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `contractId`, `networkId`, `deploymentId`, `address`, `blockNumber`    | Selected identity, generation, and requested coordinate.               |
| `deploymentFromBlock`, `currentCodeFromBlock`, `implementationAddress` | Deployment/code activation bounds and nullable implementation address. |
| `contractType`, `provenanceClass`, `abiAppliesTo`                      | Type and scope of deployment/source evidence.                          |
| `readAbi`                                                              | ABI entries for view/pure calls plus events and errors.                |
| `abi`                                                                  | Canonical and projected entry counts; file, ABI, and semantic digests. |
| `evidence`, `limitations`                                              | Catalog verification/review dates and support limits.                  |

`abi` is digest metadata, not the callable ABI array: use `readAbi` with your codec.
Payable/nonpayable functions, constructors, fallback, and receive entries are absent. Resolution
performs no RPC or current runtime-bytecode check. Consumers needing runtime reconciliation must add
it, as the protocol readers do.

Catalog `verifiedAt`/`reviewAfter` dates are carried as evidence metadata. Resolution does not read
a clock or refresh evidence, so a successful lookup is not a current readiness check. `ContractAddress`
remains a compatible hexadecimal-string type; generated addresses are validated through EVM at
registry construction. That type alone proves no address shape, deployment role or ownership for
an arbitrary caller-supplied string.

## Example

Resolve an externally supplied contract ID and retain the reason when a known contract cannot be
used at the requested block:

```ts
import {
  ContractRegistryError,
  createContractRegistry,
  isContractId,
  listContractIds,
  resolveContract,
} from "@mezo-dev-kit/contracts";
import type { NetworkId } from "@mezo-dev-kit/chains";

export function inspectDeployment(input: unknown, networkId: NetworkId, blockNumber: bigint) {
  if (!isContractId(input)) {
    return { status: "unknown" as const };
  }

  try {
    const contract = resolveContract({ contractId: input, networkId, blockNumber });

    return { status: "available" as const, contract };
  } catch (error) {
    if (error instanceof ContractRegistryError) {
      return { status: "unavailable" as const, code: error.code, context: error.context };
    }

    throw error;
  }
}

export const registry = createContractRegistry();

export const contractIds = listContractIds();
// Obtain blockNumber from your selected provider before using it for a live read.
```

The helper returns `unknown`, `available`, or `unavailable`. A known ID can still lack a supported
generation at that block; the returned registry error explains that distinction.

Inject `registry` into [Core](../core/REFERENCE.md) or a protocol reader. Historical resolution can
fail even when a contract ID exists: an old proxy generation needs a matching supported ABI. An open
validity interval records no observed supersession, not a guarantee against future upgrades.

## Errors and public types

`ContractRegistryError(code, message, context, options?)` exposes `code`, structured `context`, and
an optional `cause`. Branch on class and code, not message text.

| Code                              | Meaning and caller action                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidContractInput`            | Correct the required input or nonnegative bigint coordinate. Historical lookup also uses this for an unknown contract ID.                    |
| `UnknownContractId`               | Current resolution received a nonempty ID outside the generated set; select from `listContractIds`.                                          |
| `MissingDeployment`               | No deployment covers this network/block. Keep the requested coordinate; do not silently substitute a current deployment.                     |
| `UnsupportedDeploymentState`      | Matching records are outside the resolver's eligible lifecycle. Inspect their recorded support/review scope.                                 |
| `OverlappingDeployments`          | More than one eligible deployment or historical observation matches. The canonical owner must resolve the ambiguity.                         |
| `HistoricalGenerationUnsupported` | Current ABI resolution cannot represent this older generation. Use separate historical evidence only if it covers the requested observation. |
| `HistoricalEvidenceUnavailable`   | No retained historical observation covers the coordinate, even if the implementation interval is known. The gap remains unavailable.         |
| `AbiUnavailable`                  | The ABI, curated method/event, runtime or role profile is absent or ambiguous. Check the exact network, method and supported scope.          |
| `MalformedGeneratedContract`      | Generated identities, ranges or ABI metadata cannot be used. Restore or regenerate the artifact; do not bypass validation.                   |

Network resolution can propagate `ChainRegistryError`; Native token address validation can
propagate `EvmValueError`. Narrow errors at their owning boundary and preserve unexpected failures.
`context` is a shallow frozen record, not a redaction or JSON serialization contract. Historical
failure context can contain bigint coordinates; applications own safe logging and serialization.

Public types: `ContractAbiEntry`, `ContractAddress`, `ContractId`, `ContractRegistry`,
`ContractResolutionInput`, `ResolvedContract`, `ContractRegistryErrorCode`,
`ContractRegistryErrorContext`. See the [export list](src/index.ts),
[type definitions](src/registry.ts), and built declarations (`dist/index.d.ts`).

The operation, template and historical result types are described with their methods below. Import
them from the package root; generated modules and test constructors are not public subpaths.

## Operation and runtime interfaces

### `resolveOperation` — select a transaction ABI

Look up a curated operation by contract, network, block and function name. Supply exact input types
when the name is overloaded. This first applies `resolveContract` at the same coordinate, then
selects exactly one state-changing function from its bounded operation projection.

`resolveOperation({ contractId, networkId, blockNumber, functionName, inputTypes? })` returns
`ResolvedOperation` with `contract: ResolvedContract` and `functionAbi: ContractAbiEntry`. Its scope
includes mainnet `musd.borrower-operations`: `openTrove`, `addColl`, `withdrawColl`, `withdrawMUSD`,
`repayMUSD`, `adjustTrove`, `closeTrove`, `refinance`, and `claimCollateral`. It also exposes
Savings `deposit`, `withdraw`, `claimYield`, `approve`; MUSD `approve`; Morpho `supply`, `withdraw`,
`supplyCollateral`, `withdrawCollateral`, `borrow`, `repay`; and wrapper `depositAndStake`,
`withdraw`, `approve`; and the MEZO rebase distributor's `claim(uint256)`. Overloads require exact
`inputTypes`, e.g. `["uint256"]` for a direct wrapper call. The array is the ordered ABI input
`type` fields, not values or Solidity parameter names. Omitting it only succeeds when the curated
name is unique; `[]` selects a zero-input signature. Missing/ambiguous combinations throw
`AbiUnavailable`, while deployment failures retain the resolution errors above.

For registered MUSD NTT managers on Mezo, Ethereum and Base mainnet, ordinary private interfaces
include only the six-argument `transfer`, `completeOutboundQueuedTransfer`,
`cancelOutboundQueuedTransfer`, `completeInboundQueuedTransfer` and `executeMsg`. The registered
Wormhole transceiver exposes `receiveMessage`. Administrative, relayer-only and shortened transfer
entrypoints remain unavailable through this projection. The separate Bridges workflow owns
runtime/configuration, consent, fee, simulation and reconciliation requirements. The canonical
manager ABI includes the two source-matched `TransferSent` overloads from the accepted October 7
correction; the original TypeChain artifact is retained for audit. The correction changes event
metadata, not the curated transaction functions or writer support. See the
[receipt-observer explanation](../bridges/REFERENCE.md#message-identity-checks)
for the observer's separate event use.

For the current Native Bridge generations, the ordinary source projection exposes
`bridge.native-mezo-bridge` on Ethereum mainnet: `bridgeERC20(address,uint256,address)`, and
`bridge.native-assets-precompile` on Mezo mainnet: `bridgeOut(address,uint256,uint8,bytes)`. Both
are nonpayable calls; the bridged amount belongs in calldata. `bridgeOut` returns a boolean and
`bridgeERC20` has no return value. System injection, validator attestations, administration, Bitcoin
deposits and triparty operations are excluded. These are ABI and runtime lookup capabilities; the
Bridges source workflow and its release qualification remain separate. Older transfer generations
continue to require the historical evidence API.

Encode `closeTrove` at an illustrative block. This complete local example constructs calldata only:

```ts
import { resolveOperation } from "@mezo-dev-kit/contracts";
import { encodeFunctionData } from "@mezo-dev-kit/evm";

const operation = resolveOperation({
  contractId: "musd.borrower-operations",
  networkId: "mezo-mainnet",
  blockNumber: 12_000_000n,
  functionName: "closeTrove",
});

export const data = encodeFunctionData(operation.functionAbi);
```

Use `operation.contract` with its `functionAbi`; the result is not a prepared or simulated call.
For an actual borrower action, use Borrowing's preparation API for account, approval and transaction
requirements. ABI availability does not authorize submission or promote proposed support.

### `getNativeBridgeCalldataAbi` — decode observed bridge calls

Use this interface to inspect calldata from an observed transaction.

`getNativeBridgeCalldataAbi({ contractId, networkId, blockNumber })` resolves current source/system
calldata solely for decoding observed transactions. Its system `bridge` ABI does not appear in
`resolveOperation` and authorizes no writer.

The result is a readonly ABI array. Select the function that matches the observed calldata selector,
then decode with EVM's codec. Resolution uses the current catalog generation at the supplied block;
use historical evidence for older covered observations. Normal deployment errors propagate, and a
resolved deployment without a Native calldata profile throws `AbiUnavailable`.

### `getNativeTokenProfile` — inspect token expectations

Retrieve the expected precision and runtime identity for a recorded Native Bridge token
representation.

`getNativeTokenProfile({ networkId, tokenAddress })` returns a private `NativeTokenProfile`:
decimals, expected token bytecode hash, nullable proxy slot, implementation address/hash and
narrowly required extra read ABI. The four representations come from the indexed Native
qualification and existing mUSDC runtime owner. Verify these expectations at the actual coordinate;
a profile lookup alone establishes no live token identity or route support.

Supply a `NetworkId` and an address validated with EVM's `parseAddress` (or `parseUserAddress` for
user input). This lookup normalizes address case but accepts no block coordinate and discovers no
tokens. Unsupported network/address pairs throw `AbiUnavailable`; invalid address representation
throws `EvmValueError`. `extraReadAbi` can be empty. Hash formats match the
[current runtime expectations](#resolveruntimeidentity--inspect-expected-code) below.

### `getAtomicSwapRouterProfile` — inspect the bounded atomic router

`getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" })` returns an offline
`AtomicSwapRouterProfile`: address, factory anchor and target role, expected
runtime SHA-256, qualification observation block, the exact
`execute(bytes,bytes[],uint256)` ABI, and factory/init-code-hash getter bindings.
It performs no RPC. An unsupported network throws `AbiUnavailable`.

The generated profile binds the retained compiler input/output hashes and every
immutable word to the observed full runtime. It is private candidate metadata,
not a generic registered router or command authorization. Swaps owns the single
bounded recipe and verifies current code, factories, pools, tokens, allowance and
exact simulation. `observedBlock` is an eligibility floor, not an inferred
deployment activation boundary. Returned objects are detached from generator
state; callers must not treat their presence as release qualification.

### `getNativeAssetProfile` — inspect native asset candidates

`getNativeAssetProfile({ networkId, asset })` returns offline `NativeAssetProfile`
metadata for `asset: "btc" | "mezo"` on `mezo-mainnet`. Other selections throw
`ContractRegistryError` with `code: "AbiUnavailable"`; choose a supported profile
instead of substituting an arbitrary token address. There is no RPC or discovery.

The result includes the token address, 18-decimal precision, lowercase SHA-256
wrapper hash, pinned client source commit, full release-ABI digest, reported client
version prefix and a selected six-function interface. `abi` contains only
`balanceOf`, `allowance`, `decimals`, `approve`, `transfer` and `transferFrom`.
It does not register a Contract ID or add an executable `resolveOperation` target.
Returned arrays are independent copies; callers cannot change the shared catalog.

`observedCoordinate` records the retained block/hash and Unix-second timestamp;
its chain ID, block number and timestamp are bigint. It is evidence of a read at
that coordinate, not an activation height, historical interval or freshness
guarantee. `executionVersions` describes the pinned release's native version map.
Client version reporting and matching wrapper bytes do not prove the remote
native engine implementation cryptographically.

```ts
import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";

const btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" });
const mezo = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "mezo" });
console.log(btc.nativeGasAsset, mezo.nativeGasAsset); // true, false
```

These are **candidate profiles**, with qualified review and full native lifecycle
verification still pending. [Pools](../protocols/pools/REFERENCE.md#native-btc-and-mezo-pools)
and [Swaps](../swaps/REFERENCE.md#native-btc-and-mezo-routes) own their bounded private
extensions, client assertions and operation-specific checks. Metadata alone does not qualify an operation. The existing
four-representation Native Bridge profile remains separate and unchanged.

Both token interfaces use native Cosmos bank authorization. Positive approval
sets the selected denomination's total spend limit; zero removes that limit while
preserving other denomination limits. An absent grant is a no-op. A zero spender
is rejected. Delegated positive transfers consume authorization, including a
maximum-sized approval; owner-as-spender transfers do not require delegated
allowance. New grants have a finite 100-year expiration in the pinned source,
and updates preserve the existing expiration and native restrictions. The
conservative Tokens reset planner remains valid; no generic token policy changes.

`nativeGasAsset` means BTC token transfers also change the EVM gas balance.
The selected ERC20-shaped calls are nonpayable; a pool/router's native-value
payment, existing balances, refund and output attribution need separate
operation-specific checks. Never enable a writer by matching this address alone.

### `resolveEvent` — select a receipt event

Retrieve an event ABI before decoding protocol receipt logs.

`resolveEvent({ contractId, networkId, blockNumber, eventName })` returns a curated
`ContractAbiEntry` for receipt decoding. This includes compiler-derived Morpho library events
omitted by its explorer/read ABI. It first resolves the deployment, then requires exactly one event
with that name. Deployment failures propagate; a missing or overloaded event name throws
`AbiUnavailable`. Unlike `resolveOperation`, this method has no signature-selection parameter.

For overloaded events such as NTT `TransferSent`, select the exact entry from the resolved
`readAbi` using its full ABI shape or event signature. Do not take the first name match. Decoding
still needs the owning reader to establish emitter, block and receipt identity.

### `getTokenInterface` — generic ERC-20 shapes

`getTokenInterface(): readonly ContractAbiEntry[]` returns the canonical `balanceOf`, `allowance`,
`decimals`, `approve`, `Transfer` and `Approval` shapes. It accepts no address, network or
configuration and performs no discovery or RPC. Use it when a token consumer already establishes
token and spender identity through its own domain checks.

Select an exact function locally:

```ts
import { getTokenInterface } from "@mezo-dev-kit/contracts";

const allowanceAbi = getTokenInterface().find(
  (entry) => entry.type === "function" && entry.name === "allowance",
);

if (!allowanceAbi) {
  throw new Error("missing canonical allowance ABI");
}

console.log(allowanceAbi.inputs, allowanceAbi.outputs);
```

The entry describes the two address inputs and integer output; it is not an allowance value.
The array includes `approve`, so it is not the read-only projection returned by `resolveContract`.
Results are copied from generated data to isolate later lookups. There is no token-specific
availability check or failure result because no token was selected.

### `resolveRoleInterface` — inspect a discovered role

A role is a protocol-discovered contract, such as a gauge, whose address must be verified by its
owning reader.

`resolveRoleInterface({ role, networkId })` returns `ProtocolRoleInterface` with
`role: ProtocolRole`, `anchorContractId`, exact `runtimeSha256` and curated `abi`. Current roles are
`savings-gauge`, `vault-v2`, and `vault-gauge` on mainnet. They are source/runtime templates. The
owning protocol must discover and verify the address and topology at the requested block. Gauge
operations are `deposit`, `withdraw`, `getReward`; VaultV2 operations are `deposit`, `mint`,
`withdraw`, `redeem`, `approve`. Template availability is not writer support.

The role helpers accept a network string and their declared role/domain union; a non-mainnet or
unknown role/domain throws `AbiUnavailable`. They select templates without a block or live address.
For example, `resolveRoleInterface({ networkId: "mezo-mainnet", role: "savings-gauge" })` returns
the expected Savings gauge template, not a discovered gauge. Use the anchor through the owning
reader to establish the actual address and mappings.

### `resolveRuntimeIdentity` — inspect expected code

Retrieve catalog code hashes and proxy expectations for comparison with provider responses.

`resolveRuntimeIdentity({ contractId, networkId, blockNumber })` returns `ContractRuntimeIdentity`:
`addressCodeSha256`, nullable `implementationCodeSha256`, and nullable `implementationSlot`. Its
generated scope includes the mainnet MUSD borrowing roots, Savings, Morpho, the USDC Lending Vault
wrapper, basic pools/router, escrows, voters, reward factory, MEZO rebase distributor/minter, CL
factory, pool implementation, position manager, swap router and gauge factory/implementation,
institutional roots and Skip native interface, the six registered NTT manager/transceiver
deployments on Mezo, Ethereum and Base, and the two current Native Bridge deployments above. Native
expectations are selected by resolved deployment ID: the Ethereum proxy has code, implementation
code and slot checks; Mezo has a wrapper code check. A wrapper hash alone does not establish native
client execution behavior. Consumers fetch bytes and slots at their own coordinate and compare them;
a catalog hash is not a live verification. Runtime lookup retains normal deployment resolution
failures. `readAbi` remains the separate read-call interface.

SHA-256 code hashes are lowercase 64-character hex strings without `0x`. `implementationSlot` is
a 32-byte `0x`-prefixed storage key or `null`; the corresponding implementation-code hash can also
be `null`. Do not substitute the historical API's Keccak-256 `codeHash` for a current SHA-256
expectation. A resolved deployment without a projected identity throws `AbiUnavailable`.

Inspect expectations locally at the same coordinate as the resolved token:

```ts
import { resolveContract, resolveRuntimeIdentity } from "@mezo-dev-kit/contracts";

const token = resolveContract({
  contractId: "musd.token",
  networkId: "mezo-mainnet",
  blockNumber: 12_000_000n,
});

const expected = resolveRuntimeIdentity(token);

console.log(token.address, expected.addressCodeSha256, expected.implementationSlot);
```

No bytecode or storage was read. Use Core's runtime verification or the owning protocol reader
before relying on those expectations for an operation.

## Basic pool interface profiles

### `resolveBasicPoolInterface` — pool and registry profiles

Select the interface template used to verify a discovered basic pool or factory registry.

`resolveBasicPoolInterface({networkId, role}): BasicPoolInterface` supports mainnet roles `pool` and
`factory-registry`. Each returns `anchorContractId`, getter name, expected implementation/registry
`runtimeSha256`, pinned `sourceSha256`, and a curated `abi`. The Pool profile is for the
implementation; a pool clone's own bytes must also be validated. Runtime/template presence does not
prove factory membership, token order, stable mode, reserves or ownership. Both source bundles
reproduce their executable bytes and match pinned Tigris primary source. Private operation support
remains proposed pending review.

For example, `resolveBasicPoolInterface({ networkId: "mezo-mainnet", role: "pool" })` selects
the implementation profile. A non-mainnet network or unknown role throws `AbiUnavailable`.
`getter` names the discovery method on the anchor; `runtimeSha256` and `sourceSha256` are distinct
SHA-256 identities, not interchangeable checks against arbitrary pool bytecode.

`resolveOperation` additionally curates basic Router `addLiquidity`, `removeLiquidity`, and
`swapExactTokensForTokens` on mainnet. Router and PoolFactory runtime identities are also projected.
Direct Pool `mint`, `burn` and `swap`, governance and unsafe/FOT variants are not public operation
helpers.

The CL position manager projection supplies `mint`, `increaseLiquidity`, `decreaseLiquidity`,
`collect`, `burn`, and single-NFT `approve` with exact shapes. Pools owns asset/owner/range checks,
the existing-pool zero-price sentinel, approval planning, simulation and accounting-versus-payment
reconciliation. The CL gauge implementation projection supplies `deposit(uint256)`,
`withdraw(uint256)` and the two `getReward` overloads. Select explicit `inputTypes`; the address
overload is voter-only. Calls target a verified dynamic gauge, not the implementation address.
Incentives owns that role and lifecycle. The CL router projection supplies `exactInputSingle` and
`exactInput`. Swaps owns bounded source-based quoting, token/spender checks, the exact tuple/packed
path, default price-limit sentinel and complete receipt/asset reconciliation.

## Voting interface profiles

### `resolveVotingInterface` — voter discovery

Select the voter contract and its recorded target-list layout for a voting domain.

`resolveVotingInterface({networkId, domain}): VotingInterface` selects a mainnet `VotingDomain`
(`pools`, `boost`, `validator`), returning `contractId`, `listGetter`, decimal `targetListSlot`
and decimal `rewardTokenSlot`.
These slots derive from retained compiler layouts reproduced against the accepted executable. Verify
the runtime before reading the mapping's dynamic-array length; they are generation-specific.

`targetListSlot` is a decimal integer string, not a hex storage key or a list length. This lookup
accepts no account, token ID or block and returns no vote state. Unsupported network/domain
combinations throw `AbiUnavailable`.

`rewardTokenSlot` locates the compiler-verified address field at byte offset zero. Validate the
runtime first, read the full storage word at a coherent block, and require zero high bytes before
decoding its low 20 bytes as an address. This enables private token identity checks where the voter
exposes no getter; it does not grant a distribution or voting capability.

### `resolveVotingRewardInterface` — reward contract templates

Retrieve the bytecode template and ABI for a discovered fee or bribe reward contract.

`resolveVotingRewardInterface({networkId, role}): VotingRewardInterface` selects `fees` or `bribe`,
returning `factoryContractId`, full `runtimeTemplate`, `immutableWords` (`role`, byte `start`), and
curated `abi`. The owning reader must resolve the current voter mapping, substitute every
`forwarder`/`voter`/`ve` immutable, compare the full child runtime, and verify its getters. A
template never establishes an arbitrary address as a reward contract.

`runtimeTemplate` is hexadecimal bytecode; each `start` is a byte offset for a 32-byte immutable
word, not a string-character offset or Solidity storage slot. Unsupported network/role combinations
throw `AbiUnavailable`. The method selects a template without reading or discovering a reward address.

`resolveOperation` includes `vote`, `reset`, and `claimBribes` for all three voters, plus
`claimFees` for PoolsVoter. Their events and exact runtime identities are projected with the reward
factory. Escrow lock operations are also curated. These are private implementation inputs; use the
Incentives preparation API.

Inspect the validator voter and its bribe reward template without RPC:

```ts
import { resolveVotingInterface, resolveVotingRewardInterface } from "@mezo-dev-kit/contracts";

const voter = resolveVotingInterface({ networkId: "mezo-mainnet", domain: "validator" });

const rewards = resolveVotingRewardInterface({ networkId: "mezo-mainnet", role: "bribe" });

console.log(voter.contractId, voter.targetListSlot, rewards.immutableWords);
```

The result identifies the voter and template fields that the Incentives reader uses for discovery.
It is not a verified reward-contract address.

## Historical evidence

### `resolveHistoricalContractEvidence` — recorded historical observations

Inspect a specifically observed historical generation when the current deployment resolver cannot
represent it.

`resolveHistoricalContractEvidence(input: ContractResolutionInput): HistoricalContractEvidence`
resolves the separate proposed historical catalog. It throws `HistoricalEvidenceUnavailable` for
gaps, including unobserved blocks inside an otherwise known implementation interval. Existing
resolvers keep their current generation restrictions.

Supply the same explicit ID/network/nonnegative bigint coordinate shape as current resolution.
Unknown contract IDs or invalid blocks throw `InvalidContractInput`; network validation can throw
`ChainRegistryError`. Overlapping observation coverage throws `OverlappingDeployments`, and a
record outside the private historical lifecycle throws `UnsupportedDeploymentState`. None of these
failures triggers a fallback to a current ABI. Preserve the error and the requested coordinate.

The result contains `kind: "historical-contract-evidence"`, logical `contractId`, `networkId`,
`generationId`, `address`, and the exact `coordinate` (bigint block number and hash).
`coverage.fromBlock` and `coverage.untilExclusiveBlock` describe observation coverage, not
installation heights. `runtime` provides `codeAddress`, the Keccak-256 `codeHash`,
`implementationAddress`, `implementationSlot`, `executionVersion`, and `provenanceClass`. The caller
must verify these at the coordinate when observing live provider responses.

`readAbi` contains view/pure functions and events. `calldataAbi` contains the full generation's
functions for decoding included calls, including system payloads. It is not an operation allowlist.
`evidence` preserves lifecycle, `verifiedAt`, and SHA-256 digests for ABI serialization, source,
build and observations. `limitations` travels with the result. Nested ABI data and result fields are
immutable. Artifact and source/build provenance are checked by generation; runtime does not re-read
files or qualify release evidence.

This type intentionally lacks current deployment fields and is not assignable to `ResolvedContract`.
It adds no fallback to current ABI resolution, signer, writer or supported route. Initial profiles
remain pending qualified review.

Inspect a retained Native Bridge observation at its recorded historical block:

```ts
import { resolveHistoricalContractEvidence } from "@mezo-dev-kit/contracts";

const evidence = resolveHistoricalContractEvidence({
  contractId: "bridge.native-assets-precompile",
  networkId: "mezo-mainnet",
  blockNumber: 8_944_561n,
});

console.log(evidence.generationId, evidence.coordinate, evidence.evidence.reviewStatus);
```

The returned generation and coordinate describe that observation’s coverage. They cannot be
substituted for a current `ResolvedContract`.

## Canonical generation

The candidate `native-assets.generated.ts` projection follows indexed
`contracts:native-asset-runtime`, its pinned client bundle and fixed-block
observation. BTC runtime identity references the existing Native token owner;
MEZO has its own observed wrapper identity. Generation verifies artifact/file
digests, source addresses, wrapper bytes, numeric ABI reads and unchanged
candidate/proposed review labels. It grants no execution eligibility.

Generated files have several build-time owners; the package's main generator does not own every
operation projection:

| Output under `src/`                | Generator and canonical inputs                                                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `data.generated.ts`                | `generate-contracts-package.ts`: indexed deployment/ABI catalogs and full ABI artifacts.                                                  |
| `historical.generated.ts`          | The same generator with the Contracts historical-evidence tool: separate observation/source/build artifacts.                              |
| `ntt.generated.ts`                 | The same generator with NTT projection validation: registered deployments and the accepted corrected manager ABI.                         |
| `native.generated.ts`              | The same generator with Native interface/token validation: current deployments and indexed qualification/runtime owners.                  |
| `operations.generated.ts`          | `generate-borrowing-package.ts`: Contracts' BorrowerOperations ABI/runtime records, validated alongside the Borrowing formula projection. |
| `protocol-operations.generated.ts` | `generate-protocol-operations.ts`: Contracts ABIs, operation-source, role/runtime, pool and voting source/reproduction records.           |

These are contributor build steps. Installed consumers import package-owned TypeScript projections
through public APIs; they need no repository knowledge files or generator. The shared Borrowing
generation step creates no runtime dependency from Contracts to the Borrowing package.

`scripts/generate/generate-contracts-package.ts` resolves `contracts:contract-deployments`,
`contracts:contract-abis`, and every indexed `contracts:abi.*` artifact. It validates lifecycle
fields, IDs, addresses, validity/generation ranges, ABI references/counts/file digests, and
read-entry mutability. It records a SHA-256 digest over the Contracts module index and all exact
consumed bytes, then emits `src/data.generated.ts` deterministically. Runtime code never reads
`knowledge/`.

It also projects ordinary Native source calls and current deployment runtime expectations into
`src/native.generated.ts`, checking the accepted deployment lifecycle, provenance class and exact
source-call signature. Bounded token profiles and observation-only calldata come from their indexed
owners, with artifact digests and runtime/proxy bytes checked during generation. Bridges owns source
execution; historical observation coverage stays separate.

The same generator validates `contracts:historical-contract-evidence` and its separate
source/build/RPC artifacts, then emits `src/historical.generated.ts`.
`resolveHistoricalContractEvidence` returns `HistoricalContractEvidence` at explicitly observed
blocks. Its separate calldata ABI is for observing included transactions. It cannot be passed as
`ResolvedContract` to current operation or runtime helpers. See
[Contract identity and provenance](../../docs/manifest#contract-identity-and-provenance). These
additional profiles remain proposed pending qualified release review. Contracts' offline capture
tools use its existing EVM workspace dependency; build EVM before invoking the generator directly
from a fresh checkout.

```sh
pnpm --filter @mezo-dev-kit/contracts generate:check
node scripts/generate/generate-borrowing-package.ts --check
node scripts/generate/generate-protocol-operations.ts --check
```

Do not edit generated data. Update and validate the canonical Contracts owner, regenerate, and
review input and output together. Drift checks compare retained inputs and outputs; they do not
refresh observations, advance review dates or qualify a protocol writer.
