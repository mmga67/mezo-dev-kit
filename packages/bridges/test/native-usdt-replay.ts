import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRpcTransport } from "@mezo-dev-kit/core";
import { parseHash32, toRpcQuantity } from "@mezo-dev-kit/evm";
import { loadKnowledgeReference } from "../../../scripts/lib/knowledge-reference.ts";
import { object, objects, text } from "../../../scripts/lib/json.ts";

/** Real fixed-block delivery evidence; no generated balances or synthetic mint logs. */
async function buildUsdtDeliveryFixture() {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const load = async (resourceId: string) =>
    object(
      (await loadKnowledgeReference(root, { moduleId: "workflows/bridges", resourceId })).value,
      resourceId,
    );
  const capture = await load("native-usdt-delivery-rpc-2026-11-11");
  const replay = await load("native-usdt-public-replay-2026-11-11");
  const source = object(capture.sourceScan, "source scan"),
    trace = object(capture.destinationTrace, "trace");
  const result = object(trace.result, "trace result");
  const consensus = object(object(trace.consensusEvidence, "consensus").body, "response").result;
  const client = { version: text(replay.client, "reported version") };
  function side(networkId: string, probes: Record<string, unknown>[]) {
    const heights = probes
      .filter((p) => p.method === "eth_getBlockByNumber" && object(p.response, "response").result)
      .map((p) =>
        BigInt(text(object(object(p.response, "response").result, "block").number, "number")),
      );
    const head = heights.reduce((a, b) => (a > b ? a : b));
    const calls: { method: string; params: readonly unknown[] }[] = [];
    const transport = createRpcTransport({
      id: networkId,
      request: async ({ method, params }) => {
        calls.push({ method, params });
        if (method === "eth_blockNumber") return toRpcQuantity(head);
        const probe = probes.find(
          (p) => p.method === method && JSON.stringify(p.params) === JSON.stringify(params),
        );
        assert(probe, `Uncaptured USDT replay ${networkId} ${method}`);
        const response = object(probe.response, "response");
        assert.equal(response.error, undefined);
        return structuredClone(response.result);
      },
    });
    return { transport: { ...transport }, calls, probes };
  }
  const ethereum = side("ethereum-mainnet", [
    ...objects(source.requests, "source requests"),
    ...objects(replay.ethereumRequests, "extra Ethereum reads"),
  ]);
  const mezo = side("mezo-mainnet", [
    ...objects(trace.requests, "destination requests"),
    ...objects(replay.mezoRequests, "extra Mezo reads"),
  ]);
  return {
    config: {
      routeId: "mezo-native-usdt-ethereum-to-mezo" as const,
      sourceTransport: ethereum.transport,
      destinationTransport: mezo.transport,
      sourceConfirmations: 1n,
      destinationConfirmations: 1n,
      getMezoClientVersion: async () => client.version,
      getMezoConsensusBlock: async () => structuredClone(consensus),
    },
    input: {
      sourceTransactionHash: parseHash32(result.sourceTransaction),
      destinationTransactionHashes: [
        parseHash32(
          object(object(result.destination, "destination").transaction, "transaction").hash,
        ),
      ],
    },
    ethereum,
    mezo,
    client,
  };
}

export function usdtDeliveryFixture(): ReturnType<typeof buildUsdtDeliveryFixture> {
  return buildUsdtDeliveryFixture();
}
