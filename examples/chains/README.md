# Select and verify a network

A user can select Mezo testnet while the app's RPC provider is connected to
mainnet. Check that the two agree before using that provider to read a balance.

Use `networkChoices` to populate the network picker. Pass the selected ID
and your provider's request function to [selectNetwork](select-network.ts).
The recipe looks up the network and asks the endpoint for its chain ID with
`eth_chainId`. It returns the selected network if the IDs match. An unknown
selection or a mismatched chain raises an error, so the app can ask the user
to check the selection or the provider configuration.

This check needs no wallet. Supply the endpoint URL, credentials and provider
settings in your application. Continue with [application connections](../SETUP.md)
to make a read, or see the [Chains reference](../../packages/chains/REFERENCE.md)
for the available network metadata.
