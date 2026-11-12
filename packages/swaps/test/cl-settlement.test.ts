import assert from "node:assert/strict";
import { expect, test } from "vitest";
import { getNativeAssetProfile, getTokenInterface, resolveEvent } from "@mezo-dev-kit/contracts";
import type { ContractAbiEntry } from "@mezo-dev-kit/contracts";
import { createRpcTransport } from "@mezo-dev-kit/core";
import type { ExecutionReceipt } from "@mezo-dev-kit/core";
import { keccak256, toRpcQuantity } from "@mezo-dev-kit/evm";
import { verifyCLSwapSettlement } from "../src/cl-settlement.ts";
import { encodeCLSwapPath } from "../src/index.ts";
import type { CLSwapQuote } from "../src/index.ts";
import { clFixture, clQuoteFixture } from "./cl-fixture.ts";
/** Fixture-only static event words, including sign extension for int24 boundaries. */
function log(
  abi: ContractAbiEntry,
  address: `0x${string}`,
  args: readonly (bigint | `0x${string}`)[],
  receipt: ExecutionReceipt,
  index: number,
) {
  assert(Array.isArray(abi.inputs) && typeof abi.name === "string");
  const inputs = abi.inputs.map((value: unknown) => {
    assert(value && typeof value === "object" && !Array.isArray(value));
    const p = value as Record<string, unknown>;
    assert(typeof p.type === "string" && /^(address|u?int(24|128|160|256))$/.test(p.type));
    return { type: p.type, indexed: p.indexed === true };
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
    const word = (
      typeof value === "bigint" ? BigInt.asUintN(256, value).toString(16) : value.slice(2)
    ).padStart(64, "0");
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
function fixture(native?: "input" | "output") {
  let quote = clQuoteFixture();
  if (native) {
    const btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
    const row = quote.pools[0]!,
      name = native === "input" ? "token0" : "token1";
    const token = {
      ...row.snapshot[name],
      target: { ...row.snapshot[name].target, address: btc },
      balance: row.snapshot.nativeBalance,
    };
    quote = {
      ...quote,
      route: [{ ...quote.route[0]!, [native === "input" ? "tokenIn" : "tokenOut"]: btc }],
      [native === "input" ? "inputToken" : "outputToken"]: token,
      pools: [
        {
          ...row,
          snapshot: { ...row.snapshot, key: { ...row.snapshot.key, [name]: btc }, [name]: token },
        },
      ],
    };
  }
  const row = quote.pools[0]!,
    before = row.snapshot,
    gasFee = 17n;
  const after = {
    ...before,
    coordinate: { ...before.coordinate, blockNumber: before.coordinate.blockNumber + 1n },
    timestamp: before.timestamp + 1n,
    sqrtPriceX96: row.sqrtPriceX96,
    tick: row.tick,
    liquidity: row.liquidity,
    stakedLiquidity: row.stakedLiquidity,
    globalFee0X128: row.globalFee0X128,
    globalFee1X128: row.globalFee1X128,
    poolBalance0: before.poolBalance0 + quote.amountIn,
    poolBalance1: before.poolBalance1 - quote.estimatedAmountOut,
    token0: {
      ...before.token0,
      balance: before.token0.balance - quote.amountIn - (native === "input" ? gasFee : 0n),
    },
    token1: {
      ...before.token1,
      balance:
        before.token1.balance + quote.estimatedAmountOut - (native === "output" ? gasFee : 0n),
    },
    nativeBalance:
      before.nativeBalance -
      gasFee +
      (native === "input" ? -quote.amountIn : native === "output" ? quote.estimatedAmountOut : 0n),
  };
  const receipt: ExecutionReceipt = {
    blockNumber: after.coordinate.blockNumber,
    blockHash: after.coordinate.blockHash,
    transactionHash: `0x${"ef".repeat(32)}`,
    logs: [],
  };
  const transfer = getTokenInterface().find(
    (row) => row.type === "event" && row.name === "Transfer",
  );
  assert(transfer);
  const logs = [
    log(
      transfer,
      before.key.token1,
      [before.pool, quote.account, quote.estimatedAmountOut],
      receipt,
      0,
    ),
    log(transfer, before.key.token0, [quote.account, before.pool, quote.amountIn], receipt, 1),
    log(
      resolveEvent({
        ...after.coordinate,
        contractId: before.implementation.contractId,
        eventName: "Swap",
      }),
      before.pool,
      [
        quote.router.address,
        quote.account,
        quote.amountIn,
        -quote.estimatedAmountOut,
        row.sqrtPriceX96,
        row.liquidity,
        BigInt(row.tick),
      ],
      receipt,
      2,
    ),
  ];
  const transport = createRpcTransport({
    id: "synthetic-cl-settlement",
    request: async (input) => {
      if (input.method === "eth_getBlockByNumber")
        return {
          number: toRpcQuantity(after.coordinate.blockNumber),
          hash: after.coordinate.blockHash,
          timestamp: toRpcQuantity(after.timestamp),
        };
      if (input.method === "eth_chainId") return toRpcQuantity(after.coordinate.chainId);
      if (input.method === "eth_call")
        return `0x${[row.gaugeFeeAfter0, row.gaugeFeeAfter1].map((value) => value.toString(16).padStart(64, "0")).join("")}`;
      throw new Error(`unexpected ${input.method}`);
    },
  });
  return {
    quote,
    after: [after],
    receipt: { ...receipt, logs },
    gasFee,
    routerNativeBalance: 0n,
    transport,
  };
}
test("CL settlement proves exact pool output, fee allocation, wallet and nonzero gas", async () => {
  await expect(verifyCLSwapSettlement(fixture())).resolves.toBeUndefined();
});
test("intermediate BTC crosses two CL pools without becoming wallet proceeds or double-counting gas", async () => {
  const base = clFixture(),
    btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress,
    output = `0x${"dd".repeat(20)}` as const;
  const first = clQuoteFixture({
    snapshot: {
      ...base,
      key: { ...base.key, token1: btc },
      token1: {
        ...base.token1,
        target: { ...base.token1.target, address: btc },
        balance: base.nativeBalance,
      },
    },
  });
  const second = clQuoteFixture({
    amountIn: first.estimatedAmountOut,
    snapshot: {
      ...base,
      pool: `0x${"77".repeat(20)}`,
      key: { ...base.key, token0: btc, token1: output },
      token0: {
        ...base.token0,
        target: { ...base.token0.target, address: btc },
        balance: base.nativeBalance,
      },
      token1: { ...base.token1, target: { ...base.token1.target, address: output } },
    },
  });
  const route = [...first.route, ...second.route];
  const quote: CLSwapQuote = {
    ...first,
    route,
    path: encodeCLSwapPath(route),
    intermediateAssets: [btc],
    pools: [...first.pools, ...second.pools],
    outputToken: second.outputToken,
    estimatedAmountOut: second.estimatedAmountOut,
    amounts: [first.amountIn, first.estimatedAmountOut, second.estimatedAmountOut],
  };
  const gasFee = 17n;
  const after = quote.pools.map((row, i) => {
    const s = row.snapshot;
    return {
      ...s,
      coordinate: { ...s.coordinate, blockNumber: s.coordinate.blockNumber + 1n },
      timestamp: s.timestamp + 1n,
      sqrtPriceX96: row.sqrtPriceX96,
      tick: row.tick,
      liquidity: row.liquidity,
      stakedLiquidity: row.stakedLiquidity,
      globalFee0X128: row.globalFee0X128,
      globalFee1X128: row.globalFee1X128,
      poolBalance0: s.poolBalance0 + row.amountIn,
      poolBalance1: s.poolBalance1 - row.amountOut,
      nativeBalance: s.nativeBalance - gasFee,
      token0: { ...s.token0, balance: s.token0.balance - (i === 0 ? quote.amountIn : gasFee) },
      token1: {
        ...s.token1,
        balance: s.token1.balance + (i === 1 ? quote.estimatedAmountOut : -gasFee),
      },
    };
  });
  const receipt: ExecutionReceipt = {
    blockNumber: after[0]!.coordinate.blockNumber,
    blockHash: after[0]!.coordinate.blockHash,
    transactionHash: `0x${"fa".repeat(32)}`,
    logs: [],
  };
  const transfer = getTokenInterface().find(
    (row) => row.type === "event" && row.name === "Transfer",
  );
  assert(transfer);
  const logs: unknown[] = [];
  for (const [i, row] of quote.pools.entries()) {
    const s = row.snapshot,
      payer = i === 0 ? quote.account : quote.router.address,
      recipient = i === 1 ? quote.account : quote.router.address;
    logs.push(log(transfer, s.key.token0, [payer, s.pool, row.amountIn], receipt, logs.length));
    logs.push(
      log(transfer, s.key.token1, [s.pool, recipient, row.amountOut], receipt, logs.length),
    );
    logs.push(
      log(
        resolveEvent({
          ...s.coordinate,
          contractId: s.implementation.contractId,
          eventName: "Swap",
        }),
        s.pool,
        [
          quote.router.address,
          recipient,
          row.amountIn,
          -row.amountOut,
          row.sqrtPriceX96,
          row.liquidity,
          BigInt(row.tick),
        ],
        receipt,
        logs.length,
      ),
    );
  }
  const transport = createRpcTransport({
    id: "intermediate-btc-fixture",
    request: async ({ method, params }) => {
      if (method === "eth_chainId") return "0x7b7c";
      if (method === "eth_getBlockByNumber")
        return {
          number: toRpcQuantity(receipt.blockNumber),
          hash: receipt.blockHash,
          timestamp: toRpcQuantity(after[0]!.timestamp),
        };
      if (method === "eth_call") {
        const call = params[0] as { to?: unknown },
          row = quote.pools.find((p) => p.snapshot.pool === call.to);
        assert(row);
        return `0x${[row.gaugeFeeAfter0, row.gaugeFeeAfter1].map((v) => v.toString(16).padStart(64, "0")).join("")}`;
      }
      throw new Error(`unexpected ${method}`);
    },
  });
  const input = {
    quote,
    after,
    receipt: { ...receipt, logs },
    gasFee,
    routerNativeBalance: 0n,
    transport,
  };
  await expect(verifyCLSwapSettlement(input)).resolves.toBeUndefined();
  await expect(
    verifyCLSwapSettlement({
      ...input,
      after: after.map((s) => ({ ...s, nativeBalance: s.nativeBalance - gasFee })),
    }),
  ).rejects.toMatchObject({ code: "ReconciliationMismatch" });
  await expect(
    verifyCLSwapSettlement({
      ...input,
      receipt: { ...receipt, logs: logs.filter((_, i) => i !== 3) },
    }),
  ).rejects.toMatchObject({ code: "ReconciliationMismatch" });
});
test.for(["input", "output"] as const)(
  "BTC %s settlement separates transfer principal and native gas",
  async (native) => {
    const f = fixture(native);
    await expect(verifyCLSwapSettlement(f)).resolves.toBeUndefined();
    const after = f.after.map((s) => ({ ...s, nativeBalance: s.nativeBalance + f.gasFee }));
    await expect(verifyCLSwapSettlement({ ...f, after })).rejects.toMatchObject({
      code: "ReconciliationMismatch",
    });
  },
);
test.for([
  "wallet",
  "custody",
  "gas",
  "fee",
  "price",
  "stake",
  "refund",
  "missing-payment",
] as const)("CL %s corruption cannot reconcile", async (kind) => {
  const f = fixture(),
    a = f.after[0]!;
  let after = a,
    receipt = f.receipt,
    routerNativeBalance = 0n;
  if (kind === "wallet") after = { ...a, token1: { ...a.token1, balance: a.token1.balance + 1n } };
  if (kind === "custody") after = { ...a, poolBalance0: a.poolBalance0 + 1n };
  if (kind === "gas") after = { ...a, nativeBalance: a.nativeBalance + 1n };
  if (kind === "fee") after = { ...a, globalFee0X128: a.globalFee0X128 + 1n };
  if (kind === "price") after = { ...a, sqrtPriceX96: a.sqrtPriceX96 + 1n };
  if (kind === "stake") after = { ...a, stakedLiquidity: a.stakedLiquidity + 1n };
  if (kind === "refund") routerNativeBalance = 1n;
  if (kind === "missing-payment") receipt = { ...receipt, logs: receipt.logs.slice(1) };
  await expect(
    verifyCLSwapSettlement({ ...f, after: [after], receipt, routerNativeBalance }),
  ).rejects.toMatchObject({ code: "ReconciliationMismatch" });
});
