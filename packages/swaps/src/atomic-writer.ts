import { getAtomicSwapRouterProfile } from "@mezo-dev-kit/contracts";
import { getReceiptExecutionFee, parseSubmissionRecord } from "@mezo-dev-kit/core";
import type { ExecutionClient, RpcTransport, SimulatedTransaction } from "@mezo-dev-kit/core";
import { createAbiCodec, parseUint } from "@mezo-dev-kit/evm";
import type { AbiValue } from "@mezo-dev-kit/evm";
import type { BasicPoolReader, CLPoolReader } from "@mezo-dev-kit/pools";
import { planApproval } from "@mezo-dev-kit/tokens";
import { encodeCLSwapPath } from "./cl-reader.ts";
import { sameAtomicCoordinate } from "./atomic-reader.ts";
import { verifyAtomicMixedSwapSettlement } from "./atomic-settlement.ts";
import { swapRequire } from "./reader.ts";
import type {
  AtomicMixedSwapBounds,
  AtomicMixedSwapInput,
  AtomicMixedSwapQuote,
  AtomicMixedSwapReader,
  AtomicMixedSwapWriter,
  PreparedAtomicMixedSwap,
} from "./atomic-types.ts";
import { ATOMIC_SWAP_RECIPE as recipe } from "./atomic.generated.ts";

const codec = createAbiCodec();
const payloadAbi = {
  type: "function",
  name: "payload",
  stateMutability: "pure",
  inputs: recipe.payloadTypes.map((type) => ({ type })),
  outputs: [],
};
function payload(args: readonly AbiValue[]): `0x${string}` {
  // Dispatcher decodes these ABI parameters directly, without a function selector.
  return `0x${codec.encodeFunction(payloadAbi, args).slice(10)}`;
}
export function atomicMixedSwapData(
  q: AtomicMixedSwapQuote,
  bounds: AtomicMixedSwapBounds,
): `0x${string}` {
  const profile = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
  const second = q.basic.pools[0];
  swapRequire(
    q.recipe === recipe.id && second !== undefined,
    "UnavailableRoute",
    "atomic recipe/pool missing",
  );
  const clPath = encodeCLSwapPath([
    {
      tokenIn: recipe.assets.musdc,
      tokenOut: recipe.assets.musd,
      tickSpacing: recipe.legs[0].tickSpacing,
    },
  ]);
  const basicPath = `${recipe.assets.musd}01${recipe.assets.musdt.slice(2)}` as const;
  return codec.encodeFunction(profile.executeAbi, [
    recipe.commands,
    [
      payload([second.pool, q.amountIn, bounds.minIntermediateAmount, clPath, true, false]),
      payload([q.account, 0n, bounds.minAmountOut, basicPath, false, false]),
    ],
    bounds.deadline,
  ]);
}
function checkBounds(b: AtomicMixedSwapBounds): void {
  for (const value of [
    b.minIntermediateAmount,
    b.minAmountOut,
    b.deadline,
    b.maxDeadlineSeconds,
    b.maxBlockAge,
  ])
    parseUint(value);
  swapRequire(
    b.minIntermediateAmount > 0n && b.minAmountOut > 0n && b.maxDeadlineSeconds > 0n,
    "InvalidInput",
    "positive atomic minima and deadline budget required",
  );
}
function eligible(q: AtomicMixedSwapQuote, b: AtomicMixedSwapBounds): void {
  checkBounds(b);
  swapRequire(
    q.amountIn > 0n &&
      q.amountIn < 1n << 255n &&
      q.inputToken.balance >= q.amountIn &&
      q.estimatedIntermediateAmount >= b.minIntermediateAmount &&
      q.estimatedAmountOut >= b.minAmountOut &&
      b.deadline > q.timestamp &&
      b.deadline - q.timestamp <= b.maxDeadlineSeconds,
    "BoundExceeded",
    "atomic amount, wallet, minima or deadline outside policy",
  );
}
function input(q: AtomicMixedSwapQuote, blockNumber?: bigint): AtomicMixedSwapInput {
  return {
    recipe: q.recipe,
    account: q.account,
    amountIn: q.amountIn,
    maxAgeBlocks: q.maxAgeBlocks,
    budget: q.budget,
    ...(blockNumber === undefined ? {} : { blockNumber }),
  };
}

