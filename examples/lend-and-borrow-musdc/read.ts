import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import { createLendingRpcReader } from "@mezo-dev-kit/musdc-lending";
import type { LendingSnapshot } from "@mezo-dev-kit/musdc-lending";

/**
 * Inspect market supply, debt and health without a signer.
 * Maximum price age is application policy in seconds, evaluated at the selected block.
 * Required failures reject; each optional result preserves its availability and units.
 */
export async function readLending(
  transport: RpcTransport,
  accountInput: unknown,
  maxPriceAgeSeconds: bigint,
  blockNumber?: bigint,
): Promise<Readonly<LendingSnapshot>> {
  const reader = createLendingRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });
  return reader.read({
    account: parseUserAddress(accountInput),
    maxPriceAgeSeconds,
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
}
