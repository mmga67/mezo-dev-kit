---
name: mdk-musd-redemptions-application
description: Integrate installed MDK bounded redemption planning, simulation and settlement reconciliation in an application.
---

# MUSD redemption application

Read the application's AGENTS.md and existing integration first. Run
`pnpm exec mdk doctor` to check installed compatibility, then read
`pnpm exec mdk docs show api:musd-redemptions`. If uncached, use
`pnpm exec mdk docs fetch api:musd-redemptions --offline`. Search the
matching local corpus for only the knowledge needed by the task.

## Procedure

1. Keep queue ordering, eligibility filtering, iteration budgets and partial redemption outcomes distinct. Use the SDK hint and quote results at their recorded state coordinate.
2. Carry requested, helper-truncated, attempted and actual amounts separately.
   Execution requires `RedemptionOutputSimulator`; the supplied trace adapter
   needs `debug_traceCall` with callTracer/log support. Output minimums and the
   maximum redemption rate are client policy, not contract arguments.
3. Reconcile attempted versus actual settlement, fees and recipient post-state through the owning API. Reprepare after state changes; never reuse stale hints merely because a prior quote succeeded.
4. Inspect the actual installed public exports and required application ports.
   Keep app transport, wallet, storage and policy explicit. Preserve the
   reference's implementation and release limitations.
5. For an authorized workflow, follow preparation, exact-call output simulation
   and reconciliation. TroveManager burns MUSD under protocol permission; there
   is no separate token approval. Preserve a settled outcome that misses bounds
   rather than retrying automatically. Installing this skill does not authorize
   a transaction or qualify a protocol for release.

## Verification and gaps

Run the application's relevant typecheck, tests and build. Test the integration
against the installed entrypoint, including unavailable inputs and partial
outcomes relevant to the change. Identify fixtures separately from live reads.
If an export, pinned reference or required live input is missing, report that
precise gap and continue independent supported work. Do not copy MDK repository
internals, protocol constants or maintenance commands into the application.
