# Institutional MUSD debt

`@mezo-dev-kit/musd-institutional-debt` reads institutional MUSD positions and Enclave roles and calculates fees, repayment, and health. Use it to inspect this debt model separately from classic MUSD borrower positions.

## Start here

For a separate application, use [MDK application setup](../../../docs/guides/MDK_CLI.md#guided-setup).
Contributors can use the [workspace setup guide](../../../docs/guides/SDK_DEVELOPMENT.md).
Then follow [the institutional debt walkthrough](../../../examples/institutional-debt/README.md).
The [API reference](REFERENCE.md) covers exact methods, inputs, results, and errors.

## Read a bounded snapshot

Create the reader with `createInstitutionalReader`, a mainnet network ID, the
registry and your RPC transport. If you have a position ID, call `reader.read`
with that ID in `positionIds`. To check an Enclave permission, call
`reader.readEnclave` with the generation, account and specific target address
and function selector. Both methods check contract identity and read at one
block. The [API reference](REFERENCE.md) gives selection limits and shows how
to opt into recorded Bitcoin output data.

If the price is unavailable, you can still display the verified debt and
collateral. Show health as unavailable in that case. A failure to verify
required state, identity or accounting rejects the snapshot. Report the
positions you requested as a selection rather than a count of all positions.

## Scope

This private workspace package provides reads and pure calculations; it implements
no partner writer or liquidation operation. Qualified review and release remain
outstanding. Enclave role membership does not authorize execution, and recorded
UTXOs do not prove Bitcoin custody, unspent state, or a backing ratio.

See [institutional debt knowledge](../../../knowledge/protocols/musd/institutional-debt/README.md)
for the separate position, fee, and custody evidence boundaries.

The [runtime and browser contract](../../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/musd-institutional-debt check
```

See the [contributor guide](../../../CONTRIBUTING.md) for workspace setup and review.
