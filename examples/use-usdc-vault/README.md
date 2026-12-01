# Read and use the USDC lending vault

To show what an account holds, start with [readVault](read.ts). Pass the read
transport, account, maximum price age in seconds and the asset and share
amounts you want to preview. Use mUSDC base units for assets and raw VaultV2
shares for shares. Zero is a valid preview amount. Supply a block number to
compare results at a specific block. The read needs no wallet.

Check each group's availability before displaying a balance. Direct vault
shares in the wallet are one holding. Wrapped receipts are another.
`beneficialReceipts` includes the receipts in the wallet and those staked in
the gauge. `receiptClaim` and `receiptAssets` express those same receipts in
shares and mUSDC. Adding the three values would count one holding repeatedly.
The underlying lending position belongs to the adapter, whose assets are
already included in the vault total.

To exchange mUSDC for shares, pass a [write connection](../SETUP.md), saved
operation ID, asset amount and `VaultBounds` to [depositIntoVault](deposit.ts).
The user reviews each required approval and the deposit separately. The recipe
returns the assets and shares from the confirmed deposit. A preview is an
estimate and the current `max*` getters can return zero, so neither establishes
how much the user can deposit or withdraw.

The [full example](workflow.ts) starts with an empty account and an explicit
`assets` amount. With `wrapAndStake` enabled, one transaction wraps the shares
into receipts and stakes them. To redeem, the example sends separate transactions
to unstake the receipts, unwrap them and redeem the resulting wallet shares. Check the
actual outcome and `boundsSatisfied` before continuing, especially if a later
step fails. The minimums derived from the forecast are illustrative.

See the [Vault reference](../../packages/protocols/usdc-lending-vault/REFERENCE.md)
for liquidity, wrapper yield, rounding and release limits.
