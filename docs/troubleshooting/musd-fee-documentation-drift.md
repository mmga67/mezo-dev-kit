# MUSD fee documentation drift

If the fee your app displays differs from the simulated transaction, start
with the operation the user requested.

- **Refinancing a position.** In the [refinance fee case](../../knowledge/troubleshooting/generated/reference.md#musd-refinance-fee-doc-drift),
  the description in a guide gave a different result from the deployed
  calculation. Use the borrowing formula for that contract version, including
  its rounding steps, and read the governed inputs at the block under review.
- **Redeeming MUSD.** In the [redemption fee case](../../knowledge/troubleshooting/generated/reference.md#musd-redemption-fee-doc-drift),
  documentation described a borrower-status waiver that the recorded contract
  did not apply. Check the fee on the actual fill and reconcile it with the
  amount received.

Each case identifies the deployments and dates it covers. For current
calculations, follow the [borrowing](../reference/musd-borrowing.md) or
[redemption](../reference/musd-redemptions.md) rules for the active deployment.
The structured issue IDs are `troubleshooting:issue-musd-refinance-fee-doc-drift`
and `troubleshooting:issue-musd-redemption-fee-doc-drift`.
