import { mkdir, mkdtemp, realpath, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  digest,
  jsonText,
  parseArtifactSet,
  parseConfig,
  parseLock,
  record,
  textValue,
} from "./contracts.ts";
import { CliError } from "./errors.ts";
import {
  atomicWrite,
  containedPath,
  fileInventory,
  parseJson,
  readOptional,
  readRequired,
} from "./filesystem.ts";
import { inspectPackages } from "./project.ts";
import { installedBundle, verifyResource } from "./references.ts";
import { synchronizeProject } from "./setup.ts";
import { assertNoOperation } from "./transactions.ts";
import type { FileChange } from "./transactions.ts";
import { ConsoleCancelled, readPnpm, runPnpmCommand } from "./console-process.ts";
import type { ReadPnpm, RunPnpm } from "./console-process.ts";
import { readUpgradeKit, stageUpgradeKit } from "./upgrade-kit.ts";
import {
  assertUpgradeIdle,
  loadUpgradeState,
  parseUpgradeState,
  saveUpgradeState,
  upgradeDirectory,
  verifyUpgradeFiles,
} from "./upgrade-state.ts";
import type { UpgradeState } from "./upgrade-state.ts";

export interface UpgradeOptions {
  readonly artifacts?: string;
  readonly dryRun?: boolean;
  readonly offline?: boolean;
  readonly resume?: boolean;
  readonly rollback?: boolean;
  readonly run?: RunPnpm;
  readonly read?: ReadPnpm;
}

