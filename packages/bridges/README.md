# Bridge transfers and delivery

`@mezo-dev-kit/bridges` prepares private MUSD/MEZO NTT and Native Bridge transfers, supports manual NTT recovery, and checks bounded delivery evidence.

## Start here

For a separate application, use [MDK application setup](../../docs/guides/MDK_CLI.md#guided-setup).
Contributors can use the [workspace setup guide](../../docs/guides/SDK_DEVELOPMENT.md).
Start with [delivery observation without a wallet](../../examples/bridge-musd/README.md#observe-without-a-wallet)
or choose a source quote from the workflow table below. The [API reference](REFERENCE.md) explains
each family's transport, amount, evidence and failure requirements.

## Choose a workflow

| Need                                                  | API                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| Inspect current NTT configuration, capacity, and fees | `createNttTransferReader`                                  |
| Prepare and execute an ordinary source transfer       | `createNttTransferWriter`                                  |
| Recover an existing queue or attestation operation    | `createNttRecoveryWriter`                                  |
| Join source and destination NTT evidence              | `createNttDeliveryObserver`                                |
| Verify a recorded Native Bridge delivery              | `createNativeDeliveryObserver`                             |
| Prepare USDC/USDT into Mezo or BTC out to Ethereum    | `createNativeTransferReader`, `createNativeTransferWriter` |
| Check current Native delivery or failed payout        | `createNativeCurrentDeliveryObserver`                      |

Applications provide both chains' transports, confirmation policies, and
candidate destination receipts. Writers additionally require explicit wallets,
consent, and durable submission storage. The [API reference](REFERENCE.md)
defines route coverage, bounds, and recovery requirements.

## Delivery and scope

Native workflows use the [admitted Ethereum generation](../../knowledge/contracts/records/native-bridge-upgrade-2026-11-11.json).
Current preparation still verifies both runtimes and each route's live prerequisites.
The historical observer retains its two original routes; the USDT inbound extension
uses the current observer and its own mapped-token settlement evidence.

After the source transaction confirms, check what happened on the destination
chain. For NTT, match the message digest on both chains. For Native Bridge,
match the transfer fields for that direction and verify the recipient’s payout. The historical Native observer retains its pinned coordinates;
the current observer checks current deployment and token runtimes. A confirmed
withdrawal with a failed recipient payout reports `governance-recovery-required`.
It never causes an automatic resend.

Native source preparation covers Ethereum USDC/USDT to Mezo mUSDC/mUSDT and
Mezo BTC to Ethereum tBTC. USDT preparation rejects paused, deprecated, fee-bearing
or blacklisted source state. Approval is separate; an insufficient nonzero allowance
requires a confirmed reset before approval. BTC uses native bank authorization. Destination fees are estimates: the source call cannot enforce
the fee that applies later. See the [Native example](../../examples/bridge-musd/native.ts).

MEZO NTT covers Mezo ↔ Ethereum with its own 1.3.1 interfaces and explicit manual
relaying. The reader verifies both managers/transceivers and Ethereum token mint/burn
permissions. Mezo MEZO approval uses the native token's bank authorization semantics.

Delivery observation does not establish current fees or transfer readiness.
Recovery preserves the existing sequence/digest and custody; it does not create
a new source transfer to compensate for missing destination evidence.

This is a private implementation. Canonical route/writer support remains absent
pending qualified release review. No relayer, automatic retry, exhaustive history,
or delivery service is provided. See [bridge knowledge](../../knowledge/workflows/bridges/README.md)
for the provider models and evidence.

Readers overlap bounded independent endpoint/getter groups and retain their
final chain/block checks. With Core's standard transport, configure
`maxConcurrentRequests` per endpoint; queued block-check sharing never reuses an
already-dispatched or completed response. The application owns active request
cancellation and provider rate limits. See [Core's request policy](../core/REFERENCE.md#rpc-requests-and-application-policy).

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/bridges check
```

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