/** Fixed two-command, value-zero lifecycle. Approval is separate; no generic commands or Permit2 grants. */
export function createAtomicMixedSwapWriter(config: {
  readonly reader: AtomicMixedSwapReader;
  readonly concentratedLiquidity: CLPoolReader;
  readonly basic: BasicPoolReader;
  readonly transport: RpcTransport;
  readonly execution: ExecutionClient;
}): Readonly<AtomicMixedSwapWriter> {
  const owned = new WeakSet<PreparedAtomicMixedSwap>(),
    simulations = new WeakMap<SimulatedTransaction, PreparedAtomicMixedSwap>();
  const own = (p: PreparedAtomicMixedSwap) => {
    swapRequire(owned.has(p), "InvalidInput", "prepare with this atomic writer");
  };
  async function fresh(p: PreparedAtomicMixedSwap, blockNumber?: bigint) {
    const q = await config.reader.quote(input(p.quote, blockNumber)),
      age = q.coordinate.blockNumber - p.quote.coordinate.blockNumber;
    eligible(q, p.bounds);
    swapRequire(
      age >= 0n &&
        age <= p.bounds.maxBlockAge &&
        age <= p.quote.maxAgeBlocks &&
        q.router.address === p.transaction.to &&
        q.router.anchorContractId === p.transaction.contractId &&
        q.router.targetRole === p.transaction.targetRole &&
        q.account === p.transaction.from &&
        q.coordinate.chainId === p.quote.coordinate.chainId &&
        q.coordinate.networkId === p.quote.coordinate.networkId &&
        q.concentratedLiquidity.pools[0]?.snapshot.pool ===
          p.quote.concentratedLiquidity.pools[0]?.snapshot.pool &&
        q.basic.pools[0]?.pool === p.quote.basic.pools[0]?.pool &&
        atomicMixedSwapData(q, p.bounds) === p.transaction.data,
      "BoundExceeded",
      "atomic identity, call or quote age changed",
    );
    swapRequire(
      planApproval({ allowance: q.inputToken.allowance, requiredAmount: q.amountIn }).kind ===
        "sufficient",
      "ApprovalRequired",
      "confirm direct atomic router approval and reprepare",
    );
    return q;
  }
  return Object.freeze({
    async prepare(request) {
      swapRequire(
        typeof request.operationId === "string" && request.operationId.length > 0,
        "InvalidInput",
        "operationId required",
      );
      const bounds = Object.freeze({ ...request.bounds });
      checkBounds(bounds);
      const quote = await config.reader.quote(request);
      eligible(quote, bounds);
      const transaction = Object.freeze({
        operationId: request.operationId,
        contractId: quote.router.anchorContractId,
        targetRole: quote.router.targetRole,
        coordinate: quote.coordinate,
        from: quote.account,
        to: quote.router.address,
        value: 0n,
        data: atomicMixedSwapData(quote, bounds),
      });
      const prepared = Object.freeze({
        quote,
        bounds,
        transaction,
        approval: planApproval({
          allowance: quote.inputToken.allowance,
          requiredAmount: quote.amountIn,
        }),
      });
      owned.add(prepared);
      return prepared;
    },
    async simulate(prepared) {
      own(prepared);
      const simulated = await config.execution.simulate(
        prepared.transaction,
        async (output, coordinate) => {
          const q = await fresh(prepared, coordinate.blockNumber);
          swapRequire(
            sameAtomicCoordinate(q.coordinate, coordinate),
            "InconsistentQuote",
            "atomic simulation coordinate differs",
          );
          swapRequire(
            output === "0x",
            "InconsistentQuote",
            "atomic execute must return no output bytes",
          );
        },
      );
      simulations.set(simulated, prepared);
      return simulated;
    },
    async submit(prepared, simulated) {
      own(prepared);
      swapRequire(
        simulations.get(simulated) === prepared,
        "InvalidInput",
        "atomic simulation belongs to another preparation",
      );
      return config.execution.submit(simulated, async () => {
        await fresh(prepared);
      });
    },
    async reconcile(prepared, value) {
      const record = parseSubmissionRecord(value),
        q = prepared.quote,
        call = prepared.transaction,
        profile = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
      checkBounds(prepared.bounds);
      swapRequire(
        record.operationId === call.operationId &&
          record.contractId === profile.anchorContractId &&
          call.contractId === record.contractId &&
          record.targetRole === profile.targetRole &&
          call.targetRole === record.targetRole &&
          record.call.to === call.to &&
          call.to === profile.address &&
          q.router.address === profile.address &&
          record.call.from === call.from &&
          call.from === q.account &&
          sameAtomicCoordinate(q.coordinate, call.coordinate) &&
          record.call.data === call.data &&
          call.data === atomicMixedSwapData(q, prepared.bounds) &&
          BigInt(record.call.value) === 0n &&
          call.value === 0n &&
          record.networkId === call.coordinate.networkId &&
          BigInt(record.call.chainId) === call.coordinate.chainId &&
          BigInt(record.blockNumber) === call.coordinate.blockNumber &&
          record.blockHash === call.coordinate.blockHash,
        "ReconciliationMismatch",
        "atomic persisted intent differs",
      );
      return config.execution.reconcile(record, async (receipt) => {
        swapRequire(
          receipt.blockNumber > 0n,
          "ReconciliationMismatch",
          "atomic receipt predecessor required",
        );
        const before = await config.reader.quote(input(q, receipt.blockNumber - 1n)),
          clBefore = before.concentratedLiquidity.pools[0],
          basicBefore = before.basic.pools[0];
        swapRequire(
          clBefore !== undefined &&
            basicBefore !== undefined &&
            before.router.address === call.to &&
            clBefore.snapshot.pool === q.concentratedLiquidity.pools[0]?.snapshot.pool &&
            basicBefore.pool === q.basic.pools[0]?.pool,
          "ReconciliationMismatch",
          "atomic settlement generation differs",
        );
        const [concentratedLiquidity, basic, raw] = await Promise.all([
          config.concentratedLiquidity.read({
            account: q.account,
            key: clBefore.snapshot.key,
            blockNumber: receipt.blockNumber,
            ticks: clBefore.crossings.map((row) => row.tick),
          }),
          config.basic.read({
            account: q.account,
            key: basicBefore.key,
            blockNumber: receipt.blockNumber,
          }),
          config.transport.getReceipt(receipt.transactionHash),
        ]);
        const gasFee = getReceiptExecutionFee({ receipt, raw, from: call.from, to: call.to });
        await verifyAtomicMixedSwapSettlement({
          quote: before,
          concentratedLiquidity,
          basic,
          receipt,
          gasFee,
          transport: config.transport,
        });
        const age = before.coordinate.blockNumber - q.coordinate.blockNumber;
        return Object.freeze({
          amountIn: q.amountIn,
          intermediateAmount: before.estimatedIntermediateAmount,
          amountOut: before.estimatedAmountOut,
          gasFee,
          concentratedLiquidity,
          basic,
          boundsSatisfied:
            before.estimatedIntermediateAmount >= prepared.bounds.minIntermediateAmount &&
            before.estimatedAmountOut >= prepared.bounds.minAmountOut &&
            concentratedLiquidity.timestamp <= prepared.bounds.deadline &&
            age >= 0n &&
            age <= q.maxAgeBlocks &&
            age <= prepared.bounds.maxBlockAge,
        });
      });
    },
  } satisfies AtomicMixedSwapWriter);
}
