# Deposit MUSD and understand Savings receipts

When someone deposits MUSD in Savings, they receive one unit of principal
receipts per unit deposited. Yield accrues separately. A rising share price
isn't how this product reports earnings.

To show a saver their position, call [readSavings](read.ts) with an account
and the transport from a [read connection](../setup.ts). You can also specify a
block number as a bigint. The result gives you the block and separate results
for principal and wallet yield. Check each `status` before using its value.
If the yield read is unavailable, you can explain that to the user even when
the principal is known. A required read failure rejects the request.

To make a deposit, pass the amount in MUSD base units, `SavingsBounds` and a
saved operation ID to [depositMusd](deposit.ts) with a [write connection](../SETUP.md).
If the contract needs permission to spend the tokens, the user reviews a
separate approval. The recipe prepares the deposit again with the updated
allowance, simulates it and asks the user to review the deposit itself.
After confirmation it checks how much principal the deposit added.

The [full example](workflow.ts) starts with an empty position and follows a
deposit through an optional stake, a yield claim if any yield is available,
and withdrawal. A fresh deposit can have nothing to claim. In an app, a saver
would usually return to claim or withdraw later.

If the saver [stakes their receipts in a gauge](gauge.ts), the gauge now
holds the receipts from that same deposit. Track gauge rewards separately
from Savings yield. Unstake the receipts before withdrawing the principal.
Each approval and action needs its own user decision. See the [Savings
reference](../../packages/protocols/musd-savings/REFERENCE.md) for available
methods and release limits.
