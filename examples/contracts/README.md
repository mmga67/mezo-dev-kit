# Resolve a contract at a block

To understand an old contract call, start with the block where it happened.
A proxy can keep the same address through an upgrade even though the code
behind it changes. Today's interface may describe a different implementation.

Pass the contract ID, network ID and block number to
[inspectDeployment](resolve-deployment.ts). It checks the ID and looks up the
deployment in the local registry. Use the returned `readAbi` to encode a
read. The `abi` field identifies the interface by its digest. The lookup
runs offline, so a reader preparing a live call still needs to check the
deployed contract on the network.

If the registry cannot supply the interface for that block, the recipe
rejects the lookup. For older deployments, check whether the
[historical evidence API](../../packages/contracts/REFERENCE.md#historical-evidence)
covers the network and block you're investigating. That API is for inspecting
recorded observations. Use the current deployment checks when preparing a write.

Continue with [reading two balances at one block](../core/README.md), or see
the [Contracts reference](../../packages/contracts/REFERENCE.md) for lookup errors.
