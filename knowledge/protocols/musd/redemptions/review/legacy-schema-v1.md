# MUSD Redemption Record Contract

Use these notes to interpret the old redemption records. Their validator was
`scripts/validate-redemption-knowledge.ts`. For current records and checks,
follow the [redemption index](../index.json). In the old schema, amounts and fixed-point values are
unsigned decimal strings and use Solidity floor division.

- `model.json` owns eligibility, queue traversal, full/partial outcomes, hints,
  failures, events, and reconciliation.
- `formulas.json` owns redemption-specific pure math and references shared
  borrowing formulas rather than copying them.
- `fixtures.json` owns executable boundary vectors.
- `parameters.json` owns the governed redemption rate observation.
- `candidates.md` owns documentation and source discrepancies.

Canonical records are evidence-backed retrieval surfaces, not independent
proof. Deployed claims must remain traceable to fixed-block state and
version-matched source.
