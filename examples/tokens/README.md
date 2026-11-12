# Approve an exact token amount

[approveTokenAmount](approve.ts) takes a token snapshot, approval plan, operation
ID, RPC transport, execution client and application consent callback. The
snapshot names the account, token, spender and observed allowance. A sufficient
allowance sends nothing; a reset is its own transaction.

Approval grants spending permission. Show the exact spender and amount before
consent, then simulate, submit, confirm and reconcile the resulting allowance.
After approval, the calling protocol recipe must prepare again against the new
state. Never replace a missing allowance with zero or default to unlimited
approval. [readWalletToken](../runtime/token-units.ts) illustrates reading balances
and precision instead of copying token decimals into a financial calculation.

See [connection inputs](../SETUP.md) and the
[Tokens reference](../../packages/tokens/REFERENCE.md) for current contracts.

## Revoke a selected NFT permission

[revokeNftApproval](revoke-nft.ts) takes the supported mainnet CL manager reader
configuration, a Core execution client, consent callback, account, operation ID
and one explicit token ID or operator. It reads the current permission, prepares
zero per-token approval or `false` collection-operator approval, and asks for
consent only if a transaction is needed. It confirms and reconciles the actual
permission before returning the snapshot. An already-satisfied result returns
the observed snapshot without sending.

Token revocation requires actual account custody; a gauge deposit may require
the protocol's withdrawal workflow first. Token approval and operator approval
are independent, so clearing one does not prove all access is removed. Explain
the selected scope in the application's consent UI. Recover an uncertain send
through the existing Core intent rather than rerunning the recipe with a new
operation ID. This recipe neither discovers wallet approvals nor transfers NFTs.
