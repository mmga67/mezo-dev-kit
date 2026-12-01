# USDC Lending Vault SDK reference

Use `@mezo-dev-kit/usdc-lending-vault` to inspect a depositor’s vault position, preview asset/share
conversions, and prepare vault or wrapper operations. The reader composes the mUSDC lending reader
for the vault’s underlying market.

Keep three quantities separate: **mUSDC assets**, **VaultV2 shares**, and **wrapper receipts**. A
receipt represents a claim on the wrapper’s principal shares. Receipts may be held in the wallet or
staked in a gauge; the account’s beneficial holding counts each receipt once. Yield shares have
separate accounting.

Use `createVaultRpcReader` with Core’s `RpcTransport`, or `createVaultReader` with custom ports. A
preview describes a conversion at the observed state; available withdrawal liquidity and execution
gates need their own checks.

See [application setup](../../../docs/guides/MDK_CLI.md#guided-setup) for standalone private artifacts,
[package scope](README.md), [workspace setup](../../../docs/reference/sdk.md), and the
[vault walkthrough](../../../examples/use-usdc-vault/README.md).

On this page:

- [Reader](#reader)
- [Pure functions](#pure-functions)
- [Ports and example](#ports-and-example)
- [Snapshot fields](#snapshot-fields)
- [Errors and public types](#errors-and-public-types)
- [Writer](#writer)
- [Canonical inputs](#canonical-inputs)

## Reader

### `createVaultRpcReader` — use Core RPC

`createVaultRpcReader({ networkId, registry, transport })` returns `Readonly<VaultReader>` using
Core's `RpcTransport` and Lending's public ABI/transport adapters. This is the standard integration
path; no wallet or custom codec is needed. Construction performs no RPC and checks the local
mainnet configuration; `read` verifies the actual vault graph and underlying market.

Use [Core's `createRpcTransport`](../../core/REFERENCE.md#createrpctransport) with an
application-owned request function. Endpoint selection, timeouts and cancellation remain application
policy. The [example](#ports-and-example) uses this factory; the
[read recipe](../../../examples/use-usdc-vault/read.ts) retains the full snapshot for inspection.

### `createVaultReader` — configure depositor reads

`createVaultReader(config: VaultReaderConfig)` returns a `VaultReader`. Configuration requires
`networkId`, public `registry`, `transport: VaultTransport`, and `codec: LendingCodec` from
`@mezo-dev-kit/musdc-lending`.

Use this factory for custom [transport/codec ports](#ports-and-example). It returns the same reader
contract as the RPC factory and performs no reads during construction. Lending's codec is reused
deliberately; no separate Vault codec is required. Unsupported networks throw `VaultReadError`;
invalid composed ports can throw `LendingReadError` before any read.

### `reader.read` — inspect holdings and previews

`reader.read({ account, maxPriceAgeSeconds, previewAssets, previewShares, blockNumber? })` returns
`Promise<Readonly<VaultSnapshot>>`. Account and both preview quantities are required. Quantities,
price age in seconds, and the optional block number are bigint. `previewAssets` is mUSDC base units
and `previewShares` is VaultV2 shares. A head is selected once when the block is omitted. Only the
accepted mainnet topology/generation is implemented.

Use a nonzero beneficiary address. The wrapper, adapter and gauge custody addresses are rejected as
beneficiaries. Preview amounts and block number must fit uint256; zero preview inputs are permitted
for inspection and still exercise the preview views. Deposit/withdraw use `previewAssets`, while
mint/redeem use `previewShares`. A preview failure never becomes a zero amount.

`maxPriceAgeSeconds` is required for the composed Lending read and is evaluated at the block's Unix
timestamp (`asOf`). A read permits zero age; writer bounds require positive ages. Underlying price
or health can be unavailable while vault accounting remains available. Inspect each group needed
for your task; the age policy is not a wall-clock expiry or a vault withdrawal-capacity guarantee.

## Pure functions

### `previewVaultConversion`

Fee-aware VaultV2 preview. Operation is `deposit`, `mint`, `withdraw`, or `redeem`.

**Parameters → result:** `(state, operation, value) → bigint`

### `wrapperToReceipts`

Convert VaultV2 shares to wrapper receipts, rounding down.

**Parameters → result:** `(vaultShares, receiptSupply, userVaultShares) → bigint`

### `wrapperToVaultShares`

Convert wrapper receipts to VaultV2 shares, rounding down.

**Parameters → result:** `(receipts, receiptSupply, userVaultShares) → bigint`

### `calculateVaultHarvest`

Calculate appreciation assigned to yield and the next high-water ratio.

**Parameters → result:**
`({ userVaultShares, currentRatio, lastShareRatio, gaugeSet }) → { yieldShares, newLastShareRatio }`

### Preview inputs and rounding

All quantities and ratios are bigint; `gaugeSet` is boolean. `VaultPreviewState` requires
`newTotalAssets`, `totalSupply`, `performanceFeeShares`, `managementFeeShares`, and `virtualShares`.
Use the fee-aware state from the reader, not unadjusted totals.

| Preview operation | Input          | Output         | Rounding |
| ----------------- | -------------- | -------------- | -------- |
| `deposit`         | mUSDC assets   | VaultV2 shares | Down     |
| `mint`            | VaultV2 shares | mUSDC assets   | Up       |
| `withdraw`        | mUSDC assets   | VaultV2 shares | Up       |
| `redeem`          | VaultV2 shares | mUSDC assets   | Down     |

Wrapper conversions use the wrapper's separate virtual terms. `userVaultShares` excludes accumulated
yield; use the post-harvest amount for projected receipt claims. Harvest keeps the high-water ratio
unchanged when the current ratio falls. Without a gauge, it assigns no yield and follows the current
ratio. All helpers validate unsigned values and checked uint256 intermediate products.

`userVaultShares` means all principal shares backing the wrapper's users, not one wallet's shares.
The reader's `wrapperState.userVaultShares` is before projected harvest;
`harvest.value.userVaultSharesAfterHarvest` is after it. Keep receipt supply and backing shares at
the same coordinate. Conversions return floor-rounded quantities and do not harvest or unwrap.

Harvest ratios must use the same scale. The reader obtains its ratio as mUSDC base units for
10^18 VaultV2 shares; it is not an annual return. `gaugeSet` describes the wrapper's gauge
configuration, not whether this account has staked. Pure helpers can represent a no-gauge scenario,
but the current RPC reader requires the recorded configured-gauge topology. Invalid values,
operations, denominators or checked arithmetic throw `VaultReadError('InvalidValue')`.

## Ports and example

`VaultTransport` extends the [lending transport](../musdc-lending/REFERENCE.md#ports). It supplies
chain/head/block-with-timestamp, read, code, storage, and token balance operations. Its
`read(request)` must accept a missing `contractId` for discovered-role addresses. It may return a
value or promise; the reader awaits it. All methods must honor the explicit block/hash. Use the
lending codec's scalar/ordered-array normalization rules.

Preview a deposit using the vault's fee-aware state and standard Core RPC adapter. Supply an
application transport, an account, an asset amount and a price-age policy; no signer is used:

```ts
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { createVaultRpcReader, previewVaultConversion } from "@mezo-dev-kit/usdc-lending-vault";

export async function previewDeposit(
  transport: RpcTransport,
  accountInput: unknown,
  assets: bigint,
  maxPriceAgeSeconds: bigint,
  blockNumber?: bigint,
) {
  const reader = createVaultRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });

  const snapshot = await reader.read({
    account: parseUserAddress(accountInput),
    ...(blockNumber === undefined ? {} : { blockNumber }),
    maxPriceAgeSeconds,
    previewAssets: assets,
    previewShares: 0n,
  });

  if (snapshot.vaultState.status === "unavailable") {
    return { status: "unavailable" as const, error: snapshot.vaultState.error };
  }

  return {
    status: "available" as const,
    shares: previewVaultConversion(snapshot.vaultState.value, "deposit", assets),
    coordinate: snapshot.coordinate,
    onChainPreviews: snapshot.previews, // Has its own availability status.
  };
}
```

When vault state is available, `shares` is the calculated deposit preview. `onChainPreviews` retains
an independent availability status. Neither field alone establishes executable deposit capacity.

Calculate wrapper conversions and a falling-ratio harvest using synthetic values:

```ts
import {
  calculateVaultHarvest,
  wrapperToReceipts,
  wrapperToVaultShares,
} from "@mezo-dev-kit/usdc-lending-vault";

// Synthetic empty wrapper and a falling-ratio scenario.
export const receipts = wrapperToReceipts(1n, 0n, 0n); // 1n

export const vaultShares = wrapperToVaultShares(receipts, 0n, 0n); // 1n

export const harvest = calculateVaultHarvest({
  userVaultShares: 100n,
  currentRatio: 9n,
  lastShareRatio: 10n,
  gaugeSet: true,
}); // { yieldShares: 0n, newLastShareRatio: 10n }
```

The empty-wrapper example converts one unit in each direction. A falling ratio produces no yield and
preserves the prior high-water ratio of `10n`.

See the [executable example](../../../examples/use-usdc-vault/README.md). Previews calculate
conversions, not transaction capacity. The reader does not qualify execution gates, caps, timelocks,
penalties, or required deallocation. The recorded generation's zero-returning `max*` getters are not
capacity estimates. The current reader shape has one adapter, one lending market, and a configured
gauge. Another queue, market, or absent gauge requires its own evidence.

## Snapshot fields

| Fields                                                                     | Meaning                                                                              |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `coordinate`, `asOf`, `account`, `vault`, `wrapper`, `adapter`, `evidence` | Block/hash/time, identities, and canonical evidence digest/dates.                    |
| `underlyingMarket`                                                         | Full lending snapshot for the adapter position, including its own partial failures.  |
| `vaultState`, `previews`                                                   | Fee-aware state and comparisons with all four on-chain preview views.                |
| `adapterAssets`, `allocationReconciled`, `idleLiquidity`                   | Allocation observation, reconciliation result, and idle mUSDC.                       |
| `wrapperState`, `harvest`                                                  | Receipt supply, held/user/yield shares, last ratio, and optional harvest projection. |
| `walletReceipts`, `walletVaultShares`                                      | Separate direct holdings in the wrapper and VaultV2.                                 |
| `gauge`, `beneficialReceipts`                                              | Gauge ownership/rewards and wallet-plus-stake receipt total.                         |
| `receiptClaim`, `receiptAssets`                                            | Receipt-backed VaultV2 shares and their mUSDC valuation.                             |

### Availability and ownership

Optional fields use `VaultReadValue<T>`: available `value` or unavailable `error: { code, field }`.
`wrapperState` and `underlyingMarket` are required objects, with the latter retaining lending
availability groups. Gauge stake, earnings, and redirected revenue have independent availability
discriminants. `VaultAmount<Unit>` carries `unit` and `baseUnits`.

Vault assets already include adapter assets. Wallet receipts plus beneficial gauge stake are counted
once; custody is not another account position. Redirected VaultV2 revenue and earned gauge-token
rewards keep separate units.

When displaying a depositor’s holdings, use the wallet and gauge fields above.
`underlyingMarket.account` identifies the adapter. Its Morpho supply position shows where the
vault allocated assets. Counting it again as the depositor’s direct lending balance would
overstate their holdings.
`allocationReconciled` is available with `true` only when adapter shares/assets agree with that
position. Missing inputs leave it unavailable; an observed disagreement rejects the snapshot.

`beneficialReceipts` is already wallet receipts plus account stake. Do not add gauge custody or
account stake again. `receiptClaim` values those beneficial receipts in post-harvest VaultV2 shares;
`receiptAssets` then values that claim in mUSDC. They describe the same holding in different units,
not additional deposits. Direct `walletVaultShares` remain separate from wrapper-backed holdings.

Availability follows the inputs used by each result. Missing gauge rewards can leave principal
readable; missing account stake prevents the combined beneficial holding and receipt claim. Missing
fee-aware vault state prevents previews and receipt-asset valuation. Inspect nested statuses rather
than treating an available outer gauge or underlying market object as complete data.

## Errors and public types

`VaultReadError(code, field, options?)` exposes `code`, `field`, optional `cause`, and
`toJSON() → { code, field }`. Codes: `InvalidValue`, `UnsupportedNetwork`, `UnsupportedRuntime`,
`TopologyMismatch`, `ReadUnavailable`, `InconsistentCoordinate`. Unknown root/vault runtime or
conflicting topology rejects; an unknown gauge is unavailable and its interface is not called.
Lending/Core/Contracts failures retain the behavior of the composed boundary.

| Code                     | Caller action                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `InvalidValue`           | Correct account, unsigned values or malformed returned data.                                   |
| `UnsupportedNetwork`     | Use the recorded mainnet configuration; do not substitute another vault.                       |
| `UnsupportedRuntime`     | Check the role/interface scope. An unavailable gauge must remain unavailable.                  |
| `TopologyMismatch`       | Investigate changed ownership, allocation, preview or role mappings before using the snapshot. |
| `ReadUnavailable`        | Preserve the missing group and retry only under the application's bounded RPC policy.          |
| `InconsistentCoordinate` | Obtain a new coherent snapshot rather than combining blocks.                                   |

`reader.read` preserves Vault, Lending, Core read and Contracts registry errors. Other unexpected
failures become `VaultReadError('ReadUnavailable', 'snapshot', { cause })`. Optional Vault failures
and `toJSON()` retain only `code` and `field`, omitting message, stack and cause. Branch on class/code
or result status. The constructor accepts its caller's field string, so serialization does not
redact arbitrary application text.

Public types: `VaultReadErrorCode`, `VaultAmount`, `VaultPreviewState`, `VaultGaugeState`,
`VaultReader`, `VaultReaderConfig`, `VaultReadValue`, `VaultSnapshot`, `VaultTransport`,
`VaultTransportReadRequest`. See [exports](src/index.ts) and
[port/result definitions](src/types.ts).

## Writer

### `createVaultTargetResolver` — resolve approval destinations

`createVaultTargetResolver({ reader, account, maxPriceAgeSeconds })` resolves `vault-v2`,
`vault-gauge`, and `loan-token` roles through the verified current wrapper graph. Inject it as
Core's `resolveTarget`.

Construction performs no RPC. Core invokes the resolver at an explicit coordinate; it rereads the
configured account with zero preview quantities and checks network/chain/hash. Wrong anchor/role
throws `InvalidValue`, coordinate disagreement throws `InconsistentCoordinate`, and an unavailable
gauge cannot resolve `vault-gauge`. The result is a verified call destination, not spender discovery
or transaction consent.

### `forecastVault` — preview a writer action

`forecastVault(snapshot, action, bounds)` is pure. Its `VaultForecast` contains `input`, `output`,
`assets`, `shares`, `receipts`, and `requiresApproval`. It uses fee-aware VaultV2 conversions and
the wrapper's high-water accounting. Ordinary withdrawals also require sufficient idle/deallocation
liquidity.

Pass a reader-produced snapshot, one action from the table below and every `VaultBounds` field.
Required unavailable state, insufficient balances/liquidity, zero-rounded conversion or exceeded
bounds throw. This forecast performs no RPC, approves nothing and does not run the additional
gate/cap checks from `writer.prepare`. It does not age the snapshot against a clock.

### `createVaultWriter` — configure transactions

`createVaultWriter({ reader, registry, transport, execution })` returns `VaultWriter`. This private
implementation needs qualified review before release.

<a id="prepare"></a>

### `writer.prepare`

Read current state and build the exact transaction intent, including the action’s checks and bounds.

**Input → result:** `{ operationId, account, action, bounds }` → `Promise<Readonly<PreparedVault>>`.

Use a nonempty, persisted application intent ID and the account that will sign. Preparation reads
current state, forecasts the action, checks write requirements and returns an approval plan and
exact zero-native-value call. It submits neither the approval nor the vault action.

<a id="simulate"></a>

### `writer.simulate`

Simulate the prepared transaction before requesting submission. Use the preparation created by this
writer.

**Input → result:** Owned preparation → Core `SimulatedTransaction`; pending approvals reject.

<a id="submit"></a>

### `writer.submit`

Submit the matching prepared and simulated operation. Retain the returned record for confirmation
and recovery.

**Input → result:** Preparation and its simulation → Core `SubmissionRecord`, after fresh
gates/caps/liquidity/allowance checks.

<a id="reconcile"></a>

### `writer.reconcile`

Verify the confirmed transaction against the saved intent and protocol outcome.

**Input → result:** Preparation and durable record →
`{ state, record, receipt, outcome: VaultOutcome }`.

### Choose a vault or wrapper action

| `VaultAction`                        | Input → output / approval                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------- |
| `{ kind: "deposit", assets }`        | mUSDC assets → VaultV2 shares; approve mUSDC to VaultV2.                                     |
| `{ kind: "mint", shares }`           | mUSDC assets → exact VaultV2 shares; approve explicit `maxInput` budget.                     |
| `{ kind: "withdraw", assets }`       | VaultV2 shares → exact mUSDC assets; self-owner needs no approval.                           |
| `{ kind: "redeem", shares }`         | Exact VaultV2 shares → mUSDC assets; no approval.                                            |
| `{ kind: "wrap-and-stake", shares }` | VaultV2 shares → wrapper receipts staked for the account; approve VaultV2 shares to wrapper. |
| `{ kind: "unwrap", receipts }`       | Wallet wrapper receipts → VaultV2 shares; unstake first, no approval.                        |

All quantities are positive bigint base units. mUSDC has 6 decimals; VaultV2 shares and wrapper
receipts are distinct raw quantities. There is no standalone wrap call in this interface:
`depositAndStake` creates beneficial gauge stake. Use [Incentives](../incentives/REFERENCE.md) for
unstaking or streamed reward claims. The wrapper's `claimYield` is gauge-only; it is not a user
claim method.

### Caller bounds

`VaultBounds` requires positive bigint `maxBlockAge`, `maxPriceAgeSeconds`, and bigint `maxInput`,
`minOutput`. Input/output units follow the table above. These are client preflight bounds; these
contract entrypoints have no on-chain deadline or output minimum. Reconciliation reports actual
`boundsSatisfied`.

All bounds must fit uint256; `minOutput` may be zero, but forecasts still reject zero output.
`deposit` and `withdraw` asset requests additionally fit uint128. Share/receipt requests use uint256
with checked conversion arithmetic. Core's own age policy also applies during submission; a pure
forecast does not establish freshness. After a separate approval, prepare and simulate again.

### Preparation and capacity checks

`PreparedVault` includes `snapshot`, `action`, `bounds`, `forecast`, `token`, `approval`, exact
`transaction`, and `state: VaultWriteState`. The write state records `liquidityData` and four gate
identities. For direct vault actions it also records three adapter allocation IDs with current
absolute/relative caps. Wrapper-only actions return `allocations: []` and
`expectedAllocationChange: 0n` because they transfer shares without allocating mUSDC. Preparation
checks the action's required sender/receiver gates and, for direct vault actions, adapter
registration, market tuple, each cap and allocation ownership. It never uses zero `max*` getters as
capacity. Only the current single-adapter ordinary liquidity path is implemented; curator
allocation, timelock changes and forced deallocation with penalties remain separate operations.

`allocation` and `absoluteCap` use mUSDC base units; `relativeCap` is a 1e18-scaled fraction.
`expectedAllocationChange` is a signed mUSDC-base-unit delta and can be negative for deallocation.
`liquidityData` is the observed encoded adapter configuration. Retain this state with the intent;
it is preparation evidence, not a capacity reservation or a substitute for submission revalidation.

Prepare an illustrative vault deposit with an explicit wallet request, durable store and verified
approval resolver:

```ts
import {
  createVaultRpcReader,
  createVaultTargetResolver,
  createVaultWriter,
} from "@mezo-dev-kit/usdc-lending-vault";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { createExecutionClient, createRpcSigner, createRpcTransport } from "@mezo-dev-kit/core";
import type { RpcRequest, SubmissionStore } from "@mezo-dev-kit/core";

declare const request: RpcRequest;
declare const account: `0x${string}`;
declare const store: SubmissionStore;

const network = getNetwork("mezo-mainnet");

const registry = createContractRegistry();

const transport = createRpcTransport({ id: "app", request });

const reader = createVaultRpcReader({ networkId: network.id, registry, transport });

const execution = createExecutionClient({
  network,
  registry,
  transport,
  signer: createRpcSigner({ account, request }),
  store,
  maxBlockAge: 5n,
  confirmations: 2n,
  resolveTarget: createVaultTargetResolver({ reader, account, maxPriceAgeSeconds: 60n }),
});

const writer = createVaultWriter({ reader, registry, transport, execution });

const prepared = await writer.prepare({
  operationId: "unique-vault-deposit",
  account,
  action: { kind: "deposit", assets: 100n * 10n ** 6n },
  bounds: { maxBlockAge: 5n, maxPriceAgeSeconds: 60n, minOutput: 1n, maxInput: 100n * 10n ** 6n },
});

// Choose an application-appropriate share minimum; 1n here only rejects zero output.
// Confirm any Token SDK approval and reprepare before proceeding.
if (prepared.approval.kind === "sufficient") {
  const simulated = await writer.simulate(prepared);

  const record = await writer.submit(prepared, simulated);

  console.log(await execution.observe(record));
  // Persist; observe confirmation; then writer.reconcile(prepared, record).
}
```

The example’s `minOutput: 1n` only rejects zero output; choose the actual minimum for the intended
deposit. Confirm any approval, prepare again, then track and reconcile the submitted operation.

### Reconciled outcome and recovery

`VaultOutcome` reports `kind`, actual `input`, `output`, `assets`, `shares`, `receipts`,
`boundsSatisfied` and receipt-block `snapshot`. Reconciliation checks deposit/withdraw events, exact
asset movements, share/receipt ownership, wrapper gauge stake and ordinary allocation events plus
post-state. Another transaction affecting the account or allocation in the same block can cause a
mismatch. Client preflight is not an atomic approval/deposit guarantee.

Use [Tokens](../../tokens/REFERENCE.md) for separate approvals and [Core](../../core/REFERENCE.md)
for durable confirmation/recovery. Do not resubmit uncertain intent blindly. Restored exact
preparation context can be reconciled; a new simulation requires an owned preparation. The
[local integration](test/fork.ts) exercises all six paths plus gauge exit, restaking and a nonzero
reward claim with labelled native-engine fixtures. The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) owns portability and browser qualification; this integration proves its recorded execution scope.

### Writer failures

`VaultWriteError` exposes `code: VaultWriteErrorCode`: `InvalidInput`, `UnavailableState`,
`InsufficientBalance`, `InsufficientLiquidity`, `GateClosed`, `CapacityExceeded`, `BoundsExceeded`,
`ApprovalRequired`, `StaleState`, `ReconciliationMismatch`. Owning EVM, Lending, Tokens, Contracts
and Core errors may propagate. Public writer types: `VaultAction`, `VaultBounds`, `VaultForecast`,
`VaultWriteErrorCode`, `PreparedVault`, `VaultOutcome`, `VaultWriter`, `VaultWriteState`.

Correct invalid inputs before preparing again. `UnavailableState` requires the missing evidence;
balance/liquidity failures require valid funding or state, while `GateClosed` and `CapacityExceeded`
must not be bypassed. Present `BoundsExceeded` to the caller rather than silently widening policy.
For `ApprovalRequired`, confirm the separate approval and reprepare; for `StaleState`, obtain a new
preparation and simulation. Preserve an included transaction when reconciliation fails and inspect
its receipt/post-state instead of resending. `VaultWriteError` has no package-defined JSON serializer.

## Canonical inputs

`scripts/generate/generate-vault-package.ts` resolves indexed Vault architecture, accounting and
source reproduction, Contracts deployments/ABIs/dynamic role interfaces, and Lending market
evidence into `src/model.generated.ts`. It checks source/ABI/runtime digests and lifecycle scope;
the projection retains wrapper virtual terms, role profiles, market identity and evidence dates.
Runtime imports this package-owned projection and public upstream APIs, never repository knowledge.

Lending owns market accounting and its RPC adapters. Contracts owns operation interfaces; Vault
owns depositor/wrapper interpretation. Direct gauge operations remain with Incentives, composed by
the application without a Vault runtime dependency on that package. Contributors check retained
input/output agreement with:

```sh
node scripts/generate/generate-vault-package.ts --check
```

`evidence.reviewAfter` is retained metadata, not an automatic clock check. Generation does not
refresh live state, change writer support or qualify another vault configuration.
