import { createContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { parseUserAddress } from "@mezo-dev-kit/evm";
import { createSavingsRpcReader } from "@mezo-dev-kit/musd-savings";
import type { SavingsReadValue, SavingsSnapshot, SavingsYield } from "@mezo-dev-kit/musd-savings";

/**
 * Inspect principal and wallet yield without a signer.
 * Required failures reject; optional results retain their availability and units.
 */
export async function readSavings(
  transport: RpcTransport,
  accountInput: unknown,
  blockNumber?: bigint,
): Promise<
  Readonly<{
    coordinate: SavingsSnapshot["coordinate"];
    principal: SavingsSnapshot["beneficialPrincipal"];
    walletYield: SavingsReadValue<SavingsYield>;
  }>
> {
  const reader = createSavingsRpcReader({
    networkId: "mezo-mainnet",
    registry: createContractRegistry(),
    transport,
  });
  const snapshot = await reader.read({
    account: parseUserAddress(accountInput),
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
  const wallet = snapshot.wallet;

  return {
    coordinate: snapshot.coordinate,
    principal: snapshot.beneficialPrincipal,
    walletYield:
      wallet.status === "available"
        ? { status: "available" as const, value: wallet.value.yield }
        : wallet,
  };
}
