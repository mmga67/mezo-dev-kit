---
name: mdk-contract-knowledge
description: Resolve or maintain contract IDs, deployments, proxy history, ABIs and source provenance. Use for registry or deployment evidence.
---

# Contract knowledge

## Lookup and explanation

Reuse the current request and applicable instructions. Follow
[knowledge retrieval](../../../docs/standards/knowledge-management.md#read-or-use-knowledge)
for bounded evidence, freshness, online gaps and stopping. An address or interface
question does not require contribution setup or a task record.

1. Normalize the requested role to a stable contract ID using module `contracts`.
   Resolve the selected network through the Networks module; reuse an established
   identity instead of probing providers for an explanation.
2. Select the `contract-deployments` record covering the requested network and
   coordinate. Reject absent or overlapping validity ranges. Check status,
   review, scope and evidence. Do not silently
   substitute another network, implementation generation or unsupported record.
3. Follow its `contract-abis` reference, then the catalog's artifact reference.
   Inspect named functions or selectors with `pnpm context abi` and `--name` or `--selector`;
   print the whole interface only when the question needs an inventory. Keep all
   matching overloads. A missing function name does not prove missing protocol behavior.
4. For present operations, use the latest verified open implementation's ABI
   through its proxy. Historical claims require the generation covering their
   coordinate. A proxy, implementation and admin address are distinct identities.
5. For behavior, follow the relevant domain records. An ABI proves an interface,
   not authorization or state changes. Retrieve source only for the specific
   behavior or provenance gap those records cannot resolve.

Use `pnpm context find/read/links/source/abi` as needed; the
[command manual](../../../scripts/agents/CONTEXT.md) owns syntax and coverage.
Raw inspection does not verify source/build digests. For historical ABI evidence,
retained source verification or maintenance, load only the relevant section of
[advanced evidence and maintenance](references/evidence-and-maintenance.md).

## Maintenance

For deployment, ABI, provenance or support changes, use `mdk-knowledge-maintenance`
and the [maintenance procedure](references/evidence-and-maintenance.md#maintenance-and-verification).
Its generators and checks apply to changed evidence, not ordinary lookups.
Require qualified Level 3 review before releasing such changes.

## Invariants and limits

- Contracts knowledge owns bootstrap deployment, ABI and provenance facts;
  package docs and exports own supported runtime APIs. Registry evidence does
  not create reader, writer, route or product support.
- Full ABI artifacts remain canonical inputs; filtered retrieval does not create
  a separate maintained ABI fragment or turn an artifact path into identity.
- Open validity means no observed supersession, not immutability. Proxy history
  remains append-only evidence; dynamic instances resolve through reviewed roots.
- Stop the dependent claim when provenance is missing or conflicting, validity is incomplete,
  evidence is expired for its risk, or current code disagrees with official intent.
  State the supported historical/explanatory scope without presenting it as current
  execution readiness. Never silently promote candidates or bypass missing review.
- New dependencies and public registry/support decisions retain their approval
  boundaries.
