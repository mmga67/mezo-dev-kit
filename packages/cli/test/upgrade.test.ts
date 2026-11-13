import { afterEach, expect, test, vi } from "vitest";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  bundleDigest,
  digest,
  jsonText,
  parseArtifactSet,
  parseBundle,
  record,
} from "../src/contracts.ts";
import { fileInventory, parseJson, readOptional, readRequired } from "../src/filesystem.ts";
import { packageManifestDigest } from "../src/project.ts";
import { synchronizeProject } from "../src/setup.ts";
import { runCommand } from "../src/command.ts";
import { fixtureBundle, config } from "./fixtures.ts";
import { loadUpgradeState } from "../src/upgrade-state.ts";
import { runConsole } from "../src/console.ts";
import type { ConsoleUI } from "../src/terminal.ts";
import { ConsoleCancelled } from "../src/console-process.ts";

const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
const tar = promisify(execFile);
async function write(root: string, path: string, bytes: string | Buffer): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), bytes);
}

async function kit(root: string, value: string) {
  const pkg = {
    name: "@mezo-dev-kit/synthetic",
    version: "0.0.0-private",
    type: "module",
    exports: { ".": "./dist/index.js" },
  };
  const code = `export const value = ${JSON.stringify(value)};\n`;
  const guide = `Guidance ${value}`;
  const template = jsonText({ packageManager: "pnpm@11.0.8" });
  const base = fixtureBundle();
  const next = {
    ...base,
    sets:
      value === "old"
        ? []
        : [
            {
              id: "target-build",
              title: "Target build",
              description: "Synthetic target capability",
              domains: ["typescript"],
            },
          ],
    source: {
      revision: value === "old" ? "a".repeat(40) : "b".repeat(40),
      inputsDigest: digest(value),
    },
    packages: [
      {
        name: pkg.name,
        version: pkg.version,
        manifestDigest: packageManifestDigest(pkg),
        files: [{ path: "dist/index.js", digest: digest(code), size: Buffer.byteLength(code) }],
      },
    ],
    domains: [{ id: "typescript", packages: [pkg.name], resources: ["guide:synthetic"] }],
    resources: base.resources.map((item) => ({
      ...item,
      digest: digest(guide),
      sourceDigest: digest(guide),
      size: Buffer.byteLength(guide),
    })),
    starter: [
      {
        path: "package.template.json",
        digest: digest(template),
        size: Buffer.byteLength(template),
      },
    ],
  };
  const bundle = parseBundle({ ...next, id: bundleDigest(next) });
  const cliRoot = join(root, "cli/package");
  await write(
    cliRoot,
    "package.json",
    jsonText({ name: "@mezo-dev-kit/cli", version: pkg.version, type: "module" }),
  );
  // Synthetic executable package delegates to the real worker. The packed proof
  // separately exercises the emitted CLI and real pnpm dependency installation.
  await write(
    cliRoot,
    "dist/upgrade-worker.js",
    `export { applyUpgrade, upgradeWorkerVersion } from ${JSON.stringify(new URL("../src/upgrade-worker.ts", import.meta.url).href)};\n`,
  );
  await write(cliRoot, "dist/assets/bundle.json", jsonText(bundle));
  await write(cliRoot, "dist/assets/references/synthetic.md", guide);
  await write(cliRoot, "dist/assets/APP_AGENTS.md", "# Application\n");
  await write(cliRoot, "dist/assets/starter/package.template.json", template);
  await cp(join(cliRoot, "dist"), join(root, "console"), { recursive: true });
  await write(root, "sdk/package/package.json", jsonText(pkg));
  await write(root, "sdk/package/dist/index.js", code);
  const packages = [];
  for (const [directory, name] of [
    ["sdk", pkg.name],
    ["cli", "@mezo-dev-kit/cli"],
  ] as const) {
    const path = `${directory}.tgz`;
    await tar("tar", ["-czf", join(root, path), "-C", join(root, directory), "package"]);
    const bytes = await readRequired(root, path);
    packages.push({ name, version: pkg.version, path, size: bytes.length, digest: digest(bytes) });
  }
  await write(root, "manifest.json", jsonText({ formatVersion: 1, bundleId: bundle.id, packages }));
  return { root, bundle, assets: join(root, "console/assets"), pkg };
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "mdk-upgrade-"));
  temporary.push(root);
  const old = await kit(join(root, "old"), "old");
  const next = await kit(join(root, "next"), "new");
  const project = join(root, "app");
  const artifacts = parseArtifactSet(
    parseJson(await readRequired(old.root, "manifest.json"), "manifest"),
  );
  const pins = Object.fromEntries(
    artifacts.packages.map((item) => [item.name, `file:./.mdk/artifacts/${item.path}`]),
  );
  await write(
    project,
    "package.json",
    jsonText({
      name: "application",
      private: true,
      packageManager: "pnpm@11.0.8",
      dependencies: { [old.pkg.name]: pins[old.pkg.name], unrelated: "1.0.0" },
      devDependencies: { "@mezo-dev-kit/cli": pins["@mezo-dev-kit/cli"] },
    }),
  );
  await write(
    project,
    "pnpm-workspace.yaml",
    jsonText({ overrides: { ...pins, unrelated: "1.0.0" }, unrelatedSetting: true }),
  );
  await write(project, "pnpm-lock.yaml", "old lock\n");
  await write(project, "src/index.ts", "application source\n");
  await write(project, "AGENTS.md", "application instructions\n");
  await write(project, ".agents/skills/custom/SKILL.md", "custom skill\n");
  await write(project, "docs/mdk-memory/shared/example.json", "application memory\n");
  for (const item of artifacts.packages)
    await write(project, `.mdk/artifacts/${item.path}`, await readRequired(old.root, item.path));
  await write(project, ".mdk/artifacts/manifest.json", jsonText(artifacts));
  await cp(join(old.root, "sdk/package"), join(project, "node_modules/@mezo-dev-kit/synthetic"), {
    recursive: true,
  });
  await cp(join(old.root, "cli/package"), join(project, "node_modules/@mezo-dev-kit/cli"), {
    recursive: true,
  });
  await synchronizeProject(project, old.assets, old.bundle, { initialize: true, config });
  const read = vi.fn(async (cwd: string, args: readonly string[]) => {
    if (args[0] === "--version") return "11.0.8";
    if (args[2] === "packages") return "undefined";
    return jsonText(
      record(parseJson(await readRequired(cwd, "pnpm-workspace.yaml"), "settings"), "settings")
        .overrides,
    );
  });
  const run = vi.fn(async (cwd: string, args: readonly string[]) => {
    if (args[0] === "config") {
      const settings = record(
        parseJson(await readRequired(cwd, "pnpm-workspace.yaml"), "settings"),
        "settings",
      );
      await write(
        cwd,
        "pnpm-workspace.yaml",
        jsonText({
          ...settings,
          overrides: parseJson(Buffer.from(args.at(-1) ?? "{}"), "overrides"),
        }),
      );
      return;
    }
    const manifest = parseArtifactSet(
      parseJson(await readRequired(cwd, ".mdk/artifacts/manifest.json"), "artifacts"),
    );
    for (const item of manifest.packages) {
      const destination = join(cwd, "node_modules", item.name);
      await rm(destination, { recursive: true, force: true });
      await mkdir(destination, { recursive: true });
      await tar("tar", [
        "-xzf",
        join(cwd, ".mdk/artifacts", item.path),
        "--strip-components=1",
        "-C",
        destination,
      ]);
    }
    if (!args.includes("--frozen-lockfile")) await write(cwd, "pnpm-lock.yaml", "new lock\n");
  });
  const context = { cwd: project, sourceRoot: old.assets, readPnpm: read, runPnpm: run };
  const args = ["upgrade", "--artifacts", join(next.root, "manifest.json"), "--offline"];
  return { root, old, next, project, read, run, context, args };
}

