# MUSD Borrowing And Liquidation Reference

This page explains classic borrower positions, debt and liquidation for the
contract version covered by [borrowing knowledge](../../knowledge/protocols/musd/borrowing/README.md).
The [generated reference](../../knowledge/protocols/musd/borrowing/generated/reference.md)
identifies the source scope and review dates. For the private reader and direct
borrower workflows implemented in this checkout, use the
[Borrowing SDK](../../packages/protocols/musd-borrowing/README.md).

## Position and debt model

Look up a borrower’s address to find their position, called a trove. Its
stored fields include the BTC collateral, principal, interest already recorded,
assigned annual rate, stake, status and maximum borrowing capacity. To assess
risk at a particular block, also count the simple interest accrued since the
last update and any redistributed collateral, principal and interest still
pending for this trove.

Net debt excludes the fixed liquidation reserve. Composite debt adds that
reserve and is used when evaluating an opening position. Interest accrues with
integer, floor-rounded simple-interest math over a protocol year of 31,556,952
seconds. Repayment is applied to interest before principal.

Resolve `borrowing-position` for the exact composition and
`borrowing-formulas` with `borrowing-formula-fixtures` for executable integer
rules.

## Safety ratios and modes

To calculate the individual collateral ratio (ICR), value the position's
collateral at the protocol BTC/USD price and divide by its entire debt. For
the total collateral ratio (TCR), use collateral and debt from ActivePool and
DefaultPool together. When TCR falls below the critical collateral ratio
(CCR), the system enters Recovery Mode.

To display loan-to-value (LTV), divide debt by collateral value. At a 110%
collateral ratio the reciprocal is about 90.91%. If a UI displays “90%”,
that rounded label cannot be used to calculate the protocol threshold.

The nominal collateral ratio (NICR) uses collateral and principal. It excludes
price and interest because its job is to order the SortedTroves list. A hint
helps the contract find a position's place in that list. Check ICR separately
for position safety.

## Borrower operations

Normal Mode opens and adjustments must preserve the position ICR threshold and
system TCR threshold. Recovery Mode permits top-ups and repayments, forbids
collateral withdrawal, and admits new/increased debt only under stricter
position-improvement rules. Borrowing fees are waived in Recovery Mode.

The recorded source also has several easy-to-miss behaviors:

- adding collateral does not increase the stored maximum borrowing capacity;
- withdrawing collateral can only reduce that stored capacity;
- repayment cannot close a trove and must leave the current minimum net debt;
- with the observed token role, close is unavailable in Recovery Mode and must
  preserve system TCR;
- refinance resets the assigned interest rate and borrowing capacity and uses
  the deployed nested fee formula described below.

The full preconditions, state effects, emitted event names, and failure
boundaries are in the `borrowing-operations` resource. Mutable values and
borrower-specific fee exemption must be read at the intended block; the values
in `borrowing-parameters` are evidence snapshots, not constants for an SDK.

## Liquidation

For the recorded implementation, a position becomes eligible for liquidation
when its current ICR falls strictly below the minimum collateral ratio (MCR).
At exactly MCR the position remains ineligible. Recovery Mode uses the same
liquidation threshold and algorithm.

The liquidator receives the fixed MUSD reserve plus the floor-rounded
collateral compensation. Remaining debt is offset against available
StabilityPool deposits, interest before principal, and a proportional amount
of collateral goes to the pool. Partial coverage is valid; any remainder is
redistributed to active troves through error-corrected per-stake accumulators.

The liquidated position is closed with no collateral surplus, while MUSD
already held in the borrower's wallet is unchanged. See the
`borrowing-liquidations` resource for the rules that apply when several positions
are liquidated together.

## Evidence resolution: refinance fee

The canonical behavior for the recorded deployments comes from the pinned
contract and fixed-block parameter reads: first take the governed percentage of
net debt as the fee base, then apply the borrowing rate to that base. With the
recorded 20% fee-base percentage and 0.1% borrowing rate, the effective
refinance fee is 0.02% of net debt before floor rounding.

If an estimate quotes 0.1% of the entire net debt, compare the two calculation
steps above. The official fee page’s 0.1% estimate was stale for those deployment blocks.
The deployed code applied that rate only to the smaller fee base. Use the
[refinance fee diagnosis](../troubleshooting/musd-fee-documentation-drift.md)
to locate the inputs and contract version for a discrepancy.

The knowledge in this reference is supported and accepted. The embedded
operation capability values remain proposed because MDK does not yet ship a
public borrowing transaction writer; knowledge acceptance and writer release
are separate gates.
