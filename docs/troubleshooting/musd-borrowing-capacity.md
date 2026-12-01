# MUSD borrowing-capacity diagnosis

A user adds BTC collateral, their collateral ratio improves, and their request
to borrow more MUSD still fails. Check the position's stored borrowing
capacity as well as its collateral ratio. A top-up or a price increase can
improve health while leaving that stored limit in place.

Follow the [borrowing-capacity case](../../knowledge/troubleshooting/generated/reference.md#musd-borrowing-capacity-snapshot)
to compare stored capacity, entire debt, collateral, price and system mode at
one block. It explains how to check the reason for the failed request. Use the
[borrowing reference](../reference/musd-borrowing.md) for the operations and
formulas that determine the limit.

For structured retrieval, use `troubleshooting:issue-musd-borrowing-capacity-snapshot`
in the [troubleshooting module](../../knowledge/troubleshooting/index.json).
