import { expect, test } from "vitest";
import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { forecastBasicLiquidity, sortBasicPoolKey } from "../src/index.ts";
import { snapshot, bounds } from "./fixtures.ts";
test("BTC liquidity reserves gas against desired maxima, and withdrawals require prepaid gas", () => {
  const base = snapshot(),
    btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
  const state = {
    ...base,
    key: { ...base.key, token0: btc },
    token0: { ...base.token0, target: { ...base.token0.target, address: btc }, balance: 600n },
  };
  const add = { kind: "add", amount0Desired: 500n, amount1Desired: 1000n } as const;
  expect(forecastBasicLiquidity(state, add, { ...bounds, sourceGasReserve: 100n })).toMatchObject({
    amount0: 500n,
  });
  for (const sourceGasReserve of [undefined, 0n, 101n])
    expect(() =>
      forecastBasicLiquidity(state, add, {
        ...bounds,
        ...(sourceGasReserve === undefined ? {} : { sourceGasReserve }),
      }),
    ).toThrow();
  expect(() =>
    forecastBasicLiquidity(
      { ...state, token0: { ...state.token0, balance: 0n } },
      { kind: "remove", liquidity: 1n },
      { ...bounds, minLiquidity: 0n, sourceGasReserve: 1n },
    ),
  ).toThrow(expect.objectContaining({ code: "BoundExceeded" }));
});
test("existing-pool deposits select the limiting desired amount and floor LP shares", () => {
  expect(
    forecastBasicLiquidity(
      snapshot(),
      { kind: "add", amount0Desired: 501n, amount1Desired: 2000n },
      bounds,
    ),
  ).toEqual({
    kind: "add",
    amount0: 501n,
    amount1: 1002n,
    liquidity: 100n,
    nextReserve0: 5501n,
    nextReserve1: 11002n,
    nextTotalSupply: 1100n,
  });
  expect(
    forecastBasicLiquidity(
      snapshot(),
      { kind: "add", amount0Desired: 1000n, amount1Desired: 999n },
      bounds,
    ),
  ).toMatchObject({ amount0: 499n, amount1: 999n, liquidity: 99n });
});
test("withdrawal uses LP shares against both balances and burns exactly the requested shares", () => {
  expect(
    forecastBasicLiquidity(
      snapshot(),
      { kind: "remove", liquidity: 99n },
      { ...bounds, minLiquidity: 0n },
    ),
  ).toEqual({
    kind: "remove",
    amount0: 495n,
    amount1: 990n,
    liquidity: 99n,
    nextReserve0: 4505n,
    nextReserve1: 9010n,
    nextTotalSupply: 901n,
  });
});
test.for([{ poolBalance0: 5001n }, { poolLpBalance: 1n }, { poolBalance1: 9999n }])(
  "donations or pending burns cannot silently enter the quote: %o",
  (change) => {
    expect(() =>
      forecastBasicLiquidity(
        { ...snapshot(), ...change },
        { kind: "add", amount0Desired: 500n, amount1Desired: 1000n },
        bounds,
      ),
    ).toThrow(expect.objectContaining({ code: "UnsafeState" }));
  },
);
test("minimum LP, token outputs, expiry, balance and overflow bounds remain explicit", () => {
  const state = snapshot(),
    add = { kind: "add", amount0Desired: 500n, amount1Desired: 1000n } as const;
  expect(() => forecastBasicLiquidity(state, add, { ...bounds, minLiquidity: 101n })).toThrow();
  expect(() => forecastBasicLiquidity(state, add, { ...bounds, minAmount1: 1001n })).toThrow();
  expect(() => forecastBasicLiquidity(state, add, { ...bounds, deadline: 1000n })).toThrow();
  expect(() =>
    forecastBasicLiquidity(
      state,
      { kind: "remove", liquidity: 101n },
      { ...bounds, minLiquidity: 0n },
    ),
  ).toThrow();
  expect(() => forecastBasicLiquidity({ ...state, totalSupply: 0n }, add, bounds)).toThrow();
  expect(() =>
    forecastBasicLiquidity(state, { ...add, amount0Desired: 1n << 255n }, bounds),
  ).toThrow();
});
test("pool keys preserve stable mode while sorting distinct validated token identities", () => {
  const key = snapshot().key;
  expect(sortBasicPoolKey({ tokenA: key.token1, tokenB: key.token0, stable: true })).toEqual({
    ...key,
    stable: true,
  });
  expect(() =>
    sortBasicPoolKey({ tokenA: key.token0, tokenB: key.token0, stable: true }),
  ).toThrow();
});
