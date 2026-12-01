# Swap quotes and execution

`@mezo-dev-kit/swaps` quotes and executes exact-input swaps through Mezo basic and concentrated-liquidity pools. Callers supply candidate routes; the package evaluates them within explicit discovery and quote budgets.

## Start here

For a separate application, use [MDK application setup](../../docs/guides/MDK_CLI.md#guided-setup).
Contributors can use the [workspace setup guide](../../docs/guides/SDK_DEVELOPMENT.md).
Start with [bounded quote comparison](REFERENCE.md#bounded-read-only-candidate-comparison),
using Core's transport and the corresponding Pools readers without a signer. The
[swap walkthrough](../../examples/swap-tokens/README.md) adds execution and recovery.

## Choose an entry point

- Import `@mezo-dev-kit/swaps/quotes` for readers and route-comparison helpers.
- Import `@mezo-dev-kit/swaps` for basic/CL and bounded atomic readers, writers and execution target resolution.

`createSwapQuoteReader` and its comparison types are exported only by `/quotes`.
The subpath excludes writers; it does not publish a separate package or isolate wallet permissions.

Basic and concentrated-liquidity readers quote contiguous routes at one block.
The combined quote reader compares caller-supplied candidates under an explicit
eligibility policy. No reader invents routes or treats a DEX quote as a protocol
oracle price. See the [API reference](REFERENCE.md) for route and traversal limits.

Comparison is serial by default for custom-reader compatibility. Set
`maxConcurrentCandidates` to a small bound, such as 4, for independent readers
that support concurrent use; result order and ranking remain deterministic.

## Execution and recovery

Writers verify token generations, pool discovery, approvals, quote age, output
minimums, deadlines, and exact simulation. Approval is a separate transaction;
applications own consent, signing, transport policy, and durable operation storage.
Reconciliation checks pool events/state and actual wallet outcomes.

The [mixed-route recovery example](examples/mixed-recovery.ts) composes two
separately consented transactions. If the second cannot proceed, the first stays
settled and its intermediate tokens remain in the wallet. Before resuming, use the saved intent and the first transaction’s inclusion
evidence to identify the settled swap. Review the remaining swap with the user.
The application handles any approval and submission.

The [bounded atomic recipe](REFERENCE.md#bounded-atomic-mixed-swap) executes
mUSDC → MUSD → mUSDT in one transaction. Its second-leg failure rolls back both
legs; transaction gas is still spent. Use its separate reader/writer and direct
router approval, with explicit intermediate and final minima.

## Scope

Private mainnet writers cover checked MUSD, mUSDC, and mUSDT generations, plus
[bounded BTC/MEZO routes](REFERENCE.md#native-btc-and-mezo-routes) through explicitly configured Pools readers.
A broader readable route is not automatically writable. The atomic recipe is
limited to CL spacing 10 followed by the basic stable pool. Generic command
streams, other mixed routes, native value and fee-on-transfer variants remain
unavailable. These private implementations require qualified review before release.
[Swap knowledge](../../knowledge/workflows/swaps/README.md) owns routing semantics.

The [runtime and browser contract](../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/swaps check
```

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
