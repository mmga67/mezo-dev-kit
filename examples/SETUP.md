# Connect an application to a recipe

To read two MUSD balances, your app needs a Mezo network and an RPC provider.
To open a borrowing position, it also needs the user's wallet, a way to ask for
consent and somewhere to save the transaction. The helpers in [setup.ts](setup.ts)
bundle these inputs for the cookbook. When using an SDK factory directly, you
can pass the individual inputs it asks for.

## Read without a wallet

The app chooses the network and supplies `readRequest`. Each time the recipe
needs chain data, it calls `readRequest({ method, params })`. Return the
`result` field from the provider's JSON-RPC response.

For example, from the cookbook directory you can pass the connection straight
to the balance recipe:

```ts
import { createReadConnection } from "./setup.ts";
import { readMusdBalances } from "./core/read-balances.ts";
import type { RpcRequest } from "@mezo-dev-kit/core";

async function compareBalances(readRequest: RpcRequest, first: string, second: string) {
  const connection = createReadConnection({ networkId: "mezo-mainnet", readRequest });
  return readMusdBalances(connection, first, second);
}
```

If you're adapting a Node HTTP client, the [HTTP example](runtime/rpc-request.ts)
shows how to validate the response, limit its size, allow only reads and cancel
a request. Configure URLs, timeouts and retries in your app. Keep private
provider credentials on the server.

Creating the connection makes no requests. To check that the endpoint serves
the selected chain, follow the [network example](chains/select-network.ts).
The [balance recipe](core/read-balances.ts) uses the connection's network,
registry and transport to read both accounts at one block. It returns the block
number and hash with the balances. If either read fails, show the error so the
user can distinguish a failed lookup from an empty account.

## Add writes deliberately

Pass the same read inputs to `createConnection` and supply four more values.

| Input           | What your app supplies                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `account`       | The address selected in the connected wallet. Validate addresses taken from user input.                     |
| `walletRequest` | The connected wallet's request function, bound to that wallet so it can ask the user to sign.               |
| `store`         | A shared, durable `SubmissionStore` that atomically reserves an operation and its transaction nonce.        |
| `review`        | A callback that shows the exact simulated transaction. Resolve its promise on acceptance, reject on cancel. |

Check that the wallet and read provider agree on the chain before prompting.
Send reads through the provider. For signing, forward `{ method, params }` to
the wallet with `wallet.request({ method, params: [...params] })`.

Choose storage that survives a restart. The [file store](runtime/submission-store.ts)
illustrates this in Node. A browser store must also coordinate tabs using the
same account, so two tabs cannot reserve the same nonce. Use
`createMemorySubmissionStore` in tests where losing the record is acceptable.

## Follow one transaction

Suppose a user wants to deposit BTC as collateral and borrow MUSD. Convert
both form amounts to integer base units using each asset's verified precision.
The [amount example](evm/amounts.ts) shows the conversion. The
[preview](borrow-musd/preview-position.ts) checks whether the user could open
the position under the conditions it reads.

When the user chooses to proceed, [openPosition](borrow-musd/open-position.ts)
checks current borrowing conditions again and simulates the call with the user's
amounts and limits. It asks for consent through `review`. If the user accepts,
Core reserves the operation and nonce before asking the wallet to send. After
confirmation the recipe checks the resulting position against the user's
borrowing limits before reporting success. For a transaction that needs a
separate token approval, follow the [swap walkthrough](README.md#follow-one-transaction).

## Compose actions and recover

If one user request takes several transactions, save an ID for that request
before starting. Pass it to [createWorkflowConnection](runtime/workflow-connection.ts)
along with your confirmation and polling settings. The helper uses that ID
and each step's name to identify the individual transactions. Keep the ID when
resuming. Create a fresh one when the user requests a new operation.

If the page reloads or polling times out, load the saved submission and pass it
to [observeSubmission](core/observe-submission.ts). This checks what happened
without sending again. Even a record with no transaction hash can represent a
send that reached the wallet. Inspect the wallet and the account nonce before
deciding whether to retry. Once confirmed, use the protocol's reader or writer
to check the result. A writer's saved preparation alone cannot recreate the
original writer instance's checks.

For a bridge transfer, save the source checkpoint so you can check delivery on
the destination chain. For a [two-swap trade](swap-tokens/mixed.ts), save how
much the first swap actually delivered. If the second swap may already have
been sent, check its record before treating those tokens as available.
