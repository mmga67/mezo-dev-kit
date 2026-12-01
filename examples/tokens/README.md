# Approve an exact token amount

Before a swap can spend someone's tokens, the router needs permission to
spend that amount. [approveTokenAmount](approve.ts) takes the token snapshot
and approval plan from the calling recipe. The snapshot identifies the
account, token, spender and current allowance. If the allowance already
covers the amount, the helper returns without opening the wallet.

For each required change, supply an operation ID, RPC transport, execution
client and review callback. The helper simulates the exact approval, then
your app shows the user which spender will receive permission and for how
much. If the user accepts, the wallet can send the transaction. The helper
waits for confirmation and checks the resulting allowance. If a reset is
required, it is a separate transaction with its own review.

Prepare the swap again after the allowance changes. If you cannot read the
allowance, stop and check the read. Using zero or defaulting to an unlimited
approval could prompt the user to grant the wrong permission. To obtain token
precision and balances, see [readWalletToken](../runtime/token-units.ts).

## Revoke a selected NFT permission

For a position NFT on the supported mainnet concentrated-liquidity manager,
first choose which permission the user wants to clear. A token approval
applies to one NFT. An operator approval applies across the account's
collection. Clearing one leaves the other independent permission in place.

Pass the selected token ID or operator, account and operation ID to
[revokeNftApproval](revoke-nft.ts) with the reader configuration, execution
client and review callback. The recipe reads that permission and returns the
snapshot immediately if access is already cleared. Otherwise it prepares a
zero approved address for the NFT or `false` for the operator. Show the scope
to the user before sending. After confirmation the recipe reads back the
permission and returns the result.

The account must hold the NFT to clear its per-token approval. If a gauge
holds it, check the protocol's withdrawal workflow first. If a send times
out, use the saved operation ID to [recover the submission](../SETUP.md#compose-actions-and-recover).
The [Tokens reference](../../packages/tokens/REFERENCE.md) covers supported
permissions and reader inputs.
