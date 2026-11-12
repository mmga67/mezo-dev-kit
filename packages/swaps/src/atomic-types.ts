import type { AtomicSwapRouterProfile } from "@mezo-dev-kit/contracts";
import type {
  ExecutionReceipt,
  PreparedTransaction,
  ReadCoordinate,
  SimulatedTransaction,
  SubmissionRecord,
} from "@mezo-dev-kit/core";
import type { BasicPoolSnapshot, CLPoolSnapshot } from "@mezo-dev-kit/pools";
import type { ApprovalPlan, TokenSnapshot } from "@mezo-dev-kit/tokens";
import type { CLSwapBudget, CLSwapQuote } from "./cl-types.ts";
import type { BasicSwapQuote } from "./reader.ts";

/** The sole private atomic recipe: mUSDC → MUSD (CL spacing 10) → mUSDT (basic stable). */
export interface AtomicMixedSwapInput {
  readonly recipe: "musdc-musd-musdt-atomic";
  readonly account: `0x${string}`;
  /** Exact mUSDC base units (6 decimals), positive and below 2^255. */
  readonly amountIn: bigint;
  readonly maxAgeBlocks: bigint;
  readonly budget: CLSwapBudget;
  readonly blockNumber?: bigint;
}

/** One-coordinate quote; ordinary leg quotes supply pool math, not separate transactions. */
export interface AtomicMixedSwapQuote {
  readonly recipe: AtomicMixedSwapInput["recipe"];
  readonly coordinate: Readonly<ReadCoordinate>;
  readonly timestamp: bigint;
  readonly account: `0x${string}`;
  readonly amountIn: bigint;
  /** MUSD base units (18 decimals) transferred directly between the pools. */
  readonly estimatedIntermediateAmount: bigint;
  /** Estimated mUSDT base units (6 decimals) paid to account. */
  readonly estimatedAmountOut: bigint;
  readonly maxAgeBlocks: bigint;
  readonly budget: Readonly<CLSwapBudget>;
  readonly router: Readonly<AtomicSwapRouterProfile>;
  readonly concentratedLiquidity: Readonly<CLSwapQuote>;
  readonly basic: Readonly<BasicSwapQuote>;
  /** Input allowance is for the atomic router, not either ordinary leg router. */
  readonly inputToken: Readonly<TokenSnapshot>;
  readonly outputToken: Readonly<TokenSnapshot>;
  /** mUSDC, MUSD, mUSDT custody, in that order; never attributed to this operation. */
  readonly routerBalances: readonly bigint[];
  readonly routerNativeBalance: bigint;
}

/** Signer-free quote port for the fixed private atomic recipe. */
export interface AtomicMixedSwapReader {
  quote(input: AtomicMixedSwapInput): Promise<Readonly<AtomicMixedSwapQuote>>;
}

/** Explicit intermediate/final minima and finite execution policy; no slippage defaults. */
export interface AtomicMixedSwapBounds {
  /** Positive MUSD base units (18 decimals). */
  readonly minIntermediateAmount: bigint;
  /** Positive mUSDT base units (6 decimals). */
  readonly minAmountOut: bigint;
  /** Absolute Unix seconds. */
  readonly deadline: bigint;
  readonly maxDeadlineSeconds: bigint;
  readonly maxBlockAge: bigint;
}

/** Exact two-command transaction and separate direct-allowance requirement. */
export interface PreparedAtomicMixedSwap {
  readonly quote: Readonly<AtomicMixedSwapQuote>;
  readonly bounds: Readonly<AtomicMixedSwapBounds>;
  readonly approval: ApprovalPlan;
  readonly transaction: Readonly<PreparedTransaction>;
}

/** Receipt-attributed amounts with both pool transitions and execution gas accounted for. */
export interface AtomicMixedSwapOutcome {
  readonly amountIn: bigint;
  readonly intermediateAmount: bigint;
  readonly amountOut: bigint;
  readonly gasFee: bigint;
  readonly concentratedLiquidity: Readonly<CLPoolSnapshot>;
  readonly basic: Readonly<BasicPoolSnapshot>;
  readonly boundsSatisfied: boolean;
}

/** Confirmed matching transaction and conservative predecessor/post-state settlement proof. */
export interface ReconciledAtomicMixedSwap {
  readonly state: "reconciled";
  readonly record: SubmissionRecord;
  readonly receipt: ExecutionReceipt;
  readonly outcome: Readonly<AtomicMixedSwapOutcome>;
}

/** One-transaction lifecycle. A failed second leg reverts the entire call, excluding gas. */
export interface AtomicMixedSwapWriter {
  /** No signing. Confirm separate approval and prepare again before simulating. */
  prepare(
    input: Omit<AtomicMixedSwapInput, "blockNumber"> & {
      readonly operationId: string;
      readonly bounds: AtomicMixedSwapBounds;
    },
  ): Promise<Readonly<PreparedAtomicMixedSwap>>;
  /** Exact value-zero call; a void return is not an output amount. */
  simulate(prepared: PreparedAtomicMixedSwap): Promise<Readonly<SimulatedTransaction>>;
  /** Submit matching writer-owned objects after fresh checks; uncertain submission must be recovered. */
  submit(
    prepared: PreparedAtomicMixedSwap,
    simulated: SimulatedTransaction,
  ): Promise<Readonly<SubmissionRecord>>;
  /** Accept a persisted preparation/record; reject ambiguous block-level attribution conservatively. */
  reconcile(
    prepared: PreparedAtomicMixedSwap,
    record: unknown,
  ): Promise<Readonly<ReconciledAtomicMixedSwap>>;
}
