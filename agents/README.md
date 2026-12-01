# MDK Agent Sources

To change an MDK skill, edit its source under `agents/skills/` for contributors
or `agents/consumer/skills/` for applications. After reviewing the change,
refresh the installed copy from that source.

For first-time contributor installation and later refreshes, follow the
[contributor agent setup guide](../docs/guides/CONTRIBUTOR_AGENT_SETUP.md).
Fresh clones contain this canonical source tree; the repository-root
`.agents/` discovery tree is generated locally and ignored by Git.

## Audiences

- `skills/` contains contributor procedures for maintaining MDK itself.
- `consumer/skills/` contains distributable procedures for applications that
  consume compatible installed MDK public APIs, including the private artifact pilot.
- `consumer/APP_AGENTS.template.md` is copied once and then owned by the
  application.
- `memory/` defines the provider-neutral memory contract. Memory is supporting
  context, never canonical protocol evidence.

Contributor skills must not be shipped to consumer applications. Consumer
skills must not depend on repository-internal maintenance workflows.

The consumer catalog includes foundation, TypeScript and frontend usage, application
memory, protocol integration and domain-specific procedures. The CLI's default
set stays small; additional capability sets combine selected public packages,
skills and matching references. `consumer/distribution.json` owns these sets.
The separately selectable `mdk-application-architecture` skill offers optional
feature organization and bounded refactoring guidance. It adds no framework and
does not require adopting MDK's suggested application layout.
Applications own memory entries; MDK never installs contributor seed memories
into them. See the [application memory guide](../docs/guides/APPLICATION_MEMORY.md).

Contributors trying package usage follow
[`mdk-capability-assessment`](./skills/mdk-capability-assessment/SKILL.md):
connect the task to current public workspace APIs, relevant skills, and indexed
knowledge before implementing or declaring a gap. Reassess those owners as the
checkout evolves. The [behavioral evaluation guide](../docs/guides/CONTRIBUTOR_AGENT_EVALUATION.md)
explains how to test actual decisions separately from structural validation.

For Mezo's economic architecture across domains, use
[`mdk-economic-system`](./skills/mdk-economic-system/SKILL.md). It follows
custody, credit, products, revenue and incentive relationships through their
owners. Narrow operations go directly to the relevant domain skill.
Applications can select
[`mdk-economic-system-application`](./consumer/skills/mdk-economic-system-application/SKILL.md)
through the optional `economy` set. It includes the composition guide, owned
relationship records and selected conflict reviews for offline explanation;
it adds no runtime package or transaction capability.

Skills are task procedures, not a one-to-one map of economic contexts. Product
skills preserve their accounting boundaries; bridge and swap skills cover
workflows; network, contract, price and transaction skills supply shared
technical procedures. The economic-system skill connects only the owners needed
by the question. Human readers start with the
[economic explanation](../docs/architecture/mezo-economic-system-composition.md)
without installing agent guidance.

## Portable Skill Contract

Each maintained skill is a directory named exactly like its frontmatter
`name`, with `SKILL.md` at its root. MDK uses standard Agent Skills
frontmatter and does not require vendor-specific metadata.

[`catalog.json`](./catalog.json) is the machine-readable inventory. The
dependency-free TypeScript validator checks catalog coverage, portable
frontmatter, stable names, audience separation, and path containment.

For the complete human and coding-agent creation, update, deprecation, review,
testing, and unchanged-materialization workflow, use the
[`skill-authoring guide`](../docs/guides/SKILL_AUTHORING.md). It applies this
portable contract and includes disposable contributor/consumer examples; it
does not make a discovery view or vendor adapter canonical.

Agent discovery roots are installation targets, not sources of authority. The
same selected directories can be copied unchanged to a generic
`.agents/skills/` root or a compatibility root such as `.claude/skills/`.
This is synchronization, not per-agent prompt compilation.

The accepted architecture and its boundary are recorded in
[Human and agent documentation](../docs/manifest#human-and-agent-documentation).

## Commands

```sh
node scripts/agents/validate-agent-skills.ts
node scripts/agents/materialize-agent-skills.ts --audience contributor --output .agents/skills
```

Materialize only into a new or empty directory. External application setup
selects `--audience consumer` and an application-owned output path instead;
see the [consumer guide](../docs/guides/EXTERNAL_APPLICATIONS.md).
The private project-local CLI distributes the selected consumer directories and
manages their integrity. Public registry publication remains separate release work.

MCP is optional. It is appropriate for live, remote, authenticated, or
structured capabilities, but static skills and canonical knowledge must remain
usable without it.
