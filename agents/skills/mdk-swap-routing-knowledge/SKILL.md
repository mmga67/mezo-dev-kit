---
name: mdk-swap-routing-knowledge
description: Verify Mezo swap discovery, quotes, route encoding, approvals and simulation requirements. Private basic quotes/writes; inspect current package support.
---

# Mezo swap and routing knowledge

## Use when

Use this skill for current Mezo basic/CL router identity, route encoding,
bounded route candidates, quote context, provider capability, spender/payer/
recipient semantics, minimum output/deadline rules, exact-call simulation, and
swap reconciliation, or when maintaining `knowledge/workflows/swaps`.

Do not use it to infer a Quoter or Universal Router, copy upstream command
bytes, provide trading recommendations, perform unbounded route search, treat
quotes as guarantees, combine separate routers into an unevidenced atomic
route, or infer transaction authorization.

## Required context

1. Read the active task and applicable `AGENTS.md` files.
2. For maintenance, read
   `agents/skills/mdk-knowledge-maintenance/SKILL.md` and
   `docs/standards/knowledge-management.md`.
3. Resolve module `workflows/swaps` with `pnpm context`.
4. Load only the provider, route, execution, fixture, source, evidence, or
   review resources needed.
5. Load `mdk-pool-liquidity-knowledge` for pool identity/discovery/math,
   `mdk-contract-knowledge` for router deployments/ABIs, and
   `mdk-transaction-execution` for generic lifecycle rules when those
   boundaries are in scope.
6. For authored scripts or product code, also load
   `agents/skills/mdk-typescript-development/SKILL.md`; load
   `agents/skills/mdk-testing/SKILL.md` when tests or fixtures change.

## Procedure

1. Resolve Mezo Mainnet, an eligible RPC provider, accepted router/factory
   Contract generations, and a single block coordinate.
2. Select `basic` or `concentrated-liquidity` before discovering pools,
   interpreting a quote, or encoding a route. Never normalize their pool keys,
   hop encodings, payer/custody, or recipient semantics.
3. Rediscover every hop through the accepted factory and pool module. Require
   current mapping, recognition, bytecode, token order, and stable flag or tick
   spacing at the same block.
4. Bound routes to the reviewed maximum and explicit intermediate assets.
   Reject missing, zero-liquidity, stale, partial, noncontiguous, unsupported,
   or unverified mixed atomic candidates.
5. Return a quote as an estimate with provider, network/deployment, block,
   assumptions, freshness, units, route, and caller slippage policy. Never
   label `getAmountsOut` or CL pool math as exact-call simulation or guaranteed
   output.
6. Compile only allowlisted entrypoints: basic
   `swapExactTokensForTokens`, CL `exactInputSingle`, or CL `exactInput`.
   The separate private atomic writer permits only the indexed mUSDC → MUSD →
   mUSDT recipe and exact deadline overload. Inspect its generated recipe and
   Contracts profile; never expose arbitrary command bytes.
   Require a nonzero caller-authorized minimum, bounded deadline, explicit
   sender/recipient, destination, value, and exact architecture encoding.
7. Resolve the selected router as spender. Prefer exact-operation allowance;
   unlimited approval requires explicit opt-in and separate review.
8. Simulate the exact destination/calldata/value/sender at the intended chain
   and state through an endpoint whose `eth_call` behavior is explicitly
   evidenced. Preserve revert data; any call mutation invalidates simulation.
9. Follow transaction tracking and reconcile actual recipient token deltas and
   architecture-specific events/state. Receipt success alone is insufficient.
10. Inspect `packages/swaps/README.md` and `REFERENCE.md` for current private APIs. Retrieve the hop budget and eligible writer assets from the selected API. Use explicit approvals, final simulation output verification, and event/balance reconciliation. Resolve support and qualified-review status from the selected owners.
11. On maintenance, update evidence digest, source catalog, canonical records,
    fixtures, generated reference, candidate/gap disposition, validator, and
    qualified-review packet together.

The current private CL reader calculates exact-input estimates through bounded
bitmap/tick traversal and Pools step/fee math, without an assumed Quoter. Inspect
the current Swaps reference for step/word/crossing budgets, source overflow and
rounding, empty-range versus partial-fill behavior, router native refund custody,
and exact simulation/state reconciliation. Retrieve the writer asset profile from the current package reference; wider
quotable paths do not establish writer compatibility.
For separate basic/CL operations, inspect the maintained Swaps mixed-recovery
example. Reconcile and persist realized first-leg custody before fresh second-leg
preparation. Keep stable IDs and uncertain Core reservations; never repeat the
first transaction or imply atomicity across router families.

For a bounded read-only candidate set, use `@mezo-dev-kit/swaps/quotes` and
`createSwapQuoteReader` with the existing source-verified readers. Require explicit
eligibility and required/optional candidates; preserve failure coverage and null
best selection when required results are missing. Display estimates may include
quote-only assets under the explicit all-quotes policy; execution ranking retains
its separate compatibility/simulation requirements. Fees keep each hop's input
asset units. Numeric marginal impact, gas and currency conversion are explicitly
unavailable. The subpath has no writers; the package root still exports them.

## Verification

For native routes, follow the current Swaps reference and the native pool profile
owned by `protocols/pools:pools-native-asset-workflows`. Reuse the native-aware
Pools reader instead of widening asset eligibility locally. Keep zero call value,
explicit grants and prepaid BTC gas reserve, including intermediate BTC. Verify
each token payment and separate principal from receipt gas; CL router native
custody must be empty before and after. Native client assertions are not engine
proof, and the private workflow still needs qualified release review.

Run every check declared by `knowledge/workflows/swaps/index.json`, then the
pool, Contracts, Networks, transaction, troubleshooting, root-structure,
catalog, skill-catalog, JSON, Markdown-link, and whitespace checks appropriate
to the change. Exercise direct, multi-hop, mixed, unsupported-family,
zero-liquidity, stale, slippage, approval, partial-provider, revert, and
reconciliation fixtures.

## Invariants and common failure modes

- The current official surface has separate basic and CL routers. The retained
  legacy router candidate has its own source/runtime proof; this does not imply
  current official endorsement or generic command support.
- No current official Quoter identity is known.
- Basic route tuples and CL packed paths are not interchangeable.
- Generic atomic mixed routing is unavailable. The private mUSDC → MUSD → mUSDT
  recipe has isolated fork success/rollback evidence; qualified release remains
  gated. Direct router allowance is a preflight policy because the deployed
  contract retains Permit2 fallback. Reject donated basic balances, preserve
  router stray custody and reconcile direct pool-to-pool intermediate transfers.
- Zero minimum outputs, implicit unlimited approvals, unknown commands,
  unsupported fee-on-transfer/balance-sweep variants, and partial required
  results fail closed.
- Historical replay, source verification, and a successful receipt do not
  create current route or writer support.

## Stop conditions

Stop when router/ABI/source generations conflict, a pool mapping or provider
capability cannot be verified, route encoding/payer/recipient semantics are
ambiguous, a Quoter/Universal Router/command would be guessed, an unsupported
family would be enabled, current exact-call simulation is absent for a
proposed write, a new dependency is required, or support/public architecture
would materially expand.
