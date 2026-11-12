import { sha256 } from "@mezo-dev-kit/evm";
import type { ContractRegistry } from "@mezo-dev-kit/contracts";
import { getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import { verifyContractRuntime } from "@mezo-dev-kit/core";
import type { ReadCoordinate, RpcTransport } from "@mezo-dev-kit/core";
import { parseHash32, parseHexData, parseUint } from "@mezo-dev-kit/evm";
import type { TokenSnapshot } from "@mezo-dev-kit/tokens";
import { poolRequire } from "./errors.ts";
import { POOL_MODEL } from "./model.generated.ts";

/** Shared basic/CL writer token profile; discovery of arbitrary tokens remains read-only. */
export async function verifyPoolWriterAssets(input: {
  readonly registry: Readonly<ContractRegistry>;
  readonly transport: RpcTransport;
  readonly coordinate: ReadCoordinate;
  readonly tokens: readonly [TokenSnapshot, TokenSnapshot];
  readonly poolKey?: Readonly<{ stable: boolean } | { tickSpacing: number }>;
  readonly getMezoClientVersion?: () => Promise<unknown>;
}): Promise<boolean> {
  const { registry, transport, coordinate, tokens } = input,
    musd = registry.resolve({ ...coordinate, contractId: "musd.token" }),
    profiles = [{ ...POOL_MODEL.musdc, decimals: 6 }, POOL_MODEL.musdt],
    native = ["btc", "mezo"].map((asset) =>
      getNativeAssetProfile({ networkId: coordinate.networkId, asset: asset as "btc" | "mezo" }),
    ),
    selectedNative = native.filter((profile) =>
      tokens.some((token) => token.target.address === profile.tokenAddress),
    );
  if (selectedNative.length > 0) {
    const key = input.poolKey,
      versionPort = input.getMezoClientVersion;
    const addresses = new Map<string, string>([
      ["musd", musd.address],
      ...native.map((profile) => [profile.asset, profile.tokenAddress] as const),
    ]);
    const admitted = POOL_MODEL.nativePairs.some(
      (pair) =>
        pair.assets.every((asset, i) => tokens[i]?.target.address === addresses.get(asset)) &&
        key !== undefined &&
        (pair.family === "basic"
          ? "stable" in key && pair.stable === key.stable
          : "tickSpacing" in key && pair.tickSpacing === key.tickSpacing),
    );
    if (!admitted || versionPort === undefined) return false;
    const version = await versionPort();
    for (const profile of selectedNative) {
      poolRequire(
        coordinate.blockNumber >= profile.observedCoordinate.blockNumber,
        "UnavailablePool",
        "native execution before retained observation is unqualified",
      );
      poolRequire(
        typeof version === "string" && version.startsWith(profile.reportedClientVersionPrefix),
        "IdentityMismatch",
        "native writer client assertion changed",
      );
      poolRequire(
        sha256(parseHexData(await transport.getCode(profile.tokenAddress, coordinate))).slice(2) ===
          profile.addressCodeSha256,
        "IdentityMismatch",
        "native writer token wrapper changed",
      );
      const token = tokens.find((row) => row.target.address === profile.tokenAddress)!;
      poolRequire(
        token.decimals === BigInt(profile.decimals),
        "IdentityMismatch",
        "native writer precision changed",
      );
      if (profile.nativeGasAsset)
        poolRequire(
          token.balance === parseUint(await transport.getBalance(token.account, coordinate)),
          "IdentityMismatch",
          "BTC token and native wallet balances differ",
        );
    }
  }
  const compatible = tokens.every(
    (token) =>
      token.target.address === musd.address ||
      profiles.some((profile) => token.target.address === profile.address) ||
      selectedNative.some((profile) => token.target.address === profile.tokenAddress),
  );
  if (!compatible) return false;
  if (tokens.some((token) => token.target.address === musd.address))
    await verifyContractRuntime({ contract: musd, coordinate, transport });
  for (const profile of profiles.filter((profile) =>
    tokens.some((token) => token.target.address === profile.address),
  )) {
    for (const [address, expected] of [
      [profile.address, profile.addressCodeSha256],
      [profile.implementationAddress, profile.implementationCodeSha256],
    ] as const) {
      const code = parseHexData(await transport.getCode(address, coordinate));
      poolRequire(
        sha256(code).slice(2) === expected,
        "IdentityMismatch",
        "mapped ERC20 writer asset runtime changed",
      );
    }
    poolRequire(
      parseHash32(
        await transport.getStorage(profile.address, profile.implementationSlot, coordinate),
      ) === `0x${"0".repeat(24)}${profile.implementationAddress.slice(2)}`,
      "IdentityMismatch",
      "mapped ERC20 writer asset implementation changed",
    );
  }
  poolRequire(
    tokens.every(
      (token) =>
        token.decimals ===
        BigInt(
          token.target.address === musd.address
            ? 18
            : (profiles.find((profile) => profile.address === token.target.address) ??
                selectedNative.find((profile) => profile.tokenAddress === token.target.address))!
                .decimals,
        ),
    ),
    "IdentityMismatch",
    "writer asset precision changed",
  );
  return true;
}
