# AGENTS.md

## Purpose

This application is built with **Mezo Developer Kit (MDK)**.

This application is **TypeScript-first**. Add application source and tests in
TypeScript by default, use TSX only where JSX is present, and preserve useful
types across MDK and application boundaries. Do not add plain JavaScript as an
alternative implementation path unless this application documents a concrete
tool constraint.

When bootstrapping a new TypeScript test toolchain, use Vitest by default.
Preserve an application's established runner unless the current task explicitly
includes a migration.

This file is owned by the application. Add project-specific architecture, conventions, and constraints here. MDK tooling must not overwrite this file after bootstrap.

MDK's contributor coding standard does not override this application's own
standard. Route project-specific quality rules here or to an application-owned
standard, and use the installed MDK consumer skills for public SDK boundaries.

## Communication and reporting

These are application-owned defaults; adapt them to the user's requested depth
and the agent host's instructions.

- Lead with the answer or outcome in plain language. Start tool work with one
  sentence about the intended result and immediate action. Keep progress to
  one or two sentences about a new finding, consequence or next step; follow
  the host's update cadence. Avoid tool narration and repeated plans.
- Ask only for missing decisions or inputs that materially affect the work;
  give a recommendation and its consequence. Preserve existing authorization
  and continue independent work within application permissions.
- Routine closeouts usually fit in 80–150 words; small tasks can use less.
  This is a soft default, not a minimum or a cap on necessary evidence.
- State the delivered behavior and purpose, actual checks and outcomes, and
  material gaps, risks or remaining decisions. Distinguish implementation,
  verification, review and release. Identify failed or unavailable required
  checks and why; do not call unfinished required work complete.
- Combine documentation, knowledge and memory updates or reasons none were
  needed in one short sentence. Link useful files or evidence once; keep
  detailed logs in application-owned records. Omit empty optional fields.
- Make the final answer understandable without progress messages. Research
  and reviews lead with findings, sources, recommendations and uncertainty.
  Brevity does not reduce required work, verification or review.

## MDK Development

For Mezo-specific work:

1. Determine which application domain is affected.
2. Load only the relevant `mdk-*` consumer skill under the application's
   configured discovery root, normally `.agents/skills/`.
3. Inspect the application's existing code and configuration.
4. Implement application behavior in TypeScript and validate untrusted runtime
   data at RPC, wallet, user-input, and protocol boundaries.
5. Use supported public MDK APIs before implementing Mezo behavior manually.
6. Verify network-, contract-, and protocol-sensitive assumptions against the version-compatible MDK guidance.
7. Run the narrowest meaningful typecheck, test, lint, and build checks.

Do not load unrelated MDK skills by default.

For whole-system economic questions, select the optional
`mdk-economic-system-application` skill and its matching references. Keep the
economic explanation separate from installed API support; conceptual questions
do not require transaction preparation.

For browser or SSR integration, use the installed `mdk-frontend-application` skill
alongside the relevant public API/domain guidance. It covers wallet/request ports,
exact amount forms, asynchronous UI state and browser bundle verification.

Application organization and frontend presentation recipes are optional. Use the
separately selected `mdk-application-architecture` skill when it helps a requested
feature-organization or refactor task; retain this application's own conventions.
Installing a skill does not require adopting its suggested layout or visual style.

### Add capabilities and retain project context

Use `pnpm exec mdk sets` and `pnpm exec mdk skills` to inspect the installed
catalog. `pnpm exec mdk add <set> --dry-run` previews matching packages,
skills and references; `pnpm exec mdk add --skill <name> --dry-run` previews
an individual skill and its requirements. Combine sets in one command, such as
`pnpm exec mdk add borrowing savings --dry-run`; repeat `--skill <name>` for
several skills in the same plan. Apply additions within the current
task's authorization. Installing guidance never authorizes a transaction.

When prior findings can help the task, use the installed
`mdk-memory-application` skill. After meaningful work, retain only useful
context with verified source pointers; use the reporting defaults above.
Memory belongs to this application and does not establish live Mezo facts.
Keep custom skills separate from MDK-managed skill directories.

### Local references

Read `mdk.config.json` for the chosen domains and discovery root. The installed
reference index is `.mdk/reference/bundle.json`; it describes the complete
declared consumer corpus, source identity, limitations, and exclusions.

Use `pnpm exec mdk docs search "<topic>" --json` to find stable IDs. Read cached
content with `pnpm exec mdk docs show "<id>"`, or open its reported local path.
If content is indexed but absent, explicitly run `pnpm exec mdk docs fetch "<id>"`
under the application's network policy. `--offline` uses only local artifacts.
Fetching references does not update SDK versions or renew protocol evidence.

When new evidence changes an assumption, verify its scope and review the
affected application behavior and guidance. Update them, document why they are
unaffected, or hold the dependent behavior pending resolution. Managed
references and skills change through an explicit compatible MDK update; do not
silently alter their lock or overwrite application-owned instructions. There is
no automatic external-change watcher implied by local retrieval.

For an authorized SDK upgrade, preview
`pnpm exec mdk upgrade --artifacts <complete-kit>/manifest.json --dry-run`,
then apply the same command without `--dry-run`. The kit supplies the matching
CLI, SDKs and guidance; source migrations remain application-owned. Run `mdk
doctor` and application checks afterward. An interrupted upgrade uses
`mdk upgrade --resume` or `--rollback`, each with a preview option. Preserve
`.mdk/upgrade/` and later local edits until recovery finishes. Use the current
checkout or portable kit console when the installed CLI is unavailable.

For explanations, start with version-compatible MDK references and available
canonical protocol guidance. Use existing evidence when it answers the question.
Fetch contract source only to resolve a specific remaining detail. Current
transaction preparation separately needs live state and exact-call simulation;
an explanation or offline example does not imply those execution checks.

## MDK Boundaries

- Treat `@mezo-dev-kit/*` packages as external public dependencies.
- Do not import MDK repository internals or unpublished source paths.
- Do not duplicate contract addresses, ABIs, deployment metadata, or supported protocol logic when MDK provides a canonical API/registry.
- Do not reimplement an MDK-supported workflow solely for convenience.
- Keep application-specific business logic, UI, storage, and architecture inside this application.
- If MDK lacks a required capability, verify the gap before introducing a local workaround.

## Sources of Authority

```text
Current task
→ desired application outcome

Application AGENTS.md / nested AGENTS.md
→ application rules

configured discovery root / mdk-*/
→ version-compatible MDK usage procedures

Application code + tests
→ current application implementation

Installed @mezo-dev-kit/* public APIs
→ available MDK capability
```

For protocol-sensitive behavior, missing or conflicting MDK guidance is a stop condition: verify before implementing.

## Project-Specific Guidance

Add or route project-specific instructions here or through nested `AGENTS.md` files.

Do not place general MDK protocol documentation in this file.
