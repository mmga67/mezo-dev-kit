# MUSD borrowing

`@mezo-dev-kit/musd-borrowing` reads classic MUSD borrower positions, calculates debt and collateral changes, and executes direct borrower operations. It includes sorted insertion hints and receipt/state reconciliation.

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../../docs/guides/SDK_DEVELOPMENT.md).

Start with the [signer-free reader](REFERENCE.md#readerread) to inspect a position, or
[previewOpening](../../../examples/borrow-musd/preview-position.ts) to check an opening request
against current state without a wallet. Both use Core's RPC transport directly; no custom codec
is required. The [borrowing walkthrough](../../../examples/borrow-musd/README.md) adds the
transaction lifecycle. The [API reference](REFERENCE.md) explains units, errors and recovery.

## Available operations

Read the borrower’s debt and collateral at one block. To change the position,
choose the operation that fits what the borrower wants to do.

- Open a position, refinance it or close it.
- Add or withdraw BTC collateral, borrow more MUSD or repay part of the debt.
  Use a combined adjustment to change collateral and debt together.
- Claim collateral surplus.

The [reader](REFERENCE.md#reader), [calculations](REFERENCE.md#pure-functions),
and [writer](REFERENCE.md#writer) sections describe their exact inputs.

Applications provide RPC requests, an explicit signer, consent, timeouts,
confirmation policy, and durable submission storage. Native BTC collateral and
protocol MUSD burns do not require token approvals.

## Implementation and release status

All nine direct operations are available through this private workspace package.
Private implementation review was accepted on 2026-09-15 for the recorded
mainnet identity and local-fork scope. Canonical public-writer support remains
proposed, and package publication is separate.

The integration harness models Mezo's native oracle and uses labelled local
funding/surplus fixtures. It tests the EVM workflow within those limits; see
[verification scope](REFERENCE.md#verification-scope).

Hashing uses portable EVM helpers; see the [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract). Testnet, smart accounts, relayed
signatures, liquidation, and emergency close with minting disabled are outside
this writer. Use the separate [Redemptions package](../musd-redemptions/README.md)
for redemption workflows and [borrowing knowledge](../../../knowledge/protocols/musd/borrowing/README.md)
for the underlying model.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/musd-borrowing check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
