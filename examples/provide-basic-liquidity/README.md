# Add and remove basic-pool liquidity

To deposit two tokens in a basic pool, first find out which one the pool calls
`token0`. The pool sorts the pair, so the order the user picked in a form can
differ from the order the contract expects. Use the verified pool key and
convert each amount using that token's own precision.

Pass those amounts to [addLiquidity](add.ts) with a [write connection](../SETUP.md),
a saved operation ID and the user's liquidity limits. The reader verifies the
pool through its factory. If either token needs approval, show its exact spender
and amount and ask for consent. After each approval, prepare the deposit again.
Simulate the deposit, let the user review it and, after confirmation, check how
many tokens went into the pool and how many liquidity provider (LP) shares the
user received.

To follow those shares back to the wallet's underlying tokens, use the
[deposit and withdrawal example](workflow.ts). It starts with an empty LP
position, adds liquidity, removes half the shares and then removes the rest.
Supply both amounts, slippage in basis points and the deadline window. The
example uses a forecast to set minimums. A later quote can change.

After the final withdrawal, the wallet can have zero LP shares and still be
owed trading fees. The last step collects those fees. If no fees accrued while
the user held shares, receiving zero is a valid result. See the [Pools
reference](../../packages/protocols/pools/REFERENCE.md) for units, methods and
release limits.
