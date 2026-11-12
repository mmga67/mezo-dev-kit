import { expect, test } from "vitest";
import { getAtomicSwapRouterProfile, getTokenInterface } from "@mezo-dev-kit/contracts";
import type { ExecutionClient, SimulationVerifier } from "@mezo-dev-kit/core";
import { createAbiCodec } from "@mezo-dev-kit/evm";
import { createAtomicMixedSwapWriter, createAtomicMixedSwapTargetResolver } from "../src/index.ts";
import type { AtomicMixedSwapQuote } from "../src/index.ts";
import { atomicReplay } from "./atomic-replay.ts";

test("second-leg revert preserves both pool transitions and wallet token principal", async () => {
  const r = atomicReplay(),
    blockNumber = BigInt(r.evidence.failedReceipt.blockNumber);
  const before = await r.reader.quote({ ...r.input, blockNumber: blockNumber - 1n });
  const after = await r.reader.quote({ ...r.input, blockNumber });
  const poolState = (q: AtomicMixedSwapQuote) => {
    const cl = q.concentratedLiquidity.pools[0]!.snapshot,
      basic = q.basic.pools[0]!;
    return {
      cl: [
        cl.sqrtPriceX96,
        cl.tick,
        cl.liquidity,
        cl.stakedLiquidity,
        cl.globalFee0X128,
        cl.globalFee1X128,
        cl.poolBalance0,
        cl.poolBalance1,
      ],
      basic: [
        basic.reserve0,
        basic.reserve1,
        basic.poolBalance0,
        basic.poolBalance1,
        basic.totalSupply,
      ],
      wallet: [
        q.inputToken.balance,
        q.concentratedLiquidity.outputToken.balance,
        q.outputToken.balance,
      ],
    };
  };
  expect(poolState(after)).toEqual(poolState(before));
});

test("router recipient sentinel and changed persisted quote coordinate reject", async () => {
  const r = atomicReplay();
  await expect(
    r.reader.quote({ ...r.input, account: "0x0000000000000000000000000000000000000002" }),
  ).rejects.toMatchObject({ code: "InvalidInput" });
  const p = await r.prepare();
  await expect(
    r.writer.reconcile(
      {
        ...p,
        quote: {
          ...p.quote,
          coordinate: { ...p.quote.coordinate, blockNumber: p.quote.coordinate.blockNumber + 1n },
        },
      },
      r.evidence.record,
    ),
  ).rejects.toMatchObject({ code: "ReconciliationMismatch" });
});

test("real public readers reproduce the fixed atomic quote and direct spender with stray custody", async () => {
  const r = atomicReplay(),
    q = await r.reader.quote({ ...r.input, blockNumber: r.preparationBlock });
  expect(q.estimatedAmountOut).toBe(BigInt(r.evidence.expected.amountOut));
  expect(q.inputToken.spender).toBe(q.router.address);
  expect(q.routerBalances.every((value) => value > 0n)).toBe(true);
  expect(q.routerNativeBalance).toBeGreaterThan(0n);
  const resolver = createAtomicMixedSwapTargetResolver({ reader: r.reader, input: r.input });
  await expect(
    resolver({
      coordinate: q.coordinate,
      contractId: q.router.anchorContractId,
      role: q.router.targetRole,
    }),
  ).resolves.toBe(q.router.address);
  await expect(
    resolver({
      coordinate: q.coordinate,
      contractId: q.router.anchorContractId,
      role: "arbitrary-command",
    }),
  ).rejects.toMatchObject({ code: "UnavailableRoute" });
});

test("built-fork calldata fixes command order, six-field layouts, payer, minima and deadline", async () => {
  const r = atomicReplay(),
    p = await r.prepare(),
    codec = createAbiCodec();
  expect(p.transaction.data).toBe(r.evidence.record.call.data);
  expect(p.transaction.value).toBe(0n);
  const [commands, inputs, deadline] = codec.decodeCalldata(
    p.quote.router.executeAbi,
    p.transaction.data,
  );
  expect(commands).toBe("0x0008");
  expect(deadline).toBe(r.bounds.deadline);
  expect(Array.isArray(inputs) && inputs.length === 2).toBe(true);
  // Decode the two source-defined parameter tuples independently of the encoder's private helper.
  const abi = {
    type: "function",
    name: "decodePayload",
    stateMutability: "pure",
    inputs: [],
    outputs: ["address", "uint256", "uint256", "bytes", "bool", "bool"].map((type) => ({ type })),
  };
  if (!Array.isArray(inputs)) throw new Error("missing payloads");
  const first = codec.decodeFunction(abi, inputs[0]),
    second = codec.decodeFunction(abi, inputs[1]);
  expect(first.slice(0, 3)).toEqual([
    p.quote.basic.pools[0]!.pool,
    p.quote.amountIn,
    p.bounds.minIntermediateAmount,
  ]);
  expect(first.slice(4)).toEqual([true, false]);
  expect(second.slice(0, 3)).toEqual([p.quote.account, 0n, p.bounds.minAmountOut]);
  expect(second.slice(4)).toEqual([false, false]);
  expect(r.evidence.failedReceipt.status).toBe("0x0");
  expect(r.evidence.failedReceipt.logs).toEqual([]);
});

