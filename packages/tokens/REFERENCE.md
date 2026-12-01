# Token SDK reference

Use `@mezo-dev-kit/tokens` to read ERC-20 balances and allowances, plan an exact approval, and
verify a completed approval transaction. It also reads and changes [scoped NFT approvals](#nft-approvals)
for the mainnet CL position manager, including revocation of one token or collection-operator permission.

An **allowance** is the amount an account permits a **spender** contract to transfer. `planApproval`
tells you whether the current allowance is sufficient, needs an approval, or first needs resetting
to zero. All amounts are bigint token base units. An approval and the protocol action that uses it
are separate transactions.

Start with the pure planner below, or use `createTokenReader` with a protocol's verified token and
spender. See [application setup](../../docs/guides/MDK_CLI.md#guided-setup), [package scope](README.md) and the
[execution lifecycle](../core/REFERENCE.md#transaction-execution).

On this page:

- [Functions](#functions)
- [Approval writer](#approval-writer)
- [NFT approvals](#nft-approvals)
- [Approval sequence and recovery](#approval-sequence-and-recovery)
- [Errors and public types](#errors-and-public-types)

## Functions

### `createTokenReader`

Create a signer-free `TokenReader` over Core's `RpcTransport`. Construction performs no RPC;
`reader.read` supplies the exact target and coordinate. There is no token catalog, endpoint
selection or automatic discovery in this factory.

**Call:** `createTokenReader({ transport })`

### `reader.read`

Read balance, allowance and precision for one verified token/account/spender at an explicit
coordinate. Returns `Promise<Readonly<TokenSnapshot>>`; there is no implicit head selection.

**Call:** `reader.read(input)`

The application supplies its transport, an already verified token target and spender, the account,
and a coherent Core coordinate. This excerpt uses those inputs; see
[connection setup](../../examples/SETUP.md) and the [input contract](#read-inputs-and-token-snapshots).

```ts
import { createTokenReader } from "@mezo-dev-kit/tokens";
import type { TokenTarget } from "@mezo-dev-kit/tokens";
import type { ReadCoordinate, RpcTransport } from "@mezo-dev-kit/core";

declare const transport: RpcTransport;
declare const verifiedToken: TokenTarget;
declare const verifiedSpender: `0x${string}`;
declare const account: `0x${string}`;
declare const coordinate: ReadCoordinate;

const reader = createTokenReader({ transport });

const snapshot = await reader.read({
  target: verifiedToken,
  account,
  spender: verifiedSpender,
  coordinate,
});

console.log(snapshot.balance, snapshot.allowance, snapshot.decimals, snapshot.coordinate);
```

Balance and allowance are uint256 base-unit amounts. `decimals` is decoded bigint precision from
0 through 255; it does not identify the asset. Invalid targets/addresses, a chain/hash change,
required RPC failure or malformed return data reject. A failed read never supplies zero. Retain the
snapshot's coordinate, and re-read coherently if the selected block changes.

### `planApproval`

Pure `ApprovalPlan`: `sufficient`, `approve` with exact `amount`, or `reset` with zero `amount` and
the desired `requiredAmount`.

**Call:** `planApproval({ allowance, requiredAmount })`

Both inputs must be uint256 bigint values in the same token's base units; malformed or out-of-range
values throw `EvmValueError`. An allowance at least as large as the requirement is `sufficient`.
An insufficient zero allowance returns `approve`; an insufficient nonzero allowance returns
`reset`. This conservative reset policy applies without selecting a token-specific exception.

`requiredAmount: 0n` is always sufficient and does not request revocation. For explicit revocation,
use `writer.prepare` with `amount: 0n` and the observed allowance. A planned positive amount is the
new total allowance, not the difference between required and existing allowance.

Plan an allowance change using synthetic base-unit amounts. This local calculation does not request
wallet approval:

```ts
import { planApproval } from "@mezo-dev-kit/tokens";

const first = planApproval({ allowance: 5n, requiredAmount: 12n });

if (first.kind === "reset") {
  // Confirm a separate approval for first.amount (zero), then reread.
  const next = planApproval({ allowance: 0n, requiredAmount: first.requiredAmount });

  if (next.kind === "approve") {
    console.log(next.amount); // 12n
  }
}
```

The example starts with an allowance of `5n` and a target of `12n`. In a live workflow, confirm
the reset and read the allowance again. Once it is `0n`, the next approval sets the full `12n`.
Requesting only the `7n` difference would leave the allowance too small.

### `createApprovalWriter`

Create `ApprovalWriter` with a `TokenReader`, Core `RpcTransport` and Core `ExecutionClient` for
the same network/account workflow. Construction sends nothing. The application configures Core's
signer, atomic submission store, confirmation policy and any verified-target resolver needed for
discovered roles; Tokens does not supply those policies or select a spender.

**Call:** `createApprovalWriter({ reader, transport, execution })`

### `decodeTokenTransfers`

Decode transfers from one exact token emitter in a Core `ExecutionReceipt`. Returns readonly
`TokenTransfer[]`: normalized `from`, `to` and bigint base-unit `amount`. Receipt/log transaction
and block identities must agree before decoding; other emitters and event signatures are ignored.

**Call:** `decodeTokenTransfers(receipt, token)`

No matching transfers returns `[]`, not proof of a zero balance change. Malformed matching logs
or inconsistent receipt ownership reject through EVM/Core errors. Zero addresses in mint/burn
events remain valid decoded event values; the reader's nonzero target restrictions are separate.
Transfers alone do not establish net wallet balance change or protocol completion.

### Read inputs and token snapshots

`TokenReadInput` requires `target: TokenTarget`, `account`, `spender` and
`coordinate: ReadCoordinate`. `TokenTarget` has registered anchor `contractId`, actual token
`address`, and optional protocol `targetRole`. All addresses must be nonzero. The reader checks
chain identity, ABI values and block consistency; the protocol must prove the token and spender.
`TokenSnapshot` adds bigint `balance`, bigint `allowance`, and bigint `decimals` (0–255). Amounts
are token base units, never floating point display values.
The anchor ID is not a substitute for verifying the actual address. `targetRole` is passed into
prepared Core transactions for the owning protocol's verified-target handling.

## Approval writer

### `writer.prepare`

`writer.prepare({ ...TokenReadInput, operationId, amount, expectedAllowance })` returns
`PreparedApproval`: `before`, `amount`, and exact `transaction`. Preparation rereads the allowance
and rejects stale input. Zero explicitly revokes allowance; a positive amount requires the current
allowance to be zero.

`operationId` is a required nonempty application intent ID. `amount` and `expectedAllowance` are
uint256 token base units. The result contains the reread snapshot, desired total allowance and an
exact zero-native-value `approve(spender, amount)` transaction. `StaleAllowance` means reread and
replan; `ResetRequired` means reconcile a separate zero approval before preparing a positive one.

### `writer.simulate`

`simulate(prepared)` returns Core's `SimulatedTransaction`.

It simulates only the exact approval prepared by this writer instance; foreign or restored
preparations are not accepted here. Core simulation or target-validation failures propagate.
Simulation does not grant consent or submit a transaction; obtain application consent for the
specific spender and amount before submission.

### `writer.submit`

`submit(prepared, simulated)` returns a `SubmissionRecord`, after another allowance check. Both
methods require objects created by that writer instance.

The simulation must belong to that exact preparation. Immediately before signing, the writer
rereads allowance at a fresh head and rejects changes with `StaleAllowance`. A returned submission
record is durable intent, not confirmation. An uncertain send follows Core recovery with the same
intent; do not repeat the reset/approval sequence blindly.

### `writer.reconcile`

`reconcile(prepared, record)` verifies exact saved intent, confirmed receipt, the
owner/spender/amount in `Approval`, and receipt-block allowance. It returns Core's reconciled result
with the post-approval `TokenSnapshot` as `outcome`.

The persisted record is accepted as `unknown` and validated through Core. The exact operation,
role, chain, token, sender and calldata must match. One matching `Approval` event and the requested
receipt-block allowance are required; mismatch throws `ReconciliationMismatch`. Core's pending,
reverted, replaced or reorg outcomes still require its observation/recovery path. A successful
approval does not establish successful execution of the following protocol action.

## NFT approvals

The private NFT workflow covers only `mezo-earn.cl-position-manager` on
`mezo-mainnet`. It verifies that manager's canonical runtime on each read and
uses existing Core execution. It adds no arbitrary-address writer, NFT transfer,
permit signature or wallet-wide discovery. Select the account, token ID or
operator explicitly. Before a positive grant, the application must verify that
the selected operator is the intended protocol destination; an address and ABI
shape do not establish that purpose. Reuse Incentives' CL gauge approval action
when preparing its staking workflow.

### `createNftApprovalReader`

**Call:** `createNftApprovalReader({ networkId, contractId, registry, transport })`

Returns `NftApprovalReader`. `NftApprovalReaderConfig` requires the supported
network and literal manager ID, a Contracts registry and Core `RpcTransport`.
Construction validates scope without RPC. Other chains/contracts reject with
`InvalidInput`. No endpoint, wallet, timer or storage is selected implicitly.

### `nftReader.read`

**Call:** `nftReader.read({ account, scope, blockNumber? })`

Returns `Promise<NftApprovalSnapshot>` for exactly one selection. `account` must
be nonzero. Omit `blockNumber` to anchor the current head; otherwise supply a
nonnegative bigint block. Required read failures reject, including a nonexistent
or burned NFT. No failure becomes an empty approval.

| `NftApprovalScope` | Inputs                                     | Snapshot fields beyond `contract`, `account`, `coordinate`                          |
| ------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------- |
| `kind: "token"`    | Positive uint256 bigint `tokenId`          | `kind`, `tokenId`, actual custody `owner`, approved address (`0x00…00` means none)  |
| `kind: "operator"` | Nonzero `operator` distinct from `account` | `kind`, `operator`, boolean `approved` for this account's entire manager collection |

Token IDs have no decimal precision. The token snapshot reports actual ownership
even when it differs from `account`. A gauge depositor is not necessarily the
custody owner. A token snapshot does not enumerate collection-wide operators,
and an operator snapshot does not enumerate individually approved NFTs.
Chain, runtime, decoding and block-hash inconsistencies reject; reread before
acting rather than combining observations from different blocks.

This signer-free example uses application-provided transport and a deliberately
selected NFT; it does not discover IDs or request wallet consent:

```ts
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { createNftApprovalReader } from "@mezo-dev-kit/tokens";

declare const transport: RpcTransport;
declare const account: `0x${string}`;
declare const selectedTokenId: bigint;

const nftReader = createNftApprovalReader({
  networkId: "mezo-mainnet",
  contractId: "mezo-earn.cl-position-manager",
  registry: createContractRegistry(),
  transport,
});
const snapshot = await nftReader.read({
  account,
  scope: { kind: "token", tokenId: selectedTokenId },
});
if (snapshot.kind === "token") console.log(snapshot.owner, snapshot.approved);
```

### `createNftApprovalWriter`

**Call:** `createNftApprovalWriter({ ...NftApprovalReaderConfig, execution })`

Returns `NftApprovalWriter`. The additional Core `ExecutionClient` uses the same
network/account and the application's signer, durable atomic submission store,
confirmation and maximum-block-age policies. The writer creates its own bounded
reader over the supplied registry/transport. All prepared approval calls have
zero native value; gas remains the wallet's responsibility.

### `nftWriter.prepare`

**Call:** `nftWriter.prepare({ operationId, account, action })`

Returns `Promise<NftApprovalPreparation>`. `operationId` is a nonempty application
intent ID. `NftApprovalAction` adds desired `approved` and caller-observed
`expectedApproved` to one of the scopes above:

| Action   | Desired / expected values                                      | Meaning                                                                                                        |
| -------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Token    | Addresses; desired zero is allowed, current owner is forbidden | Set or clear that NFT's individual approval                                                                    |
| Operator | Booleans; desired `false` revokes                              | Change that operator's permission for every current and future NFT the account owns in this manager collection |

Preparation rereads current state. Token actions require the account to be the
actual owner, even for revocation and even when the approval is already zero.
This deliberately excludes acting as another owner's delegated operator.
Operator actions affect only the caller's collection permission; they do not
claim ownership of a particular NFT. A zero operator is rejected by MDK even
though the retained contract permits storing that inert entry.

`expectedApproved` is a client preflight check; it is not encoded as an on-chain
compare-and-set condition. Approval state can still change before inclusion.

If the desired state already exists, the result is
`{ state: "already-satisfied", snapshot }`, with no transaction. This can occur
after a prior successful revoke even if `expectedApproved` reflects the earlier
state. Otherwise a prior-state mismatch throws `StaleApproval`, and a matching
state returns `PreparedNftApproval`: `state: "prepared"`, `before`, normalized
`action` and exact `transaction`. No automatic reset, grant or transfer follows.

Clearing per-token approval does **not** clear an operator's collection-wide
permission; clearing one operator does **not** clear separate token approvals.
Review the selected scope before treating a permission as removed.

### `nftWriter.simulate`

**Call:** `nftWriter.simulate(prepared)`

Accepts this writer's original `PreparedNftApproval` and returns Core's exact
`SimulatedTransaction`. It does not send. An already-satisfied result or a
reconstructed/foreign preparation cannot be submitted through this instance.

### `nftWriter.submit`

**Call:** `nftWriter.submit(prepared, simulation)`

Requires the matching original preparation/simulation. It rereads current
runtime, custody and approval before Core's final simulation and submission.
`OwnerChanged` or `StaleApproval` stops signing and requires fresh review.
Returns a durable Core `SubmissionRecord`; a hash is not settlement.
On submission uncertainty, recover the existing intent with Core rather than
calling prepare/submit again with a new ID.

### `nftWriter.reconcile`

**Call:** `nftWriter.reconcile(prepared, record)`

Returns `ReconciledNftApproval`: `state`, matched `record`, confirmed `receipt`
and `outcome: NftApprovalSnapshot`. Reconciliation supports equivalent restored
preparation data, validates its encoded intent, requires one matching manager
`Approval` or `ApprovalForAll` event, and reads actual receipt-block approval.
Token custody must still belong to the account. A later same-block transfer or
approval can therefore cause a mismatch even when the approval transaction
succeeded. Inspect the receipt/current state; do not blindly resend.

Use [the consent-based revocation recipe](../../examples/tokens/README.md#revoke-a-selected-nft-permission)
to compose preparation, review, submission, confirmation and reconciliation.
All new NFT APIs remain private pending qualified protocol review; tests and
runtime matches alone are not a production release designation.

## Approval sequence and recovery

An approval is a completed independent step. Reprepare the protocol action after confirmation. A
reset needs another fresh approval preparation; never retry the whole sequence blindly after an
uncertain wallet response. Persist the Core record and the preparation context; Core
`observe`/`inspectHash` handle pending, uncertain, reverted, replaced and reorged transactions.
Reconciliation can use an equivalent restored preparation without its original in-process simulation
identity. It still checks the exact durable call.

For a complete approval plus protocol flow, see
[Savings](../protocols/musd-savings/REFERENCE.md#writer) and its
[local integration](../protocols/musd-savings/test/fork.ts). Receipt-block state is end-of-block
state: another same-block allowance change can cause a reconciliation mismatch. Client checks do not
make approval plus deposit atomic.

## Errors and public types

`TokenError` exposes `code: TokenErrorCode`: `InvalidInput`, `StaleAllowance`, `ResetRequired`,
`ReconciliationMismatch`, `OwnerChanged`, `StaleApproval`. EVM, registry, RPC and Core errors retain their owning types. ERC-20 exported
types are `TokenTarget`, `TokenSnapshot`, `TokenReader`, `TokenReadInput`, `ApprovalPlan`,
`PreparedApproval`, `ApprovalWriter`, `TokenErrorCode`, and `TokenTransfer`.

`InvalidInput` covers target/coordinate checks, missing intent IDs and foreign preparation or
simulation objects. `StaleAllowance` requests fresh planning; `ResetRequired` requests a separate
zero approval; `ReconciliationMismatch` requires investigating the saved intent, receipt and
post-state. Branch on the error class and code, not message text. Failed submission/reconciliation
is not an instruction to resend.

`OwnerChanged` means the selected account no longer has NFT custody; use the owning
protocol's custody workflow before attempting another token approval. `StaleApproval`
means review a fresh snapshot rather than replacing someone else's new permission.
NFT types are `NftApprovalScope`, `NftApprovalAction`, `NftApprovalReaderConfig`,
`NftApprovalSnapshot`, `NftApprovalReader`, `PreparedNftApproval`,
`NftApprovalPreparation`, `NftApprovalWriter`, and `ReconciledNftApproval`.

The package reuses Contracts' public token interface and EVM codecs; it maintains no independent
ABI, asset or spender catalog. No runtime repository knowledge or application wallet-wide approval
index is required or supplied.

NFT source/ABI/runtime identity remains Contracts-owned: the indexed
`contracts:source.mezo-earn.cl-position-manager` contains the manager's `getApproved`
and `_approve` overrides and inherited ERC721 approval/custody behavior. Contracts
generates the curated `approve`, `setApprovalForAll`, read and event interfaces;
Tokens owns the bounded account-selection and reconciliation policy above.
