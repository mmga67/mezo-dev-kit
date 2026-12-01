# BTC/mUSDC lending

Use `@mezo-dev-kit/musdc-lending` when an app needs to show how much mUSDC a
supplier can claim or how much a borrower owes against BTC collateral in the
Morpho market. The package also provides private supply, collateral, borrowing
and repayment workflows. For a BTC-backed MUSD trove, use the separate
[MUSD borrowing package](../musd-borrowing/README.md).

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../../docs/guides/SDK_DEVELOPMENT.md).

Start with the [account read](../../../examples/lend-and-borrow-musdc/read.ts).
Pass Core's RPC transport, a Contracts registry and the network to
`createLendingRpcReader`, then give `read` the account and maximum acceptable
price age in seconds. Debt and health have separate availability results. If
the account owes mUSDC but you lack a usable price, display the debt and explain why
the app cannot assess health. The read needs no signer.
Use [custom ports](REFERENCE.md#ports) only when integrating another transport or codec.
The [lending walkthrough](../../../examples/lend-and-borrow-musdc/README.md) adds transactions;
the [API reference](REFERENCE.md) covers exact inputs, results and failures.

## What you can do

- Read a market and account at one block, including actual token liquidity.
- Calculate accrued interest, share conversions, debt, and price-dependent health.
- Prepare and reconcile supply, withdrawal, collateral, borrowing, and repayment operations.

The [standard reader](REFERENCE.md#createlendingrpcreader--use-core-rpc) supplies the ABI adapter.
Writers use Core execution and separate token approvals; applications
own consent, RPC policy, and durable storage.

## Values and scope

Supply shares, borrow shares, BTC collateral, and mUSDC assets use distinct
units. Use bigint base units and preserve result tags. Accounting liquidity and
actual token balances are separate; neither guarantees transaction capacity.

Price freshness is an explicit caller policy evaluated at the requested block.
A zero-debt position needs no price; unknown debt is not zero. Stale, missing,
future, or conflicting prices stay explicit failures, with no automatic fallback.
See [results and freshness](REFERENCE.md#results-freshness-and-errors).

This private workspace package covers the recorded mainnet market. Its bounded
reader review is accepted; direct writers require qualified review before
release. Liquidation and delegated-account flows are outside the API. The
[lending knowledge](../../../knowledge/protocols/lending/musdc/README.md)
contains the market model and evidence.

The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/musdc-lending check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
