import type { ExecutionReceipt, RpcTransport } from "@mezo-dev-kit/core";
import { parseUint, parseHash32 } from "@mezo-dev-kit/evm";
import type { CLPoolSnapshot } from "@mezo-dev-kit/pools";
import { decodeTokenTransfers } from "@mezo-dev-kit/tokens";
import { swapRequire } from "./reader.ts";
import { verifyCLSwapPoolState } from "./cl-pool-settlement.ts";
import { swapGasAsset } from "./native.ts";
import type { CLSwapQuote } from "./cl-types.ts";
export async function verifyCLSwapSettlement(input: {
  readonly quote: CLSwapQuote;
  readonly after: readonly CLPoolSnapshot[];
  readonly receipt: ExecutionReceipt;
  readonly gasFee: bigint;
  readonly routerNativeBalance: bigint;
  readonly transport: RpcTransport;
}): Promise<void> {
  const { quote, after, receipt, gasFee, transport } = input;
  const btc = swapGasAsset(),
    nativePrincipalDelta =
      quote.inputToken.target.address === btc
        ? -quote.amountIn
        : quote.outputToken.target.address === btc
          ? quote.estimatedAmountOut
          : 0n;
  const requireMatch = (condition: boolean, message: string) => {
    swapRequire(condition, "ReconciliationMismatch", message);
  };
  requireMatch(
    quote.coordinate.blockNumber + 1n === receipt.blockNumber &&
      quote.pools.length === after.length &&
      quote.routerNativeBalance === 0n &&
      input.routerNativeBalance === 0n,
    "CL swap receipt baseline or router custody differs",
  );
  const expectedTransfers = new Map<
    `0x${string}`,
    { from: `0x${string}`; to: `0x${string}`; amount: bigint }[]
  >();
  const addTransfer = (
    token: `0x${string}`,
    from: `0x${string}`,
    to: `0x${string}`,
    amount: bigint,
  ) => {
    const rows = expectedTransfers.get(token) ?? [];
    rows.push({ from, to, amount });
    expectedTransfers.set(token, rows);
  };
  for (const [i, row] of quote.pools.entries()) {
    const before = row.snapshot,
      current = after[i],
      hop = quote.route[i];
    requireMatch(current !== undefined && hop !== undefined, "CL swap pool result missing");
    if (!current || !hop) throw new Error("unreachable CL route");
    const zeroForOne = hop.tokenIn === before.key.token0;
    const recipient = i === quote.pools.length - 1 ? quote.account : quote.router.address,
      payer = i === 0 ? quote.account : quote.router.address;
    await verifyCLSwapPoolState({
      row,
      current,
      zeroForOne,
      router: quote.router.address,
      recipient,
      receipt,
      transport,
    });
    for (const [beforeToken, afterToken] of [
      [before.token0, current.token0],
      [before.token1, current.token1],
    ]) {
      if (!beforeToken || !afterToken) throw new Error("unreachable CL asset");
      const address = beforeToken.target.address,
        delta =
          address === quote.inputToken.target.address
            ? -quote.amountIn
            : address === quote.outputToken.target.address
              ? quote.estimatedAmountOut
              : 0n;
      requireMatch(
        afterToken.target.address === address &&
          afterToken.balance === beforeToken.balance + delta - (address === btc ? gasFee : 0n) &&
          (address !== btc ||
            (beforeToken.balance === before.nativeBalance &&
              afterToken.balance === current.nativeBalance)),
        "CL wallet asset delta differs",
      );
    }
    requireMatch(
      current.nativeBalance === before.nativeBalance + nativePrincipalDelta - gasFee,
      "CL native gas accounting differs",
    );
    addTransfer(hop.tokenIn, payer, before.pool, row.amountIn);
    addTransfer(hop.tokenOut, before.pool, recipient, row.amountOut);
  }
  const touched = [
    quote.account,
    quote.router.address,
    ...quote.pools.map((row) => row.snapshot.pool),
  ];
  for (const [token, expected] of expectedTransfers) {
    const transfers = decodeTokenTransfers(receipt, token).filter(
      (row) => touched.includes(row.from) || touched.includes(row.to),
    );
    requireMatch(transfers.length === expected.length, "CL swap token transfer count differs");
    for (const e of expected)
      requireMatch(
        transfers.filter((row) => row.from === e.from && row.to === e.to && row.amount === e.amount)
          .length === 1,
        "CL swap token payer, recipient or amount differs",
      );
  }
  const final = await transport.getBlock(receipt.blockNumber);
  requireMatch(
    final !== undefined &&
      final !== null &&
      parseHash32(final.hash) === receipt.blockHash &&
      parseUint(await transport.getChainId()) === quote.coordinate.chainId,
    "CL swap settlement coordinate changed",
  );
}
