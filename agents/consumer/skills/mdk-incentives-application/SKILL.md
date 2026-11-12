---
name: mdk-incentives-application
description: Integrate installed MDK gauges, locks, voting and reward accounting in an application.
---

# Incentives application

Read the application's AGENTS.md and existing integration first. Run
`pnpm exec mdk doctor` to check installed compatibility, then read
`pnpm exec mdk docs show api:incentives`. If uncached, use
`pnpm exec mdk docs fetch api:incentives --offline`. Search the
matching local corpus for only the knowledge needed by the task.

## Procedure

1. Select the reader family and explicit role/domain before interpreting a lock
   or vote. The SDK voting domains are `pools`, `validator` and `boost`, with
   independent state. Third-party MEZO Gauge voting is a separate protocol domain
   outside these writers; a boost vote does not represent a third-party vote.
   Keep allocation voting separate from protocol parameter authority. For
   conflicting governance or rebase descriptions, read
   `guide:knowledge/protocols/incentives/review/source-conflicts.md` through
   `mdk docs show`, or `mdk docs fetch <id> --offline` if uncached.
2. Preserve epoch and block coordinates, reward-token identity, beneficiary and custody. Separate accrued estimates from settled claims and missing historical inputs.
   For permissionless emissions upkeep, select one `chain` or `ecosystem`
   splitter explicitly. A current balance is not a payout forecast: the call
   first updates upstream funding. Respect `already-current` preparation and
   reconcile a competing caller's no-op separately from actual distribution.
   Funding a voter does not establish gauge delivery or a payment to the caller.
3. Use the installed API for the supported lock/gauge workflow. Recheck ownership, approval, epoch windows and current mappings before preparing a mutation; reference coverage alone does not establish a writer.
   For CL gauges, bind the public Pools reader to one key and inject its verified
   position port. Preserve beneficiary evidence and the distinction between stored
   rewards, new accrual and actual payment; structural field compatibility alone
   does not prove a verified position.
   For BTC positions require the documented prepaid gas reserve. When MEZO is
   also a pool asset, retain separate fee and reward outcomes while reconciling
   their combined wallet balance. BTC fees and execution gas likewise stay distinct.
4. Inspect the actual installed public exports and required application ports.
   Keep app transport, wallet, storage and policy explicit. Preserve the
   reference's implementation and release limitations.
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
