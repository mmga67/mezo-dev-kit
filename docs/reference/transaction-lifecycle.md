# Transaction lifecycle

When a wallet returns a transaction hash for a swap, save it with the
submission record so the app can look up that swap again. A receipt shows
which block included the transaction and whether it succeeded. Wait for the
confirmations your application requires, then check what the user received.
For a swap, that means verifying the tokens delivered to the wallet and
comparing the amount with the user's minimum. MDK calls this last step
*reconciliation*.

- Follow the [cookbook swap](../../examples/README.md#follow-one-transaction)
  to see where the user reviews the call and how the app checks the outcome.
- Use the [detailed lifecycle model](../../knowledge/workflows/transactions/generated/reference.md)
  to interpret a state, transition or error. Its [machine-readable index](../../knowledge/workflows/transactions/index.json)
  identifies the underlying records.
- Read the [execution baseline](../manifest#shared-client-and-transaction-lifecycle)
  for shared responsibilities. Check the [SDK reference](sdk.md) for what each
  package implements and the release limits that apply to its writers.
