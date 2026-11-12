import { expect, test } from "vitest";
import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { checkSwapGasReserve } from "../src/native.ts";
import { clQuoteFixture } from "./cl-fixture.ts";

test.for(["input", "output", "intermediate"] as const)(
  "BTC %s cannot use future swap output to prepay gas",
  (kind) => {
    const q = clQuoteFixture(),
      btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
    const token = {
      ...q.inputToken,
      target: { ...q.inputToken.target, address: btc },
      balance: 110n,
    };
    const input = {
      tokens: [token],
      tokenIn: kind === "input" ? btc : q.outputToken.target.address,
      amountIn: 100n,
      sourceGasReserve: 10n,
    };
    expect(() => {
      checkSwapGasReserve(input);
    }).not.toThrow();
    for (const sourceGasReserve of [undefined, 0n, 111n])
      expect(() => {
        checkSwapGasReserve({ ...input, sourceGasReserve });
      }).toThrow();
    expect(() => {
      checkSwapGasReserve({ ...input, tokens: [{ ...token, balance: 0n }] });
    }).toThrow(expect.objectContaining({ code: "BoundExceeded" }));
    if (kind === "input")
      expect(() => {
        checkSwapGasReserve({ ...input, sourceGasReserve: 11n });
      }).toThrow();
  },
);
test("inconsistent repeated BTC wallet observations reject; other routes retain optional gas policy", () => {
  const q = clQuoteFixture(),
    btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).tokenAddress;
  const token = {
    ...q.inputToken,
    target: { ...q.inputToken.target, address: btc },
    balance: 110n,
  };
  expect(() => {
    checkSwapGasReserve({
      tokens: [token, { ...token, balance: 111n }],
      tokenIn: btc,
      amountIn: 100n,
      sourceGasReserve: 10n,
    });
  }).toThrow();
  expect(() => {
    checkSwapGasReserve({
      tokens: [q.inputToken, q.outputToken],
      tokenIn: q.inputToken.target.address,
      amountIn: q.amountIn,
      sourceGasReserve: undefined,
    });
  }).not.toThrow();
});
