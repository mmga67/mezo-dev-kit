import type { ContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport } from "@mezo-dev-kit/core";
import { createEmissionDistributionReader } from "@mezo-dev-kit/incentives";
import type {
  EmissionDistributionDomain,
  EmissionDistributionSnapshot,
} from "@mezo-dev-kit/incentives";

/** Caller-owned provider and explicit domain; no signer or scheduler. */
export async function readEmissionDistribution(input: {
  readonly domain: EmissionDistributionDomain;
  readonly registry: Readonly<ContractRegistry>;
  readonly transport: RpcTransport;
  readonly getMezoClientVersion: () => Promise<unknown>;
}): Promise<{
  coordinate: EmissionDistributionSnapshot["coordinate"];
  readiness: EmissionDistributionSnapshot["readiness"];
  nextUpdateAt: bigint;
  pendingMinterEpochs: bigint;
  enabled: boolean;
}> {
  const reader = createEmissionDistributionReader({ networkId: "mezo-mainnet", ...input });
  const snapshot = await reader.read();
  return {
    coordinate: snapshot.coordinate,
    readiness: snapshot.readiness,
    nextUpdateAt: snapshot.nextUpdateAt,
    pendingMinterEpochs: snapshot.minter.pendingEpochs,
    enabled: snapshot.minter.emissionsEnabled,
  };
}
