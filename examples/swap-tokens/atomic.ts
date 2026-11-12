import { createBasicPoolReader, createCLPoolReader } from "@mezo-dev-kit/pools";
import {
  createAtomicMixedSwapReader,
  createAtomicMixedSwapTargetResolver,
  createAtomicMixedSwapWriter,
  createBasicSwapReader,
  createCLSwapReader,
} from "@mezo-dev-kit/swaps";
import type { AtomicMixedSwapOutcome } from "@mezo-dev-kit/swaps";
import type { WorkflowConnection } from "../runtime/workflow-connection.ts";
import { approveToken } from "../runtime/approval.ts";
import { waitForConfirmation } from "../runtime/wait-for-confirmation.ts";
import { invariant } from "../runtime/validation.ts";

/** One bounded mUSDC → MUSD → mUSDT transaction after explicit application approval/review. */
export async function swapAtomicMixed(
  runtime: WorkflowConnection,
  input: {
    readonly amountIn: bigint;
    readonly minIntermediateAmount: bigint;
    readonly minAmountOut: bigint;
  },
): Promise<Readonly<AtomicMixedSwapOutcome>> {
  const config = {
    networkId: "mezo-mainnet",
    registry: runtime.registry,
    transport: runtime.transport,
  } as const;
  const basic = createBasicPoolReader(config),
    concentratedLiquidity = createCLPoolReader(config);
  const reader = createAtomicMixedSwapReader({
    ...config,
    basic: createBasicSwapReader({ ...config, pools: basic }),
    concentratedLiquidity: createCLSwapReader({ ...config, pools: concentratedLiquidity }),
  });
  const quoteInput = {
    recipe: "musdc-musd-musdt-atomic",
    account: runtime.account,
    amountIn: input.amountIn,
    maxAgeBlocks: 2n,
    budget: { maxSteps: 64, maxBitmapWords: 16, maxCrossedTicks: 16 },
  } as const;
  const quote = await reader.quote(quoteInput);
  const execution = runtime.createExecution(
    createAtomicMixedSwapTargetResolver({ reader, input: quoteInput }),
  );
  const writer = createAtomicMixedSwapWriter({
    reader,
    basic,
    concentratedLiquidity,
    execution,
    transport: runtime.transport,
  });
  const preparation = {
    ...quoteInput,
    operationId: runtime.operationId("atomic-mixed-swap"),
    bounds: {
      minIntermediateAmount: input.minIntermediateAmount,
      minAmountOut: input.minAmountOut,
      deadline: quote.timestamp + 300n,
      maxDeadlineSeconds: 300n,
      maxBlockAge: 2n,
    },
  };
  let prepared = await writer.prepare(preparation);
  for (let attempt = 0; prepared.approval.kind !== "sufficient"; attempt++) {
    invariant(attempt < 2, "atomic direct approval did not converge");
    await approveToken(
      runtime,
      execution,
      `atomic-approval-${attempt}`,
      prepared.quote.inputToken,
      prepared.approval,
    );
    prepared = await writer.prepare(preparation);
  }
  const simulation = await writer.simulate(prepared);
  await runtime.review(simulation);
  const submitted = await writer.submit(prepared, simulation);
  const confirmed = await waitForConfirmation(execution, submitted, runtime.polling);
  const { outcome } = await writer.reconcile(prepared, confirmed);
  invariant(outcome.boundsSatisfied, "atomic swap settled outside caller policy");
  return outcome;
}
