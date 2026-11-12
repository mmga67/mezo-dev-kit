import { resolveBasicPoolInterface } from "@mezo-dev-kit/contracts";
import { getReceiptLogs } from "@mezo-dev-kit/core";
import type { ExecutionReceipt, RpcTransport } from "@mezo-dev-kit/core";
import { createAbiCodec, parseHash32, parseUint } from "@mezo-dev-kit/evm";
import { calculateBasicSwapFee } from "@mezo-dev-kit/pools";
import type { BasicPoolSnapshot, CLPoolSnapshot } from "@mezo-dev-kit/pools";
import { createTokenReader, decodeTokenTransfers } from "@mezo-dev-kit/tokens";
import { verifyCLSwapPoolState } from "./cl-pool-settlement.ts";
import { sameAtomicCoordinate } from "./atomic-reader.ts";
import type { AtomicMixedSwapQuote } from "./atomic-types.ts";
import { swapRequire } from "./reader.ts";
import { ATOMIC_SWAP_RECIPE as recipe } from "./atomic.generated.ts";

/** Exact direct pool-to-pool custody; stray router assets are never treated as output. */
export async function verifyAtomicMixedSwapSettlement(input: {
  readonly quote: AtomicMixedSwapQuote;
  readonly concentratedLiquidity: CLPoolSnapshot;
  readonly basic: BasicPoolSnapshot;
  readonly receipt: ExecutionReceipt;
  readonly gasFee: bigint;
  readonly transport: RpcTransport;
}): Promise<void> {
  const { quote: q, concentratedLiquidity: cl, basic, receipt, gasFee, transport } = input;
  const match = (condition: boolean, message: string) => {
    swapRequire(condition, "ReconciliationMismatch", message);
  };
  const row = q.concentratedLiquidity.pools[0],
    before = q.basic.pools[0];
  match(
    row !== undefined &&
      before !== undefined &&
      q.coordinate.blockNumber + 1n === receipt.blockNumber,
    "atomic receipt predecessor missing",
  );
  if (!row || !before) throw new Error("unreachable atomic pool");
  match(
    sameAtomicCoordinate(cl.coordinate, basic.coordinate) &&
      basic.coordinate.blockHash === receipt.blockHash &&
      basic.coordinate.blockNumber === receipt.blockNumber &&
      basic.coordinate.chainId === q.coordinate.chainId &&
      basic.coordinate.networkId === q.coordinate.networkId,
    "atomic post-state coordinate differs",
  );
  await verifyCLSwapPoolState({
    row,
    current: cl,
    zeroForOne: recipe.assets.musdc === row.snapshot.key.token0,
    router: q.router.address,
    recipient: basic.pool,
    receipt,
    transport,
  });
  match(
    basic.pool === before.pool &&
      basic.factory === before.factory &&
      basic.factoryRegistry === before.factoryRegistry &&
      basic.implementation === before.implementation &&
      basic.poolFees === before.poolFees &&
      basic.key.token0 === before.key.token0 &&
      basic.key.token1 === before.key.token1 &&
      basic.key.stable &&
      basic.account === q.account &&
      basic.writeCompatible &&
      !basic.paused &&
      basic.feeBps === before.feeBps &&
      before.poolBalance0 === before.reserve0 &&
      before.poolBalance1 === before.reserve1,
    "atomic basic identity or baseline differs",
  );
  const codec = createAbiCodec(),
    abi = resolveBasicPoolInterface({ networkId: q.coordinate.networkId, role: "pool" }).abi;
  const swap = abi.find((entry) => entry.type === "event" && entry.name === "Swap"),
    fees = abi.find((entry) => entry.type === "event" && entry.name === "Fees");
  const logs = getReceiptLogs(receipt, basic.pool),
    swaps = logs.map((log) => codec.decodeEvent(swap, log)).filter((value) => value !== null),
    feeRows = logs.map((log) => codec.decodeEvent(fees, log)).filter((value) => value !== null);
  const zeroForOne = recipe.assets.musd === before.key.token0,
    amountIn = q.estimatedIntermediateAmount,
    amountOut = q.estimatedAmountOut,
    fee = calculateBasicSwapFee({ amountIn, feeBps: before.feeBps });
  const in0 = zeroForOne ? amountIn : 0n,
    in1 = zeroForOne ? 0n : amountIn,
    out0 = zeroForOne ? 0n : amountOut,
    out1 = zeroForOne ? amountOut : 0n,
    fee0 = zeroForOne ? fee : 0n,
    fee1 = zeroForOne ? 0n : fee;
  const expected = [q.router.address, q.account, in0, in1, out0, out1];
  match(
    swaps.length === 1 &&
      swaps[0]?.length === expected.length &&
      swaps[0].every((value, i) => value === expected[i]),
    "atomic basic Swap event differs",
  );
  match(
    feeRows.length === (fee === 0n ? 0 : 1) &&
      (fee === 0n ||
        (feeRows[0]?.[0] === q.router.address && feeRows[0][1] === fee0 && feeRows[0][2] === fee1)),
    "atomic basic fee event differs",
  );
  match(
    basic.reserve0 === before.reserve0 + in0 - out0 - fee0 &&
      basic.reserve1 === before.reserve1 + in1 - out1 - fee1 &&
      basic.poolBalance0 === basic.reserve0 &&
      basic.poolBalance1 === basic.reserve1 &&
      basic.totalSupply === before.totalSupply &&
      basic.poolLpBalance === before.poolLpBalance &&
      basic.lp.balance === before.lp.balance,
    "atomic basic reserve or LP custody differs",
  );
  const expectedTransfers = [
    { token: recipe.assets.musdc, rows: [{ from: q.account, to: cl.pool, amount: q.amountIn }] },
    {
      token: recipe.assets.musd,
      rows: [
        { from: cl.pool, to: basic.pool, amount: amountIn },
        ...(fee === 0n ? [] : [{ from: basic.pool, to: basic.poolFees, amount: fee }]),
      ],
    },
    { token: recipe.assets.musdt, rows: [{ from: basic.pool, to: q.account, amount: amountOut }] },
  ];
  const touched = [q.account, q.router.address, cl.pool, basic.pool, basic.poolFees];
  for (const expected of expectedTransfers) {
    const actual = decodeTokenTransfers(receipt, expected.token).filter(
      (row) => touched.includes(row.from) || touched.includes(row.to),
    );
    match(
      actual.length === expected.rows.length &&
        expected.rows.every(
          (row) =>
            actual.filter(
              (value) =>
                value.from === row.from && value.to === row.to && value.amount === row.amount,
            ).length === 1,
        ),
      "atomic payer/recipient movements differ",
    );
  }
  for (const [oldPool, newPool] of [
    [row.snapshot, cl],
    [before, basic],
  ] as const) {
    for (const [oldToken, newToken] of [
      [oldPool.token0, newPool.token0],
      [oldPool.token1, newPool.token1],
    ] as const) {
      const token = oldToken.target.address,
        delta =
          token === recipe.assets.musdc
            ? -q.amountIn
            : token === recipe.assets.musdt
              ? amountOut
              : 0n;
      match(
        newToken.target.address === token &&
          newToken.decimals === oldToken.decimals &&
          newToken.balance === oldToken.balance + delta,
        "atomic wallet principal or intermediate balance differs",
      );
    }
  }
  match(
    cl.nativeBalance === row.snapshot.nativeBalance - gasFee,
    "atomic wallet gas accounting differs",
  );
  const tokens = createTokenReader({ transport }),
    bases = [q.inputToken, q.concentratedLiquidity.outputToken, q.outputToken];
  const custody = await Promise.all(
    bases.map((token) =>
      tokens.read({
        coordinate: cl.coordinate,
        account: q.router.address,
        target: token.target,
        spender: q.router.address,
      }),
    ),
  );
  match(
    custody.every((token, i) => token.balance === q.routerBalances[i]) &&
      parseUint(await transport.getBalance(q.router.address, cl.coordinate)) ===
        q.routerNativeBalance,
    "atomic router stray custody changed",
  );
  const anchor = await transport.getBlock(receipt.blockNumber);
  match(
    anchor !== undefined &&
      anchor !== null &&
      parseHash32(anchor.hash) === receipt.blockHash &&
      parseUint(await transport.getChainId()) === q.coordinate.chainId,
    "atomic settlement anchor changed",
  );
}
