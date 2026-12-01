# USDC Lending Vault

Use `@mezo-dev-kit/usdc-lending-vault` to show a depositor what they own and
estimate how much mUSDC their shares represent. The package can also prepare
private vault deposits, redemptions and wrapper operations.

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../../docs/guides/SDK_DEVELOPMENT.md).

Start with the [account read](../../../examples/use-usdc-vault/read.ts).
Create a reader with `createVaultRpcReader` using Core's RPC transport, a
Contracts registry and the network. Pass `read` an account, maximum price age
in seconds and the amounts of assets and shares you want to preview. Check
that each holding or preview is available before showing its value. This read
needs no wallet or custom codec. The
[vault walkthrough](../../../examples/use-usdc-vault/README.md) adds transactions, and the
[API reference](REFERENCE.md) explains inputs, errors and recovery.

## What you can do

- Inspect a vault, wrapper receipts, beneficial gauge stake, and its Morpho allocation at one block.
- Preview deposit/mint/withdraw/redeem conversions and calculate wrapper harvest yield.
- Execute direct vault operations and wrapper wrap-and-stake/unwrap workflows.

The package composes [Lending](../musdc-lending/README.md) for the adapter
position. [Incentives](../incentives/README.md) handles direct gauge staking and
reward claims. The [standard reader](REFERENCE.md#createvaultrpcreader--use-core-rpc) supplies the
ABI adapter; [custom ports](REFERENCE.md#ports-and-example) remain available for other integrations.
Writers add explicit Core execution.

## Values and scope

Vault assets already include their lending allocation. Vault shares, wrapper
receipts, Morpho shares, redirected yield, and gauge rewards are distinct; do
not add them as if they were separate deposits. Wallet receipts plus beneficial
gauge stake count once, and gauge custody may include donations.

A redemption preview applies the fees and rounding at the chosen block to
estimate the mUSDC value of shares. Check available liquidity separately
before treating that estimate as an amount the user can withdraw. Unknown root runtime,
conflicting role links, or a changed block invalidate the snapshot.

This private workspace package covers the recorded mainnet vault configuration.
Its bounded reader/interface review is accepted; writers require qualified
review before release. Curator allocation and other vault configurations are
outside the API. See [vault knowledge](../../../knowledge/protocols/vaults/usdc-lending/README.md)
for the accounting model and evidence.

The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/usdc-lending-vault check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
