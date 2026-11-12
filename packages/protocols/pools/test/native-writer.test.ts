import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  getNativeAssetProfile,
  getTokenInterface,
  resolveBasicPoolInterface,
} from "@mezo-dev-kit/contracts";
import type { ContractAbiEntry } from "@mezo-dev-kit/contracts";
import { createRpcTransport, parseSubmissionRecord } from "@mezo-dev-kit/core";
import type {
  ExecutionClient,
  ExecutionReceipt,
  PreparedTransaction,
  SubmissionRecord,
} from "@mezo-dev-kit/core";
import { keccak256, toRpcQuantity } from "@mezo-dev-kit/evm";
import { createBasicLiquidityWriter, createBasicPoolFeeWriter } from "../src/index.ts";
import type { BasicPoolSnapshot } from "../src/index.ts";
import { snapshot, bounds } from "./fixtures.ts";

function event(
  abi: ContractAbiEntry,
  address: `0x${string}`,
  args: readonly (bigint | `0x${string}`)[],
  receipt: ExecutionReceipt,
  index: number,
) {
  assert(Array.isArray(abi.inputs) && typeof abi.name === "string");
  const inputs = abi.inputs.map((input: unknown) => {
    assert(input && typeof input === "object");
    const row = input as Record<string, unknown>;
    assert(row.type === "address" || row.type === "uint256");
    return { type: row.type, indexed: row.indexed === true };
  });
  assert.equal(inputs.length, args.length);
  const topics: string[] = [
    keccak256(
      `0x${Buffer.from(`${abi.name}(${inputs.map((p) => p.type).join(",")})`).toString("hex")}`,
    ),
  ];
  let data = "0x";
  inputs.forEach((p, i) => {
    const value = args[i];
    assert(value !== undefined);
    const word = (typeof value === "bigint" ? value.toString(16) : value.slice(2)).padStart(
      64,
      "0",
    );
    if (p.indexed) topics.push(`0x${word}`);
    else data += word;
  });
  return {
    address,
    topics,
    data,
    removed: false,
    blockNumber: toRpcQuantity(receipt.blockNumber),
    blockHash: receipt.blockHash,
    transactionHash: receipt.transactionHash,
    logIndex: toRpcQuantity(BigInt(index)),
  };
}
function harness(kind: "add" | "remove" | "fees") {
  const base = snapshot(),
    btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
  const before: BasicPoolSnapshot = {
    ...base,
    key: { ...base.key, token0: btc },
    token0: { ...base.token0, target: { ...base.token0.target, address: btc } },
    fees: { ...base.fees, pending0: 2n, pending1: 3n },
  };
  const amount0 = kind === "fees" ? 2n : 500n,
    amount1 = kind === "fees" ? 3n : 1000n,
    sign = kind === "add" ? 1n : -1n;
  const liquidity = kind === "fees" ? 0n : 100n;
  let after: BasicPoolSnapshot = {
    ...before,
    coordinate: { ...before.coordinate, blockNumber: before.coordinate.blockNumber + 1n },
    token0: { ...before.token0, balance: before.token0.balance - sign * amount0 - 17n },
    token1: { ...before.token1, balance: before.token1.balance - sign * amount1 },
    lp: { ...before.lp, balance: before.lp.balance + sign * liquidity },
    totalSupply: before.totalSupply + sign * liquidity,
    reserve0: before.reserve0 + (kind === "fees" ? 0n : sign * amount0),
    reserve1: before.reserve1 + (kind === "fees" ? 0n : sign * amount1),
    poolBalance0: before.poolBalance0 + (kind === "fees" ? 0n : sign * amount0),
    poolBalance1: before.poolBalance1 + (kind === "fees" ? 0n : sign * amount1),
    fees: { ...before.fees, pending0: 0n, pending1: 0n },
  };
  const receipt: ExecutionReceipt = {
    blockNumber: after.coordinate.blockNumber,
    blockHash: after.coordinate.blockHash,
    transactionHash: `0x${"cd".repeat(32)}`,
    logs: [],
  };
  const transfer = getTokenInterface().find((e) => e.type === "event" && e.name === "Transfer");
  assert(transfer);
  const name = kind === "fees" ? "Claim" : kind === "add" ? "Mint" : "Burn";
  const abi = resolveBasicPoolInterface({ networkId: "mezo-mainnet", role: "pool" }).abi.find(
    (e) => e.type === "event" && e.name === name,
  );
  assert(abi);
  const logs: unknown[] = [
    event(
      abi,
      before.pool,
      kind === "fees"
        ? [before.account, before.account, amount0, amount1]
        : kind === "add"
          ? [before.router, amount0, amount1]
          : [before.router, before.account, amount0, amount1],
      receipt,
      0,
    ),
  ];
  for (const [token, amount] of [
    [btc, amount0],
    [before.key.token1, amount1],
  ] as const)
    logs.push(
      event(
        transfer,
        token,
        [
          kind === "add" ? before.account : kind === "fees" ? before.poolFees : before.pool,
          kind === "add" ? before.pool : before.account,
          amount,
        ],
        receipt,
        logs.length,
      ),
    );
  const zero = `0x${"0".repeat(40)}` as const;
  if (kind !== "fees") {
    if (kind === "remove")
      logs.push(
        event(
          transfer,
          before.pool,
          [before.account, before.pool, liquidity],
          receipt,
          logs.length,
        ),
      );
    logs.push(
      event(
        transfer,
        before.pool,
        [kind === "add" ? zero : before.pool, kind === "add" ? before.account : zero, liquidity],
        receipt,
        logs.length,
      ),
    );
  }
  const raw = {
    transactionHash: receipt.transactionHash,
    blockHash: receipt.blockHash,
    blockNumber: toRpcQuantity(receipt.blockNumber),
    from: before.account,
    to: kind === "fees" ? before.pool : before.router,
    status: "0x1",
    gasUsed: "0x11",
    effectiveGasPrice: "0x1",
  };
  const execution: ExecutionClient = {
    async simulate(prepared, verify) {
      const call = { ...prepared, chainId: prepared.coordinate.chainId, nonce: 0n };
      const returnData =
        `0x${[amount0, amount1, ...(kind === "add" ? [liquidity] : [])].map((v) => v.toString(16).padStart(64, "0")).join("")}` as const;
      await verify?.(returnData, before.coordinate, call);
      return { prepared, call, returnData };
    },
    async submit() {
      throw new Error("no test signer");
    },
    async observe() {
      throw new Error("unused");
    },
    async inspectHash() {
      throw new Error("unused");
    },
    async reconcile(record, verify) {
      const confirmed = { ...receipt, logs };
      return {
        state: "reconciled",
        record: parseSubmissionRecord(record),
        receipt: confirmed,
        outcome: await verify(confirmed),
      };
    },
  };
  const reader = {
    read: async (input: { blockNumber?: bigint }) =>
      input.blockNumber === after.coordinate.blockNumber ? after : before,
  };
  const transport = createRpcTransport({ id: "native-gas-fixture", request: async () => raw });
  function record(call: PreparedTransaction): SubmissionRecord {
    return {
      schemaVersion: 1,
      operationId: call.operationId,
      networkId: "mezo-mainnet",
      contractId: call.contractId,
      ...(call.targetRole ? { targetRole: call.targetRole } : {}),
      blockNumber: String(call.coordinate.blockNumber),
      blockHash: call.coordinate.blockHash,
      call: {
        chainId: "31612",
        from: call.from,
        to: call.to,
        data: call.data,
        value: "0",
        nonce: "0",
      },
      hash: receipt.transactionHash,
      inclusion: null,
    };
  }
  return {
    before,
    reader,
    execution,
    transport,
    record,
    corruptWallet() {
      after = { ...after, token0: { ...after.token0, balance: after.token0.balance + 17n } };
    },
    raw,
  };
}
test.for(["add", "remove"] as const)(
  "BTC basic %s reconciles receipt gas separately from pool principal",
  async (kind) => {
    const h = harness(kind),
      input = {
        operationId: "native-liquidity",
        account: h.before.account,
        key: h.before.key,
        action:
          kind === "add"
            ? { kind, amount0Desired: 500n, amount1Desired: 1000n }
            : { kind, liquidity: 100n },
        bounds: { ...bounds, minLiquidity: kind === "add" ? 1n : 0n, sourceGasReserve: 100n },
      };
    const writer = createBasicLiquidityWriter(h),
      prepared = await writer.prepare(input);
    expect(prepared.transaction.value).toBe(0n);
    await writer.simulate(prepared);
    expect(
      (await writer.reconcile(structuredClone(prepared), h.record(prepared.transaction))).outcome,
    ).toMatchObject({ amount0: 500n, amount1: 1000n, liquidity: 100n, gasFee: 17n });
    h.corruptWallet();
    await expect(writer.reconcile(prepared, h.record(prepared.transaction))).rejects.toMatchObject({
      code: "ReconciliationMismatch",
    });
    await expect(
      createBasicLiquidityWriter({ reader: h.reader, execution: h.execution }).prepare(input),
    ).rejects.toMatchObject({ code: "InvalidInput" });
  },
);
test("BTC basic fee claim requires validated gas and preserves fee/principal separation", async () => {
  const h = harness("fees"),
    writer = createBasicPoolFeeWriter(h),
    prepared = await writer.prepare({
      operationId: "native-fees",
      account: h.before.account,
      key: h.before.key,
      bounds: { minAmount0: 1n, minAmount1: 1n, maxBlockAge: 2n, sourceGasReserve: 100n },
    });
  await writer.simulate(prepared);
  expect((await writer.reconcile(prepared, h.record(prepared.transaction))).outcome).toMatchObject({
    amount0: 2n,
    amount1: 3n,
    gasFee: 17n,
  });
  h.raw.from = h.before.router;
  await expect(writer.reconcile(prepared, h.record(prepared.transaction))).rejects.toMatchObject({
    code: "InvalidTransaction",
  });
});
