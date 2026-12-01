# MUSD redemptions

`@mezo-dev-kit/musd-redemptions` discovers bounded redemption queues, prepares hints, verifies simulated outputs, and executes and reconciles classic MUSD redemptions.

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup).
Contributors can use the [workspace setup guide](../../../docs/guides/SDK_DEVELOPMENT.md).
Start with the [bounded reader and quote](REFERENCE.md#read-state-and-request-a-quote), using
Core's transport without a signer or trace provider. The
[redemption walkthrough](../../../examples/redeem-musd/README.md) adds exact-output simulation and execution.

## Prepare a redemption

The reader composes [Borrowing](../musd-borrowing/README.md) for position and
oracle checks. Quotes distinguish requested, helper-truncated, and attempted
MUSD; bounded queue discovery does not guarantee a fill.

The writer requires an explicit `RedemptionOutputSimulator`. The supplied
trace adapter needs a compatible `debug_traceCall` node with Geth `callTracer`
and logs. An empty successful call is insufficient. See the [API reference](REFERENCE.md)
for trace requirements, iteration limits, and output verification.

Applications supply RPC policy, consent, an explicit signer, gas policy, and
durable submission storage. MUSD is burned under protocol permission, so this
workflow needs no token approval.

## Output bounds and scope

The writer checks the minimum you want to receive before signing and again in
the final simulation. The contract has no minimum-received argument, so the
amount can still change before inclusion. After confirmation, show the actual
amounts and check `boundsSatisfied`. If the user received less than requested,
report that outcome. Resubmitting would start another redemption.

This private mainnet workspace package remains proposed for protocol support and
requires qualified review before release. Local-fork verification uses a
labelled native-oracle fixture and local funding; it does not qualify Mezo's
native engine. The [redemption model](../../../knowledge/protocols/musd/redemptions/README.md)
explains protocol semantics and evidence.

The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/musd-redemptions check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
