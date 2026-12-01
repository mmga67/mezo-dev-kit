# Convert form values without rounding money

Suppose someone enters `"1.25"` for a token with six decimal places. The app
needs the integer `1250000n` to prepare a transaction, and the user still
needs to see a decimal amount. Once you've verified the token's precision,
call `prepareAmount(addressText, "1.25", 6)`. The [amount helper](amounts.ts)
validates the address and returns both the integer and the formatted text.
You can try the conversion without a wallet or network connection.

Keep the amount as a string until conversion. Parsing it as a JavaScript
`number` first can lose precision. If the user enters more fractional digits
than the token supports, the function throws so the form can ask for a
correction before any money is rounded.

If an RPC method expects a hexadecimal quantity, use the returned
`rpcQuantity`. Calldata and hashes have their own validation rules. See the
[EVM reference](../../packages/evm/REFERENCE.md) for those formats, or
[connect your app](../SETUP.md) to use the amount in a recipe.
