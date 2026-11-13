import { rm } from "node:fs/promises";
import { digest, jsonText, record, arrayValue, safePath, textValue } from "./contracts.ts";
import { CliError } from "./errors.ts";
import { atomicWrite, containedPath, parseJson, readOptional, readRequired } from "./filesystem.ts";

export const upgradeDirectory = ".mdk/upgrade";
export interface UpgradeChange {
  readonly path: string;
  readonly before: string | null;
  readonly after: string | null;
  readonly group: "packages" | "guidance";
}
export interface UpgradeState {
  readonly formatVersion: 1;
  readonly pid: number;
  readonly stage: "prepared" | "installing" | "guidance" | "restoring" | "complete";
  readonly from: string;
  readonly to: string;
  readonly runnerDigest: string;
  readonly changes: readonly UpgradeChange[];
}

function hash(value: unknown): string | null {
  if (value === null) return null;
  const result = textValue(value, "file digest");
  if (!/^[a-f0-9]{64}$/.test(result)) throw new CliError("Integrity", "Invalid upgrade digest");
  return result;
}
export function parseUpgradeState(value: unknown): UpgradeState {
  const data = record(value, "upgrade state");
  if (
    Object.keys(data).some(
      (key) =>
        !["formatVersion", "pid", "stage", "from", "to", "runnerDigest", "changes"].includes(key),
    )
  )
    throw new CliError("Integrity", "Unknown upgrade state field");
  if (
    data.formatVersion !== 1 ||
    typeof data.pid !== "number" ||
    !Number.isSafeInteger(data.pid) ||
    data.pid < 0
  )
    throw new CliError("Integrity", "Invalid upgrade owner");
  const stage = data.stage;
  if (
    stage !== "prepared" &&
    stage !== "installing" &&
    stage !== "guidance" &&
    stage !== "restoring" &&
    stage !== "complete"
  )
    throw new CliError("Integrity", "Unknown upgrade stage");
  const changes = arrayValue(data.changes, "upgrade changes").map((value): UpgradeChange => {
    const item = record(value, "upgrade change");
    if (Object.keys(item).some((key) => !["path", "before", "after", "group"].includes(key)))
      throw new CliError("Integrity", "Unknown upgrade change field");
    const path = safePath(item.path);
    const group = item.group;
    const packagePath =
      [
        "package.json",
        "pnpm-workspace.yaml",
        "pnpm-lock.yaml",
        "mdk.config.json",
        ".mdk/artifacts/manifest.json",
      ].includes(path) || /^\.mdk\/artifacts\/[a-f0-9-]+\.tgz$/.test(path);
    const guidancePath =
      path === "mdk.lock.json" ||
      path.startsWith(".mdk/reference/") ||
      /^\.(?:agents|claude)\/skills\/mdk-[a-z0-9-]+\/.+/.test(path);
    if ((group !== "packages" || !packagePath) && (group !== "guidance" || !guidancePath))
      throw new CliError("Integrity", "Upgrade state claims an application-owned path");
    return { path, group, before: hash(item.before), after: hash(item.after) };
  });
  if (new Set(changes.map((item) => item.path)).size !== changes.length || changes.length > 20000)
    throw new CliError("Integrity", "Duplicate or excessive upgrade paths");
  const runnerDigest = hash(data.runnerDigest);
  const from = hash(data.from),
    to = hash(data.to);
  if (!runnerDigest || !from || !to) throw new CliError("Integrity", "Missing upgrade identity");
  return {
    formatVersion: 1,
    pid: data.pid,
    stage,
    from,
    to,
    runnerDigest,
    changes,
  };
}

export async function loadUpgradeState(project: string): Promise<UpgradeState> {
  return parseUpgradeState(
    parseJson(await readRequired(project, `${upgradeDirectory}/state.json`), "upgrade state"),
  );
}
export async function saveUpgradeState(project: string, state: UpgradeState): Promise<void> {
  await atomicWrite(
    project,
    `${upgradeDirectory}/state.json`,
    Buffer.from(jsonText(parseUpgradeState(state))),
  );
}
export function assertUpgradeIdle(state: UpgradeState): void {
  if (state.pid === 0) return;
  try {
    process.kill(state.pid, 0);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ESRCH")
      return;
    throw error;
  }
  throw new CliError(
    "Conflict",
    "An upgrade process is active; wait for it to exit before recovery",
  );
}
export async function verifyUpgradeFiles(project: string, state: UpgradeState): Promise<void> {
  for (const item of state.changes) {
    const bytes = await readOptional(project, item.path);
    const current = bytes === null ? null : digest(bytes);
    if (current !== item.before && current !== item.after)
      throw new CliError(
        "Conflict",
        `Upgrade would overwrite an unrecorded edit: ${item.path}. Preserve the edit and reconcile it with the saved upgrade state.`,
      );
  }
}
export async function restoreUpgradeFiles(project: string, state: UpgradeState): Promise<void> {
  await verifyUpgradeFiles(project, state);
  // Validate every backup before the first restoration write.
  for (const [index, item] of state.changes.entries()) {
    if (
      item.before !== null &&
      digest(await readRequired(project, `${upgradeDirectory}/before/${index}`)) !== item.before
    )
      throw new CliError("Integrity", "Upgrade backup differs from its recorded digest");
  }
  for (const [index, item] of state.changes.entries()) {
    await verifyUpgradeFiles(project, { ...state, changes: [item] });
    if (item.before === null) {
      const current = await readOptional(project, item.path);
      if (current) await rm(await containedPath(project, item.path));
    } else {
      const bytes = await readRequired(project, `${upgradeDirectory}/before/${index}`);
      if (digest(bytes) !== item.before)
        throw new CliError("Integrity", "Upgrade backup differs from its recorded digest");
      await atomicWrite(project, item.path, bytes);
    }
  }
}
