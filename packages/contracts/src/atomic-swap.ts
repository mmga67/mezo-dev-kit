import type { ContractAbiEntry, ContractId } from "./registry.ts";
import type { Address, Hash32 } from "@mezo-dev-kit/evm";
import { parseAddress, parseHash32 } from "@mezo-dev-kit/evm";
import { ContractRegistryError } from "./errors.ts";
import { ATOMIC_SWAP_ROUTER } from "./atomic-swap.generated.ts";

/** Bounded private router metadata. Swaps owns the only admitted command recipe. */
export interface AtomicSwapRouterProfile {
  readonly networkId: "mezo-mainnet";
  readonly address: Address;
  /** Root whose runtime and router factory binding must both be verified at the call coordinate. */
  readonly anchorContractId: ContractId;
  readonly targetRole: "atomic-mixed-router";
  readonly runtimeSha256: string;
  /** Qualification floor, not a claim about deployment activation. */
  readonly observedBlock: bigint;
  /** Exact deadline overload only; this does not authorize arbitrary command streams. */
  readonly executeAbi: ContractAbiEntry;
  readonly readAbi: readonly ContractAbiEntry[];
  readonly factories: readonly Readonly<{
    contractId: ContractId;
    getter: string;
    address: Address;
  }>[];
  readonly initCodeHashes: readonly Readonly<{ getter: string; value: Hash32 }>[];
}

/** Offline source/runtime expectations for the bounded atomic route; performs no RPC or signing. */
export function getAtomicSwapRouterProfile(input: {
  readonly networkId: "mezo-mainnet";
}): Readonly<AtomicSwapRouterProfile> {
  if (input.networkId !== "mezo-mainnet")
    throw new ContractRegistryError("AbiUnavailable", "atomic router network unavailable", {});
  const row = structuredClone(ATOMIC_SWAP_ROUTER);
  return Object.freeze({
    ...row,
    address: parseAddress(row.address),
    observedBlock: BigInt(row.observedBlock),
    factories: row.factories.map((factory) =>
      Object.freeze({ ...factory, address: parseAddress(factory.address) }),
    ),
    initCodeHashes: row.initCodeHashes.map((binding) =>
      Object.freeze({ ...binding, value: parseHash32(binding.value) }),
    ),
  });
}