test("upgrade preview changes no files and identifies different builds with the same version", async () => {
  const f = await fixture();
  const before = await fileInventory(f.project, ".mdk");
  expect((await runCommand([...f.args, "--dry-run"], f.context)).data).toMatchObject({
    dryRun: true,
    from: { bundleId: f.old.bundle.id },
    to: { bundleId: f.next.bundle.id },
  });
  expect(await fileInventory(f.project, ".mdk")).toEqual(before);
  expect(f.run).not.toHaveBeenCalled();
});

test("an upgrade replaces CLI and SDK together, preserves application content and repeats without installation", async () => {
  const f = await fixture();
  const owned = [
    "src/index.ts",
    "AGENTS.md",
    ".agents/skills/custom/SKILL.md",
    "docs/mdk-memory/shared/example.json",
  ];
  const before = await Promise.all(owned.map((path) => readRequired(f.project, path)));
  expect((await runCommand(f.args, f.context)).data).toMatchObject({ complete: true });
  expect(
    await readFile(join(f.project, "node_modules/@mezo-dev-kit/synthetic/dist/index.js"), "utf8"),
  ).toContain('"new"');
  expect(await readFile(join(f.project, ".mdk/reference/references/synthetic.md"), "utf8")).toBe(
    "Guidance new",
  );
  expect(await Promise.all(owned.map((path) => readRequired(f.project, path)))).toEqual(before);
  expect(JSON.parse(await readFile(join(f.project, "pnpm-workspace.yaml"), "utf8"))).toMatchObject({
    unrelatedSetting: true,
    overrides: { unrelated: "1.0.0" },
  });
  expect(await readOptional(f.project, ".mdk/upgrade/state.json")).toBeNull();
  f.run.mockClear();
  expect((await runCommand(f.args, f.context)).data).toMatchObject({ complete: true, changed: [] });
  expect(f.run).not.toHaveBeenCalled();
});

