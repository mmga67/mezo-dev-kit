import { parseAddress, parseHash32 } from "@mezo-dev-kit/evm";
import type { Address, Hash32 } from "@mezo-dev-kit/evm";
import type { NetworkId } from "@mezo-dev-kit/chains";
import { ContractRegistryError } from "./errors.ts";
import type { ContractAbiEntry } from "./registry.ts";
import { NATIVE_ASSET_PROFILES } from "./native-assets.generated.ts";

/** Candidate metadata; a profile never makes a pool, swap or transaction eligible. */
export interface NativeAssetProfile {
  readonly asset: "btc" | "mezo";
  readonly networkId: "mezo-mainnet";
  readonly tokenAddress: Address;
  readonly decimals: number;
  readonly addressCodeSha256: string;
  /** BTC token transfers also change the EVM gas balance. MEZO transfers do not. */
  readonly nativeGasAsset: boolean;
  readonly executionVersions: readonly number[];
  /** Provider-reported client version is an assertion, not native engine proof. */
  readonly reportedClientVersionPrefix: string;
  readonly sourceCommit: string;
  /** SHA-256 of the retained full release ABI, not of the selected operation subset. */
  readonly interfaceSha256: string;
  /** Evidence coordinate only; this is neither an activation boundary nor historical coverage. */
  readonly observedCoordinate: {
    readonly networkId: "mezo-mainnet";
    readonly chainId: bigint;
    readonly blockNumber: bigint;
    readonly blockHash: Hash32;
    readonly blockTimestamp: bigint;
  };
  /** Balance/allowance/decimals and nonpayable approve/transfer/transferFrom interfaces only. */
  readonly abi: readonly ContractAbiEntry[];
}

/** Resolve offline candidate native-asset metadata; no RPC, token discovery or writer admission. */
export function getNativeAssetProfile(input: {
  readonly networkId: NetworkId;
  readonly asset: "btc" | "mezo";
}): Readonly<NativeAssetProfile> {
  const profile = NATIVE_ASSET_PROFILES.find(
    (row) => row.networkId === input.networkId && row.asset === input.asset,
  );
  if (!profile)
    throw new ContractRegistryError("AbiUnavailable", "native asset profile unavailable", {});
  const copy = structuredClone(profile);
  return Object.freeze({
    ...copy,
    tokenAddress: parseAddress(copy.tokenAddress),
    observedCoordinate: Object.freeze({
      ...copy.observedCoordinate,
      chainId: BigInt(copy.observedCoordinate.chainId),
      blockNumber: BigInt(copy.observedCoordinate.blockNumber),
      blockHash: parseHash32(copy.observedCoordinate.blockHash),
      blockTimestamp: BigInt(copy.observedCoordinate.blockTimestamp),
    }),
  });
}
