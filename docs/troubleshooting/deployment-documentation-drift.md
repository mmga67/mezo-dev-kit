# Deployment documentation drift

If an address from a guide leads to the wrong contract, identify the network,
deployment and block you are investigating. Then choose the case that matches
what you see.

| Symptom | Case to inspect |
| --- | --- |
| The veBTC address in the governance table leads to a different voter generation than PoolsVoter uses. | [Mezo Earn deployment mismatch](../../knowledge/troubleshooting/generated/reference.md#mezo-earn-deployment-doc-drift-2026-08-18) |
| The MUSD bridge manager no longer enables a transceiver listed in documentation. | [MUSD NTT deployment mismatch](../../knowledge/troubleshooting/generated/reference.md#musd-ntt-deployment-doc-drift-2026-08-18) |
| A Native Bridge tracker reports success after a system transaction, but the recipient's ERC-20 delivery is unverified. | [Source progress versus destination delivery](../../knowledge/troubleshooting/generated/reference.md#native-bridge-system-receipt-not-delivery-2026-08-18) |

Each case links to the deployment or delivery evidence used in the diagnosis.
Check its date and review window before applying it to a new transaction.
Use the registry for the contract identity at the block in question. For a
bridge transfer, check what reached the recipient on the destination chain.

For structured lookups, the issue IDs are `troubleshooting:issue-mezo-earn-deployment-doc-drift`,
`troubleshooting:issue-musd-ntt-deployment-doc-drift` and
`troubleshooting:issue-native-bridge-system-receipt-not-delivery`.
