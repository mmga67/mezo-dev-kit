# Create a lock, vote and withdraw later

When someone locks BTC, they receive an NFT identifying the lock. Save that
token ID so the app can find the same lock when the user returns to vote or
withdraw. To create it, pass a [write connection](../SETUP.md), operation ID,
amount in token base units, duration in seconds and `LockBounds` to
[createBtcLock](create-lock.ts). The recipe handles the exact approval
separately, prepares again and simulates the lock. After user consent and
confirmation it verifies the token ID.

The [voting and withdrawal examples](workflow.ts) use the saved token ID at
different times in the lock's life:

1. When the user wants to vote, pass their targets, weights and `VotingBounds`
   to `voteWithLock`. It checks ownership, voting power, whether targets are
   active and whether the lock is eligible in the current voting period. A
   newly created lock may have to wait.
2. To clear a vote, call the same recipe with the `reset` action and an empty
   allocation list when the current period permits a reset.
3. After the lock actually expires and any required reset has completed, call
   `withdrawExpiredLock` with current `LockBounds`.

Each transaction asks for its own consent. Check the current state when the
user returns, and keep the block it describes with the result.

For [reward claims](claims.ts), distinguish voting rewards from veMEZO rebase
claims. Keep each reward token with its minimum amount and record which epochs
the claim covered. A single claim can stop before it reaches the end of the
user's history.

To check whether a MEZO splitter is ready to distribute, use the
[distribution reader](read-distribution.ts) without a wallet. Its result tells
you about readiness and pending minter epochs. A splitter balance alone
cannot tell you when it will receive more funds or what a user can claim.

See the [Incentives reference](../../packages/protocols/incentives/REFERENCE.md)
for units, eligibility and release limits.
