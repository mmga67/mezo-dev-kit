import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { validateEmissionSources } from "../lib/emissions-source.ts";
import { loadKnowledgeReference } from "../lib/knowledge-reference.ts";
import { object, objects } from "../lib/json.ts";
const root = fileURLToPath(new URL("../../", import.meta.url));
test("retained splitter/minter bundles reproduce the existing canonical source digests", async () => {
  expect(await validateEmissionSources(root)).toMatch(/^[a-f0-9]{64}$/);
});
test.for(["source", "digest", "duplicate", "evidence"] as const)(
  "emissions generation rejects altered %s",
  async (kind) => {
    const scratch = await mkdtemp(join(tmpdir(), "mdk-emission-sources-"));
    try {
      const loaded = await loadKnowledgeReference(root, {
        moduleId: "contracts",
        resourceId: "emissions-distribution-sources",
      });
      const catalog = object(loaded.document, "sources"),
        rows = objects(catalog.records, "records"),
        first = rows[0];
      if (!first) throw new Error("missing source");
      const evidence = await loadKnowledgeReference(root, first.evidenceReference);
      for (const path of [loaded.indexPath, loaded.path, evidence.path]) {
        const target = join(scratch, relative(root, path));
        await mkdir(dirname(target), { recursive: true });
        await copyFile(path, target);
      }
      if (kind === "source") object(first.bundle, "bundle").sourceCode = "changed source";
      if (kind === "digest") first.sourceBundleSha256 = "0".repeat(64);
      if (kind === "duplicate") rows[1] = first;
      if (kind === "evidence") {
        const target = join(scratch, relative(root, evidence.path));
        const document = object(JSON.parse(await readFile(target, "utf8")), "evidence");
        const row = objects(document.observations, "observations").find(
          (value) => value.deploymentId === `${String(first.contractId)}@mezo-mainnet`,
        );
        if (!row) throw new Error("missing observation");
        object(row.reproduction, "reproduction").sourceBundleSha256 = "0".repeat(64);
        await writeFile(target, JSON.stringify(document));
      }
      await writeFile(
        join(scratch, relative(root, loaded.path)),
        JSON.stringify({ ...catalog, records: rows }),
      );
      await expect(validateEmissionSources(scratch)).rejects.toThrow();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  },
);