test("Core and both pool readers reconcile the retained fork receipt without a signer", async () => {
  const r = atomicReplay(),
    p = await r.prepare(),
    result = await r.writer.reconcile(p, r.evidence.record);
  expect(result.outcome).toMatchObject({
    amountIn: BigInt(r.evidence.expected.amountIn),
    intermediateAmount: BigInt(r.evidence.expected.intermediateAmount),
    amountOut: BigInt(r.evidence.expected.amountOut),
    gasFee: BigInt(r.evidence.expected.gasFee),
    boundsSatisfied: true,
  });
});

test.for(["router-runtime", "factory-binding", "donation", "chain"] as const)(
  "atomic reader rejects changed %s",
  async (kind) => {
    const r = atomicReplay(),
      q = await r.reader.quote({ ...r.input, blockNumber: r.preparationBlock }),
      codec = createAbiCodec();
    const factoryAbi = q.router.readAbi.find((row) => row.name === "VELODROME_CL_FACTORY"),
      balanceAbi = getTokenInterface().find((row) => row.name === "balanceOf");
    const factoryData = codec.encodeFunction(factoryAbi, []),
      donationData = codec.encodeFunction(balanceAbi, [q.basic.pools[0]!.pool]);
    r.setMutation((method, params, value) => {
      if (kind === "chain" && method === "eth_chainId") return "0x1";
      if (kind === "router-runtime" && method === "eth_getCode" && params[0] === q.router.address)
        return "0x00";
      const call = params[0] as { to?: unknown; data?: unknown } | undefined;
      if (
        kind === "factory-binding" &&
        method === "eth_call" &&
        call?.to === q.router.address &&
        call.data === factoryData
      )
        return `0x${"00".repeat(32)}`;
      if (
        kind === "donation" &&
        method === "eth_call" &&
        call?.to === q.basic.inputToken.target.address &&
        call.data === donationData &&
        typeof value === "string"
      )
        return `0x${(BigInt(value) + 1n).toString(16).padStart(64, "0")}`;
      return value;
    });
    await expect(r.reader.quote({ ...r.input, blockNumber: r.preparationBlock })).rejects.toThrow();
  },
);

test.for(["receipt-gas", "transfer-recipient", "router-custody", "wallet-intermediate"] as const)(
  "atomic reconciliation rejects changed %s",
  async (kind) => {
    const r = atomicReplay(),
      p = await r.prepare(),
      codec = createAbiCodec(),
      balance = getTokenInterface().find((row) => row.name === "balanceOf"),
      finalBlock = `0x${(r.preparationBlock + 1n).toString(16)}`;
    const routerData = codec.encodeFunction(balance, [p.quote.router.address]),
      walletData = codec.encodeFunction(balance, [p.quote.account]),
      intermediate = p.quote.concentratedLiquidity.outputToken.target.address;
    r.setMutation((method, params, value) => {
      if (method === "eth_getTransactionReceipt" && value && typeof value === "object") {
        const receipt = value as { gasUsed: string; logs: { address: string; topics: string[] }[] };
        if (kind === "receipt-gas")
          receipt.gasUsed = `0x${(BigInt(receipt.gasUsed) + 1n).toString(16)}`;
        if (kind === "transfer-recipient") {
          const log = receipt.logs.find(
            (row) => row.address === intermediate && row.topics.length === 3,
          );
          if (!log) throw new Error("missing intermediate transfer");
          log.topics[2] = `0x${"00".repeat(12)}${p.quote.router.address.slice(2)}`;
        }
      }
      const call = params[0] as { to?: unknown; data?: unknown } | undefined;
      if (
        method === "eth_call" &&
        params[1] === finalBlock &&
        call?.to === intermediate &&
        typeof value === "string" &&
        ((kind === "router-custody" && call.data === routerData) ||
          (kind === "wallet-intermediate" && call.data === walletData))
      )
        return `0x${(BigInt(value) + 1n).toString(16).padStart(64, "0")}`;
      return value;
    });
    await expect(r.writer.reconcile(p, r.evidence.record)).rejects.toMatchObject({
      code: "ReconciliationMismatch",
    });
  },
);

