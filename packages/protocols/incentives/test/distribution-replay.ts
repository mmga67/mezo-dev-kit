import { readFileSync } from "node:fs";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { ContractId } from "@mezo-dev-kit/contracts";
import { createRpcTransport } from "@mezo-dev-kit/core";
import type { RpcRequest } from "@mezo-dev-kit/core";
import { createAbiCodec } from "@mezo-dev-kit/evm";
import type { EmissionDistributionDomain, EmissionDistributionReaderConfig } from "../src/index.ts";

/** Fixed-block conformance replay. Mutations model failures; they are never live evidence. */
export function distributionReplay(domain: EmissionDistributionDomain = "chain"): {
  config: EmissionDistributionReaderConfig;
  responses: Map<string, unknown>;
  blockNumber: bigint;
  setMutation: (
    mutate: (method: string, params: readonly unknown[], value: unknown) => unknown,
  ) => void;
  setGetter: (contractId: ContractId, name: string, value: bigint) => void;
} {
  // This retained test fixture is passed through the real RPC/ABI validators below.
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        "../../../../knowledge/contracts/artifacts/emissions-distribution-observation-2026-11-11.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as {
    coordinate: { blockNumber: string };
    reportedClientVersion: string;
    calls: { method: string; params: readonly unknown[]; response: { result: unknown } }[];
  };
  const responses = new Map(
    fixture.calls.map((row) => [JSON.stringify([row.method, row.params]), row.response.result]),
  );
  let mutate: (method: string, params: readonly unknown[], value: unknown) => unknown = (
    _method,
    _params,
    value,
  ) => value;
  const request: RpcRequest = async ({ method, params }) => {
    const key = JSON.stringify([method, params]);
    if (!responses.has(key)) throw new Error(`unrecorded RPC request ${key}`);
    return mutate(method, params, structuredClone(responses.get(key)));
  };
  const registry = createContractRegistry(),
    blockNumber = BigInt(fixture.coordinate.blockNumber),
    codec = createAbiCodec();
  const config: EmissionDistributionReaderConfig = {
    networkId: "mezo-mainnet",
    domain,
    registry,
    transport: createRpcTransport({ id: "fixed-block-distribution-replay", request }),
    getMezoClientVersion: () => request({ method: "web3_clientVersion", params: [] }),
  };
  return {
    config,
    responses,
    blockNumber,
    setMutation(value: typeof mutate) {
      mutate = value;
    },
    setGetter(contractId: ContractId, name: string, value: bigint) {
      const contract = registry.resolve({ networkId: config.networkId, contractId, blockNumber });
      const abi = contract.readAbi.find((row) => row.type === "function" && row.name === name);
      if (!abi) throw new Error(`missing getter ${name}`);
      const key = JSON.stringify([
        "eth_call",
        [
          { to: contract.address, data: codec.encodeFunction(abi, []) },
          `0x${blockNumber.toString(16)}`,
        ],
      ]);
      if (!responses.has(key)) throw new Error("getter not recorded");
      responses.set(key, `0x${value.toString(16).padStart(64, "0")}`);
    },
  };
}
