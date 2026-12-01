# MDK cookbook

The cookbook shows how to use MDK from a TypeScript application. Each recipe
is a function you can read and adapt to your own project.

## Start here

1. Start with a form value. The [amount recipe](evm/README.md) shows how to
   turn text such as `"1.25"` into the exact integer a token contract expects.
2. Connect your app to a provider and [compare two MUSD balances](SETUP.md#read-without-a-wallet).
   Both balances come from the same block. You can try this read without a wallet.
3. When you need to send a transaction, follow the swap below. For another
   operation, such as [previewing a borrowing position](borrow-musd/preview-position.ts),
   use the [recipe index](PACKAGES.md). Each folder explains what to supply
   and what you get back. Where several actions go together, `workflow.ts`
   shows how to connect them.

For browser apps, the [amount form](browser/README.md) shows how to validate
and display an entry. The [browser integration guide](../docs/guides/BROWSER_APPLICATIONS.md)
covers wallets, RPC and server rendering. Use the [offline workbench](browser-workbench/README.md)
to see what happens if a user switches accounts or reloads during a simulated transaction.

## Follow one transaction

In the [token swap recipe](swap-tokens/swap.ts), the user wants to spend a fixed
amount of one token and receive at least a chosen amount of another.

1. **Check the quote and spending permission.** The recipe gets a quote for the
   selected route and checks how much of the input token the swap contract can
   spend. If that allowance is too low, the user reviews a separate
   [token approval](tokens/approve.ts) showing the spender and amount. Prices
   can change while approval is pending. After it confirms, the recipe reads
   the allowance again and checks a fresh quote against the original minimum
   and deadline.
2. **Review and send the swap.** The recipe simulates the exact swap and calls
   `await review(simulated)`, just as it does for each approval. Your app
   supplies this callback. Show how much the user will spend, the least they
   will accept in return and when the swap expires. Include the network,
   sending account, contract address, transaction value and calldata for the
   simulated call. If the user cancels, reject the promise to stop there. If
   they accept, resolve it so the recipe can ask the wallet to sign and send.
   The wallet chooses the fee.
3. **Check what arrived.** Once the swap confirms, `writer.reconcile` checks
   the swap events and how many tokens reached the user's wallet. The recipe
   returns the result only after checking that amount against the user's minimum.

Keep each transaction's operation ID and submission record. If confirmation
times out, [check the saved submission](SETUP.md#compose-actions-and-recover)
before trying again. The [two-swap example](swap-tokens/mixed.ts) saves the
amount received from the first trade so you can resume at the second. For a
bridge transfer, [check delivery on the destination chain](bridge-musd/observe-delivery.ts)
after the source transaction confirms.

## Scope and verification

These recipes use private workspace packages. Before adopting one, check the
[SDK reference](../docs/reference/sdk.md) for supported methods and release
limits. The recipes are typechecked. To send a transaction, your app still
needs to check current balances, protocol limits and what its provider can do.

To collect evidence from a frontend, follow the [read-only walkthrough](../docs/guides/EVIDENCE_REFRESH.md)
alongside its [TypeScript recipe](evidence/refresh.ts). If you are changing a
recipe, see [contributor verification](../CONTRIBUTING.md#verification) for the
build, import and test checks.
