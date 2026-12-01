# Pools and liquidity positions

`@mezo-dev-kit/pools` reads basic and concentrated-liquidity pools, calculates pool math and fees, and manages liquidity positions. Use it for pool and position accounting; Swaps handles route quotes and exchange workflows.

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup).
Contributors can use the [workspace setup guide](../../../docs/guides/SDK_DEVELOPMENT.md).
Start with a [basic pool read](REFERENCE.md#pool-identity-and-reads) or
[CL pool/position read](REFERENCE.md#cl-pool-and-position-reads), using Core's transport and an
explicit account/key. Both paths work without a signer. The
[basic liquidity walkthrough](../../../examples/provide-basic-liquidity/README.md) adds transactions.

For concentrated liquidity, use the [position walkthrough](../../../examples/manage-cl-position/README.md).

## Choose a workflow

| Area                   | Available work                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Basic pools            | Read reserves, live balances and LP holdings; add/remove liquidity; collect wallet LP fees            |
| Concentrated liquidity | Read bounded NFTs/ticks; mint, increase/decrease, collect, and burn a cleared self-owned unstaked NFT |
| Calculations           | Exact fee, tick, liquidity, and swap-step helpers                                                     |

Pools are discovered through verified roots and factory mappings. Applications
supply the account, pool or NFT selection, transport, and explicit execution.
[Incentives](../incentives/README.md) owns gauge staking and emissions.

## Amounts and scope

The private writer profile covers checked MUSD, mUSDC, and mUSDT generations in
existing initialized pools. With an explicit native-client assertion it also covers
the [bounded BTC and MEZO pool keys](REFERENCE.md#native-btc-and-mezo-pools).
Other pools may be readable without being writable. Payable native-value funding,
fee-on-transfer/rebasing assets and new-pool creation remain outside this profile.

Each approval needs its own transaction. Depending on the operation, the
contract can enforce token minimums and deadlines. The writer checks minimum
LP output and fee-claim minimums before submission. After confirmation, compare
the actual wallet transfers with the amounts the user expected. Track principal,
manager accounting, fees and native gas separately. See [execution details](REFERENCE.md) before preparing an operation.

The package is private workspace source and requires qualified protocol review before
release. Local-fork examples retain their documented funding/gas fixtures and
verification limits. [Pool knowledge](../../../knowledge/protocols/pools/README.md)
owns the models and source evidence.

The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/pools check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
