import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { parseUint } from "@mezo-dev-kit/evm";
import type { TokenSnapshot } from "@mezo-dev-kit/tokens";
import { poolRequire } from "./errors.ts";

export function isPoolGasAsset(token: `0x${string}`): boolean {
  return token === getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
}

/** Preflight policy only: future receipts cannot fund prepaid gas and the signer retains fee control. */
export function checkPoolGasReserve(
  tokens: readonly TokenSnapshot[],
  desired: readonly bigint[],
  sourceGasReserve: bigint | undefined,
): void {
  if (sourceGasReserve !== undefined) parseUint(sourceGasReserve);
  tokens.forEach((token, index) => {
    if (!isPoolGasAsset(token.target.address)) return;
    poolRequire(
      sourceGasReserve !== undefined && sourceGasReserve > 0n,
      "InvalidInput",
      "positive sourceGasReserve required for BTC pool operations",
    );
    poolRequire(
      token.balance >= parseUint((desired[index] ?? 0n) + sourceGasReserve),
      "BoundExceeded",
      "BTC wallet cannot cover maximum pool payment and gas reserve",
    );
  });
}
