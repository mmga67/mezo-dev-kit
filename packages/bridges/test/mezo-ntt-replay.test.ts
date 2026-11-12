import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createRpcTransport } from "@mezo-dev-kit/core";
import { parseHash32 } from "@mezo-dev-kit/evm";
import { createNttDeliveryObserver } from "../src/index.ts";
import { loadKnowledgeReference } from "../../../scripts/lib/knowledge-reference.ts";
import { object, objects } from "../../../scripts/lib/json.ts";

test("MEZO's own NTT 1.3.1 receipts reproduce a real completed digest join", async () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const capture = object(
    (
      await loadKnowledgeReference(root, {
        moduleId: "workflows/bridges",
        resourceId: "mezo-ntt-delivery-2026-11-11",
      })
    ).value,
    "capture",
  );
  const initial = object(capture.initialAttempt, "initial"),
    trace = object(capture.trace, "trace"),
    result = object(trace.result, "result");
  function transport(key: string) {
    const probes = [
      ...objects(trace[key], "trace requests"),
      ...objects(initial[key], "initial requests"),
    ];
    return createRpcTransport({
      id: key,
      request: async ({ method, params }) => {
        const probe = probes.find(
          (p) => p.method === method && JSON.stringify(p.params) === JSON.stringify(params),
        );
        if (!probe) throw new Error(`Missing retained MEZO request ${method}`);
        const response = object(probe.response, "response");
        if (response.error) throw new Error("Retained RPC error");
        return structuredClone(response.result);
      },
    });
  }
  const observer = createNttDeliveryObserver({
    routeId: "wormhole-ntt-mezo-mezo-to-ethereum",
    sourceTransport: transport("mezoRequests"),
    destinationTransport: transport("ethereumRequests"),
    sourceConfirmations: 1n,
    destinationConfirmations: 1n,
  });
  const input = {
    sourceTransactionHash: parseHash32(trace.sourceTransactionHash),
    destinationTransactionHashes: objects(result.destinations, "destinations").map((r) =>
      parseHash32(r.transactionHash),
    ),
  };
  const observed = await observer.observe(input);
  expect(observed.state).toBe("completed");
  expect(observed.digest).toBe(result.digest);
  expect(observed.completionTransactions).toEqual(input.destinationTransactionHashes);
  const mismatched = await observer.observe({
    ...input,
    expectedDigest: parseHash32(`0x${"1".repeat(64)}`),
  });
  expect(mismatched.state).not.toBe("completed");
  expect(mismatched.completionTransactions).toEqual([]);
});
