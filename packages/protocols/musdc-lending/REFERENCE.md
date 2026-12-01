# mUSDC lending SDK reference

Use `@mezo-dev-kit/musdc-lending` to inspect the mainnet BTC/mUSDC Morpho market, value supply or
debt shares, and prepare lending and borrowing operations.

**Assets** are token amounts. **Shares** represent a portion of the market’s supply or debt
accounting; supply shares and borrow shares use separate totals. **LLTV** is the market’s
loan-to-value limit used by the health calculation. A **WAD** value uses 18-decimal fixed-point
precision.

For a loan amount of 1 mUSDC, pass `1_000_000n`. BTC collateral uses 18 decimals, and share counts
are raw integers. For a [health calculation](#pure-functions), use the market oracle’s own scaled
value. A USD/BTC display price uses different units.

Start with `createLendingRpcReader` for a Core transport, or `createLendingReader` for custom
transport/codec ports. See [package scope](README.md),
[application setup](../../../docs/guides/MDK_CLI.md#guided-setup) for standalone artifacts,
[workspace setup](../../../docs/reference/sdk.md), and the
[lending walkthrough](../../../examples/lend-and-borrow-musdc/README.md).

On this page:

- [Reader](#reader)
- [Pure functions](#pure-functions)
- [Ports](#ports)
- [Example](#example)
- [Results, freshness, and errors](#results-freshness-and-errors)
- [Writer](#writer)
- [Canonical inputs](#canonical-inputs)

## Reader

### `createLendingRpcReader` — use Core RPC

`createLendingRpcReader({ networkId, registry, transport })` returns `Readonly<LendingReader>`
using Core's `RpcTransport` and the EVM codec. This is the normal integration path and needs no
signer. Construction checks local mainnet/configuration scope but makes no RPC calls; `read`
performs the market/runtime checks. The application owns RPC endpoint, timeouts and cancellation.
Use [Core's `createRpcTransport`](../../core/REFERENCE.md#createrpctransport) to adapt an
application-owned JSON-RPC request function.
See the [read example](#example) and [executable recipe](../../../examples/lend-and-borrow-musdc/read.ts).

### `createLendingReader` — configure market reads

`createLendingReader(config)` returns a `LendingReader`. `config: LendingReaderConfig` requires
`networkId`, public `registry`, `transport: LendingTransport`, and `codec: LendingCodec`.

Use this lower-level factory only when supplying the [custom ports](#ports). It returns the same
read methods and result semantics as the RPC factory. Invalid ports throw `InvalidValue`; a network
outside the implemented mainnet market throws `UnsupportedNetwork`. Neither factory discovers
arbitrary Morpho markets or selects a signer.

### `reader.read` — inspect an account

`reader.read({ account, maxPriceAgeSeconds, blockNumber? })` returns
`Promise<Readonly<LendingSnapshot>>`. Account and maximum price age are required; age is a bigint
number of seconds. The optional block is bigint. Omission selects one head and rechecks its
coordinate across all stages. Only the accepted mainnet market/generation is implemented.

`maxPriceAgeSeconds` and `blockNumber` must fit uint256. A read permits an age of zero, requiring
the publication timestamp to equal the selected block's timestamp; writer bounds require positive
ages. The returned `asOf` is the block time in Unix seconds, not an injected or ambient wall clock.
Required identity/state failures reject; optional group failures remain in the snapshot.

## Pure functions

### `lendingToShares`

**Parameters → result:** `(assets, totalAssets, totalShares, rounding) → bigint`

**Units and behavior:** Asset base units to the corresponding supply or borrow shares, using
deployed virtual terms.

### `lendingToAssets`

**Parameters → result:** `(shares, totalAssets, totalShares, rounding) → bigint`

**Units and behavior:** Shares to the corresponding asset base units.

### `calculateLendingInterest`

**Parameters → result:** `(borrowRate, elapsed, totalBorrowAssets) → { compound, interest }`

**Units and behavior:** Per-second WAD rate, elapsed seconds, asset base units; three-term Taylor
calculation.

### `accrueLendingMarket`

**Parameters → result:** `(market, borrowRate, asOf) → LendingMarketState & { interest, feeShares }`

**Units and behavior:** Accrue market totals and fee-share dilution to an explicit timestamp in
seconds.

### `calculateLendingHealth`

**Parameters → result:** `(collateral, price, lltv, borrowed) → { healthy, maxBorrowAssets }`

**Units and behavior:** BTC wei, market oracle-scaled price, WAD LLTV, and mUSDC debt base units.

### Conversion units and validation

All numeric arguments/results above are bigint; `rounding` is `"down" | "up"`. Use matching totals:
supply shares use supply totals, borrow shares use borrow totals. Supply asset valuation rounds down
and debt rounds up. Do not pass a display USD/BTC quote as the market's scaled oracle price.

`LendingMarketState` requires `totalSupplyAssets`, `totalSupplyShares`, `totalBorrowAssets`,
`totalBorrowShares`, `lastUpdate`, and `fee` (WAD fraction). Helpers check uint256 intermediate
products and the market's uint128 storage bounds where applicable. An earlier accrual timestamp, fee
above WAD, or borrow assets greater than supply assets fails validation. The pure health helper does
not establish price freshness; the reader performs that verification.

## Ports

### `createLendingRpcConfig` — compose existing adapters

`createLendingRpcConfig({ networkId, registry, transport })` takes the same inputs as the RPC
factory and returns `Readonly<LendingReaderConfig>`: registry, network, adapted transport and codec.
It assembles ports locally, without fetching state or verifying a market. Pass the result to
`createLendingReader` to apply the reader's validation. The Vault package reuses these typed
timestamp, ABI and token-balance adapters through this public export; applications using the normal
reader do not need a separate config step. No new source of market or token identity is created.

The adapter reuses validated timestamp metadata from Core's block response and
retains its chain query. Custom transports omitting timestamp still use
`getBlockTimestamp`; malformed supplied metadata rejects instead of falling back.
The readers retain their final coordinate/timestamp checks after all state reads.

### Custom transport

`LendingTransport` implements Core's `id`, `getChainId`, `getBlockNumber`, and `read`. Its
`getBlock(blockNumber)` additionally returns `timestamp`. It adds
`getCode({ ...coordinate, address })`, `getStorage({ ...coordinate, address, slot })`, and
`getTokenBalance({ ...coordinate, token, account })`. Every method must honor the explicit
block/hash; the token balance is the actual requested asset's balance, not an accounting estimate.

### ABI codec

`LendingCodec.encodeRead({ abi, functionName, args })` returns calldata;
`decodeRead({ abi, functionName, args, data })` returns decoded values. Scalars are bigint or
address strings; tuple/multiple outputs are ordered arrays. `LendingAbiValue` supports nested
arrays; `borrowRateView` uses two tuple arguments. Adapters must normalize provider-specific output
shapes.

## Example

Read an account with the standard Core RPC adapter. Supply an application transport, permitted
price age and, optionally, a historical block. [Connection setup](../../../examples/SETUP.md)
explains the transport; no wallet or codec implementation is needed:

```ts
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import { createLendingRpcReader } from "@mezo-dev-kit/musdc-lending";
import type { RpcTransport } from "@mezo-dev-kit/core";

export async function readLending(
  transport: RpcTransport,
  accountInput: unknown,
  maxPriceAgeSeconds: bigint,
  blockNumber?: bigint,
) {
  const reader = createLendingRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });

  const snapshot = await reader.read({
    account: parseUserAddress(accountInput),
    maxPriceAgeSeconds,
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });

  if (snapshot.debt.status === "unavailable") {
    return { status: "unavailable" as const, error: snapshot.debt.error };
  }

  return {
    status: "available" as const,
    coordinate: snapshot.coordinate,
    debt: snapshot.debt.value,
    health: snapshot.health, // Inspect this independent availability discriminant.
  };
}
```

The helper returns debt only when that group is available. Health has a separate status because it
can depend on a price observation that failed or became stale.

Use synthetic empty-market values to illustrate conversions and accrual without RPC:

```ts
import {
  accrueLendingMarket,
  calculateLendingHealth,
  calculateLendingInterest,
  lendingToAssets,
  lendingToShares,
} from "@mezo-dev-kit/musdc-lending";

// Synthetic empty market: virtual terms keep conversions defined.
const market = {
  totalSupplyAssets: 0n,
  totalSupplyShares: 0n,
  totalBorrowAssets: 0n,
  totalBorrowShares: 0n,
  lastUpdate: 100n,
  fee: 0n,
};

export const shares = lendingToShares(1n, 0n, 0n, "down");

export const assets = lendingToAssets(shares, 0n, 0n, "down"); // 1n

export const interest = calculateLendingInterest(0n, 1n, 0n); // interest: 0n

export const accrued = accrueLendingMarket(market, 0n, 101n);

export const health = calculateLendingHealth(0n, 0n, 0n, 0n); // healthy: true
```

Virtual accounting terms keep the empty-market conversion defined. The round trip returns `1n`
asset, the zero rate produces no interest, and the zero-debt example is healthy. These are
arithmetic examples, not live market observations.

See the [executable example](../../../examples/lend-and-borrow-musdc/README.md).

## Results, freshness, and errors

| Snapshot fields                                         | Meaning                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `coordinate`, `asOf`, `marketId`, `account`, `evidence` | Block/hash, timestamp, identities, and canonical input digest/dates.                |
| `storedMarket`, `borrowRate`, `accruedMarket`           | Stored totals, optional rate, optional totals after accrual.                        |
| `position`, `supplyAssets`, `debt`                      | Shares/collateral and separate asset/debt valuations.                               |
| `price`, `health`                                       | Validated price observation and position health.                                    |
| `tokenLiquidity`, `accountingLiquidity`                 | Actual Morpho token balance versus stored supply assets minus stored borrow assets. |

### Partial availability

Except for required identities, `storedMarket`, and `accountingLiquidity`, the read groups above use
`LendingReadValue<T>`: available `value` or unavailable `error: { code, field }`.
`LendingAmount<Unit>` carries `unit` and `baseUnits`.

`feeRecipient` is also an availability group in current output; its optional property type preserves
older stored snapshots. Supply valuation can require it when accrual creates fee shares. Inspect
each result you use: available debt does not imply available health or liquidity. In particular,
zero-debt health returns `reason: "zero-debt"` and `maxBorrowAssets: null`; it does not establish
additional borrowing capacity.

### Price freshness and health

Nonzero-debt health requires agreement between the market oracle and the normalized feed, with a
nonfuture timestamp within `maxPriceAgeSeconds` at `asOf`. Equality at the age limit is accepted.
Zero debt can be healthy without a price; unavailable debt is never zero. Historical freshness is
evaluated at the block timestamp, not the current wall clock. There is no price fallback. Skip's
zero round fields are accepted only for the verified source generation. Stored totals exclude
unaccrued interest; projected fee-recipient assets include newly accrued fee shares while stored
position shares remain separately visible.

### Reader failures

`LendingReadError(code, field, options?)` exposes `code`, `field`, optional `cause`, and
`toJSON() → { code, field }`. Codes: `InvalidValue`, `UnsupportedNetwork`, `UnsupportedRuntime`,
`TopologyMismatch`, `ReadUnavailable`, `InconsistentCoordinate`, `PriceStale`, `PriceFuture`,
`PriceMissingTime`, `PriceDisagreement`. Required failures and topology/coordinate conflicts reject
the read; optional failures remain explicit in results.

| Codes                                                                | Caller action                                                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `InvalidValue`                                                       | Correct input units or investigate malformed returned values.                                                |
| `UnsupportedNetwork`, `UnsupportedRuntime`, `TopologyMismatch`       | Check artifact/network/market scope; do not substitute another address or oracle.                            |
| `ReadUnavailable`                                                    | Keep the required value unavailable and retry only under the application's bounded RPC policy.               |
| `InconsistentCoordinate`                                             | Obtain a new coherent snapshot before combining results.                                                     |
| `PriceStale`, `PriceFuture`, `PriceMissingTime`, `PriceDisagreement` | Keep price-dependent health unavailable and inspect the source/time evidence; no automatic fallback applies. |

Reader calls preserve `LendingReadError`, `CoreReadError` and `ContractRegistryError`; other unexpected
read failures become `LendingReadError('ReadUnavailable', 'snapshot', { cause })`. Optional groups
serialize only `code` and `field`, as does `toJSON()`; message, stack and cause are omitted. Branch on
class/code or result status instead of message text. A public error constructor accepts its caller's
field string, so serialization is not a general redaction policy for arbitrary application text.

Public types: `LendingReadErrorCode`, `LendingAmount`, `LendingMarketState`, `LendingAbiValue`,
`LendingCall`, `LendingCodec`, `LendingPosition`, `LendingPrice`, `LendingReader`,
`LendingReaderConfig`, `LendingReadValue`, `LendingSnapshot`, `LendingTransport`. See
[exports](src/index.ts) and [definitions](src/types.ts).

## Writer

### `createLendingTargetResolver` — resolve approval destinations

`createLendingTargetResolver({ reader, account, maxPriceAgeSeconds })` resolves the `loan-token` and
`collateral-token` approval roles through the verified market. Inject it into Core's execution
client as `resolveTarget`.

Creating the resolver performs no RPC. Core invokes it with an exact coordinate; it rereads the
configured account at that block and requires matching network/chain/hash. An unknown root or role
throws `LendingReadError('InvalidValue')`, and a coordinate mismatch throws `InconsistentCoordinate`.
It resolves an approval token destination, not a wallet-wide spender list or transaction consent.

### `forecastLending` — preview an operation

`forecastLending(snapshot, action, bounds)` is pure and returns `LendingForecast`: actual preview
`assets`, `shares`, post-operation `collateral`, `supplyShares`, `borrowShares`, accrued `debt`,
`requiresApproval` and `assetKind`. Debt is `null` for collateral supply, which does not accrue the
market. Required unavailable state rejects. The forecast includes fee shares when the account is the
fee recipient; `LendingSnapshot.feeRecipient` is now populated by the reader and optional only for
older stored snapshots.

### `createLendingWriter` — configure transactions

`createLendingWriter({ reader, registry, transport, execution })` returns `LendingWriter`. This
private candidate requires qualified review before release.

<a id="prepare"></a>

### `writer.prepare`

Read current state and build the exact transaction intent, including the action’s checks and bounds.

**Input → result:** `{ operationId, account, action, bounds }` → `Promise<Readonly<PreparedLending>>`.

Use a nonempty application intent ID and the account that will sign. Preparation reads market and
token state, forecasts the action and returns an approval plan; it sends no approval or market call.

<a id="simulate"></a>

### `writer.simulate`

Simulate the prepared transaction before requesting submission. Use the preparation created by this
writer.

**Input → result:** Owned preparation → Core `SimulatedTransaction`; required approval must already
be sufficient.

<a id="submit"></a>

### `writer.submit`

Submit the matching prepared and simulated operation. Retain the returned record for confirmation
and recovery.

**Input → result:** Preparation and its simulation → Core `SubmissionRecord`, after fresh amount,
liquidity, health and allowance checks.

<a id="reconcile"></a>

### `writer.reconcile`

Verify the confirmed transaction against the saved intent and protocol outcome.

**Input → result:** Preparation and durable record →
`{ state, record, receipt, outcome: LendingOutcome }`.

### Actions and rounding

`LendingAction` and `LendingQuantity` select exactly one positive quantity:

| Action                | Input                                  | Conversion / approval                                                                                           |
| --------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `supply`              | `quantity: { assets }` or `{ shares }` | Assets→shares down; shares→assets up. Approve mUSDC.                                                            |
| `withdraw`            | Same                                   | Assets→shares up; shares→assets down. No approval.                                                              |
| `borrow`              | Same                                   | Assets→shares up; shares→assets down. No approval.                                                              |
| `repay`               | Same                                   | Assets→shares down; shares→assets up. Approve mUSDC. Use exact current borrow shares to repay all accrued debt. |
| `supply-collateral`   | `assets`                               | Native BTC ERC-20 representation, 18 decimals; approve that token to Morpho. Transaction native value is zero.  |
| `withdraw-collateral` | `assets`                               | BTC base units; health required while debt remains. No approval.                                                |

Loan amounts are mUSDC base units (6 decimals); supply and borrow shares are distinct raw integers,
not 6-decimal token amounts. The writer uses self as owner/on-behalf-of/receiver and empty callback
data. Liquidation, delegated authorization, arbitrary receivers and callbacks are outside this API.

### Caller bounds and allowance budgets

`LendingBounds` requires bigint `maxBlockAge`, `maxPriceAgeSeconds`, `minAssets`, `maxAssets`,
`minShares`, `maxShares`, and `minBorrowHeadroom`. Ages must be positive. Asset bounds use the
action's asset units; collateral actions have zero shares and therefore need `minShares: 0n`.
Headroom is mUSDC base units. Share-denominated supply/repay approvals use the explicit `maxAssets`
budget to cover accrual; assets-denominated payments use their exact assets. The current forecast
and allowance are checked again before signing. Morpho has no slippage/deadline arguments in these
calls: client bounds cannot prevent state changes between simulation and inclusion.

Prepare an illustrative mUSDC supply with a configured wallet request and durable store. The
resolver binds approvals to this verified market:

```ts
import {
  createLendingRpcReader,
  createLendingTargetResolver,
  createLendingWriter,
} from "@mezo-dev-kit/musdc-lending";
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

const reader = createLendingRpcReader({ networkId: network.id, registry, transport });

const execution = createExecutionClient({
  network,
  registry,
  transport,
  signer: createRpcSigner({ account, request }),
  store,
  maxBlockAge: 5n,
  confirmations: 2n,
  resolveTarget: createLendingTargetResolver({ reader, account, maxPriceAgeSeconds: 60n }),
});

const writer = createLendingWriter({ reader, registry, transport, execution });

const prepared = await writer.prepare({
  operationId: "unique-supply",
  account,
  action: { kind: "supply", quantity: { assets: 100n * 10n ** 6n } },
  bounds: {
    maxBlockAge: 5n,
    maxPriceAgeSeconds: 60n,
    minAssets: 100n * 10n ** 6n,
    maxAssets: 100n * 10n ** 6n,
    minShares: 1n,
    maxShares: 10n ** 24n,
    minBorrowHeadroom: 0n,
  },
});

// If required, execute prepared.approval with the Token SDK, confirm and reprepare.
if (prepared.approval.kind === "sufficient") {
  const simulated = await writer.simulate(prepared);

  const record = await writer.submit(prepared, simulated);

  console.log(await execution.observe(record));
  // Persist; observe confirmation; then writer.reconcile(prepared, record).
}
```

The prepared approval determines whether submission can proceed. After any separate approval,
prepare again. The observation printed after submission may be pending; confirm and reconcile it
before treating the supply as complete.

### Prepared state and reconciled outcome

`PreparedLending` has `snapshot`, `action`, `bounds`, `forecast`, token snapshot `token`,
`approval`, and exact `transaction`. `LendingOutcome` reports action `kind`, actual `assets`,
`shares`, `boundsSatisfied`, and receipt-block `snapshot`. Reconciliation checks canonical library
events, market ID, caller/owner/receiver, asset transfers, fee-minted shares and position changes.
Other position activity in the receipt block can cause a mismatch.

Use [Tokens](../../tokens/REFERENCE.md) for separate approvals and [Core](../../core/REFERENCE.md)
for confirmation, uncertainty and reorg recovery. Do not repeat a whole sequence after a lost
submission response. New simulations require this writer's preparation; restored exact context can
be reconciled with the durable record. The [local fork integration](test/fork.ts) covers supply,
withdrawal, collateral, borrow, partial repayment and full repayment by shares. Its native
BTC/oracle fixtures do not verify mezod native execution. The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) owns portability and browser qualification; this fork harness proves its recorded execution scope.

### Writer failures

`LendingWriteError` exposes `code: LendingWriteErrorCode`: `InvalidInput`, `UnavailableState`,
`InsufficientBalance`, `InsufficientLiquidity`, `UnhealthyPosition`, `BoundsExceeded`,
`ApprovalRequired`, `StaleState`, `ReconciliationMismatch`. Errors from EVM, Tokens, Contracts and
Core may propagate. Public writer types: `LendingQuantity`, `LendingAction`, `LendingBounds`,
`LendingForecast`, `LendingWriteErrorCode`, `PreparedLending`, `LendingOutcome`, `LendingWriter`.

Correct `InvalidInput` before preparing again. `UnavailableState` requires the missing read group;
balance, liquidity, health and bounds failures require a new valid intent or changed state, not
automatic retries. For `ApprovalRequired`, confirm the separate token approval and reprepare.
For `StaleState`, obtain fresh preparation and simulation. Preserve an included transaction when
`ReconciliationMismatch` occurs and investigate its receipt/post-state instead of resending it.
`LendingWriteError` has no package-defined JSON serializer; error presentation belongs to the app.

## Canonical inputs

`scripts/generate/generate-lending-package.ts` resolves the indexed Lending market, formulas and
fixed-block evidence, Contracts deployments/runtime evidence, and Bridge-owned mUSDC representation
into `src/model.generated.ts`. It validates linked identities and lifecycle scope. The projection
includes the exact market tuple, scales, formula constants, runtime expectations and evidence dates;
installed runtime code needs no knowledge files or generator.

The reader checks those expectations against the selected block and reads mutable market/account
state there. Pure accounting imports the generated model, and freshness uses the public Prices
helper with the protocol's own price scale. Vault composes Lending through public ports; this
creates no Lending-to-Vault dependency. Contributors check retained projection agreement with:

```sh
node scripts/generate/generate-lending-package.ts --check
```

`evidence.reviewAfter` is retained metadata, not a refreshed date or an automatic wall-clock check.
Generation does not qualify current evidence, broaden market scope or approve a writer release.
