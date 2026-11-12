import { expect, test } from "vitest";
import { createEmissionDistributionReader } from "../src/index.ts";
import { distributionReplay } from "./distribution-replay.ts";

test.for(["chain", "ecosystem"] as const)(
  "%s reader replays pinned mainnet code, private storage and topology without mocked verifiers",
  async (domain) => {
    const h = distributionReplay(domain),
      snapshot = await createEmissionDistributionReader(h.config).read();
    expect(snapshot).toMatchObject({
      domain,
      readiness: "already-current",
      balance: 0n,
      needle: domain === "chain" ? 80n : 79n,
      minter: { emissionsEnabled: true, pendingEpochs: 0n, maxEpochsPerUpdate: 20n },
    });
    expect(snapshot.coordinate.blockNumber).toBe(h.blockNumber);
  },
);
test.for(["client", "chain", "runtime", "storage", "malformed"] as const)(
  "distribution reader rejects %s evidence drift",
  async (kind) => {
    const h = distributionReplay("ecosystem");
    h.setMutation((method, _params, value) => {
      if (kind === "client" && method === "web3_clientVersion") return "Mezod/999.0.0/test";
      if (kind === "chain" && method === "eth_chainId") return "0x1";
      if (kind === "runtime" && method === "eth_getCode") return "0x00";
      if (kind === "storage" && method === "eth_getStorageAt") return `0x${"0".repeat(64)}`;
      if (kind === "malformed" && method === "eth_call") return "0x";
      return value;
    });
    await expect(createEmissionDistributionReader(h.config).read()).rejects.toThrow();
  },
);
test("readiness exposes minter backlog without treating balance as a forecast", async () => {
  const h = distributionReplay(),
    reader = createEmissionDistributionReader(h.config),
    current = await reader.read();
  h.setGetter(current.contract.contractId, "activePeriod", current.epochStart - 604800n);
  h.setGetter(current.upstream.contractId, "activePeriod", current.epochStart - 25n * 604800n);
  expect(await reader.read()).toMatchObject({
    readiness: "due",
    balance: 0n,
    minter: { pendingEpochs: 25n, maxEpochsPerUpdate: 20n },
  });
});
test("invalid split and topology reject instead of returning a partial ready state", async () => {
  for (const [contractId, name, value] of [
    ["incentives.mezo-chain-splitter", "needle", 101n],
    ["incentives.mezo-chain-splitter", "upstream", 1n],
    ["incentives.mezo-minter", "MAX_EPOCHS_PER_UPDATE", 21n],
  ] as const) {
    const h = distributionReplay();
    h.setGetter(contractId, name, value);
    await expect(createEmissionDistributionReader(h.config).read()).rejects.toMatchObject({
      code: "IdentityMismatch",
    });
  }
});
