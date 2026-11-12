import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createContractRegistry, getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { createRpcTransport } from "@mezo-dev-kit/core";
import type { RpcRequest } from "@mezo-dev-kit/core";
import { createAbiCodec } from "@mezo-dev-kit/evm";
import {
  createBasicPoolReader,
  createCLPoolReader,
  sortBasicPoolKey,
  sortCLPoolKey,
} from "../src/index.ts";
import { verifyPoolWriterAssets } from "../src/assets.ts";

/** Retained fixed-block responses pass through the real readers, RPC validators and runtime checks. */
function replay(index: number) {
  const evidence = JSON.parse(
    readFileSync(
      new URL(
        "../../../../knowledge/protocols/pools/evidence/native-pools-2026-11-11.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as {
    publicReaders: {
      results: {
        family: "basic" | "concentrated";
        snapshot: {
          pool: `0x${string}`;
          account: `0x${string}`;
          coordinate: { blockNumber: string };
          key: {
            token0: `0x${string}`;
            token1: `0x${string}`;
            stable?: boolean;
            tickSpacing?: number;
          };
        };
      }[];
      calls: { method: string; params: readonly unknown[]; response: { result: unknown } }[];
    };
  };
  const candidate = evidence.publicReaders.results[index];
  if (!candidate) throw new Error("missing native replay candidate");
  const responses = new Map(
    evidence.publicReaders.calls.map((row) => [
      JSON.stringify([row.method, row.params]),
      row.response.result,
    ]),
  );
  let mutate = (_method: string, _params: readonly unknown[], value: unknown): unknown => value;
  const request: RpcRequest = async ({ method, params }) => {
    const key = JSON.stringify([method, params]);
    if (!responses.has(key)) throw new Error(`unrecorded RPC ${key}`);
    return mutate(method, params, structuredClone(responses.get(key)));
  };
  const config = {
    networkId: "mezo-mainnet" as const,
    registry: createContractRegistry(),
    transport: createRpcTransport({ id: "native-pool-replay", request }),
    getMezoClientVersion: () => request({ method: "web3_clientVersion", params: [] }),
  };
  async function read(native = true) {
    const selected = native
        ? config
        : { networkId: config.networkId, registry: config.registry, transport: config.transport },
      s = candidate!.snapshot,
      base = { account: s.account, blockNumber: BigInt(s.coordinate.blockNumber) };
    if (candidate!.family === "basic")
      return createBasicPoolReader(selected).read({
        ...base,
        key: sortBasicPoolKey({
          tokenA: s.key.token0,
          tokenB: s.key.token1,
          stable: s.key.stable === true,
        }),
      });
    if (s.key.tickSpacing === undefined) throw new Error("missing spacing");
    return createCLPoolReader(selected).read({
      ...base,
      key: sortCLPoolKey({
        tokenA: s.key.token0,
        tokenB: s.key.token1,
        tickSpacing: s.key.tickSpacing,
      }),
    });
  }
  return {
    read,
    config,
    candidate,
    setMutation(value: typeof mutate) {
      mutate = value;
    },
  };
}
test.for([0, 1, 2, 3])(
  "native pool %s replays verified discovery and needs explicit native-client configuration",
  async (index) => {
    const r = replay(index);
    expect(await r.read()).toMatchObject({
      pool: r.candidate.snapshot.pool,
      writeCompatible: true,
    });
    expect(await r.read(false)).toMatchObject({
      pool: r.candidate.snapshot.pool,
      writeCompatible: false,
    });
    const snapshot = await r.read();
    expect(
      await verifyPoolWriterAssets({
        ...r.config,
        coordinate: snapshot.coordinate,
        tokens: [snapshot.token0, snapshot.token1],
        poolKey: r.candidate.family === "basic" ? { stable: true } : { tickSpacing: 1 },
      }),
    ).toBe(false);
  },
);
test.for(["client", "wrapper", "precision", "native-balance"] as const)(
  "BTC pool rejects changed %s",
  async (kind) => {
    const r = replay(1),
      profile = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" }),
      codec = createAbiCodec();
    const decimals = profile.abi.find((row) => row.type === "function" && row.name === "decimals");
    if (!decimals) throw new Error("missing decimals ABI");
    const data = codec.encodeFunction(decimals, []);
    r.setMutation((method, params, value) => {
      if (kind === "client" && method === "web3_clientVersion") return "Mezod/unknown";
      if (kind === "wrapper" && method === "eth_getCode" && params[0] === profile.tokenAddress)
        return "0x00";
      const call = params[0] as { to?: unknown; data?: unknown } | undefined;
      if (
        kind === "precision" &&
        method === "eth_call" &&
        call?.to === profile.tokenAddress &&
        call.data === data
      )
        return `0x${"0".repeat(63)}6`;
      if (
        kind === "native-balance" &&
        method === "eth_getBalance" &&
        params[0] === r.candidate.snapshot.account
      )
        return "0x1";
      return value;
    });
    await expect(r.read()).rejects.toMatchObject({ code: "IdentityMismatch" });
  },
);
test("native execution before the retained observation remains unqualified", async () => {
  const r = replay(0),
    snapshot = await r.read(),
    profile = getNativeAssetProfile({ networkId: "mezo-mainnet", asset: "btc" });
  await expect(
    verifyPoolWriterAssets({
      ...r.config,
      tokens: [snapshot.token0, snapshot.token1],
      poolKey: { stable: false },
      coordinate: {
        ...snapshot.coordinate,
        blockNumber: profile.observedCoordinate.blockNumber - 1n,
      },
    }),
  ).rejects.toMatchObject({ code: "UnavailablePool" });
});
