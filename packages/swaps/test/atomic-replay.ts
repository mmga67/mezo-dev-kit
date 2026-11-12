import { readFileSync } from "node:fs";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import {
  createExecutionClient,
  createMemorySubmissionStore,
  createRpcTransport,
} from "@mezo-dev-kit/core";
import type { RpcRequest, SubmissionRecord } from "@mezo-dev-kit/core";
import { createBasicPoolReader, createCLPoolReader } from "@mezo-dev-kit/pools";
import {
  createAtomicMixedSwapReader,
  createAtomicMixedSwapTargetResolver,
  createAtomicMixedSwapWriter,
  createBasicSwapReader,
  createCLSwapReader,
} from "../src/index.ts";
import type { AtomicMixedSwapInput, AtomicMixedSwapBounds } from "../src/index.ts";

/** Trusted test artifact from the opt-in fork script; runtime readers still validate every RPC value. */
const evidence = JSON.parse(
  readFileSync(
    new URL(
      "../../../knowledge/workflows/swaps/artifacts/atomic-fork-2026-11-11.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  input: Omit<AtomicMixedSwapInput, "amountIn" | "maxAgeBlocks"> & {
    amountIn: string;
    maxAgeBlocks: string;
  };
  bounds: Record<keyof AtomicMixedSwapBounds, string>;
  preparationCoordinate: { blockNumber: string };
  record: SubmissionRecord;
  expected: { amountIn: string; intermediateAmount: string; amountOut: string; gasFee: string };
  failedReceipt: { status: string; blockNumber: string; logs: unknown[] };
  calls: { method: string; params: readonly unknown[]; result: unknown }[];
};
type Mutation = (method: string, params: readonly unknown[], value: unknown) => unknown;
export function atomicReplay(): {
  reader: ReturnType<typeof createAtomicMixedSwapReader>;
  writer: ReturnType<typeof createAtomicMixedSwapWriter>;
  execution: ReturnType<typeof createExecutionClient>;
  transport: ReturnType<typeof createRpcTransport>;
  basic: ReturnType<typeof createBasicPoolReader>;
  concentratedLiquidity: ReturnType<typeof createCLPoolReader>;
  input: AtomicMixedSwapInput;
  bounds: AtomicMixedSwapBounds;
  preparationBlock: bigint;
  evidence: typeof evidence;
  setMutation(value: Mutation): void;
  prepare: () => ReturnType<ReturnType<typeof createAtomicMixedSwapWriter>["prepare"]>;
} {
  const responses = new Map(
    evidence.calls.map((row) => [JSON.stringify([row.method, row.params]), row.result]),
  );
  let mutate = (_method: string, _params: readonly unknown[], value: unknown): unknown => value;
  const request: RpcRequest = async ({ method, params }) => {
    const key = JSON.stringify([method, params]);
    if (!responses.has(key)) throw new Error(`unrecorded atomic RPC ${key}`);
    return mutate(method, params, structuredClone(responses.get(key)));
  };
  const registry = createContractRegistry(),
    transport = createRpcTransport({ id: "atomic-fork-replay", request });
  const config = { networkId: "mezo-mainnet", registry, transport } as const;
  const basic = createBasicPoolReader(config),
    concentratedLiquidity = createCLPoolReader(config);
  const reader = createAtomicMixedSwapReader({
    ...config,
    basic: createBasicSwapReader({ ...config, pools: basic }),
    concentratedLiquidity: createCLSwapReader({ ...config, pools: concentratedLiquidity }),
  });
  const input: AtomicMixedSwapInput = {
    ...evidence.input,
    amountIn: BigInt(evidence.input.amountIn),
    maxAgeBlocks: BigInt(evidence.input.maxAgeBlocks),
  };
  const bounds: AtomicMixedSwapBounds = {
    minIntermediateAmount: BigInt(evidence.bounds.minIntermediateAmount),
    minAmountOut: BigInt(evidence.bounds.minAmountOut),
    deadline: BigInt(evidence.bounds.deadline),
    maxDeadlineSeconds: BigInt(evidence.bounds.maxDeadlineSeconds),
    maxBlockAge: BigInt(evidence.bounds.maxBlockAge),
  };
  const preparationBlock = BigInt(evidence.preparationCoordinate.blockNumber);
  const execution = createExecutionClient({
    network: getNetwork(config.networkId),
    registry,
    transport,
    store: createMemorySubmissionStore(),
    signer: {
      getChainId: async () => 31612n,
      getAddress: async () => input.account,
      sendTransaction: async () => {
        throw new Error("offline replay cannot sign");
      },
    },
    maxBlockAge: input.maxAgeBlocks,
    confirmations: 1n,
    resolveTarget: createAtomicMixedSwapTargetResolver({ reader, input }),
  });
  const writer = createAtomicMixedSwapWriter({
    reader: {
      quote: (request) =>
        reader.quote({ ...request, blockNumber: request.blockNumber ?? preparationBlock }),
    },
    basic,
    concentratedLiquidity,
    execution,
    transport,
  });
  return {
    reader,
    writer,
    execution,
    transport,
    basic,
    concentratedLiquidity,
    input,
    bounds,
    preparationBlock,
    evidence,
    setMutation(value: typeof mutate) {
      mutate = value;
    },
    prepare: () => writer.prepare({ ...input, bounds, operationId: evidence.record.operationId }),
  };
}
