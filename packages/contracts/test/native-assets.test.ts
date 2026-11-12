import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { getNativeAssetProfile, getNativeTokenProfile, resolveOperation } from "../src/index.ts";
import { validateNativeAssetEvidence } from "../tools/native-asset-evidence.ts";
import { object, objects } from "../../../scripts/lib/json.ts";

function fixture() {
  const read = (path: string): unknown =>
    JSON.parse(
      readFileSync(new URL(`../../../knowledge/contracts/${path}`, import.meta.url), "utf8"),
    );
  const old = object(read("records/native-transfer-token-runtime.json"), "old profile");
  return {
    profile: read("records/native-asset-runtime.json"),
    source: read("artifacts/native-asset-client-v13-0-1.json"),
    observation: read("artifacts/native-asset-observation-2026-11-11.json"),
    btcRuntime: objects(old.records, "runtime records")[2],
  };
}

test("native profiles distinguish gas custody and preserve the existing BTC identity owner", () => {
  const btc = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" });
  const mezo = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "mezo" });
  expect(btc.nativeGasAsset).toBe(true);
  expect(mezo.nativeGasAsset).toBe(false);
  expect(btc.tokenAddress).not.toBe(mezo.tokenAddress);
  expect(btc.decimals).toBe(18);
  expect(mezo.decimals).toBe(18);
  expect(
    getNativeTokenProfile({ networkId: btc.networkId, tokenAddress: btc.tokenAddress })
      .addressCodeSha256,
  ).toBe(btc.addressCodeSha256);
  expect(btc.observedCoordinate.blockNumber).toBeGreaterThan(0n);
  expect(btc.abi.map((entry) => entry.name)).toEqual(
    expect.arrayContaining(["approve", "transferFrom", "balanceOf"]),
  );
  expect(
    btc.abi.some(
      (entry) =>
        typeof entry.name === "string" &&
        ["mint", "permit", "deposit", "withdraw"].includes(entry.name),
    ),
  ).toBe(false);
  expect(btc.abi).not.toBe(getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }).abi);
});

test("candidate metadata neither broadens Native bridge tokens nor registers executable targets", () => {
  expect(() => getNativeAssetProfile({ networkId: "ethereum-mainnet", asset: "btc" })).toThrow(
    expect.objectContaining({ code: "AbiUnavailable" }),
  );
  const mezo = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "mezo" });
  expect(() =>
    getNativeTokenProfile({ networkId: mezo.networkId, tokenAddress: mezo.tokenAddress }),
  ).toThrow(expect.objectContaining({ code: "AbiUnavailable" }));
  expect(() =>
    resolveOperation({
      contractId: "bridge.native-assets-precompile",
      networkId: "mezo-mainnet",
      blockNumber: mezo.observedCoordinate.blockNumber,
      functionName: "approve",
    }),
  ).toThrow(expect.objectContaining({ code: "AbiUnavailable" }));
});

test("retained release ABI, wrapper bytes and fixed-block numeric reads agree", () => {
  const records = validateNativeAssetEvidence(fixture());
  expect(records).toHaveLength(2);
  expect(records.map((record) => record.asset)).toEqual(["btc", "mezo"]);
});

test.for(["support", "client", "source", "code", "coordinate", "decimals", "btc-owner"] as const)(
  "native evidence rejects changed %s instead of generating candidate metadata",
  (mutation) => {
    const input = fixture();
    const profile = object(input.profile, "profile");
    const observation = object(input.observation, "observation");
    if (mutation === "support") profile.supportStatus = "supported";
    if (mutation === "client") observation.reportedClientVersion = "Mezod/999.0.0/test";
    if (mutation === "source")
      objects(object(input.source, "source").files, "files")[0]!.content = "modified";
    if (mutation === "coordinate") object(observation.coordinate, "coordinate").blockNumber = "1";
    if (mutation === "btc-owner")
      object(input.btcRuntime, "BTC runtime").tokenAddress =
        "0x1111111111111111111111111111111111111111";
    if (mutation === "code" || mutation === "decimals") {
      const call = objects(observation.calls, "calls").find(
        (row) => row.method === (mutation === "code" ? "eth_getCode" : "eth_call"),
      );
      expect(call).toBeDefined();
      object(call!.response, "response").result =
        mutation === "code" ? "0x00" : `0x${"0".repeat(63)}6`;
    }
    expect(() => validateNativeAssetEvidence(input)).toThrow();
  },
);
