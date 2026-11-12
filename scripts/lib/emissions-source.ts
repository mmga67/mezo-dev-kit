import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { object, objects, text } from "./json.ts";
import { loadKnowledgeReference } from "./knowledge-reference.ts";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  return value;
}

/** Reuse the exact retained reproduction digest; retaining sources grants no new support. */
export async function validateEmissionSources(root: string): Promise<string> {
  const source = await loadKnowledgeReference(root, {
    moduleId: "contracts",
    resourceId: "emissions-distribution-sources",
  });
  const rows = objects(object(source.document, "emission sources").records, "source records");
  const ids = [
    "incentives.mezo-chain-splitter",
    "incentives.mezo-ecosystem-splitter",
    "incentives.mezo-minter",
  ];
  if (rows.length !== ids.length || new Set(rows.map((row) => row.contractId)).size !== ids.length)
    throw new Error("emission source scope differs");
  const digest = createHash("sha256").update(await readFile(source.path));
  for (const id of ids) {
    const row = rows.find((row) => row.contractId === id);
    if (!row) throw new Error(`missing source ${id}`);
    const loaded = await loadKnowledgeReference(root, row.evidenceReference);
    digest.update(await readFile(loaded.path));
    const evidence = object(loaded.value, "reproduction evidence");
    const bundle = object(row.bundle, "source bundle");
    text(bundle.filePath, "main source path");
    text(bundle.sourceCode, "main source");
    const paths = [bundle.filePath];
    for (const part of objects(bundle.additionalSources, "additional sources")) {
      paths.push(text(part.file_path, "source path"));
      text(part.source_code, "source content");
    }
    if (new Set(paths).size !== paths.length || evidence.deploymentId !== `${id}@mezo-mainnet`)
      throw new Error("emission source identity differs");
    const actual = createHash("sha256")
      .update(JSON.stringify(canonicalize(bundle)))
      .digest("hex");
    if (
      actual !== row.sourceBundleSha256 ||
      actual !== object(evidence.reproduction, "reproduction").sourceBundleSha256
    )
      throw new Error(`emission source digest differs: ${id}`);
  }
  return digest.digest("hex");
}
