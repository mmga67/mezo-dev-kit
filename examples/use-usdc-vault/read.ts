import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import { createVaultRpcReader } from "@mezo-dev-kit/usdc-lending-vault";
import type { VaultSnapshot } from "@mezo-dev-kit/usdc-lending-vault";

/**
 * Inspect vault holdings and conversions without a signer.
 * Preview assets are mUSDC base units; preview shares are raw VaultV2 shares.
 * Zero preview quantities are allowed. Maximum price age is application policy
 * in seconds at the selected block. Preserve each result's availability and units.
 */
export async function readVault(
  transport: RpcTransport,
  accountInput: unknown,
  input: {
    readonly maxPriceAgeSeconds: bigint;
    readonly previewAssets: bigint;
    readonly previewShares: bigint;
    readonly blockNumber?: bigint;
  },
): Promise<Readonly<VaultSnapshot>> {
  const reader = createVaultRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });
  return reader.read({ ...input, account: parseUserAddress(accountInput) });
}
