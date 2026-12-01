# Prices reference

> Generated from canonical `prices` records and evidence. Do not edit manually.

Before using a price, identify what produced it, how its units are scaled and when it was observed. For example, a swap quote estimates the output of a trade. A borrower’s collateral calculation uses the oracle configured by the protocol. The [Prices SDK](../../../packages/prices/README.md) implements normalization, freshness checks and a private mainnet Skip BTC/USD reader. It implements no updater or automatic fallback; each protocol retains its own oracle policy.

## Lifecycle

- Status: `verified`
- Support: `proposed`
- Review: `accepted`
- Review boundary: `2026-09-03T14:24:36.881Z`

## Source classes

| Class | Canonical semantics owner |
| --- | --- |
| `protocol-oracle-state` | the consuming protocol module |
| `pushed-feed-observation` | prices |
| `offchain-market-reference` | prices for reusable datum semantics; provider/application for retrieval policy |
| `dex-derived-observation` | protocols/pools |
| `dex-execution-quote` | accepted swap or routing owner |
| `stored-analytics-projection` | application, indexer, or analytics owner |

## Initial sources and feeds

- `source.skip-price-oracle-v1`: Skip Connect; `pushed-feed-observation`; proposed.
- `source.pyth-core-v1`: Pyth Network; `pushed-feed-observation`; proposed.

- `feed.skip-btc-usd`: BTC/USD; proposed.
- `feed.pyth-btc-usd`: BTC/USD; proposed.
- `feed.pyth-musd-usd`: MUSD/USD; proposed.

## Deterministic rules

- Scale: normalizedInteger = rawPrice * 10^(sourceExponent + targetDecimals)
- Exponent bound: ±77
- Freshness: publishTime <= asOf and asOf - publishTime <= maxAgeSeconds
- Boundary: inclusive: equality at maxAgeSeconds is valid
- MUSD: When the deployed MUSD PriceFeed is unavailable or invalid, a market, DEX, analytics, Skip-direct, or Pyth-direct fallback must not be labeled or returned as the MUSD protocol price.

## Fixture coverage

| Fixture | Operation |
| --- | --- |
| `scale-multiply` | `scale` |
| `scale-divide-exact` | `scale` |
| `scale-divide-rounded` | `scale` |
| `scale-exponent-overflow` | `scale` |
| `confidence-normalization` | `confidence` |
| `confidence-unsupported` | `confidence` |
| `freshness-equality-boundary` | `freshness` |
| `freshness-stale` | `freshness` |
| `freshness-future` | `freshness` |
| `negative-price` | `validate` |
| `consumer-prohibited-zero` | `validate` |
| `allowed-zero` | `validate` |
| `missing-feed` | `validate` |
| `provider-disagreement` | `disagreement` |
| `fallback-source-class-change` | `fallback` |
| `musd-fallback-forbidden` | `fallback` |
| `partial-read` | `aggregate` |
| `total-failure` | `aggregate` |

## Selected source and history observations

| Observation | Network | Result |
| --- | --- | --- |
| Review deadline | mezo-mainnet | 2026-11-19T12:38:00.048Z |
| `observe-skip-mezo-mainnet-2026-11-12-052e1d917af4b348d6baef25` | `mezo-mainnet` | `valid-bounded-observation` |
| `observe-pyth-mezo-mainnet-2026-11-12-052e1d917af4b348d6baef25` | `mezo-mainnet` | `stale-at-3600-seconds` |
| Review deadline | mezo-testnet | 2026-09-03T14:24:36.881Z |
| `observe-skip-mezo-testnet-2026-08-27` | `mezo-testnet` | `valid-bounded-observation` |
| `observe-pyth-mezo-testnet-2026-08-27` | `mezo-testnet` | `stale-at-3600-seconds` |

These are the selected full source/history observations for each network. Separate [current-state captures](../README.md#check-the-source-and-observation-time) inspect recent runtimes and feed values without renewing historical evidence. The full-module historical testnet deadline remains expired; the [network policy](../../../docs/guides/oracle-evidence-refresh.md#testnet-historical-archive-exception) excludes long-term testnet archive recovery from required scope. Pyth diagnostic payloads are stale evidence, not current prices. Read the [evidence gaps](../review/gaps.md) before relying on a proposed identity or rule.
