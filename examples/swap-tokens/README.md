# Swap tokens with explicit bounds

If you already know the route, start with [swapExactInput](swap.ts).
Pass a [write connection](../SETUP.md), a saved operation ID, the route,
the amount to spend, the minimum acceptable output and the deadline. Express
the input in the input token's base units and the minimum in the output
token's base units. If approval is needed, the router is the spender. The
[cookbook walkthrough](../README.md#follow-one-transaction) follows the swap
from that permission check to the amount received in the wallet.

To choose between basic pools, [swapTokens](workflow.ts) compares the supplied
stable and volatile candidates, or just the stable pool if requested. Specify
how old a quote may be, the allowed slippage in basis points and the deadline
window. A missing pool leaves that candidate unavailable. The recipe stops if
neither route qualifies. It still simulates the selected swap before submission
because a quote is only an estimate.

For a concentrated-liquidity pool, use [swapConcentratedLiquidity](concentrated-liquidity.ts).
Supply its route, any intermediate assets and the minimum output. This recipe
uses the encoding for concentrated liquidity and reads verified pool state
within a search limit to estimate output without relying on a Quoter address.

## Exchange through two pools in one transaction

[swapAtomicMixed](atomic.ts) follows one fixed route from mUSDC through MUSD
to mUSDT. Set the input in mUSDC units, the first minimum in MUSD units and
the final minimum in mUSDT units. Give any required approval to the atomic
router. If the second trade reverts, the whole swap rolls back and the user
still pays gas. This private path requires qualified review before release.

## Continue across two transactions

Use [startMixedSwap and continueMixedSwap](mixed.ts) when the user can decide
whether to proceed after the first trade. The first call saves the intermediate
token and the amount that actually reached the wallet. The second uses a fresh
quote and its own minimum. If the user stops here after the first trade, the
wallet already holds the intermediate token.

To resume, keep the original intent ID and validate the saved checkpoint.
Check the current balance if the second trade failed before submission. If
it may already have been sent, inspect the saved submission and wallet first.
Repeating the first trade would spend the input again. See the [Swaps
reference](../../packages/swaps/REFERENCE.md) for supported assets, route
limits and private release scope.
