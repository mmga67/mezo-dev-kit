# MUSD Redemptions Reference

When someone redeems MUSD, the protocol uses the amount it can actually fill
to reduce debt in borrower positions, called troves. The redeemer receives
the corresponding value in BTC collateral after the fee. A request can fill
only partly, so the amount requested, the amount attempted and the amount
burned can differ. The [redemptions module](../../knowledge/protocols/musd/redemptions/README.md)
identifies the contract versions and evidence behind these rules.

## Eligibility and ordering

The system's total collateral ratio (TCR) must be at least the minimum
collateral ratio (MCR). Equality qualifies. The attempted amount must be
positive, and the redeemer must hold enough MUSD to cover all of it.

The contract starts at the tail of SortedTroves and follows `getPrev`.
It skips a position if its current individual collateral ratio (ICR) is
below MCR. The list is ordered by nominal collateral ratio (NICR), which
excludes interest. After interest accrues, sorting positions yourself by
current ICR can produce a different order. A nonzero iteration limit counts
every entry visited, including skipped positions. Zero means no cap.

## Full, partial, and actual fill

Each position can supply at most its entire debt minus gas compensation.
The collateral drawn is `floor(MUSD lot × 1e18 / price)`. The debt reduction
pays interest before principal.

A full fill closes the position as redeemed, burns its GasPool reserve and
puts any remaining collateral in CollSurplusPool for the borrower. A partial
fill leaves the position open. Its net debt must still meet the minimum. The
contract updates its stake and reinserts it at its new place in the list.

If the final partial fill would leave too little debt, or the expected NICR
has become stale, the contract cancels that part. Earlier complete fills
still settle. Use the `Redemption` event to distinguish what was attempted
from the actual amount burned.

## Hints and transaction safety

A hint helps the contract find a position in the list. If the first hint is
invalid, the contract can start at the tail. For the final partial fill, call
HintHelpers against fresh state and normally use the truncated amount it
returns. Even then, the list can change before inclusion.

The deployed call has no arguments for minimum BTC received or minimum MUSD
filled. The private [Redemption SDK](../../packages/protocols/musd-redemptions/README.md)
therefore quotes at a specific block and simulates the exact output against
the user's limits before submission. After confirmation, check the event
and resulting state to see what the user actually received. The [redemption
recipe](../../examples/redeem-musd/README.md) shows those checks in order.

## Fee documentation discrepancy

Both recorded deployments reported a 0.75% redemption rate. At the observed
blocks the contract applied that rate to the gross collateral actually drawn
and sent the fee to PCV. It applied the same path to every redeemer. The
documented borrower-status waiver did not apply to those deployments. Follow
the [fee diagnosis](../troubleshooting/musd-fee-documentation-drift.md) when
comparing a quote with deployed behavior.

The protocol knowledge for these versions is supported and accepted. The
private writer remains proposed and requires qualified review before release.
