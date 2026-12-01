# Read consistent state and observe submissions

## Compare two MUSD balances

If a transfer lands between two balance reads, comparing the latest value for
each account can give a misleading result. [readMusdBalances](read-balances.ts)
reads both accounts at the same block. Pass a [read connection](../setup.ts)
and the two account addresses. Keep the returned block number and hash with
the balances so you can say when the comparison was true. If either read
fails, the recipe throws. Displaying zero would make a failed read look like
an empty account.

## Find out what happened to a transaction

If an app closes after sending a transaction, reopen the saved submission
record and pass it to [observeSubmission](observe-submission.ts) with the
connection and confirmation policy. The recipe validates the record and
looks for the original transaction without requesting another signature.
Save the updated `observation.record` so the next check can detect whether a
previously observed block has left the chain.

If the result is missing or uncertain, [follow the recovery steps](../SETUP.md#compose-actions-and-recover)
before considering another submission. Once confirmed, use the protocol's
writer to verify what the transaction did, such as how many tokens a swap
delivered. The [Core reference](../../packages/core/REFERENCE.md) describes
the possible submission states and the inputs needed to observe them.
