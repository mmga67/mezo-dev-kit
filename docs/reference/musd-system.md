# Understand the MUSD system

When someone borrows MUSD against BTC, the classic debt engine tracks both a
position for that borrower and totals for the system. Those are different
questions to ask of the contracts. Use the [borrowing reference](musd-borrowing.md)
for the rules on opening or changing a position, and the [SDK reference](sdk.md)
for the corresponding package APIs.

## Mental Model

A borrower interacts with BorrowerOperations to open or adjust a position,
called a trove. TroveManager tracks the position under the borrower's address
and records collateral and debt redistributed among troves. The pool contracts
account for those amounts as they move through the system. Other contracts
provide the protocol price, maintain the ordering of positions, calculate
simple interest, relay signatures and manage governance settings and PCV.

Choose a record from the [MUSD knowledge module](../../knowledge/protocols/musd/README.md)
according to what you need to know.

- To find which contract handles an operation, read `musd-components`.
- To distinguish principal from interest or interpret a ratio on a trove,
  use `musd-terminology`. It also defines StabilityPool deposits and PCV.
- To check units, identify who controls a parameter or understand the proposed
  SDK design, use `musd-system-model`.

## State Boundaries That Matter

To calculate the system's total collateral ratio (TCR), use the collateral
and debt accounted for by ActivePool and DefaultPool and the protocol's price.
Adding balances from other MUSD products or using an analytics provider's
market price can give a different answer from the contracts.

For a single trove, the stored balance tells only part of the story. Its
“entire” collateral and debt include pending redistribution. Interest also
depends on the time of the read. Keep the block and timestamp with the amount
so another reader can reproduce it.

See the atomic claims `musd-accounted-not-raw-balances`,
`musd-system-aggregate-boundary`, `musd-default-pool-redistribution`, and
`musd-fixed-simple-interest` in the `musd-system-model` resource.

## Parameters And Deployments

The model distinguishes compile-time constants, governed state, and deployment
bindings. Initial values in Solidity or values shown in product documentation
must not substitute for current block-pinned reads when a parameter is mutable.
Use stable `musd.*` contract IDs and resolve the selected network through the
[contract registry](../../knowledge/contracts/README.md) to find the deployment and ABI.

Borrowing, collateral adjustment, liquidation, and exact collateral/debt
parameter knowledge is owned by `protocols/musd/borrowing`. Redemption
selection, quoting, fees, hints, and execution knowledge is owned by
`protocols/musd/redemptions`. Both knowledge modules are accepted; neither
acceptance state implies that MDK ships a public transaction writer.

## Future SDK Shape

The canonical system model records a `futureModuleBoundary` design field.
It describes the separation to preserve:

- pure terminology, typed state, units, and deterministic calculations;
- separate block-pinned RPC readers that resolve stable contract IDs;
- transaction/workflow modules added only after their separate capability
  gates are accepted;
- framework adapters consuming those APIs rather than reimplementing protocol
  behavior.

Read that field in the `musd-system-model` resource for its recorded scope.
For the current implementation, use the [SDK reference](sdk.md#package-selection);
the design field is not an inventory of today's exports or release status.

## Evidence And Limitations

The source catalog pins the official Mezo documentation and MUSD contract
commit, records exact file digests, and includes fixed-block `decimals()` reads
for both supported deployments. Product read models, market-oracle fallbacks,
broad backing copy, and named fee-recipient language are not protocol
invariants.

The knowledge records are `supportStatus: supported` and
`reviewStatus: accepted`. Mutable protocol state must still be resolved at an
explicit current block where the consuming workflow requires freshness.
