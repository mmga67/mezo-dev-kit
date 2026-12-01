# Institutional MUSD debt gaps

Qualified review accepted the institutional debt model and the identities and
ABIs of its three contracts. Protocol support remains proposed. Use the
[review disposition](candidates.md) for what was accepted and the following
limits when deciding what the evidence can establish.

**For a position today**, read roles, allowlists, UTXOs, positions, prices,
rates, caps and totals at a fresh, specified block. A liquidation status in
an enum does not establish an operation that can liquidate the position.
The reviewed deployment yielded no such operation.

**For an application**, the [private SDK](../../../../../packages/protocols/musd-institutional-debt/README.md)
can read selected positions and perform calculations. Qualified implementation
review and release are outstanding. It provides no partner transaction
writer, event indexer or monitoring service.

**For a claim about a product's backing**, the review established no
cross-system definition of backing, collateralization, solvency or exposure.
Bridge observations also have their own freshness requirements. Rechecking
one does not change the institutional debt review or its support status.