test.for(["resume", "rollback"])(
  "an interrupted installation can %s from retained state",
  async (action) => {
    const f = await fixture();
    const before = await readRequired(f.project, "package.json");
    const working = f.run.getMockImplementation();
    f.run.mockImplementation(async (cwd, args) => {
      if (args[0] === "install") {
        await write(cwd, "pnpm-lock.yaml", "partial lock\n");
        throw new Error("synthetic installation failure");
      }
      await working?.(cwd, args);
    });
    await expect(runCommand(f.args, f.context)).rejects.toMatchObject({ code: "RecoveryRequired" });
    expect((await loadUpgradeState(f.project)).pid).toBe(0);
    await expect(runCommand(["sync"], f.context)).rejects.toMatchObject({
      code: "RecoveryRequired",
    });
    f.run.mockImplementation(working ?? (() => Promise.resolve()));
    const recovery = ["upgrade", `--${action}`, "--offline"];
    expect((await runCommand([...recovery, "--dry-run"], f.context)).data).toMatchObject({
      dryRun: true,
      stage: "installing",
    });
    expect((await runCommand(recovery, f.context)).data).toMatchObject({
      complete: true,
      rolledBack: action === "rollback",
    });
    expect(await readOptional(f.project, ".mdk/upgrade/state.json")).toBeNull();
    if (action === "rollback")
      expect(await readRequired(f.project, "package.json")).toEqual(before);
    expect(await readFile(join(f.project, ".mdk/reference/references/synthetic.md"), "utf8")).toBe(
      `Guidance ${action === "resume" ? "new" : "old"}`,
    );
  },
);

test("edited managed guidance and corrupt kits fail before any package operation", async () => {
  const f = await fixture();
  await write(f.project, ".mdk/reference/references/synthetic.md", "local edit");
  await expect(runCommand(f.args, f.context)).rejects.toMatchObject({ code: "Conflict" });
  expect(f.run).not.toHaveBeenCalled();
  await write(f.next.root, "sdk.tgz", "corrupt");
  await expect(runCommand(f.args, f.context)).rejects.toMatchObject({ code: "Integrity" });
  expect(f.run).not.toHaveBeenCalled();
});

test("recovery preserves later application edits instead of overwriting them", async () => {
  const f = await fixture();
  const working = f.run.getMockImplementation();
  f.run.mockImplementation(async (cwd, args) => {
    if (args[0] === "install") throw new Error("failed");
    await working?.(cwd, args);
  });
  await expect(runCommand(f.args, f.context)).rejects.toMatchObject({ code: "RecoveryRequired" });
  await write(f.project, "package.json", "later application edit");
  await expect(runCommand(["upgrade", "--rollback"], f.context)).rejects.toMatchObject({
    code: "Conflict",
  });
  expect(await readFile(join(f.project, "package.json"), "utf8")).toBe("later application edit");
});

