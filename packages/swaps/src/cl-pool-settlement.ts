import { resolveEvent } from "@mezo-dev-kit/contracts";
import { getReceiptLogs } from "@mezo-dev-kit/core";
import type { ExecutionReceipt, RpcTransport } from "@mezo-dev-kit/core";
import { createAbiCodec, parseUint } from "@mezo-dev-kit/evm";
import type { CLPoolSnapshot } from "@mezo-dev-kit/pools";
import type { CLSwapPoolQuote } from "./cl-types.ts";
import { swapRequire } from "./reader.ts";
const codec = createAbiCodec();
/** Verify one pool transition independently of route-level payer/wallet custody. */
export async function verifyCLSwapPoolState(input: {
  readonly row: CLSwapPoolQuote;
  readonly current: CLPoolSnapshot;
  readonly zeroForOne: boolean;
  readonly router: `0x${string}`;
  readonly recipient: `0x${string}`;
  readonly receipt: ExecutionReceipt;
  readonly transport: RpcTransport;
}): Promise<void> {
  const { row, current, zeroForOne, router, recipient, receipt, transport } = input,
    before = row.snapshot;
  const delta0 = zeroForOne ? row.amountIn : -row.amountOut,
    delta1 = zeroForOne ? -row.amountOut : row.amountIn;
  const requireMatch = (condition: boolean, message: string) => {
    swapRequire(condition, "ReconciliationMismatch", message);
  };
  requireMatch(
    current.coordinate.blockNumber === receipt.blockNumber &&
      current.coordinate.blockHash === receipt.blockHash &&
      current.coordinate.chainId === before.coordinate.chainId &&
      current.coordinate.networkId === before.coordinate.networkId &&
      current.account === before.account &&
      current.pool === before.pool &&
      current.factory.address === before.factory.address &&
      current.implementation.address === before.implementation.address &&
      current.manager.address === before.manager.address &&
      current.key.token0 === before.key.token0 &&
      current.key.token1 === before.key.token1 &&
      current.key.tickSpacing === before.key.tickSpacing &&
      current.writeCompatible,
    "CL swap post-state identity differs",
  );
  const abi = resolveEvent({
    ...current.coordinate,
    contractId: current.implementation.contractId,
    eventName: "Swap",
  });
  const swaps = getReceiptLogs(receipt, current.pool)
      .map((log) => codec.decodeEvent(abi, log))
      .filter((row) => row !== null),
    expected = [
      router,
      recipient,
      delta0,
      delta1,
      row.sqrtPriceX96,
      row.liquidity,
      BigInt(row.tick),
    ];
  requireMatch(
    swaps.length === 1 &&
      swaps[0]?.length === expected.length &&
      swaps[0].every((value, j) => value === expected[j]),
    "CL Swap event differs from receipt predecessor quote",
  );
  requireMatch(
    current.sqrtPriceX96 === row.sqrtPriceX96 &&
      current.tick === row.tick &&
      current.liquidity === row.liquidity &&
      current.stakedLiquidity === row.stakedLiquidity &&
      current.globalFee0X128 === row.globalFee0X128 &&
      current.globalFee1X128 === row.globalFee1X128 &&
      current.poolBalance0 === before.poolBalance0 + delta0 &&
      current.poolBalance1 === before.poolBalance1 + delta1 &&
      current.fee === before.fee &&
      current.unstakedFee === before.unstakedFee &&
      current.gauge?.address === before.gauge?.address &&
      current.gauge?.alive === before.gauge?.alive &&
      current.gauge?.stakeCount === before.gauge?.stakeCount &&
      current.ownedCount === before.ownedCount &&
      current.nftSupply === before.nftSupply &&
      current.unlocked,
    "CL pool price, liquidity, fees or custody differs",
  );
  const feeAbi = current.implementation.readAbi.find(
    (row) => row.type === "function" && row.name === "gaugeFees",
  );
  requireMatch(feeAbi !== undefined, "CL gauge fee getter missing");
  const fees = codec.decodeFunction(
    feeAbi,
    await transport.read({
      ...current.coordinate,
      contractId: current.implementation.contractId,
      address: current.pool,
      data: codec.encodeFunction(feeAbi, []),
    }),
  );
  requireMatch(
    parseUint(fees[0], 128) === row.gaugeFeeAfter0 &&
      parseUint(fees[1], 128) === row.gaugeFeeAfter1,
    "CL gauge fee custody accounting differs",
  );
  for (const crossed of row.crossings) {
    const tick = current.ticks.find((t) => t.tick === crossed.tick);
    requireMatch(
      tick !== undefined &&
        tick.initialized &&
        tick.liquidityGross === crossed.liquidityGross &&
        tick.liquidityNet === crossed.liquidityNet &&
        tick.stakedLiquidityNet === crossed.stakedLiquidityNet &&
        tick.feeGrowthOutside0X128 === crossed.feeOutsideAfter0X128 &&
        tick.feeGrowthOutside1X128 === crossed.feeOutsideAfter1X128,
      "CL crossed tick accounting differs",
    );
  }
}
