# Supply or borrow mUSDC

The BTC/mUSDC market uses BTC as collateral and mUSDC as the loan asset.
If you're looking for the MUSD stablecoin instead, see the [MUSD borrowing
example](../borrow-musd/README.md).

To display an account, give [readLending](read.ts) the [read transport](../SETUP.md),
account and maximum price age in seconds. Supply a block number for a historical
view or omit it to read the head. No wallet is needed. Check `supplyAssets`,
`debt` and `health` individually and keep their units. An account with verified
zero debt can be healthy even without a price. If the debt read is unavailable,
the app cannot make that determination.

For either [a supply](supply.ts) or [a loan](borrow.ts), supply a write
connection, saved operation ID, amount in mUSDC base units and `LendingBounds`.
A borrower must already have enough collateral in the market. Each recipe
handles required token approvals separately and checks fresh state before
simulating the action and asking for consent. After confirmation, check the
resulting position and its health before continuing.

The [full example](workflow.ts) starts from an empty position and shows two
ways a user can leave the market:

- A supplier deposits mUSDC and receives supply shares. To exit, the recipe
  withdraws the shares actually received.
- A borrower deposits collateral, borrows mUSDC, repays all borrow shares and
  then withdraws the collateral. Interest and upward rounding can raise the
  repayment above the original loan. The wallet must have enough mUSDC to cover it.

Pass `loanAmount` in mUSDC base units and `collateralAmount` in the collateral
token's base units. The reader verifies both asset identities. Supply shares,
borrow shares and collateral measure different things. Choose the price age,
asset and share limits, and borrowing headroom for your app. If a submission
is uncertain, [inspect it before resuming](../SETUP.md#compose-actions-and-recover).
The [Lending reference](../../packages/protocols/musdc-lending/REFERENCE.md)
explains rounding, health and release limits.
