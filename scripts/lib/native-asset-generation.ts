import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadKnowledgeReference } from "./knowledge-reference.ts";
import { object, objects } from "./json.ts";
import { validateNativeAssetEvidence } from "../../packages/contracts/tools/native-asset-evidence.ts";

const hash = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Derive candidate metadata without broadening the Native bridge token profile or operation set. */
export async function generateNativeAssetProfiles(root: string): Promise<{
  digest: string;
  records: readonly Record<string, unknown>[];
}> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const result = await loadKnowledgeReference(root, reference);
    const bytes = await readFile(result.path);
    if (expected !== undefined)
      assert.equal(hash(bytes), expected, "native asset evidence digest changed");
    digest.update(bytes);
    return result.value;
  }
  const profile = object(
    await load({ moduleId: "contracts", resourceId: "native-asset-runtime" }),
    "profile",
  );
  const source = await load(profile.sourceReference, profile.sourceSha256);
  const observation = await load(profile.observationReference, profile.observationSha256);
  const btc = objects(profile.records, "records").find((row) => row.asset === "btc");
  assert.ok(btc);
  const btcRuntime = await load(btc.runtimeReference);
  return {
    digest: digest.digest("hex"),
    records: validateNativeAssetEvidence({ profile, source, observation, btcRuntime }),
  };
}
