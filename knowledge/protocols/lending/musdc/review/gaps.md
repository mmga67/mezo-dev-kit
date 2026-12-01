# mUSDC lending review gaps

The qualified review accepted the BTC/mUSDC market evidence within the scope
of the representative collateral and borrow trace. Two questions remain open.

- **Which deployment did the audit cover?** Before claiming audit coverage,
  match a published audit to the exact contract generation used by the market.
- **Does the observed behavior hold across more positions?** The representative
  trace covers the positions and blocks it records. A broader reader or
  operation needs position histories that cover its proposed scope.

A public reader or writer also needs a separate implementation and security
review. See the [lending package](../../../../../packages/protocols/musdc-lending/README.md)
for the private functionality available in this checkout.
