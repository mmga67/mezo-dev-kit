# Borrow and repay MUSD

A user wants to deposit BTC as collateral and borrow a specific amount of
MUSD. Their borrowing position is called a _trove_. Before asking them to
connect a wallet, use [previewOpening](preview-position.ts) to check whether
that request qualifies. Pass a read connection, the account, the two amounts
and the fee and risk limits in `BorrowingBounds`. The preview uses the minimum
debt, price, fees and system mode at the block it reads. If the request falls
below the minimum, show the reason and let the user choose a different amount.

When the user is ready, pass a [write connection](../SETUP.md) and a saved
operation ID to [openPosition](open-position.ts). Convert collateral to native
BTC base units and requested debt and `maxFee` to MUSD base units. Opening
reads the current state again because conditions may have changed since the
preview. The recipe finds where the position belongs in the sorted list,
simulates the call and asks the user to review it before submission.

Some limits are checks your app makes. The contract does not enforce all of
them. After confirmation the recipe reads the outcome and checks
`boundsSatisfied`. If a settled position falls outside the user's limits,
inspect it before taking further action.

To follow a position over its lifetime, see [borrowMusd](workflow.ts). It
starts with an account that has no position, opens one, adds collateral,
repays and closes. Supply the amounts and limits for each step. Each
transaction requires its own consent. Fees and accrued interest can make the
closing payment larger than the MUSD the user originally received. The recipe
checks the account can fund that payment. BorrowerOperations burns the MUSD
on repayment and closure without a separate token approval.

If a later step fails, recover that submission using its saved record.
The [Borrowing reference](../../packages/protocols/musd-borrowing/REFERENCE.md)
covers eligibility, units, other actions and release limits.