test("successive upgrades in one process use each selected kit's runner", async () => {
  const f = await fixture();
  await runCommand(f.args, f.context);
  const third = await kit(join(f.root, "third"), "third");
  await write(
    third.root,
    "cli/package/dist/upgrade-worker.js",
    'export const upgradeWorkerVersion = 1; export async function applyUpgrade() { throw new Error("third runner selected"); }\n',
  );
  await tar("tar", ["-czf", join(third.root, "cli.tgz"), "-C", join(third.root, "cli"), "package"]);
  const artifacts = parseArtifactSet(
    parseJson(await readRequired(third.root, "manifest.json"), "manifest"),
  );
  const bytes = await readRequired(third.root, "cli.tgz");
  await write(
    third.root,
    "manifest.json",
    jsonText({
      ...artifacts,
      packages: artifacts.packages.map((item) =>
        item.name === "@mezo-dev-kit/cli"
          ? { ...item, size: bytes.length, digest: digest(bytes) }
          : item,
      ),
    }),
  );
  await expect(
    runCommand(["upgrade", "--artifacts", join(third.root, "manifest.json")], f.context),
  ).rejects.toThrow("third runner selected");
  expect((await loadUpgradeState(f.project)).pid).toBe(0);
});

test("cancellation keeps recoverable state and a modified runner is rejected during preview", async () => {
  const f = await fixture();
  const working = f.run.getMockImplementation();
  f.run.mockImplementation(async (cwd, args) => {
    if (args[0] === "install") throw new ConsoleCancelled();
    await working?.(cwd, args);
  });
  await expect(runCommand(f.args, f.context)).rejects.toBeInstanceOf(ConsoleCancelled);
  const state = await loadUpgradeState(f.project);
  expect(state.pid).toBe(0);
  await write(
    f.project,
    `.mdk/upgrade/kit/runner-${state.runnerDigest}/package/dist/upgrade-worker.js`,
    "changed runner",
  );
  await expect(runCommand(["upgrade", "--rollback", "--dry-run"], f.context)).rejects.toMatchObject(
    { code: "Integrity" },
  );
});

test.for(["back", "continue"])(
  "the guided upgrade previews the selected kit and respects %s",
  async (answer) => {
    const f = await fixture();
    const messages: string[] = [];
    const answers = ["upgrade", answer, "exit"];
    const ui: ConsoleUI = {
      write: (message) => {
        messages.push(message);
      },
      input: async () => {
        throw new Error("Unexpected input");
      },
      multiselect: async () => {
        throw new Error("Unexpected picker");
      },
      select: async (_label, choices) => {
        const choice = answers.shift();
        expect(choices.some((item) => item.value === choice)).toBe(true);
        return choice ?? "";
      },
    };
    await runConsole({ ...f.context, artifacts: join(f.next.root, "manifest.json") }, ui, f.run);
    expect(messages.some((item) => item.includes("Upgrade preview"))).toBe(true);
    expect(await readFile(join(f.project, ".mdk/reference/references/synthetic.md"), "utf8")).toBe(
      `Guidance ${answer === "back" ? "old" : "new"}`,
    );
    if (answer === "back") expect(f.run).not.toHaveBeenCalled();
  },
);

test("the console reloads the recovered target bundle before offering more capabilities", async () => {
  const f = await fixture();
  const working = f.run.getMockImplementation();
  f.run.mockImplementation(async (cwd, args) => {
    if (args[0] === "install") throw new Error("interrupted");
    await working?.(cwd, args);
  });
  await expect(runCommand(f.args, f.context)).rejects.toMatchObject({ code: "RecoveryRequired" });
  f.run.mockImplementation(working ?? (() => Promise.resolve()));
  const answers = ["resume", "continue", "capabilities", "exit"];
  let sawTarget = false;
  const ui: ConsoleUI = {
    write: vi.fn(),
    input: async () => {
      throw new Error("Unexpected input");
    },
    select: async (_label, choices) => {
      const answer = answers.shift();
      expect(choices.some((item) => item.value === answer)).toBe(true);
      return answer ?? "";
    },
    multiselect: async (label, choices) => {
      if (label === "Choose capabilities") {
        expect(choices[0]?.value).toBe("target-build");
        sawTarget = true;
      }
      return [];
    },
  };
  await runConsole(f.context, ui, f.run);
  expect(sawTarget).toBe(true);
});
