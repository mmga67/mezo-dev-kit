# MDK TypeScript application

If guided setup just finished, run `pnpm mdk` in this directory and choose
**Run the local demo**. The starter checks a fixture provider's chain identity
without a network request. You can run the same demo with `pnpm start`.
Open [src/network.ts](src/network.ts) to see where to supply your own read
transport when you want to connect to a real provider.

The console also offers **Check setup**, **Browse documentation**, **Add
capabilities or skills**, and an optional AI-assistant prompt. Use
`pnpm mdk console --plain` if you prefer numbered prompts. The base setup
includes the foundation packages, TypeScript and foundation skills, and a
project memory skill. Complete setup includes every SDK, consumer skill and
reference in the kit. Run `pnpm mdk skills` to inspect the selected skills.

## Restore a cloned application

Keep the packed artifacts, `pnpm-lock.yaml`, `mdk.config.json`, `mdk.lock.json`
and generated guidance with the project. From the restored checkout, install
the locked versions, restore the guidance and check the app:

```sh
pnpm install --frozen-lockfile
pnpm mdk sync --locked --offline
pnpm check
```

If you are initializing a new project manually with the foundation packages
already installed, use `pnpm mdk init --set base` for App essentials or
`pnpm mdk init` for a project created with `--complete`. To inspect an existing
installation, run `pnpm mdk doctor --json`.

## Add a capability or look up a reference

Use `pnpm mdk sets` to see the choices. For example, preview what borrowing
will add, then apply those changes if you need that capability:

```sh
pnpm mdk add borrowing --dry-run
pnpm mdk add borrowing
```

Search the local reference index with `pnpm mdk docs search "borrowing"`.
Fetch a reference before asking an agent to read it. To fetch the complete
local collection, run `pnpm mdk docs fetch --all --offline`. The index records
evidence limits and identifies source artifacts that were excluded.

Your app owns its source files and `AGENTS.md`. Preview updates to managed
guidance with `pnpm mdk sync --dry-run`. For artifact updates and recovery,
see the installed CLI README. Project memory starts empty. To save a finding
for later work, follow the installed `mdk-memory-application` skill or run
`pnpm mdk docs show guide:docs/guides/application_memory.md`.