/** Explicit, local-kit upgrades; application checks and source migrations remain separate. */
export async function upgradeProject(
  project: string,
  options: UpgradeOptions = {},
): Promise<unknown> {
  const run = options.run ?? runPnpmCommand;
  const read = options.read ?? readPnpm;
  if (options.resume || options.rollback) {
    if (options.artifacts || (options.resume && options.rollback))
      throw new CliError("InvalidInput", "Choose --resume or --rollback without --artifacts");
    const state = await loadUpgradeState(project);
    assertUpgradeIdle(state);
    await verifyUpgradeFiles(project, state);
    await verifyRunner(project);
    if (options.dryRun)
      return {
        project,
        action: options.rollback ? "rollback" : "resume",
        stage: state.stage,
        from: state.from,
        to: state.to,
        changed: state.changes.map((item) => item.path),
        dryRun: true,
        complete: false,
      };
    return runWorker(project, options.rollback === true, run, options.offline === true);
  }
  if (!options.artifacts)
    throw new CliError(
      "InvalidInput",
      "Select a prepared kit with --artifacts <manifest.json>, or choose Upgrade MDK in the console",
    );
  await assertNoOperation(project);
  for (let parent = dirname(resolve(project)); parent !== dirname(parent); parent = dirname(parent))
    if (await readOptional(parent, "pnpm-workspace.yaml"))
      throw new CliError(
        "Conflict",
        "Upgrade requires an independent application outside a parent pnpm workspace",
      );
  const manifestBytes = await readRequired(project, "package.json");
  const manifest = record(parseJson(manifestBytes, "application manifest"), "application manifest");
  if (manifest.name === "mezo-dev-kit")
    throw new CliError("Conflict", "Select an external application to upgrade");
  const workspacePackages = (
    await read(project, ["config", "get", "packages", "--json", "--location", "project"])
  ).trim();
  if (!["", "null", "undefined", "[]"].includes(workspacePackages))
    throw new CliError(
      "Conflict",
      "Multi-package workspace upgrades require application-owned integration",
    );
  const configBytes = await readRequired(project, "mdk.config.json");
  const config = parseConfig(parseJson(configBytes, "application config"));
  const previous = await installedBundle(project);
  const lock = parseLock(parseJson(await readRequired(project, "mdk.lock.json"), "guidance lock"));
  if (lock.bundleId !== previous.id)
    throw new CliError("Integrity", "Installed guidance index and lock differ");
  await inspectPackages(project, previous, config);
  const kit = await readUpgradeKit(resolve(options.artifacts));
  const templateFile = kit.bundle.starter.find((item) => item.path === "package.template.json");
  if (!templateFile) throw new CliError("Incompatible", "Target kit has no pinned package manager");
  const templateBytes = await readRequired(kit.assets, "starter/package.template.json");
  verifyResource(templateBytes, templateFile);
  const packageManager = textValue(
    record(parseJson(templateBytes, "starter"), "starter").packageManager,
    "package manager",
  );
  if (
    !/^pnpm@\d+\.\d+\.\d+$/.test(packageManager) ||
    manifest.packageManager !== packageManager ||
    (await read(project, ["--version"])).trim() !== packageManager.slice(5)
  )
    throw new CliError(
      "Incompatible",
      `Upgrade requires ${packageManager}; migrate the application toolchain explicitly first`,
    );
  const settings = await readOptional(project, "pnpm-workspace.yaml");
  const overrideText = (
    await read(project, ["config", "get", "overrides", "--json", "--location", "project"])
  ).trim();
  const overrides = ["", "null", "undefined"].includes(overrideText)
    ? {}
    : record(parseJson(Buffer.from(overrideText), "overrides"), "overrides");
  const pins = Object.fromEntries(
    kit.artifacts.packages.map((item) => [
      item.name,
      `file:./.mdk/artifacts/${digest(item.name)}-${item.digest}.tgz`,
    ]),
  );
  for (const name of Object.keys(overrides))
    if (name.includes("@mezo-dev-kit/") && !Object.hasOwn(pins, name))
      throw new CliError(
        "Conflict",
        `Unsupported MDK override: ${name}; reconcile it before upgrading`,
      );
  const packages = new Set<string>();
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    if (manifest[field] === undefined) continue;
    const dependencies = record(manifest[field], field);
    for (const name of Object.keys(dependencies)) {
      if (!name.startsWith("@mezo-dev-kit/")) continue;
      if (!pins[name])
        throw new CliError(
          "Incompatible",
          `Target kit no longer supplies ${name}; migrate the application first`,
        );
      packages.add(name);
      dependencies[name] = pins[name];
    }
  }
  if (!packages.has("@mezo-dev-kit/cli"))
    throw new CliError("Incompatible", "Declare the project-local CLI before upgrading");
  for (const id of config.domains) {
    const domain = kit.bundle.domains.find((item) => item.id === id);
    if (!domain)
      throw new CliError("Incompatible", `Target kit no longer supplies selected domain ${id}`);
    for (const name of domain.packages) {
      if (packages.has(name)) continue;
      const dependencies = record(manifest.dependencies ?? {}, "dependencies");
      dependencies[name] = pins[name];
      manifest.dependencies = dependencies;
      packages.add(name);
    }
  }
  let guidance: readonly FileChange[] = [];
  const preview = await synchronizeProject(project, kit.assets, kit.bundle, {
    dryRun: true,
    offline: true,
    previewConfig: config,
    captureChanges: (changes) => {
      guidance = changes;
    },
  });
  const retained = await readOptional(project, ".mdk/artifacts/manifest.json");
  const retainedData = retained
    ? parseArtifactSet(parseJson(retained, "retained artifacts"))
    : null;
  const sameKit =
    retainedData?.bundleId === kit.bundle.id &&
    kit.artifacts.packages.every((item) =>
      retainedData.packages.some((old) => old.name === item.name && old.digest === item.digest),
    ) &&
    Object.entries(pins).every(([name, pin]) => overrides[name] === pin) &&
    jsonText(manifest) === manifestBytes.toString("utf8") &&
    preview.changed.length === 0;
  const result = {
    project,
    from: { bundleId: previous.id, ...previous.source },
    to: { bundleId: kit.bundle.id, ...kit.bundle.source },
    packages: [...packages].sort(),
    changed: sameKit
      ? []
      : [
          "package.json",
          "pnpm-workspace.yaml",
          "pnpm-lock.yaml",
          ".mdk/artifacts/manifest.json",
          ...kit.artifacts.packages.map(
            (item) => `.mdk/artifacts/${digest(item.name)}-${item.digest}.tgz`,
          ),
          ...preview.changed,
        ],
    dryRun: options.dryRun === true,
    complete: sameKit,
    action: "upgrade",
  };
  if (sameKit) {
    const expected = (await fileInventory(kit.root, "console"))
      .filter((item) => !item.path.startsWith("console/node_modules/"))
      .map((item) => ({ ...item, path: `dist/${item.path.slice("console/".length)}` }));
    const current = await realpath(join(project, "node_modules/@mezo-dev-kit/cli"));
    if (jsonText(await fileInventory(current, "dist")) !== jsonText(expected))
      throw new CliError(
        "Integrity",
        "The installed CLI has local changes; reconcile it with the selected kit before upgrading",
      );
  }
  if (options.dryRun || sameKit) return result;
  // Prepare runner, package policy and backups before publishing the operation lock.
  await mkdir(join(project, ".mdk"), { recursive: true });
  const stage = await mkdtemp(join(project, ".mdk/.upgrade-"));
  try {
    await stageUpgradeKit(kit, join(stage, "kit"));
    await loadWorker(join(stage, "kit/runner/package/dist/upgrade-worker.js"));
    const policy = join(stage, "policy");
    await mkdir(policy);
    await atomicWrite(policy, "package.json", manifestBytes);
    await atomicWrite(policy, "pnpm-workspace.yaml", settings ?? Buffer.from("{}\n"));
    await run(policy, [
      "config",
      "set",
      "--location",
      "project",
      "--json",
      "overrides",
      JSON.stringify({ ...overrides, ...pins }),
    ]);
    const changes: (FileChange & { group: "packages" | "guidance" })[] = [];
    const packageFiles = new Map<string, Buffer>();
    packageFiles.set("package.json", Buffer.from(jsonText(manifest)));
    packageFiles.set("pnpm-workspace.yaml", await readRequired(policy, "pnpm-workspace.yaml"));
    packageFiles.set("mdk.config.json", configBytes);
    packageFiles.set("pnpm-lock.yaml", await readRequired(project, "pnpm-lock.yaml"));
    packageFiles.set(
      ".mdk/artifacts/manifest.json",
      Buffer.from(
        jsonText({
          ...kit.artifacts,
          packages: kit.artifacts.packages.map((item) => ({
            ...item,
            path: `${digest(item.name)}-${item.digest}.tgz`,
          })),
        }),
      ),
    );
    for (const item of kit.artifacts.packages)
      packageFiles.set(
        `.mdk/artifacts/${digest(item.name)}-${item.digest}.tgz`,
        await readRequired(join(stage, "kit"), item.path),
      );
    for (const [path, after] of packageFiles)
      changes.push({ path, before: await readOptional(project, path), after, group: "packages" });
    changes.push(...guidance.map((item) => ({ ...item, group: "guidance" as const })));
    // Ensure the application still matches the inspected input, before taking ownership.
    for (const [path, bytes] of [
      ["package.json", manifestBytes],
      ["mdk.config.json", configBytes],
      ["pnpm-workspace.yaml", settings],
    ] as const) {
      const current = await readOptional(project, path);
      if (bytes === null ? current !== null : current === null || digest(current) !== digest(bytes))
        throw new CliError("Conflict", `File changed during upgrade preparation: ${path}`);
    }
    const runnerDigest = digest(
      jsonText(await fileInventory(join(stage, "kit/runner"), "package")),
    );
    // ESM caches by URL: every distinct runner (including its imported modules)
    // needs a distinct directory when one console upgrades the same app again.
    await rename(join(stage, "kit/runner"), join(stage, `kit/runner-${runnerDigest}`));
    const state: UpgradeState = parseUpgradeState({
      formatVersion: 1,
      pid: process.pid,
      stage: "prepared",
      from: previous.id,
      to: kit.bundle.id,
      runnerDigest,
      changes: changes.map((item) => ({
        path: item.path,
        group: item.group,
        before: item.before === null ? null : digest(item.before),
        after: item.after === null ? null : digest(item.after),
      })),
    });
    for (const [index, item] of changes.entries()) {
      if (item.before) await atomicWrite(stage, `before/${index}`, item.before);
      if (item.after && item.group === "packages")
        await atomicWrite(stage, `after/${index}`, item.after);
    }
    await atomicWrite(stage, "state.json", Buffer.from(jsonText(state)));
    await assertNoOperation(project);
    await verifyUpgradeFiles(project, state);
    await rename(stage, await containedPath(project, upgradeDirectory));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  await runWorker(project, false, run, options.offline === true);
  return { ...result, complete: true };
}

