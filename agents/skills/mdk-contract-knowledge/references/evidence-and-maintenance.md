# Advanced contract evidence and maintenance

Read only the section needed by the selected claim or change.

## Historical implementations

For replay or audit, resolve the closed implementation generation covering the
exact coordinate; never apply the latest ABI outside its recorded range. The
private historical API uses the indexed `historical-contract-evidence` catalog
and Contracts package reference. Observation coverage is not an activation range;
gaps remain unavailable. Proposed historical evidence cannot qualify current
operation/runtime resolvers or writer targets.

Proxy history is append-only evidence. Enumerate every observed upgrade, close
each generation at the next activation, and verify the implementation slot
immediately before and at each boundary. Do not collapse history because current
consumers use only the latest generation.

## Retained source inspection

Use indexed source captures before remote downloads. For CL source, resolve
`pool-source-bundles`, its contract record and artifact, or use
`node scripts/evidence/read-pool-contract-source.ts <contract-id> [--file <source-path>]`.
This checks the recorded source digest and returns one file offline. Match capture
identity before hashing: a whole explorer-response mismatch does not establish a
source-content mismatch. Do not enumerate unrelated temporary directories to find
source. The catalog owns the digest definition; see
[source inspection and build comparison](../../../../scripts/evidence/README.md#source-inspection-and-build-comparison).

For MEZO Gauges voter behavior, resolve `third-party-voter-source` and its artifact
and reproduction references. Dynamic gauge captures retain partial verification
and verified-twin labels; the linked Incentives observation owns their fixed-block
runtime comparison and delivery limitations.

## Maintenance and verification

1. Load `mdk-knowledge-maintenance`, the relevant domain skill and only the selected
   deployment, ABI, artifact, source, evidence and candidate resources.
2. Update pinned evidence, sources, catalog records, ABI digests and limitations
   together. Preserve candidate and release gates.
3. Declare exactly one [provenance class](../../../../docs/manifest#contract-identity-and-provenance)
   on each deployment and ABI; validate that class without fallback. ABI artifact
   lists must exactly cover their intended network scope.
4. Regenerate the human reference and declared consumers. Run:

   ```sh
   node scripts/checks/validate-knowledge-structure.ts --module contracts
   node scripts/tests/test-contract-provenance.ts
   node scripts/checks/validate-contract-knowledge.ts
   node scripts/generate/generate-contract-reference.ts --check
   ```

5. Run affected protocol/workflow validators and require qualified Level 3 review
   before releasing address, ABI, implementation, validity or support changes.

For new evidence, use fixed-block read-only RPC/explorer checks. Record chain
identity, block/hash, activation, code digests, ERC-1967 slots, upgrade ranges,
generation-specific source labels and full current-generation ABI equality.
Preserve provider failures and fallback provenance explicitly. Every deployment
requires class-specific evidence and qualified review under the manifest.
