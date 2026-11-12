import type { ContractRegistry, ResolvedContract } from "@mezo-dev-kit/contracts";
import type {
  ExecutionClient,
  ExecutionReceipt,
  PreparedTransaction,
  ReadCoordinate,
  RpcTransport,
  SimulatedTransaction,
  SubmissionRecord,
} from "@mezo-dev-kit/core";

/** MEZO chain or ecosystem splitter; these are independent from gauge claims and voting. */
export type EmissionDistributionDomain = "chain" | "ecosystem";

/** Explicit mainnet provider and native-client assertion. No scheduler or clock is selected. */
export interface EmissionDistributionReaderConfig {
  readonly networkId: "mezo-mainnet";
  readonly domain: EmissionDistributionDomain;
  readonly registry: Readonly<ContractRegistry>;
  readonly transport: RpcTransport;
  /** Provider assertion compared with the pinned native MEZO profile, not native-engine proof. */
  readonly getMezoClientVersion: () => Promise<unknown>;
}

/** Current bounded topology and readiness. A balance is not a forecast of upstream funding. */
export interface EmissionDistributionSnapshot {
  readonly domain: EmissionDistributionDomain;
  readonly coordinate: Readonly<ReadCoordinate>;
  /** Chain block time in seconds. */
  readonly timestamp: bigint;
  readonly contract: Readonly<ResolvedContract>;
  readonly upstream: Readonly<ResolvedContract>;
  readonly token: `0x${string}`;
  /** MEZO base units currently held by the selected splitter, before any upstream update. */
  readonly balance: bigint;
  readonly firstRecipient: `0x${string}`;
  readonly secondRecipient: `0x${string}`;
  /** Current governed integer percent assigned to the first recipient. */
  readonly needle: bigint;
  readonly activePeriod: bigint;
  readonly epochStart: bigint;
  readonly nextUpdateAt: bigint;
  readonly readiness: "due" | "already-current";
  readonly reportedClientVersion: string;
  readonly minter: Readonly<{
    activePeriod: bigint;
    emissionsEnabled: boolean;
    /** Time-derived backlog; disabled emissions do not process it. */
    pendingEpochs: bigint;
    maxEpochsPerUpdate: bigint;
  }>;
}

/** Coherent single-splitter inspection; does not distribute or enumerate gauges. */
export interface EmissionDistributionReader {
  read(input?: { readonly blockNumber?: bigint }): Promise<Readonly<EmissionDistributionSnapshot>>;
}

/** Reader dependencies plus the application's explicit execution and persistence policy. */
export interface EmissionDistributionWriterConfig extends EmissionDistributionReaderConfig {
  readonly execution: ExecutionClient;
}

/** Exact permissionless updatePeriod call; caller pays gas and receives no distribution payout. */
export interface PreparedEmissionDistribution {
  readonly state: "prepared";
  readonly snapshot: Readonly<EmissionDistributionSnapshot>;
  readonly transaction: Readonly<PreparedTransaction>;
}

/** Already-current observation has no transaction; readiness is checked again before sending. */
export type EmissionDistributionPreparation =
  | Readonly<PreparedEmissionDistribution>
  | Readonly<{ state: "already-current"; snapshot: Readonly<EmissionDistributionSnapshot> }>;

/** Selected splitter's actual receipt-attributed transfers; upstream flows are not counted again. */
export interface EmissionDistributionOutcome {
  readonly kind: "distributed" | "already-distributed";
  readonly snapshot: Readonly<EmissionDistributionSnapshot>;
  /** Null for a transaction that did no distribution after another caller advanced the period. */
  readonly previousPeriod: bigint | null;
  readonly period: bigint;
  readonly firstAmount: bigint;
  readonly secondAmount: bigint;
}

/** Confirmed exact intent with receipt events, transfers and post-state reconciliation. */
export interface ReconciledEmissionDistribution {
  readonly state: "reconciled";
  readonly record: SubmissionRecord;
  readonly receipt: ExecutionReceipt;
  readonly outcome: Readonly<EmissionDistributionOutcome>;
}

/** Bounded permissionless splitter upkeep. No mint enablement, governance, gauge payout or retries. */
export interface EmissionDistributionWriter {
  prepare(input: {
    readonly operationId: string;
    readonly account: `0x${string}`;
  }): Promise<EmissionDistributionPreparation>;
  simulate(prepared: PreparedEmissionDistribution): Promise<Readonly<SimulatedTransaction>>;
  submit(
    prepared: PreparedEmissionDistribution,
    simulation: SimulatedTransaction,
  ): Promise<Readonly<SubmissionRecord>>;
  reconcile(
    prepared: PreparedEmissionDistribution,
    record: unknown,
  ): Promise<Readonly<ReconciledEmissionDistribution>>;
}