async function writerHarness() {
  const r = atomicReplay();
  let q: AtomicMixedSwapQuote = await r.reader.quote({
      ...r.input,
      blockNumber: r.preparationBlock,
    }),
    verifier: SimulationVerifier | undefined,
    output: `0x${string}` = "0x",
    sends = 0;
  const execution: ExecutionClient = {
    ...r.execution,
    async simulate(prepared, verify) {
      verifier = verify;
      const call = { ...prepared, chainId: prepared.coordinate.chainId, nonce: 6n };
      await verify?.(output, q.coordinate, call);
      return { prepared, call, returnData: output };
    },
    async submit(simulated, revalidate) {
      await revalidate(simulated.prepared);
      await verifier?.(output, q.coordinate, simulated.call);
      sends++;
      return r.evidence.record;
    },
  };
  const writer = createAtomicMixedSwapWriter({
    reader: { quote: async () => structuredClone(q) },
    basic: r.basic,
    concentratedLiquidity: r.concentratedLiquidity,
    execution,
    transport: r.transport,
  });
  return {
    r,
    writer,
    get quote() {
      return q;
    },
    update(value: AtomicMixedSwapQuote) {
      q = value;
    },
    setOutput(value: `0x${string}`) {
      output = value;
    },
    get sends() {
      return sends;
    },
    prepare: () =>
      writer.prepare({ ...r.input, bounds: r.bounds, operationId: r.evidence.record.operationId }),
  };
}
test("atomic writer owns preparations/simulations and treats void simulation separately from output", async () => {
  const h = await writerHarness(),
    p = await h.prepare();
  await expect(h.writer.simulate(structuredClone(p))).rejects.toMatchObject({
    code: "InvalidInput",
  });
  const simulation = await h.writer.simulate(p);
  await expect(h.writer.submit(p, structuredClone(simulation))).rejects.toMatchObject({
    code: "InvalidInput",
  });
  h.setOutput(`0x${"0".repeat(64)}`);
  await expect(h.writer.submit(p, simulation)).rejects.toMatchObject({ code: "InconsistentQuote" });
  expect(h.sends).toBe(0);
});
test.for(["allowance", "age", "minimum", "deadline"] as const)(
  "atomic final validation rejects changed %s before sending",
  async (kind) => {
    const h = await writerHarness(),
      p = await h.prepare(),
      simulation = await h.writer.simulate(p),
      q = h.quote;
    if (kind === "allowance") h.update({ ...q, inputToken: { ...q.inputToken, allowance: 0n } });
    if (kind === "age")
      h.update({
        ...q,
        coordinate: { ...q.coordinate, blockNumber: q.coordinate.blockNumber + 101n },
      });
    if (kind === "minimum") h.update({ ...q, estimatedIntermediateAmount: 1n });
    if (kind === "deadline") h.update({ ...q, timestamp: p.bounds.deadline });
    await expect(h.writer.submit(p, simulation)).rejects.toMatchObject({
      code: kind === "allowance" ? "ApprovalRequired" : "BoundExceeded",
    });
    expect(h.sends).toBe(0);
  },
);
test("unsupported recipes and tampered persisted commands are rejected", async () => {
  const r = atomicReplay();
  await expect(
    r.reader.quote({ ...r.input, recipe: "unsupported" as never }),
  ).rejects.toMatchObject({ code: "UnavailableRoute" });
  const p = await r.prepare(),
    profile = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
  const args = createAbiCodec().decodeCalldata(profile.executeAbi, p.transaction.data);
  const badData = createAbiCodec().encodeFunction(profile.executeAbi, [
    "0x0088",
    args[1]!,
    args[2]!,
  ]);
  await expect(
    r.writer.reconcile(p, {
      ...r.evidence.record,
      call: { ...r.evidence.record.call, data: badData },
    }),
  ).rejects.toMatchObject({ code: "ReconciliationMismatch" });
});
