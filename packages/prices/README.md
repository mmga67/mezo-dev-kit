# Prices

`@mezo-dev-kit/prices` normalizes decimal prices, checks confidence and freshness, and reads the mainnet Skip BTC/USD feed without a signer.

## Start here

For a separate application, use [MDK application setup](../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../docs/guides/SDK_DEVELOPMENT.md). Evaluate synthetic timestamps locally:

```ts
import { evaluatePriceFreshness } from "@mezo-dev-kit/prices";

const freshness = evaluatePriceFreshness({
  publishedAt: 1000n,
  asOf: 1005n,
  maxAgeSeconds: 5n,
});

console.log(freshness); // { status: "valid", ageSeconds: 5n }
```

The observation is five seconds old, exactly the maximum age you supplied, so
its freshness status is `valid`. This calculation uses only the timestamps. Follow the
[price observation recipes](../../examples/prices/README.md) for normalization and signer-free
Skip reads, or the [API reference](REFERENCE.md) for inputs, outcomes and failure handling.

## Choose an input

Use pure helpers with bigint values, explicit precision/rounding, and
caller-supplied Unix times. Supply Core's RPC transport for the direct Skip
reader. The [API reference](REFERENCE.md) describes the required source identity
and freshness inputs.

The direct feed is different from a protocol's configured oracle. Borrowing
and Lending retain their deployed oracle paths; a Skip observation must not
silently replace their protocol price.

## Scope

There is no default maximum age, clock, automatic fallback, updater, or
subscription. Missing confidence stays `null`; an unavailable price never
becomes zero. See [price knowledge](../../knowledge/prices/README.md) for source
classes and evidence, and the [selection guide](../../docs/guides/price-selection-and-dex-quotes.md)
for choosing an appropriate observation.

This private package uses portable EVM hashing and injected Core transport ports.
The reader checks native interface bytes and block/chain consistency. Native
dispatch evidence and browser qualification remain separate; see the
[browser guide](../../docs/guides/BROWSER_APPLICATIONS.md).

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/prices check
```

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
