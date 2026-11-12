# Read and use the USDC lending vault

Start with [readVault](read.ts). Pass a Core RPC transport, an account, a maximum
price age in seconds, and explicit preview asset/share quantities. Assets use
mUSDC base units; shares use raw VaultV2 shares. Zero preview quantities are
allowed, and an optional block number pins the read. No signer is needed.

Inspect availability before using each snapshot group. `beneficialReceipts`
already includes wallet receipts and account gauge stake; `receiptClaim` and
`receiptAssets` express that same holding in shares and mUSDC. Direct wallet
vault shares remain separate. The underlying lending position belongs to the
adapter, and a conversion preview does not establish transaction capacity.

For a deposit, use [depositIntoVault](deposit.ts). Pass a [write connection](../SETUP.md),
operation ID, mUSDC asset base units and `VaultBounds`. A deposit exchanges assets
for vault shares; the return value contains actual reconciled assets and shares.
Approvals and the deposit each require consent.

[useUsdcVault](workflow.ts) composes deposit and redemption for an initially
empty account. Set `assets` explicitly. With `wrapAndStake`, the wrapper converts
vault shares into receipts and stakes them; the recipe then unstakes, unwraps
and redeems the actual wallet shares. Vault shares, wrapper receipts and gauge
stake are separate balances.

The advanced recipe derives illustrative output minimums from a forecast.
Preview amounts can change before inclusion. Adapter assets are already
included in vault total assets; do not count them again. Current `max*` getters
returning zero are not useful capacity estimates. Reconciliation and
`boundsSatisfied` describe the real outcome; a failed later action does not
undo earlier transactions.

See the [Vault reference](../../packages/protocols/usdc-lending-vault/REFERENCE.md)
for liquidity, wrapper yield, rounding and private release limits.
