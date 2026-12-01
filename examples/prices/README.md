# Interpret a price and its freshness

A price can have the right units and still be too old for your app. If you
already have a source observation, [evaluatePrice](normalize.ts) checks both.
Supply the reported amount and scale, the publication time, the time you're
evaluating it and the maximum age your app accepts. You can repeat the check
offline because the function uses the time you pass in.

Inspect the returned amount, freshness and confidence separately.
`validAmountAndTime` covers the first two. If the source supplied no
confidence value, its uncertainty is unknown. Show an unavailable price as
unavailable so it cannot be mistaken for a price of zero.

To fetch an observation from the Skip feed on Mezo mainnet, use
[readSkipPrice](read-skip.ts). Pass the registry and read transport. Set the
observation and evaluation times, maximum age, target decimals, rounding rule
and whether to allow precision loss. Supply a block number to pin the read. Keep the source, units, status and limitations
with the result. If your question concerns a borrowing or lending position,
first identify which oracle that protocol uses. A direct Skip observation
alone cannot tell you the price used for that position.

See the [price selection guide](../../docs/guides/price-selection-and-dex-quotes.md)
to choose a source and the [Prices reference](../../packages/prices/REFERENCE.md)
for inputs and return types.
