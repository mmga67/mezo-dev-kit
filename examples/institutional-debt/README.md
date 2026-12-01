# Inspect an institutional MUSD position

If you have the ID of an institutional borrowing position, use
[inspectInstitutionalPosition](inspect-position.ts) to look it up on Mezo
mainnet. Supply the registry, read transport and position ID. The result
describes the requested position at one block. Keep the block details and
custody information with the amounts. Health can be unavailable even when
the reader can verify collateral and debt. This lookup needs no wallet.

To see how a payment would change the debt, pass principal, total fees and
the proposed payment to `allocateRepayment`, all in MUSD base units. Fees
come first, so only the remainder can reduce principal. Check the returned
allocation for a rejection such as a payment below the fees. The calculation
runs locally and leaves the position and its custody untouched.

Use the [Institutional Debt reference](../../packages/protocols/musd-institutional-debt/REFERENCE.md)
for position fields, fee calculations and the scope of the reader. Ordinary
MUSD borrowing positions have separate [borrowing recipes](../borrow-musd/README.md).
