import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import type { RpcRequest } from "@mezo-dev-kit/core";
import { createCLPoolReader, sortCLPoolKey } from "@mezo-dev-kit/pools";
import type { CLPoolSnapshot } from "@mezo-dev-kit/pools";
import { createCLSwapReader } from "@mezo-dev-kit/swaps";
import type { CLSwapQuote } from "@mezo-dev-kit/swaps";
import { createReadConnection } from "../setup.ts";

/** Inspect the bounded BTC/MEZO CL pool and quote an explicit BTC input; no approvals or writes. */
export async function inspectNativePool(input: {
  readonly request: RpcRequest;
  readonly account: `0x${string}`;
  readonly amountIn: bigint;
}): Promise<Readonly<{ pool: CLPoolSnapshot; quote: CLSwapQuote }>> {
  const { registry, transport } = createReadConnection({
    networkId: "mezo-mainnet",
    readRequest: input.request,
  });
  const btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress,
    mezo = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "mezo" }).tokenAddress;
  const pools = createCLPoolReader({
    networkId: "mezo-mainnet",
    registry,
    transport,
    getMezoClientVersion: () => input.request({ method: "web3_clientVersion", params: [] }),
  });
  const key = sortCLPoolKey({ tokenA: btc, tokenB: mezo, tickSpacing: 2000 });
  const pool = await pools.read({ account: input.account, key });
  const swaps = createCLSwapReader({ networkId: "mezo-mainnet", registry, transport, pools });
  const quote = await swaps.quote({
    account: input.account,
    amountIn: input.amountIn,
    route: [{ tokenIn: btc, tokenOut: mezo, tickSpacing: key.tickSpacing }],
    intermediateAssets: [],
    blockNumber: pool.coordinate.blockNumber,
    maxAgeBlocks: 2n,
    budget: { maxSteps: 32, maxBitmapWords: 8, maxCrossedTicks: 16 },
  });
  return { pool, quote };
}