async function runWorker(
  project: string,
  rollback: boolean,
  run: RunPnpm,
  offline: boolean,
): Promise<unknown> {
  // The selected kit is executable code, like its CLI installation. Its archive was
  // verified and extracted before any dependency replacement; no import points into the app's node_modules.
  try {
    const apply = await loadWorker(await verifyRunner(project));
    return await apply(project, { rollback, offline, run });
  } catch (cause) {
    if (await readOptional(project, `${upgradeDirectory}/state.json`)) {
      const state = await loadUpgradeState(project);
      if (state.pid === process.pid) await saveUpgradeState(project, { ...state, pid: 0 });
    }
    // The staged kit has its own Error subclasses. Normalize only the known
    // protocol vocabulary so the caller keeps structured diagnostics/cancellation.
    if (cause instanceof Error && cause.name === "ConsoleCancelled") throw new ConsoleCancelled();
    if (cause instanceof Error && "code" in cause) {
      const code = cause.code;
      if (
        code === "InvalidInput" ||
        code === "Incompatible" ||
        code === "Conflict" ||
        code === "Unavailable" ||
        code === "Integrity" ||
        code === "RecoveryRequired"
      )
        throw new CliError(code, cause.message, { cause });
    }
    throw cause;
  }
}

async function verifyRunner(project: string): Promise<string> {
  const state = await loadUpgradeState(project);
  const runner = `${upgradeDirectory}/kit/runner-${state.runnerDigest}`;
  const path = await containedPath(project, `${runner}/package/dist/upgrade-worker.js`);
  if (
    digest(jsonText(await fileInventory(join(project, runner), "package"))) !== state.runnerDigest
  )
    throw new CliError(
      "Integrity",
      "The staged upgrade runner has changed; restore it from the selected trusted kit before recovery",
    );
  return path;
}

type UpgradeWorker = (
  project: string,
  options: { rollback: boolean; offline: boolean; run: RunPnpm },
) => Promise<unknown>;

async function loadWorker(path: string): Promise<UpgradeWorker> {
  const worker: unknown = await import(pathToFileURL(path).href);
  const exports = record(worker, "upgrade runner");
  if (exports.upgradeWorkerVersion !== 1 || typeof exports.applyUpgrade !== "function")
    throw new CliError("Incompatible", "This kit has an unsupported upgrade runner");
  // Runtime proof above establishes the callable boundary; its result remains unknown.
  return exports.applyUpgrade as UpgradeWorker;
}
