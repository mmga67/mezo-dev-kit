---
name: mdk-tokens-application
description: Use installed MDK token APIs for balances, allowances and explicit approval planning in an application.
---

# Token application

Read the application's AGENTS.md and existing integration first. Run
`pnpm exec mdk doctor` to check installed compatibility, then read
`pnpm exec mdk docs show api:tokens`. If uncached, use
`pnpm exec mdk docs fetch api:tokens --offline`. Search the
matching local corpus for only the knowledge needed by the task.

## Procedure

1. Identify the token, owner and protocol-selected spender before reading an allowance; token metadata alone cannot establish spender authority.
2. Use the SDK approval plan to distinguish sufficient allowance, reset and approval. Keep approval and the action consuming it separate; reread after a confirmed reset or approval.
3. Keep values in token base units. Verify approval post-state through the public API instead of treating a transaction hash as an allowance change.
4. Inspect the actual installed public exports and required application ports.
   Keep app transport, wallet, storage and policy explicit. Preserve the
   reference's implementation and release limitations.
5. For an authorized transaction workflow, follow the owning API's preparation,
   separate approvals, exact-call simulation and reconciliation. Installing this
   skill does not authorize a transaction or qualify a protocol for release.
6. For installed scoped NFT APIs, distinguish one token's approved address from
   a collection-wide operator boolean. Clearing one permission does not clear the
   other. Use only the reference's verified manager scope; select IDs/operators
   explicitly and verify an operator's protocol purpose before a positive grant.
   Current custody must match the account for token approval changes. An
   already-satisfied result has no transaction; recover uncertain submitted
   intents through Core instead of repeating preparation with a new ID.

## Verification and gaps

Run the application's relevant typecheck, tests and build. Test the integration
against the installed entrypoint, including unavailable inputs and partial
outcomes relevant to the change. Identify fixtures separately from live reads.
If an export, pinned reference or required live input is missing, report that
precise gap and continue independent supported work. Do not copy MDK repository
internals, protocol constants or maintenance commands into the application.
