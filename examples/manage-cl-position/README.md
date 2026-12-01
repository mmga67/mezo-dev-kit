# Manage a concentrated-liquidity position

A liquidity provider chooses a price range for a position. The pool manager
issues an NFT that identifies that position. To create one, pass the verified
pool key, tick range, token amounts, limits and a saved operation ID to
[mintPosition](mint.ts) with a [write connection](../SETUP.md). Save the
`tokenId` from the confirmed result. Total NFT supply cannot tell you which
ID the user received.

The [position example](workflow.ts) follows one NFT from minting to closure.
Supply the desired amounts for token0 and token1 in their own base units.
Choose range and slippage limits appropriate for the app. Each range boundary
must respect the pool's tick spacing and supported tick bounds.

You can increase or decrease liquidity within that range. Decreasing liquidity
credits the position with tokens owed. Collect them to move them into the
wallet, then burn the empty NFT to close it. To change ranges, the example
exits the old position and mints a new one in a separate transaction. If the
new mint fails, the withdrawn tokens can still be in the wallet.

To [stake a position in a gauge](gauge.ts), approve the individual NFT before
depositing it. While staked, the gauge owns the NFT on-chain and the depositor
holds the stake. Track gauge rewards separately from liquidity provider fees.
The user reviews each action. A claim can return zero if no reward has accrued.

To inspect the native BTC/MEZO pool, use [inspectNativePool](native.ts).
Supply an account, BTC input amount and RPC request function. The recipe uses
that same provider to check the native client, reads the pool and returns a
quote without sending a transaction. The other recipes use the default reader
configuration. Before a native write, check the [native pool requirements](../../packages/protocols/pools/REFERENCE.md#native-btc-and-mezo-pools)
for token authorization, zero transaction value, the prepaid BTC gas reserve
and exact settlement.

See the [Pools reference](../../packages/protocols/pools/REFERENCE.md) and
[Incentives reference](../../packages/protocols/incentives/REFERENCE.md) for
supported methods, custody checks and release limits.
