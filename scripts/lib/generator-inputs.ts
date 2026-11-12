import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

// The generator's executed reads own this metadata; there is no second input list.
const activeInputs = new AsyncLocalStorage<Map<string, string>>();

export async function readGeneratorInput(path: string): Promise<Buffer> {
  const bytes = await readFile(path);
  const inputs = activeInputs.getStore();
  if (inputs) {
    const key = resolve(path);
    const digest = createHash("sha256").update(bytes).digest("hex");
    const prior = inputs.get(key);
    if (prior !== undefined && prior !== digest) throw new Error("Input changed during collection");
    inputs.set(key, digest);
  }
  return bytes;
}

/** Reuse read tracing for offline evidence-input snapshots without writing a manifest. */
export async function collectInputFiles<T>(
  action: () => Promise<T>,
): Promise<{ value: T; inputs: { path: string; sha256: string }[] }> {
  const paths = new Map<string, string>();
  const value = await activeInputs.run(paths, action);
  return {
    value,
    inputs: [...paths]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, sha256]) => ({ path, sha256 })),
  };
}

/** Capture only executed knowledge/file reads; imports and unexecuted branches remain unmodeled. */
export async function withGeneratorInputs(
  root: string,
  id: string,
  output: string,
  check: boolean,
  generate: () => Promise<void>,
): Promise<void> {
  if (!/^[a-z][a-z-]*$/.test(id)) throw new Error("Invalid generator input identity");
  const collected = await collectInputFiles(generate);
  const paths = collected.inputs
    .map(({ path }) => {
      const local = relative(root, path).split(sep).join("/");
      if (!local || local === ".." || local.startsWith("../"))
        throw new Error("Generator input escapes repository");
      return local;
    })
    .sort();
  const content = `${JSON.stringify({ output, inputs: paths }, null, 2)}\n`;
  const directory = resolve(root, "scripts/generated/input-dependencies");
  const path = resolve(directory, `${id}.json`);
  if (check) {
    if ((await readFile(path, "utf8")) !== content)
      throw new Error(`Generator input dependencies drifted: ${id}`);
  } else {
    await mkdir(directory, { recursive: true });
    await writeFile(path, content);
  }
}
