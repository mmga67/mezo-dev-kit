import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { contextDigest } from "./context-files.ts";

export type ContextTraceSummary = Record<string, boolean | number | null>;

/** Coverage only: never copy retrieved values, excerpts or source payloads into a trace. */
export function summarizeContextResult(value: unknown): ContextTraceSummary {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const result: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  const summary: ContextTraceSummary = {};
  for (const key of [
    "complete",
    "nextOffset",
    "nextStart",
    "totalMatches",
    "totalSelections",
    "total",
    "returnedLines",
    "totalLines",
    "hasErrors",
  ]) {
    const field = result[key];
    if (field === null || typeof field === "number" || typeof field === "boolean")
      summary[key] = field;
  }
  if (Array.isArray(result.results)) summary.returnedMatches = result.results.length;
  if (Array.isArray(result.items)) {
    summary.failedSelections = result.items.filter(
      (item: unknown) => typeof item === "object" && item !== null && "error" in item,
    ).length;
    summary.returnedSelections = result.items.length - summary.failedSelections;
  }
  return summary;
}

async function prepareTraceDirectory(root: string, path: string): Promise<void> {
  if (
    !/^local\/(?:research\/[^/]+|task-[0-9]+|scratch\/[^/]+)\/.+\.jsonl$/.test(path) ||
    path.split(/[\\/]/).some((part) => !part || part === ".." || part.startsWith("."))
  )
    throw new Error(
      "Trace must be a .jsonl file under local/research/<purpose>, local/task-NNN or local/scratch/<purpose>",
    );
  let current = resolve(root);
  for (const part of dirname(path).split("/")) {
    current = resolve(current, part);
    try {
      await mkdir(current);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    }
    const info = await lstat(current);
    if (info.isSymbolicLink() || !info.isDirectory())
      throw new Error("Trace directory must not contain symlinks or non-directories");
  }
}

export interface ContextTraceOutputArtifact {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** Opt-in exact emitted streams, separate from the timeline; never replace an artifact. */
export async function writeContextTraceOutput(
  root: string,
  tracePath: string,
  eventId: string,
  output: Readonly<{ stdout: string; stderr: string }>,
): Promise<ContextTraceOutputArtifact> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(eventId))
    throw new Error("Output artifact requires a UUID event identity");
  const content = `${JSON.stringify(output)}\n`;
  const bytes = Buffer.byteLength(content);
  if (bytes > 1024 * 1024) throw new Error("Trace output artifact exceeds 1 MiB");
  await prepareTraceDirectory(root, tracePath);
  const path = `${dirname(tracePath)}/context-output-${eventId}.json`;
  const handle = await open(
    resolve(root, path),
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await handle.writeFile(content);
  } finally {
    await handle.close();
  }
  return { path, bytes, sha256: contextDigest(content) };
}

/** Explicit local evidence only. Never overwrite source or follow symlinks. */
export async function appendContextTrace(
  root: string,
  path: string,
  event: unknown,
): Promise<void> {
  await prepareTraceDirectory(root, path);
  const handle = await open(
    resolve(root, path),
    constants.O_WRONLY |
      constants.O_APPEND |
      constants.O_CREAT |
      constants.O_NOFOLLOW |
      constants.O_NONBLOCK,
    0o600,
  );
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1)
      throw new Error("Trace target must be a regular file with one link");
    await handle.writeFile(`${JSON.stringify(event)}\n`);
  } finally {
    await handle.close();
  }
}
