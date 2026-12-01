# USDC Lending Vault review gaps

Two kinds of evidence remain missing. There is no published mapping from an
audit to the deployed contract generation, and the reviewed history does not
cover broader use of the wrapper or gauge. Before releasing a public reader
or writer, the implementation, simulation and security work also needs its
own review.

## Resolved on 2026-08-24

The review reconstructed all three allocator changes and the empty sentinel
event history through the recorded block. Reads at that block identified the
current and retired candidates. For a representative deposit and withdrawal,
the review matched allocation and deallocation to decoded calls, receipts,
token transfers, adapter events and state before and after the transactions.
Those observations do not extend the wrapper or gauge history.

## Accepted on 2026-08-25

Qualified review accepted the adapter and wrapper as contract registry
identities. It also verified VaultV2 and VaultGauge in their roles at runtime.
For those two roles, the explorer lacked the creation input needed to establish
full contract provenance. The [candidate table](candidates.md) shows the
different dispositions. Protocol support remains proposed and operation
support remains none.
