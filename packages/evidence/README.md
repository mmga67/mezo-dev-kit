# Evidence

Use `@mezo-dev-kit/evidence` to check what an RPC endpoint reports and save the
observations, including any reads that failed. Follow the [evidence capture
walkthrough](../../docs/guides/EVIDENCE_REFRESH.md) to create and inspect your
first report, or use the [API reference](REFERENCE.md) to integrate a browser app.

This private candidate provides network identity, selected registered current
runtime identities, the mainnet Skip BTC/USD source, and selected mainnet incentive
configuration/state fields. `evidenceCapabilities()`
lists networks, contract selections, input digests and omissions without RPC.
Reports preserve failed and partial captures. Collection never changes knowledge
files, accepts canonical evidence, proves governance authorization or authorizes a writer.
The incentive recipe compares 34 cataloged fields across five roots, with six
string getters explicitly unavailable. A configuration difference requires review;
ordinary supply, voting-power and count movement is reported separately.

Transport, clock, cancellation, progress and application storage are explicit.
The package imports no Node modules or filesystem. The CLI owns durable local
files; applications own their UI and persistence. New recipes need their own
reviewed domain scope and authoritative evidence.

For a separate project, install the matching artifacts using the
[private kit guide](../../docs/guides/MDK_CLI.md), then import from
`@mezo-dev-kit/evidence`. Start with `evidenceCapabilities()` and validate input
with `parseEvidenceRequest`. Inject a bounded request function and a Unix-second
clock into `refreshEvidence`; `createEvidenceHttpRequest` supplies the request
adapter for an explicit URL and fetch implementation. No wallet or MDK checkout
is needed. The [capture example](../../examples/evidence/refresh.ts) returns both
the typed report and JSON for application-owned persistence.

From the repository root, use `pnpm --filter @mezo-dev-kit/evidence check`.
Regenerate inputs with `node scripts/generate/generate-evidence-package.ts`
after their canonical package generators and `pnpm --filter @mezo-dev-kit/contracts... build`. `pnpm generate:check` checks drift.
Browser execution and qualified review remain required before release.
