import { realpath, rm } from "node:fs/promises";
import { join } from "node:path";
import { digest, jsonText, parseArtifactSet, parseConfig, record } from "./contracts.ts";
import { CliError } from "./errors.ts";
import {
  atomicWrite,
  containedPath,
  fileInventory,
  parseJson,
  readOptional,
  readRequired,
} from "./filesystem.ts";
import { loadBundle, installedBundle, verifyResource } from "./references.ts";
import { inspectPackages } from "./project.ts";
import { synchronizeProject } from "./setup.ts";
import { recoverChanges } from "./transactions.ts";
import {
  assertUpgradeIdle,
  loadUpgradeState,
  restoreUpgradeFiles,
  saveUpgradeState,
  upgradeDirectory,
  verifyUpgradeFiles,
} from "./upgrade-state.ts";
import type { RunPnpm } from "./console-process.ts";

/** Private handoff protocol; selected kits must explicitly support this version. */
export const upgradeWorkerVersion = 1;

/** Runs from the staged CLI, independently of the application's replaced node_modules. */
export async function applyUpgrade(
  project: string,
  options: { readonly run: RunPnpm; readonly offline: boolean; readonly rollback: boolean },
): Promise<{ readonly complete: true; readonly rolledBack: boolean }> {
  let state = await loadUpgradeState(project);
  if (state.pid !== process.pid) assertUpgradeIdle(state);
  await verifyUpgradeFiles(project, state);
  const rollback = options.rollback || state.stage === "restoring";
  state = { ...state, pid: process.pid, stage: rollback ? "restoring" : state.stage };
  await saveUpgradeState(project, state);
  const root = join(project, upgradeDirectory, "kit");
  const runner = join(root, `runner-${state.runnerDigest}`, "package");
  const assets = join(runner, "dist/assets");
  try {
    const bundle = await loadBundle(assets);
    if (bundle.id !== state.to)
      throw new CliError("Integrity", "Staged upgrade bundle differs from the recovery state");
    // The guidance journal has its own before/after proof. Restore it before
    // retrying synchronization or restoring package state.
    if (await readOptional(project, ".mdk/operation/journal.json")) await recoverChanges(project);
    if (rollback) {
      await restoreUpgradeFiles(project, state);
      await options.run(project, [
        "install",
        "--frozen-lockfile",
        "--ignore-scripts",
        ...(options.offline ? ["--offline"] : []),
      ]);
      const config = parseConfig(
        parseJson(await readRequired(project, "mdk.config.json"), "config"),
      );
      const old = await installedBundle(project);
      if (old.id !== state.from)
        throw new CliError(
          "Integrity",
          "Restored reference bundle differs from the original installation",
        );
      await inspectPackages(project, old, config);
    } else {
      const artifacts = parseArtifactSet(
        parseJson(await readRequired(root, "manifest.json"), "kit manifest"),
      );
      if (artifacts.bundleId !== state.to)
        throw new CliError("Integrity", "Staged artifacts differ from the target bundle");
      for (const item of artifacts.packages)
        verifyResource(await readRequired(root, item.path), item);
      for (const [index, item] of state.changes.entries()) {
        if (item.group !== "packages" || item.path === "pnpm-lock.yaml") continue;
        const bytes = await readRequired(project, `${upgradeDirectory}/after/${index}`);
        if (digest(bytes) !== item.after)
          throw new CliError(
            "Integrity",
            "Prepared package change differs from its recorded digest",
          );
        await atomicWrite(project, item.path, bytes);
      }
      state = { ...state, stage: "installing" };
      await saveUpgradeState(project, state);
      try {
        await options.run(project, [
          "install",
          "--no-frozen-lockfile",
          "--ignore-scripts",
          ...(options.offline ? ["--offline"] : []),
        ]);
      } finally {
        // pnpm owns the lockfile output. Capture success and ordinary failures;
        // a hard-killed process with unrecorded bytes requires explicit reconciliation.
        const bytes = await readOptional(project, "pnpm-lock.yaml");
        state = {
          ...state,
          changes: state.changes.map((item) =>
            item.path === "pnpm-lock.yaml"
              ? { ...item, after: bytes === null ? null : digest(bytes) }
              : item,
          ),
        };
        await saveUpgradeState(project, state);
      }
      await verifyUpgradeFiles(project, state);
      const config = parseConfig(
        parseJson(await readRequired(project, "mdk.config.json"), "config"),
      );
      await inspectPackages(project, bundle, config);
      const installedCli = await realpath(join(project, "node_modules/@mezo-dev-kit/cli"));
      const installedManifest = record(
        parseJson(await readRequired(installedCli, "package.json"), "CLI manifest"),
        "CLI manifest",
      );
      const cli = artifacts.packages.find((item) => item.name === "@mezo-dev-kit/cli");
      if (
        !cli ||
        installedManifest.name !== cli.name ||
        installedManifest.version !== cli.version ||
        jsonText(await fileInventory(installedCli, "dist")) !==
          jsonText(await fileInventory(runner, "dist"))
      )
        throw new CliError(
          "Incompatible",
          "Installed CLI differs from the selected upgrade runner",
        );
      state = { ...state, stage: "guidance" };
      await saveUpgradeState(project, state);
      await synchronizeProject(project, assets, bundle, { offline: true, upgrade: true });
      await synchronizeProject(project, assets, bundle, {
        offline: true,
        upgrade: true,
        locked: true,
        check: true,
      });
    }
    if (!rollback) {
      state = { ...state, stage: "complete" };
      await saveUpgradeState(project, state);
    }
    await rm(await containedPath(project, upgradeDirectory), { recursive: true });
    return { complete: true, rolledBack: rollback };
  } catch (cause) {
    await saveUpgradeState(project, { ...state, pid: 0 });
    if (cause instanceof Error && cause.name === "ConsoleCancelled") throw cause;
    throw new CliError(
      "RecoveryRequired",
      "Upgrade stopped; completed work and backups are retained. Preview mdk upgrade --resume --dry-run or mdk upgrade --rollback --dry-run. If the local CLI is unavailable, use the checkout or the portable kit console.",
      { cause },
    );
  }
}
