# Redeem MUSD for BTC collateral

A redemption spends MUSD to receive BTC from borrowing positions in the
protocol's ordered queue. To pay down your own position, use the
[borrowing recipe](../borrow-musd/README.md). For a redemption, start with
[redeemCollateral](redeem.ts). It takes a [write connection](../SETUP.md),
operation ID, quote inputs, output limits and a `RedemptionOutputSimulator`.

A quote can cover only part of the amount you request because the recipe
limits how far it searches the queue. Before asking the user to commit, the
app needs to know how much MUSD the exact call would spend and how much BTC
the user would receive after fees. A successful `eth_call` that returns no
data leaves those questions unanswered.

The [complete example](workflow.ts) obtains those estimates with
`debug_traceCall`. Supply a provider that supports the required tracer and
logs, the requested amount in MUSD base units, the maximum redemption rate
scaled by 1e18, and slippage in basis points. If the trace is missing, the
recipe stops. Otherwise it uses the two estimated amounts to set minimums,
prepares and simulates the final call, then asks for consent. TroveManager
burns the MUSD directly, so redemption needs no separate token approval.

The contract has no minimum-received arguments. After confirmation, check
`outcome.amounts`, gas and `boundsSatisfied` to see what the user actually
spent and received. The request, the amount the queue search found, the
amount attempted and the amount settled can all differ. If some MUSD remains,
let the user decide whether to start another redemption.

See the [Redemption reference](../../packages/protocols/musd-redemptions/REFERENCE.md)
for exact fields, provider requirements and release limits.
