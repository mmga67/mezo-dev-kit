# Send a bridge transfer and observe delivery

Suppose a user sends MUSD from Mezo to Ethereum. Your app needs to answer two
questions separately. Did Mezo accept the transfer, and did the recipient get
the tokens on Ethereum? [sendMusd](send.ts) handles the source transaction.
[observeDelivery](observe-delivery.ts) checks delivery for that same route.

For the send, supply a [write connection](../SETUP.md) on Mezo, a read
transport on Ethereum, a saved operation ID, quote inputs and a function that
saves the result. Express the token amount in source-token base units and
the fee cap in source-native units. The transfer amount must fit the
precision supported by Native Token Transfers (NTT). If converting it would
discard a remainder, the recipe can reject the request.

The recipe verifies both endpoints. After any separate token approval, it
prepares the transfer again, simulates it and asks for consent. Once confirmed,
it checks whether the source sent or queued the transfer. Save the checkpoint,
including the source transaction hash, even if delivery is pending. If saving
fails, recover the original submission before doing anything with the funds.

For other NTT sends, [sendNtt](send.ts) accepts an explicit `routeId`. The
private MEZO routes run in both directions between Mezo and Ethereum. Both
representations use 18 decimals. Set `expectedSourceDecimals: 18`, check for
trimming and use the approval target from that route. These routes also need
their own destination observation or recovery after source confirmation.

## Observe without a wallet

For the MUSD route, pass both read transports, candidate transaction hashes,
the required confirmations on each chain and any previous block anchors to
the observer. Use [parseObservationInput](evidence-input.ts) to validate saved
JSON. The observer checks that the receipts are still on-chain, that they
identify the same message and that the destination actually delivered it.

The observer can only check the candidates you supply. If the destination
hash is missing or ambiguous, add relevant candidates and observe again.
A queued transfer or a reverted transaction needs a different response from
a completed delivery. An endpoint without historical state may be unable to
verify delivery even if it returns a receipt. The [workflow](workflow.ts)
shows how to repeat this read independently of sending.

## Recover deliberately

Choose a [recovery action](recovery.ts) based on where the transfer stopped.
To cancel or complete a queued source transfer, use the saved queue intent.
To receive, complete or execute on the destination, supply the matching
source message and check current destination state. Receiving an attestation
also requires a valid signed VAA. Matching the message body alone cannot
verify the guardian signatures.

Use a write connection on the chain where recovery will run. Set fee and age
limits, ask the user to review that specific action, and check its outcome.
Then observe destination delivery again. The app supplies any attestation and
chooses whether recovery is appropriate.

## Native Bridge

The [Native Bridge example](native.ts) prepares source transfers and observes
delivery for its supported routes. Supply both transports, the same Mezo
provider's client-version reader, amount and fee limits, a gas reserve and
checkpoint storage. For the Ethereum successor deployment, check the
[current mapping, token, balance and allowance requirements](../../packages/bridges/REFERENCE.md#private-native-source-preparation).
A historical transfer tells you which deployment worked then.

Native BTC bank authorization requires actual Mezo native execution.
Withdrawal fees can change before payout. If the observer reports
`governance-recovery-required`, hand the transfer over for review.

For `mezo-native-usdt-ethereum-to-mezo`, use six-decimal USDT amounts and
the current observer. Confirm any allowance reset and exact approval
separately, then prepare again. The quote checks token pause and deprecation,
transfer fees, sender and bridge blacklist status, and the mUSDT mapping and
minter. See the [Bridges reference](../../packages/bridges/REFERENCE.md) for
route, provider and release limits.
