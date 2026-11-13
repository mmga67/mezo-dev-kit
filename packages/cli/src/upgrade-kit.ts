import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename, dirname, join } from "node:path";
import { mkdir } from "node:fs/promises";
import { digest, jsonText, parseArtifactSet, safePath } from "./contracts.ts";
import type { ArtifactSet, ReferenceBundle } from "./contracts.ts";
import { CliError } from "./errors.ts";
import { atomicWrite, parseJson, readRequired } from "./filesystem.ts";
import { loadBundle, verifyResource } from "./references.ts";

const execute = promisify(execFile);
export interface UpgradeKit {
  readonly root: string;
  readonly assets: string;
  readonly artifacts: ArtifactSet;
  readonly bundle: ReferenceBundle;
  readonly cli: ArtifactSet["packages"][number];
}

/** A complete, explicitly selected private kit supplies both executable and guidance identity. */
export async function readUpgradeKit(manifest: string): Promise<UpgradeKit> {
  const root = dirname(manifest);
  const artifacts = parseArtifactSet(
    parseJson(await readRequired(root, basename(manifest)), "artifact manifest"),
  );
  const cli = artifacts.packages.find((item) => item.name === "@mezo-dev-kit/cli");
  if (!cli) throw new CliError("Incompatible", "Upgrade requires a complete kit including its CLI");
  for (const item of artifacts.packages) verifyResource(await readRequired(root, item.path), item);
  const assets = join(root, "console/assets");
  const bundle = await loadBundle(assets);
  if (bundle.id !== artifacts.bundleId)
    throw new CliError("Incompatible", "Kit and reference bundle differ");
  for (const pkg of bundle.packages)
    if (!artifacts.packages.some((item) => item.name === pkg.name && item.version === pkg.version))
      throw new CliError("Incompatible", `Kit is missing ${pkg.name}`);
  if (artifacts.packages.length !== bundle.packages.length + 1)
    throw new CliError("Incompatible", "Kit contains packages outside its declared bundle");
  // Read the bundled identity without extraction: dry runs never create temporary files.
  const archive = join(root, cli.path);
  const packed = await tar(["-xOzf", archive, "package/dist/assets/bundle.json"]);
  if (digest(packed) !== digest(await readRequired(assets, "bundle.json")))
    throw new CliError("Integrity", "CLI archive and kit reference assets differ");
  const inventory = (await tar(["-tzf", archive])).toString("utf8").split("\n").filter(Boolean);
  const entries = new Set<string>();
  for (const entry of inventory) {
    if (!entry.startsWith("package/"))
      throw new CliError("Integrity", "Archive entry outside package root");
    const path = entry.slice(8).replace(/\/$/, "");
    if (!path) continue;
    safePath(path);
    if (entries.has(path)) throw new CliError("Integrity", "Duplicate archive path");
    entries.add(path);
  }
  const types = (await tar(["-tvzf", archive])).toString("utf8").trim().split("\n");
  if (types.some((line) => !line.startsWith("-") && !line.startsWith("d")))
    throw new CliError(
      "Integrity",
      "Upgrade runner archives must contain only regular files and directories",
    );
  if (!entries.has("dist/upgrade-worker.js"))
    throw new CliError("Incompatible", "This kit predates project upgrades; select a current kit");
  return { root, assets, artifacts, bundle, cli };
}

async function tar(args: readonly string[]): Promise<Buffer> {
  try {
    const result = await execute("tar", [...args], {
      encoding: "buffer",
      timeout: 60000,
      maxBuffer: 32 * 1024 * 1024,
    });
    return result.stdout;
  } catch (cause) {
    throw new CliError(
      "Unavailable",
      "Could not read the private CLI archive. Check the kit and tar installation.",
      { cause },
    );
  }
}

/** Copy verified bytes before unpacking, keeping the running upgrader outside node_modules. */
export async function stageUpgradeKit(kit: UpgradeKit, target: string): Promise<void> {
  await mkdir(target, { recursive: true });
  for (const item of kit.artifacts.packages) {
    const bytes = await readRequired(kit.root, item.path);
    verifyResource(bytes, item);
    await atomicWrite(target, item.path, bytes);
  }
  await atomicWrite(target, "manifest.json", Buffer.from(jsonText(kit.artifacts)));
  const runner = join(target, "runner");
  await mkdir(runner);
  await tar(["-xzf", join(target, kit.cli.path), "--no-same-owner", "-C", runner]);
}
