# MUSD Savings

`@mezo-dev-kit/musd-savings` reads Savings principal and indexed yield, calculates distributions, and provides deposit, withdrawal, and yield-claim workflows.

## Start here

Use the [standalone project setup](../../../docs/guides/MDK_CLI.md#guided-setup)
for a separate application, or the [SDK setup guide](../../../docs/guides/SDK_DEVELOPMENT.md)
when contributing in this checkout.

Start with the [signer-free principal and yield example](REFERENCE.md#example-inspect-principal-and-yield).
It uses `createSavingsRpcReader` with your application’s RPC transport. If an
optional read fails, show that field as unavailable. A missing yield value and
a confirmed yield of zero mean different things to a depositor. The [Savings walkthrough](../../../examples/save-musd/README.md)
then explains the separate deposit, claim, withdrawal and gauge workflows.

## What you can do

- Read wallet receipts, claimable yield, discovered Savings roles, and beneficial gauge stake at one block.
- Calculate indexed yield and distributions without RPC calls.
- Prepare, simulate, submit, and reconcile direct deposits, withdrawals, and yield claims.

Use [Incentives](../incentives/README.md) for gauge staking, unstaking, and reward
claims. Unstake gauge-held principal before withdrawing it through Savings.

## Integration and scope

Use `createSavingsRpcReader` with Core's RPC transport, or supply the
[reader's transport and codec ports](REFERENCE.md#adapter-contract) explicitly.
Writers also need Core execution, consent, and durable submission storage.
Deposits may need a separate MUSD approval; prepare again after it confirms.

Principal receipts and indexed MUSD yield are separate values. Gauge custody
can include donations and must not be added to beneficial principal. Check each
optional result before using it; missing data is unavailable, never zero.

This private mainnet package has an accepted bounded reader review. Direct
writers remain candidates requiring qualified review before release. Runtime
hashing uses portable EVM helpers; see the [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract). The
[Savings model](../../../knowledge/protocols/musd/savings/README.md) explains
accounting separately from classic MUSD borrowing.

The [source conflict review](../../../knowledge/protocols/musd/savings/review/source-conflicts.md)
records a different receipt-value description in the official product page.
This package implements the recorded principal/indexed-yield model; the newer
generation capture remains a candidate and does not renew its review scope.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/musd-savings check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
