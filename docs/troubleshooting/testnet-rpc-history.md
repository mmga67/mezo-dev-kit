# Missing historical Testnet RPC results

If the Mezo Testnet RPC returns no receipt for an old deployment but the
explorer shows the transaction, first confirm the chain ID and try a current
block as a control. Then compare the same historical transaction and block
on another eligible source. Record which source supplied each result. A
missing RPC response leaves the transaction's history unresolved.

The [historical RPC case](../../knowledge/troubleshooting/generated/reference.md#testnet-rpc-historical-data-gap-2026-08-18)
lists the affected observations, diagnostic steps and review date. Its findings
apply to those blocks and that endpoint at the time of the check. They cannot
establish a provider-wide retention policy.

For structured retrieval, use `troubleshooting:issue-testnet-rpc-historical-data-gap`
in the [troubleshooting module](../../knowledge/troubleshooting/index.json).
