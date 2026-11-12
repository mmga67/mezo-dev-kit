import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadKnowledgeReference } from "./knowledge-reference.ts";
import { object, objects, text } from "./json.ts";
import { generateNativeAssetProfiles } from "./native-asset-generation.ts";
import { keccak256 } from "../../packages/evm/src/index.ts";

/** Bound private pool eligibility to retained native/source and factory observations. */
export async function nativePoolModel(root: string): Promise<{
  digest: string;
  pairs: readonly Record<string, unknown>[];
}> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const loaded = await loadKnowledgeReference(root, reference),
      bytes = await readFile(loaded.path);
    if (expected !== undefined)
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected);
    digest.update(bytes);
    return object(loaded.value, "native pool input");
  }
  const profile = await load({
    moduleId: "protocols/pools",
    resourceId: "pools-native-asset-workflows",
  });
  assert.equal(profile.status, "candidate");
  assert.equal(profile.supportStatus, "proposed");
  assert.equal(profile.reviewStatus, "pending-qualified-review");
  const native = await generateNativeAssetProfiles(root);
  digest.update(native.digest);
  const musd = await load({
    moduleId: "contracts",
    resourceId: "contract-deployments",
    recordId: "musd.token@mezo-mainnet",
  });
  const addresses = new Map(native.records.map((row) => [row.asset, row.tokenAddress]));
  addresses.set("musd", musd.address);
  const evidence = await load(profile.observationReference, profile.observationSha256),
    source = await load(profile.sourceReference, profile.sourceSha256),
    upstream = await load(source.sourceReference),
    deployment = object(source.deployment, "router deployment"),
    metadata = object(JSON.parse(text(deployment.metadata, "metadata")), "metadata");
  // Source commit/metadata binding supplements the existing reproduced Router runtime owner.
  assert.equal(source.commit, upstream.commit);
  const sources = object(metadata.sources, "metadata sources"),
    matchingSource = Object.values(sources)
      .map((value) => object(value, "source"))
      .find((row) => row.keccak256 === source.sourceKeccak256);
  assert.ok(matchingSource);
  assert.equal(
    keccak256(`0x${Buffer.from(text(source.content, "router source")).toString("hex")}`),
    source.sourceKeccak256,
  );
  const observed = objects(evidence.observations, "observations").flatMap((row) =>
    objects(row.results, "results"),
  );
  const pairs = objects(profile.pairs, "pairs");
  assert.equal(pairs.length, 4);
  const unique = new Set<string>();
  for (const pair of pairs) {
    assert.ok(Array.isArray(pair.assets) && pair.assets.length === 2);
    const assets = pair.assets.map((asset) => addresses.get(asset));
    assert.ok(assets.every((address) => typeof address === "string") && assets[0] !== assets[1]);
    assert.ok(pair.assets.includes("btc") || pair.assets.includes("mezo"));
    const key = JSON.stringify(pair);
    assert.ok(!unique.has(key));
    unique.add(key);
    assert.ok(
      observed.some((row) => {
        const snapshot = object(row.snapshot, "snapshot"),
          observedKey = object(snapshot.key, "pool key");
        return (
          row.family === pair.family &&
          observedKey.token0 === assets[0] &&
          observedKey.token1 === assets[1] &&
          (pair.family === "basic"
            ? pair.stable === false && observedKey.stable === false
            : pair.family === "concentrated" &&
              Number.isInteger(pair.tickSpacing) &&
              observedKey.tickSpacing === pair.tickSpacing)
        );
      }),
      "native pair lacks factory observation",
    );
  }
  assert.equal(object(profile.execution, "execution").value, "0");
  return { digest: digest.digest("hex"), pairs };
}
