# MUSD Savings SDK reference

Use `@mezo-dev-kit/musd-savings` to read saved MUSD principal, calculate indexed yield, and prepare
deposits, withdrawals or yield claims.

To see how much principal an account has saved, look at its **sMUSD receipts**. To see how much
MUSD yield it can claim, the reader compares the account’s stored index with the current **yield
index**, which tracks yield per receipt. If the account stakes receipts in a **gauge**, the gauge
also tracks its own rewards. See [snapshot fields](#snapshot-fields) for the separate balances.

This is the accounting model for the recorded Savings generation. The
[source conflict review](../../../knowledge/protocols/musd/savings/review/source-conflicts.md)
documents a different receipt-value description in the official product page
and a newer generation capture awaiting review. Use the recorded principal and
indexed-yield rules within their generation scope; the capture does not renew
the package's evidence or qualify its writers.

Use `createSavingsRpcReader` when you have Core’s `RpcTransport`. Use `createSavingsReader` when
supplying your own transport and ABI codec. A codec translates contract calls to bytes and responses
to typed values. Both reader paths expose the same snapshot model.

See [standalone application setup](../../../docs/guides/MDK_CLI.md#guided-setup),
[package scope](README.md), [workspace setup](../../../docs/reference/sdk.md), and the
[Savings walkthrough](../../../examples/save-musd/README.md). Classic borrowing has a separate
package.

On this page:

- [Functions and reader method](#functions-and-reader-method)
- [Adapter contract](#adapter-contract)
- [Example: inspect principal and yield](#example-inspect-principal-and-yield)
- [Snapshot fields](#snapshot-fields)
- [Errors and public types](#errors-and-public-types)
- [Writer](#writer)

## Functions and reader method

### `createSavingsRpcReader` — use a Core transport

Use this factory for the standard signer-free integration. It supplies the ABI
codec and adapts Core's `RpcTransport` to the Savings reader ports.

**Input:** `{ networkId, registry, transport }`, where `networkId` currently
selects `mezo-mainnet`, `registry` is the public Contracts registry and
`transport` is an initialized Core RPC transport. There is no signer, approval
or submission store requirement.

The [principal and yield example](#example-inspect-principal-and-yield)
shows configuration and explicit result handling.

**Result:** `Readonly<SavingsReader>` with the same snapshot and validation
contract as `createSavingsReader`. Construction performs no RPC; `reader.read`
checks the chain, runtime relationships and requested coordinate.

**Failures and limits:** unsupported network/configuration and subsequent read
failures follow the [reader error contract](#errors-and-public-types). Transport
or foundational errors can also propagate. The convenience adapter does not
broaden the supported Savings generation or qualify writers.

### `createSavingsReader`

Use this lower-level factory when replacing the transport or ABI codec.
Configure it with `networkId`, public `registry`, `transport`, and `codec`;
the [adapter contract](#adapter-contract) defines their responsibilities.

**Call:** `createSavingsReader(config)`

**Input → result:** `SavingsReaderConfig → SavingsReader`

For ordinary Core RPC usage, prefer `createSavingsRpcReader`. Both factories
return the same `reader.read` interface and preserve the same validation and
availability behavior; a custom codec does not bypass runtime identity checks.

### `reader.read`

Read one account at an explicit bigint block or a head selected once.

**Call:** `reader.read(input)`

**Input → result:** `{ account, blockNumber? }` → promise of `Readonly<SavingsSnapshot>`

The account must be a valid address. An explicit block is a nonnegative bigint;
omission selects the head for this read. Use the
[example](#example-inspect-principal-and-yield) to inspect principal and wallet
yield separately. Required root failures or inconsistent coordinates reject;
optional groups can be unavailable and must be narrowed by `status`.

### `calculateSavingsYield`

Separate stored, newly indexed, and total claimable yield.

**Call:** `calculateSavingsYield(input)`

**Input → result:** `SavingsYieldInput → Readonly<SavingsYield>`

### `calculateSavingsDistribution`

Calculate the next index and buffered yield without sending a transaction.

**Call:** `calculateSavingsDistribution(input)`

**Input → result:** `{ amount, pendingYield, totalSupply, yieldIndex }` →
`{ pendingYield, yieldIndex }`

### `error.toJSON`

Serialize a `SavingsReadError`.

**Call:** `error.toJSON()`

**Input → result:** none → `{ code, field }`

### Reader configuration and availability

`account` is required. The current reader accepts `mezo-mainnet` and a supported Savings deployment
generation. The broader `NetworkId` type does not promise other network implementations.

### Yield calculation inputs and results

`SavingsYieldInput` requires bigint `balance` (sMUSD receipts), `yieldIndex`, `supplyYieldIndex`
(the account index), and `storedClaimableYield` (MUSD). `SavingsYield` returns `storedClaimable`,
`indexedUnclaimed`, and `claimable`, each a `SavingsAmount<"MUSD">` with `unit` and `baseUnits`.

### Distribution units and rounding

Distribution arguments are bigint: `amount` and `pendingYield` are MUSD base units; `totalSupply` is
sMUSD receipt base units; `yieldIndex` is the protocol's index. Zero supply buffers the incoming
amount. With nonzero supply a ratio that rounds to zero throws `AmountTooSmall`. Pure helpers use
checked uint256 intermediate arithmetic and the deployed floor order. A zero receipt balance skips
index subtraction; a positive balance with a larger account index fails.

## Adapter contract

`SavingsReadTransport` implements Core's `id`, `getChainId`, `getBlockNumber`, and `getBlock`, plus
the following methods (sync or async):

### `read`

**Call:** `read(request)`

**Request / response:** `ReadCoordinate` plus `address`, `data`; raw return value. No `contractId`
is required for discovered roles.

### `getCode`

**Call:** `getCode(request)`

**Request / response:** Coordinate plus `address`; runtime hex bytes.

### `getStorage`

**Call:** `getStorage(request)`

**Request / response:** Coordinate plus `address`, `slot`; storage word.

### Encoding and decoding read calls

`SavingsReadCodec.encodeRead(call)` receives `abi`, `functionName`, and address `args`; it returns
real EVM calldata. `decodeRead({ ...call, data })` returns one scalar. Integers must decode to
bigint and addresses to valid strings. Every call, code read, and storage read must honor the same
coordinate.

Runtime hashing uses portable EVM helpers. See the [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) for integration and qualification requirements. Applications supply wallet, retry, timeout and cancellation policies.

### Runtime and relationship checks

The direct role code, including immutables, and converter implementation must match their captured
profiles. Savings implementation storage and runtime must agree with the registry generation and
source. Converter proxy dispatch is bounded by governed PCV discovery and checked getter links; this
does not add proxy activation history or establish a new audit. Gauge creation input remains absent.
The indexed Contracts templates and source digests own those limits.

Querying the gauge itself as the beneficial account is rejected. Gauge reward-token identity is read
from state, not assumed from a symbol. Paid-yield history, voter claims, APY, cross-system TVL, and
classic MUSD debt are outside this reader.

## Example: inspect principal and yield

Read principal and wallet yield with an application-supplied Core RPC transport.
Construct that transport from an initialized application request function using
[Core's RPC adapter](../../core/REFERENCE.md#createrpctransport).
The helper accepts an untrusted account value and an optional block. It performs
no signing, approval or submission:

```ts
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import { createSavingsRpcReader } from "@mezo-dev-kit/musd-savings";
import type { SavingsReadValue, SavingsSnapshot, SavingsYield } from "@mezo-dev-kit/musd-savings";

export async function readSavings(
  transport: RpcTransport,
  accountInput: unknown,
  blockNumber?: bigint,
): Promise<
  Readonly<{
    coordinate: SavingsSnapshot["coordinate"];
    principal: SavingsSnapshot["beneficialPrincipal"];
    walletYield: SavingsReadValue<SavingsYield>;
  }>
> {
  const reader = createSavingsRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });

  const snapshot = await reader.read({
    account: parseUserAddress(accountInput),
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });

  const principal = snapshot.beneficialPrincipal;

  const wallet = snapshot.wallet;

  return {
    coordinate: snapshot.coordinate,
    principal,
    walletYield:
      wallet.status === "available"
        ? { status: "available" as const, value: wallet.value.yield }
        : wallet,
  };
}
```

Narrow `principal.status` and `walletYield.status` before reading `value`.
Available principal has the `sMUSD` unit; available wallet yield separates
stored, newly indexed and total claimable MUSD. An unavailable group retains
its `{ code, field }` error and must not be displayed as zero. The function
rejects on required failures; handle owned class/code and propagated failures
as described under [errors](#errors-and-public-types).

Calculate two small synthetic accounting cases locally:

```ts
import { calculateSavingsDistribution, calculateSavingsYield } from "@mezo-dev-kit/musd-savings";

// Synthetic accounting inputs, not a live position or yield forecast.
export const buffered = calculateSavingsDistribution({
  amount: 5n,
  pendingYield: 2n,
  totalSupply: 0n,
  yieldIndex: 0n,
}); // { pendingYield: 7n, yieldIndex: 0n }

export const emptyWalletYield = calculateSavingsYield({
  balance: 0n,
  yieldIndex: 0n,
  supplyYieldIndex: 0n,
  storedClaimableYield: 7n,
}); // claimable.baseUnits === 7n
```

With no receipt supply, the distribution buffers `7n` rather than increasing the index. A wallet
with no receipts still retains its previously stored `7n` of claimable yield.

See the [Savings walkthrough](../../../examples/save-musd/README.md) for how
signer-free inspection leads into separately authorized writer workflows.

## Snapshot fields

| Field                                          | Meaning                                                                                            |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `coordinate`, `account`, `savings`, `evidence` | Block/hash, account/root identity, and input digest/review boundary.                               |
| `global`                                       | Principal supply, pending yield, yield index, and gauge yield claim cap.                           |
| `wallet`                                       | Wallet principal receipts and its stored/indexed/claimable yield.                                  |
| `strategy`, `converter`                        | Discovered, runtime-checked roles and their reverse links.                                         |
| `gauge`                                        | Beneficial stake, custody, total stake, reward-token identity, earnings, and cached voter revenue. |
| `beneficialPrincipal`                          | Wallet receipts plus the account's gauge stake, counted once.                                      |

Optional groups use `SavingsReadValue<T>`: available with `value`, or unavailable with
`{ code, field }`. Gauge `earnedRewards` and `cachedVoterRevenue` have their own availability. An
unavailable value is not zero. Gauge custody may include donations and must not be added to an
account's beneficial principal. Voter revenue and gauge-token rewards are separate from wallet MUSD
yield.

## Errors and public types

`SavingsReadError(code, field, options?)` preserves an optional `cause` and exposes `code`, `field`,
and `toJSON()`. Codes: `InvalidInput`, `InvalidReadValue`, `UnsupportedNetwork`, `UnsupportedRole`,
`TopologyMismatch`, `InconsistentCoordinate`, `ReadUnavailable`, `ArithmeticOverflow`,
`InvalidIndex`, `AmountTooSmall`. Core and Contracts typed failures may propagate. Required root
failures reject; topology conflicts or a changed coordinate invalidate the snapshot. Unknown role
runtimes are not called through.

Public types: `SavingsAmount`, `SavingsYield`, `SavingsYieldInput`, `SavingsReadErrorCode`,
`SavingsCall`, `SavingsReadCodec`, `SavingsReadTransport`, `SavingsTransportReadRequest`,
`SavingsReaderConfig`, `SavingsReadValue`, `SavingsWallet`, `SavingsStrategy`, `SavingsConverter`,
`SavingsGauge`, `SavingsSnapshot`, `SavingsReader`. See the [exports](src/index.ts) and
[port/result definitions](src/types.ts).

## Writer

### `createSavingsWriter` — configure transactions

`createSavingsWriter({ reader, registry, transport, execution })` returns `SavingsWriter`. This is a
private candidate; qualified protocol review remains required before release. Existing signer-free
reader methods remain available.

### `prepare`

Read current state and build the exact transaction intent, including the action’s checks and bounds.

**Input → result:** `{ operationId, account, action, bounds }` → `PreparedSavings`.

### `simulate`

Simulate the prepared transaction before requesting submission. Use the preparation created by this
writer.

**Input → result:** Owned preparation → Core `SimulatedTransaction`; pending approval rejects.

### `submit`

Submit the matching prepared and simulated operation. Retain the returned record for confirmation
and recovery.

**Input → result:** Preparation and its simulation → Core `SubmissionRecord`, after fresh state and
allowance checks.

### `reconcile`

Verify the confirmed transaction against the saved intent and protocol outcome.

**Input → result:** Preparation and durable record →
`{ state, record, receipt, outcome: SavingsOutcome }`.

### Actions, amounts and minimum yield

`SavingsAction` is `{ kind: "deposit" | "withdraw", amount }` or `{ kind: "claim-yield" }`. Positive
`amount` is bigint MUSD/sMUSD base units (18 decimals, principal receipts are 1:1). `SavingsBounds`
requires positive `maxBlockAge` and `minYield` in MUSD base units. Deposit requires `minYield: 0n`;
withdraw pays principal plus currently claimable wallet yield. A direct yield claim requires nonzero
claimable yield. This is indexed Savings accounting, not ERC-4626 share conversion.

### Approvals and prepared state

`PreparedSavings` contains `snapshot`, `action`, `bounds`, token balance and allowance `token`,
explicit `approval`, and exact `transaction`. Deposit may require a separate MUSD approval.
Withdraw/claim do not. A gauge position must be unstaked through
[Incentives](../incentives/REFERENCE.md) before withdrawing its principal here. Gauge rewards and
redirected voter revenue are independent.

Prepare a deposit with an application-selected provider/wallet request and durable store. The two
branches show the separate approval and deposit stages:

```ts
import { createSavingsRpcReader, createSavingsWriter } from "@mezo-dev-kit/musd-savings";
import { createApprovalWriter, createTokenReader } from "@mezo-dev-kit/tokens";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { createExecutionClient, createRpcSigner, createRpcTransport } from "@mezo-dev-kit/core";
import type { RpcRequest, SubmissionStore } from "@mezo-dev-kit/core";

declare const request: RpcRequest;
declare const account: `0x${string}`;
declare const store: SubmissionStore;

const network = getNetwork("mezo-mainnet");

const registry = createContractRegistry();

const transport = createRpcTransport({ id: "application", request });

const execution = createExecutionClient({
  network,
  registry,
  transport,
  signer: createRpcSigner({ account, request }),
  store,
  maxBlockAge: 5n,
  confirmations: 2n,
});

const reader = createSavingsRpcReader({ networkId: network.id, registry, transport });

const writer = createSavingsWriter({ reader, registry, transport, execution });

const prepared = await writer.prepare({
  operationId: "unique-savings-deposit",
  account,
  action: { kind: "deposit", amount: 100n * 10n ** 18n },
  bounds: { maxBlockAge: 5n, minYield: 0n },
});

if (prepared.approval.kind !== "sufficient") {
  const approvals = createApprovalWriter({
    reader: createTokenReader({ transport }),
    transport,
    execution,
  });

  const approval = await approvals.prepare({
    ...prepared.token,
    operationId: "unique-approval",
    amount: prepared.approval.amount,
    expectedAllowance: prepared.token.allowance,
  });

  const simulated = await approvals.simulate(approval);

  const record = await approvals.submit(approval, simulated);

  console.log(await execution.observe(record));
  // Persist, observe until confirmed, reconcile the approval, then prepare again.
  // A reset-to-zero requires another fresh approval before the deposit.
} else {
  const simulated = await writer.simulate(prepared);

  const record = await writer.submit(prepared, simulated);

  console.log(await execution.observe(record));
  // Persist record, await confirmation through execution.observe, then:
  // const result = await writer.reconcile(prepared, record);
}
```

Each branch prints an observation of the submitted transaction. Persist and confirm an approval
before preparing the deposit again; a single observation may still be pending. The code comments
identify the required confirmation and reconciliation steps.

### Reconciled outcome and recovery

`SavingsOutcome` reports action `kind`, `principal`, actual `yieldPaid`, `boundsSatisfied`, and
receipt-block `snapshot`. Reconciliation checks protocol events, MUSD principal/yield transfers,
sMUSD mint/burn and wallet ownership. Bounds are client preflight checks; the contract does not
enforce a minimum yield argument. Receipt-block state includes other transactions in that block.

Use [Core recovery](../../core/REFERENCE.md) for pending, uncertain, reverted, replaced and reorged
records. Never repeat a whole approval/deposit sequence after a lost wallet response. New
simulations need this instance's preparation; reconciliation accepts restored exact intent and a
durable record. The [local fork example](test/fork.ts) exercises approval, deposit, withdrawal,
yield and gauge flows; its native reward-token fixture is explicitly labelled.

### Writer errors

`SavingsWriteError` exposes `code: SavingsWriteErrorCode`: `InvalidInput`, `UnavailableState`,
`InsufficientBalance`, `ApprovalRequired`, `StaleState`, `ReconciliationMismatch`. Required
role/state absence rejects preparation. EVM, Contracts, Tokens and Core errors may propagate. Public
writer types are `SavingsAction`, `SavingsBounds`, `PreparedSavings`, `SavingsOutcome`,
`SavingsWriteErrorCode`, and `SavingsWriter`.
