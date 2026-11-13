import { createHash } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

export const maxContextFileBytes = 32 * 1024 * 1024;

interface ReadSnapshot {
  files: Map<string, { root: string; path: string; contents: string }>;
  hits: number;
}
const snapshots = new AsyncLocalStorage<ReadSnapshot>();

/** Reuse bytes within one invocation, then reject concurrent changes before returning. */
export async function withContextSnapshot<T>(
  action: () => Promise<T>,
): Promise<{ value: T; snapshotFiles: number; reusedReads: number; verificationReads: number }> {
  const snapshot: ReadSnapshot = { files: new Map(), hits: 0 };
  return snapshots.run(snapshot, async () => {
    const value = await action();
    for (const file of snapshot.files.values()) {
      if ((await readUncached(file.root, file.path)) !== file.contents)
        throw new Error(`Context changed during retrieval: ${file.path}; retry the selection`);
    }
    return {
      value,
      snapshotFiles: snapshot.files.size,
      reusedReads: snapshot.hits,
      verificationReads: snapshot.files.size,
    };
  });
}

/** Read local inputs without following symlinks or hiding access/integrity failures. */
export async function readContextFile(
  root: string,
  path: string,
  optional = false,
): Promise<string | undefined> {
  const snapshot = snapshots.getStore();
  const key = JSON.stringify([resolve(root), path]);
  const cached = snapshot?.files.get(key);
  if (cached && snapshot) {
    snapshot.hits++;
    return cached.contents;
  }
  const contents = await readUncached(root, path, optional);
  if (contents !== undefined) snapshot?.files.set(key, { root, path, contents });
  return contents;
}

async function readUncached(
  root: string,
  path: string,
  optional = false,
): Promise<string | undefined> {
  const base = resolve(root);
  const target = resolve(base, path);
  const local = relative(base, target);
  if (!local || isAbsolute(local) || local === ".." || local.startsWith(`..${sep}`))
    throw new Error("Context path must remain inside its repository/store");
  const parts = local.split(sep);
  let current = base;
  for (const [index, part] of parts.entries()) {
    current = resolve(current, part);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      if (optional && error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error(`Context path contains a symlink: ${local}`);
    if (index < parts.length - 1 && !info.isDirectory())
      throw new Error(`Context ancestor is not a directory: ${local}`);
    if (index === parts.length - 1 && (!info.isFile() || info.size > maxContextFileBytes))
      throw new Error(
        `Context input must be a file of at most ${maxContextFileBytes} bytes: ${local}`,
      );
  }
  return readFile(target, "utf8");
}

export function contextDigest(contents: string): string {
  return createHash("sha256").update(contents).digest("hex");
}

/** Shared scope for discovered contributor docs/code; private records require their own reader. */
export function assertContextPath(path: string): void {
  if (
    (!/^(?:docs|packages|scripts|agents|knowledge)\//.test(path) && !/^[A-Z_]+\.md$/.test(path)) ||
    path.split(/[\\/]/).some((part) => !part || part === ".." || part.startsWith(".")) ||
    path.startsWith("docs/reviews/")
  )
    throw new Error("Private/traversal paths are outside contributor file scope");
}
