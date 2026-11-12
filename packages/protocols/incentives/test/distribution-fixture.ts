import { createContractRegistry, getNativeAssetProfile } from "@mezo-dev-kit/contracts";
import type { ContractId } from "@mezo-dev-kit/contracts";
import type { ExecutionReceipt } from "@mezo-dev-kit/core";
import { keccak256 } from "@mezo-dev-kit/evm";
import type { EmissionDistributionDomain, EmissionDistributionSnapshot } from "../src/index.ts";
import { fixtureLog } from "./voting-fixture.ts";
export const distributionWeek = 604800n;
export const distributionAccount = `0x${"11".repeat(20)}` as const;

/** Synthetic readiness and amounts, with ABI/deployment identities from Contracts. */
export function distributionFixture(
  domain: EmissionDistributionDomain = "chain",
): EmissionDistributionSnapshot {
  const coordinate = {
    networkId: "mezo-mainnet" as const,
    chainId: 31612n,
    blockNumber: 13157000n,
    blockHash: `0x${"ab".repeat(32)}` as const,
  };
  const registry = createContractRegistry(),
    resolve = (contractId: ContractId) => registry.resolve({ ...coordinate, contractId });
  const native = getNativeAssetProfile({ networkId: coordinate.networkId, asset: "mezo" });
  return {
    domain,
    coordinate,
    timestamp: 100n * distributionWeek + 10n,
    contract: resolve(
      domain === "chain" ? "incentives.mezo-chain-splitter" : "incentives.mezo-ecosystem-splitter",
    ),
    upstream: resolve(
      domain === "chain" ? "incentives.mezo-minter" : "incentives.mezo-chain-splitter",
    ),
    token: native.tokenAddress,
    balance: 0n,
    firstRecipient: resolve(
      domain === "chain" ? "incentives.mezo-ecosystem-splitter" : "incentives.pools-voter",
    ).address,
    secondRecipient: resolve(
      domain === "chain" ? "incentives.validators-voter" : "incentives.third-party-voter",
    ).address,
    needle: 80n,
    activePeriod: 99n * distributionWeek,
    epochStart: 100n * distributionWeek,
    nextUpdateAt: 100n * distributionWeek,
    readiness: "due",
    reportedClientVersion: `${native.reportedClientVersionPrefix}fixture`,
    minter: {
      activePeriod: 97n * distributionWeek,
      emissionsEnabled: true,
      pendingEpochs: 3n,
      maxEpochsPerUpdate: 20n,
    },
  };
}

export function distributionSettlement(
  domain: EmissionDistributionDomain = "chain",
  amount = 101n,
): {
  initial: EmissionDistributionSnapshot;
  after: EmissionDistributionSnapshot;
  receipt: ExecutionReceipt;
  first: bigint;
  second: bigint;
} {
  const initial = distributionFixture(domain),
    after: EmissionDistributionSnapshot = {
      ...initial,
      coordinate: {
        ...initial.coordinate,
        blockNumber: initial.coordinate.blockNumber + 1n,
        blockHash: `0x${"cd".repeat(32)}`,
      },
      activePeriod: initial.epochStart,
      nextUpdateAt: initial.epochStart + distributionWeek,
      readiness: "already-current",
    };
  const receipt: ExecutionReceipt = {
    transactionHash: `0x${"ef".repeat(32)}`,
    blockNumber: after.coordinate.blockNumber,
    blockHash: after.coordinate.blockHash,
    logs: [],
  };
  const event = after.contract.readAbi.find(
    (row) => row.type === "event" && row.name === "PeriodUpdated",
  );
  if (!event) throw new Error("missing canonical PeriodUpdated event");
  const first = (amount * 80n) / 100n,
    second = amount - first;
  const logs: unknown[] = [
    fixtureLog(
      event,
      after.contract.address,
      [initial.activePeriod, after.activePeriod, first, second],
      receipt,
      0,
    ),
  ];
  const transfer = (from: `0x${string}`, to: `0x${string}`, value: bigint, index: number) => ({
    address: after.token,
    topics: [
      keccak256(`0x${Buffer.from("Transfer(address,address,uint256)").toString("hex")}`),
      `0x${from.slice(2).padStart(64, "0")}`,
      `0x${to.slice(2).padStart(64, "0")}`,
    ],
    data: `0x${value.toString(16).padStart(64, "0")}`,
    blockNumber: `0x${receipt.blockNumber.toString(16)}`,
    blockHash: receipt.blockHash,
    transactionHash: receipt.transactionHash,
    logIndex: `0x${index.toString(16)}`,
    removed: false,
  });
  // Upstream funding belongs to another part of the transaction, never this outcome's payout.
  logs.push(transfer(after.upstream.address, after.contract.address, amount, 1));
  if (first > 0n) logs.push(transfer(after.contract.address, after.firstRecipient, first, 2));
  if (second > 0n) logs.push(transfer(after.contract.address, after.secondRecipient, second, 3));
  return { initial, after, receipt: { ...receipt, logs }, first, second };
}
