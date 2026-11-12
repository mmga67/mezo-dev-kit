import type { NetworkId } from "@mezo-dev-kit/chains";
import type { ContractRegistry, ResolvedContract } from "@mezo-dev-kit/contracts";
import type {
  ExecutionReceipt,
  PreparedTransaction,
  ReadCoordinate,
  RpcTransport,
  SimulatedTransaction,
  SubmissionRecord,
} from "@mezo-dev-kit/core";

/** One explicit NFT or collection-wide operator; discovery remains application-owned. */
export type NftApprovalScope =
  | Readonly<{ kind: "token"; tokenId: bigint }>
  | Readonly<{ kind: "operator"; operator: `0x${string}` }>;

/** Desired approval and caller-observed prior state. Zero clears only a per-token approval. */
export type NftApprovalAction =
  | Readonly<{
      kind: "token";
      tokenId: bigint;
      approved: `0x${string}`;
      expectedApproved: `0x${string}`;
    }>
  | Readonly<{
      kind: "operator";
      operator: `0x${string}`;
      /** Applies to every current and future NFT owned by this account in the collection. */
      approved: boolean;
      expectedApproved: boolean;
    }>;

/** Mainnet CL position manager only; runtime verification uses the canonical registry. */
export interface NftApprovalReaderConfig {
  readonly networkId: NetworkId;
  readonly contractId: "mezo-earn.cl-position-manager";
  readonly registry: ContractRegistry;
  readonly transport: RpcTransport;
}

/** Exactly one selection at a coherent block, with its actual on-chain approval. */
export type NftApprovalSnapshot = Readonly<{
  contract: Readonly<ResolvedContract>;
  coordinate: Readonly<ReadCoordinate>;
  account: `0x${string}`;
}> &
  (
    | Readonly<{
        kind: "token";
        tokenId: bigint;
        /** Actual custody owner; a gauge depositor is not necessarily this owner. */
        owner: `0x${string}`;
        approved: `0x${string}`;
      }>
    | Readonly<{ kind: "operator"; operator: `0x${string}`; approved: boolean }>
  );

/** Bounded ownership/approval inspection. Missing or burned NFTs reject; they are not zero approvals. */
export interface NftApprovalReader {
  read(input: {
    readonly account: `0x${string}`;
    readonly scope: NftApprovalScope;
    /** Omit to anchor a fresh latest block. */
    readonly blockNumber?: bigint;
  }): Promise<NftApprovalSnapshot>;
}

/** Exact zero-value approval call. Retain this object for the creating writer's simulation/submission. */
export interface PreparedNftApproval {
  readonly state: "prepared";
  readonly before: NftApprovalSnapshot;
  readonly action: NftApprovalAction;
  readonly transaction: Readonly<PreparedTransaction>;
}

/** An already-satisfied result has no transaction; it is an observation, not a settlement receipt. */
export type NftApprovalPreparation =
  | Readonly<PreparedNftApproval>
  | Readonly<{ state: "already-satisfied"; snapshot: NftApprovalSnapshot }>;

/** Receipt event and receipt-block state both match the selected approval. */
export interface ReconciledNftApproval {
  readonly state: "reconciled";
  readonly record: SubmissionRecord;
  readonly receipt: ExecutionReceipt;
  readonly outcome: NftApprovalSnapshot;
}

/** Owner-only NFT approvals/revocations through Core; no NFT transfers or automatic retries. */
export interface NftApprovalWriter {
  /** Read current custody/state. Desired state already present returns without preparing a call. */
  prepare(input: {
    readonly operationId: string;
    readonly account: `0x${string}`;
    readonly action: NftApprovalAction;
  }): Promise<NftApprovalPreparation>;
  /** Simulate the exact owned call; does not sign or send. */
  simulate(prepared: PreparedNftApproval): Promise<Readonly<SimulatedTransaction>>;
  /** Recheck custody and prior approval before signing. Persist/recover Core's existing intent after uncertainty. */
  submit(
    prepared: PreparedNftApproval,
    simulation: SimulatedTransaction,
  ): Promise<Readonly<SubmissionRecord>>;
  /** Validate retained intent, matching receipt event and actual receipt-block approval/custody. */
  reconcile(
    prepared: PreparedNftApproval,
    record: unknown,
  ): Promise<Readonly<ReconciledNftApproval>>;
}
