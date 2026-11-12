---
name: mdk-pools-application
description: Integrate installed MDK basic or concentrated-liquidity pool discovery, positions and liquidity workflows in an application.
---

# Pool liquidity application

Read the application's AGENTS.md and existing integration first. Run
`pnpm exec mdk doctor` to check installed compatibility, then read
`pnpm exec mdk docs show api:pools`. If uncached, use
`pnpm exec mdk docs fetch api:pools --offline`. Search the
matching local corpus for only the knowledge needed by the task.

## Procedure

1. Select basic or CL pools before interpreting identity, reserves, liquidity or
   positions. Use the corresponding key helper and reader with Core's transport;
   keep paired amounts in sorted token order. Resolve dynamic instances through
   that public path and preserve its coordinate and bounded selection.
2. Keep basic LP balances, concentrated-liquidity positions and gauge custody distinct. Verify the current owner or beneficiary required by the selected operation.
3. Use SDK integer math and previews for amount, tick, price and liquidity conversions.
   `writeCompatible` covers asset eligibility, not every action precondition.
   Preserve partial discovery and null gauge/depositor/reward results; never treat
   an analytics row as verified pool identity. Use Swaps for complete route quotes;
   one CL swap step or bitmap result is only a calculation component.
4. Inspect the actual installed public exports and required application ports.
   Keep app transport, wallet, storage and policy explicit. Preserve the
   reference's implementation and release limitations.
   For bounded BTC/MEZO keys, configure the documented client-version callback.
   Keep zero value and separate token authorization; BTC actions require a positive
   source gas reserve, and basic writers need receipt transport. Wallet BTC deltas
   include gas while pool principal and fees do not. Unlisted keys stay read-only.
5. For an authorized transaction workflow, follow the owning API's preparation,
   separate approvals, exact-call simulation and reconciliation. Installing this
   skill does not authorize a transaction or qualify a protocol for release.

## Verification and gaps

Run the application's relevant typecheck, tests and build. Test the integration
against the installed entrypoint, including unavailable inputs and partial
outcomes relevant to the change. Identify fixtures separately from live reads.
If an export, pinned reference or required live input is missing, report that
precise gap and continue independent supported work. Do not copy MDK repository
internals, protocol constants or maintenance commands into the application.
