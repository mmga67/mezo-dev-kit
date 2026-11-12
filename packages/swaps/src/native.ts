import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { parseUint } from "@mezo-dev-kit/evm";
import type { TokenSnapshot } from "@mezo-dev-kit/tokens";
import { swapRequire } from "./reader.ts";

export function swapGasAsset(): `0x${string}` {
  return getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
}

export function checkSwapGasReserve(input: {
  readonly tokens: readonly TokenSnapshot[];
  readonly tokenIn: `0x${string}`;
  readonly amountIn: bigint;
  readonly sourceGasReserve: bigint | undefined;
}): void {
  const { sourceGasReserve } = input;
  if (sourceGasReserve !== undefined) parseUint(sourceGasReserve);
  const btc = swapGasAsset(),
    tokens = input.tokens.filter((token) => token.target.address === btc);
  if (tokens.length === 0) return;
  swapRequire(
    sourceGasReserve !== undefined && sourceGasReserve > 0n,
    "InvalidInput",
    "positive sourceGasReserve required for BTC routes",
  );
  const needed = parseUint(sourceGasReserve + (input.tokenIn === btc ? input.amountIn : 0n));
  swapRequire(
    tokens.every((token) => token.balance >= needed && token.balance === tokens[0]!.balance),
    "BoundExceeded",
    "BTC wallet cannot cover route input and prepaid gas reserve",
  );
}
