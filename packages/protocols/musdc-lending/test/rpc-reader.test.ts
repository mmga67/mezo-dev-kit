import { expect, test, vi } from "vitest";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { createRpcTransport } from "@mezo-dev-kit/core";
import type { CoreReadBlock, RpcTransport } from "@mezo-dev-kit/core";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createLendingRpcConfig } from "../src/index.ts";

const hash = `0x${"ab".repeat(32)}` as const;
function fixture() {
  const methods: string[] = [];
  const transport = createRpcTransport({
    id: "metadata",
    request: async ({ method }) => {
      methods.push(method);
      if (method === "eth_chainId")
        return `0x${getNetwork("mezo-mainnet").evmChainId.toString(16)}`;
      if (method === "eth_getBlockByNumber") return { number: "0xa", hash, timestamp: "0x64" };
      throw new Error(`Unexpected ${method}`);
    },
  });
  const adapt = (port: RpcTransport = transport) =>
    createLendingRpcConfig({
      networkId: "mezo-mainnet",
      registry: createContractRegistry(),
      transport: port,
    }).transport;
  return { methods, transport, adapt };
}
test("reuses standard block timestamp and retains the chain query", async () => {
  const f = fixture();
  expect(await f.adapt().getBlock(10n)).toEqual({ number: 10n, hash, timestamp: 100n });
  expect(f.methods).toEqual(["eth_getBlockByNumber", "eth_chainId"]);
});
test("custom ports without timestamp retain the checked timestamp fallback", async () => {
  const f = fixture();
  const getBlockTimestamp = vi.fn(f.transport.getBlockTimestamp);
  const port = { ...f.transport, getBlock: async () => ({ number: 10n, hash }), getBlockTimestamp };
  expect(await f.adapt(port).getBlock(10n)).toEqual({ number: 10n, hash, timestamp: 100n });
  expect(getBlockTimestamp).toHaveBeenCalledExactlyOnceWith({
    networkId: "mezo-mainnet",
    chainId: getNetwork("mezo-mainnet").evmChainId,
    blockNumber: 10n,
    blockHash: hash,
  });
});
test.for([
  { number: 11n, hash, timestamp: 100n },
  { number: 10n, hash: "invalid", timestamp: 100n },
  { number: 10n, hash, timestamp: -1n },
  { number: 10n, hash, timestamp: null },
])("rejects malformed block metadata without substituting a timestamp", async (block) => {
  const f = fixture(),
    getBlockTimestamp = vi.fn(f.transport.getBlockTimestamp);
  const port = {
    ...f.transport,
    getBlock: async (): Promise<CoreReadBlock> => block,
    getBlockTimestamp,
  };
  await expect(f.adapt(port).getBlock(10n)).rejects.toThrow();
  expect(getBlockTimestamp).not.toHaveBeenCalled();
});
test("an absent block stays absent and does not fetch a timestamp", async () => {
  const f = fixture();
  expect(await f.adapt({ ...f.transport, getBlock: async () => null }).getBlock(10n)).toBeNull();
  expect(f.methods).toEqual([]);
});
