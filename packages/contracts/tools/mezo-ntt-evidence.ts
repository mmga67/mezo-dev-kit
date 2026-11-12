import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseAddress, parseHash32, parseHexData, parseUint } from "@mezo-dev-kit/evm";
import { loadKnowledgeReference } from "../../../scripts/lib/knowledge-reference.ts";
import { object, objects, text, values } from "../../../scripts/lib/json.ts";

const sha = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
const abiIdentity = (abi: unknown) =>
  objects(abi, "ABI")
    .map((e) => JSON.stringify(canonical(e)))
    .sort();
interface MezoNttEndpoint {
  networkId: string;
  wormholeChainId: number;
  managerId: string;
  transceiverId: string;
  token: string;
  tokenCodeSha256: string;
  decimals: number;
  mode: number;
  tokenPermissionAbi: Record<string, unknown>[];
}
/** Bind the private MEZO profile to its own accepted roots and retained two-chain evidence. */
export async function validateMezoNttEvidence(root: string): Promise<{
  digest: string;
  routes: { id: string; source: MezoNttEndpoint; destination: MezoNttEndpoint }[];
}> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const loaded = await loadKnowledgeReference(root, reference);
    const bytes = await readFile(loaded.path);
    if (expected !== undefined)
      assert.equal(sha(bytes), expected, "MEZO NTT artifact digest differs");
    digest.update(bytes);
    return loaded.value;
  }
  const ref = (resourceId: string) => ({ moduleId: "contracts", resourceId });
  const profile = object(
    await load({ moduleId: "workflows/bridges", resourceId: "mezo-ntt-private-routes" }),
    "profile",
  );
  assert.equal(profile.status, "verified");
  assert.equal(profile.supportStatus, "proposed");
  assert.equal(profile.reviewStatus, "pending-qualified-review");
  const admission = object(await load(profile.deploymentEvidenceReference), "admission");
  assert.equal(admission.reviewStatus, "accepted");
  assert.equal(admission.supportStatus, "none");
  for (const artifact of objects(admission.artifacts, "artifacts"))
    await load(artifact.reference, artifact.sha256);
  const configuration = object(await load(profile.configurationReference), "configuration");
  const route = object(configuration.route, "route observation");
  const history = object(await load(ref("mezo-ntt-history-2026-11-11")), "history");
  const builds = object(await load(ref("mezo-ntt-builds-2026-11-11")), "builds");
  const sources = object(await load(ref("mezo-ntt-source-2026-11-11")), "sources");
  const deployments = objects(
    object(await load(ref("contract-deployments")), "deployments").records,
    "deployments",
  );
  const endpoints: MezoNttEndpoint[] = [];
  for (const definition of objects(profile.endpoints, "endpoints")) {
    const networkId = text(definition.networkId, "network");
    assert(["mezo-mainnet", "ethereum-mainnet"].includes(networkId));
    const network = networkId === "mezo-mainnet" ? "mezo" : "ethereum";
    const snapshot = objects(route.rows, "snapshots").find((r) => r.networkId === networkId);
    assert(snapshot);
    const coordinate = object(snapshot.coordinate, "coordinate");
    const requests = objects(route[`${network}Requests`], "requests");
    function code(address: unknown) {
      const normalized = parseAddress(address);
      const request = requests.find(
        (r) => r.method === "eth_getCode" && values(r.params, "params")[0] === normalized,
      );
      assert(request, "MEZO NTT runtime capture missing");
      const params = values(request.params, "params");
      assert.equal(
        BigInt(text(params[1], "block")),
        BigInt(text(coordinate.blockNumber, "coordinate block")),
      );
      const response = object(request.response, "response");
      assert.equal(response.error, undefined);
      return sha(Buffer.from(parseHexData(response.result).slice(2), "hex"));
    }
    for (const [role, contractId] of [
      ["manager", definition.managerId],
      ["transceiver", definition.transceiverId],
    ] as const) {
      const deployment = deployments.find(
        (d) => d.contractId === contractId && d.networkId === networkId,
      );
      assert(deployment);
      assert.equal(deployment.reviewStatus, "accepted");
      assert.equal(deployment.supportStatus, "supported");
      assert.equal(deployment.status, "verified-current");
      const abi = await load(ref(`abi.${text(contractId, "contract ID")}`));
      const sourceRecord =
        network === "mezo"
          ? object(
              objects(object(sources.mezo, "Mezo sources").rows, "sources").find(
                (r) => r.role === role,
              )?.body,
              "Mezo source",
            )
          : role === "manager"
            ? object(sources.ethereumManager, "Ethereum manager source")
            : object(
                objects(
                  object(sources.ethereumTransceiver, "Ethereum transceiver capture").rows,
                  "sources",
                ).find((r) => r.kind === "smart-contracts")?.body,
                "Ethereum transceiver source",
              );
      assert.deepEqual(
        abiIdentity(abi),
        abiIdentity(sourceRecord.abi),
        "MEZO NTT full ABI differs from its reproduced source",
      );
      const observed: Record<string, unknown> | undefined = objects(
        snapshot.contracts,
        "contracts",
      ).find((c) => c.role === role);
      assert(observed);
      assert.equal(deployment.address, observed.address);
      const runtime = object(deployment.runtime, "runtime"),
        proxy = object(deployment.proxy, "proxy");
      assert.equal(code(observed.address), runtime.addressCodeSha256);
      assert.equal(code(observed.implementation), runtime.implementationCodeSha256);
      assert.equal(proxy.currentImplementationAddress, observed.implementation);
      const build = objects(builds.contracts, "builds").find(
        (c) => c.network === network && c.role === role,
      );
      assert(build);
      assert.equal(build.fullAbiEqual, true);
      assert.equal(object(build.creationComparison, "creation").executable, true);
      assert.equal(object(build.runtimeComparison, "runtime comparison").executable, true);
      assert.equal(
        object(build.runtimeComparison, "runtime comparison").observedSha256,
        runtime.implementationCodeSha256,
      );
      const receipt = object(build.compilerReceipt, "compiler receipt");
      assert(values(receipt.runtimeArguments, "container arguments").includes("--network=none"));
      assert(values(receipt.runtimeArguments, "container arguments").includes("--read-only"));
      const row = objects(history.rows, "history rows").find(
        (r) => r.network === network && r.role === role,
      );
      assert(row);
      assert.equal(row.proxy, deployment.address);
      assert.equal(row.toBlock, coordinate.blockNumber);
      const boundaries = objects(row.boundaries, "boundaries");
      assert.equal(boundaries.length, 1);
      assert.equal(objects(proxy.implementationHistory, "implementation history").length, 1);
      const boundary = boundaries[0]!;
      assert.equal(BigInt(text(boundary.before, "prior implementation")), 0n);
      assert.equal(
        parseHash32(boundary.after),
        `0x${"0".repeat(24)}${parseAddress(observed.implementation).slice(2)}`,
      );
      assert.equal(
        object(boundary.log, "upgrade log").blockHash,
        object(object(deployment.validity, "validity").deploymentFrom, "activation").blockHash,
      );
    }
    const manager = object(snapshot.manager, "manager");
    const token = object(snapshot.token, "token");
    assert.equal(code(token.address), token.codeSha256);
    const decimals = Number(
      parseUint(BigInt(text(values(manager["tokenDecimals()"], "decimals")[0], "decimals")), 8),
    );
    const mode = Number(parseUint(BigInt(text(values(manager["mode()"], "mode")[0], "mode")), 8));
    assert.equal(decimals, 18);
    assert.equal(mode, networkId === "mezo-mainnet" ? 0 : 1);
    const tokenPermissionAbi =
      networkId === "ethereum-mainnet"
        ? objects(object(sources.ethereumToken, "Ethereum token source").abi, "token ABI").filter(
            (e) => e.type === "function" && ["minters", "burners"].includes(text(e.name, "name")),
          )
        : [];
    assert.equal(tokenPermissionAbi.length, networkId === "ethereum-mainnet" ? 2 : 0);
    endpoints.push({
      networkId,
      wormholeChainId: Number(
        parseUint(BigInt(text(values(manager["chainId()"], "chain")[0], "chain")), 16),
      ),
      managerId: text(definition.managerId, "manager ID"),
      transceiverId: text(definition.transceiverId, "transceiver ID"),
      token: parseAddress(token.address),
      tokenCodeSha256: text(token.codeSha256, "token runtime"),
      decimals,
      mode,
      tokenPermissionAbi,
    });
  }
  assert.equal(endpoints.length, 2);
  assert.equal(new Set(endpoints.map((e) => e.networkId)).size, 2);
  const routes = objects(profile.routes, "routes").map((r) => {
    const source = endpoints.find((e) => e.networkId === r.sourceNetworkId),
      destination = endpoints.find((e) => e.networkId === r.destinationNetworkId);
    assert(source && destination && source !== destination);
    return { id: text(r.id, "route ID"), source, destination };
  });
  assert.equal(routes.length, 2);
  assert.equal(new Set(routes.map((r) => r.source.networkId)).size, 2);
  assert.equal(new Set(routes.map((r) => r.id)).size, 2);
  return { digest: digest.digest("hex"), routes };
}
