# Offline browser workbench

Switch from Alice’s account to Bob’s while a balance request is still in flight.
The workbench lets you release Alice’s response late and see which balance
stays on screen. You can also try exact amount entry and reload a simulated
transaction midway through confirmation. All accounts, amounts and transactions
are fixtures, so you can explore the behavior without a provider or wallet.

## Run it

From the MDK repository root with its pinned dependencies installed:

```sh
pnpm build
pnpm exec vite examples/browser-workbench
```

Open the local URL Vite prints. For a production build:

```sh
pnpm exec vite build examples/browser-workbench
pnpm exec vite preview examples/browser-workbench
```

The demo runs locally. After it opens, use the account controls to change the
order in which requests finish.

## Try the behavior

1. **Exact amounts:** convert the initial value above safe-number precision.
   Try `0.000001` with six decimals, zero, invalid input and German separators.
   Display truncation never changes the selectable exact decimal or base units.
2. **Account overview:** valuation initially fails independently of balance.
   Enable **Hold account reads**, refresh Alice, then switch to Bob. Release
   reads newest first: Alice's late result cannot overwrite Bob's balance.
   Changing the fixture chain also clears the old context. Disconnect clears data.
3. **Details:** open Balance details with the keyboard, use Tab/Shift+Tab and
   Escape, and check focus returns to the button. Resize to a narrow viewport;
   the table scrolls within its region and long exact values wrap in the dialog.
4. **Navigation:** use the URL views, Back/Forward and refresh. Opening the
   calculator makes no account calls. Same-context refresh keeps earlier data
   labeled with its timestamp; account changes clear it.
5. **Transaction progress:** select a scenario, start the simulation and advance
   each fixture. Start is disabled until **Reset demo**. Navigation and reload
   preserve the validated demo checkpoint when storage is available. Confirmation
   remains visible when the follow-up read fails; retry advances reconciliation.

Preferences and checkpoints disclose malformed/unsupported or unavailable storage.
Reset removes only the demo's logical checkpoint. This local-storage example is
not a Core `SubmissionStore`: it provides no cross-process intent/nonce reservation
and must not be used as production transaction recovery.

## Adapt a recipe

| If you want to…                                                                                  | Read                                 |
| ------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Display a shortened amount while preserving the exact value and handling both decimal separators | [presentation.ts](presentation.ts)   |
| Keep a late response for Alice from overwriting Bob's balance                                    | [accounts.ts](accounts.ts)           |
| Restore preferences or explain why browser storage failed                                        | [storage.ts](storage.ts)             |
| Resume the simulated transaction from its saved step                                             | [transaction.ts](transaction.ts)     |
| Handle repeated resume events and clean up wallet subscriptions                                  | [wallet-resume.ts](wallet-resume.ts) |
| Follow URL navigation, dialogs and fixture data into the UI                                      | [main.ts](main.ts)                   |

To use the resume helper, supply a function that reads your wallet connector's
current account and chain. Supply callbacks for when the page becomes visible
or the wallet changes, and decide how to display the new account or a failed
read. The helper's tests use simulated events. Test the actual wallet handoff
on a mobile device with your connector. For real submissions and recovery, use the
[Core reference](../../packages/core/REFERENCE.md). For organizing these
features in your app, see [application organization](../../docs/guides/APPLICATION_ARCHITECTURE.md)
and [frontend patterns](../../docs/guides/FRONTEND_PATTERNS.md).

## Verification

`pnpm --filter @mezo-dev-kit/examples typecheck` checks client and model/test types.
`pnpm --filter @mezo-dev-kit/examples test` includes deterministic ordering, precision,
storage, progress and resume checks. `pnpm check` covers repository boundaries and
the ordinary build/test matrix.

After building, `pnpm test:browser` or `pnpm test:browser:container` opts into the
[browser qualification environment](../../docs/guides/BROWSER_APPLICATIONS.md#complete-browser-qualification).
The suite builds this page against packed public SDK exports and exercises its
navigation, account race, dialog, narrow layout and checkpoint reload in Chromium,
Firefox and WebKit. No browsers are needed for ordinary SDK/application use.
