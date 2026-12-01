# Validate an amount in a browser form

After building the SDK, run `pnpm exec vite examples/browser` from the repository
root and open the local address Vite prints. Enter `1.25`, choose six decimal
places and select **Convert amount**. The form displays `1250000` base
units and a SHA-256 hash of the formatted amount text. Now enter `1.2345678`.
The form shows a validation error because the extra digit cannot be represented
at that precision. Both results are calculated in the browser without an RPC
provider or wallet.

The [form markup](index.html) supplies the fields and output element.
The [submit handler](main.ts) reads the amount as text, calls `parseUnitsExact`
and formats the result for display. In an application, get the precision from
the selected token's verified metadata. The editable precision field lets you
experiment with the same amount at different scales.

If you reuse the handler, attach it after your form elements exist. The SDK
conversion functions can also run outside the DOM. For wallet connections,
server rendering and the compatibility checks on packed packages and production
bundles, see the [browser integration guide](../../docs/guides/BROWSER_APPLICATIONS.md).
