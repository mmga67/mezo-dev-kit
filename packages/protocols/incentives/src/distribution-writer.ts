import { getNetwork } from "@mezo-dev-kit/chains";
import { resolveOperation } from "@mezo-dev-kit/contracts";
import { parseSubmissionRecord } from "@mezo-dev-kit/core";
import type { SimulatedTransaction } from "@mezo-dev-kit/core";
import { createAbiCodec, parseAddress, parseUint } from "@mezo-dev-kit/evm";
import { incentiveRequire } from "./escrow-errors.ts";
import { createEmissionDistributionReader } from "./distribution-reader.ts";
import { verifyEmissionDistributionSettlement } from "./distribution-settlement.ts";
import type {
  EmissionDistributionSnapshot,
  EmissionDistributionWriter,
  EmissionDistributionWriterConfig,
  PreparedEmissionDistribution,
} from "./distribution-types.ts";

const codec = createAbiCodec();
function operation(snapshot: EmissionDistributionSnapshot) {
  incentiveRequire(
    snapshot.contract.contractId ===
      (snapshot.domain === "chain"
        ? "incentives.mezo-chain-splitter"
        : "incentives.mezo-ecosystem-splitter"),
    "InvalidInput",
    "distribution domain and target differ",
  );
  return resolveOperation({
    ...snapshot.coordinate,
    contractId: snapshot.contract.contractId,
    functionName: "updatePeriod",
  }).functionAbi;
}
const data = (snapshot: EmissionDistributionSnapshot) =>
  codec.encodeFunction(operation(snapshot), []);

/**
 * Create one permissionless chain or ecosystem splitter update with no caller payout.
 *
 * @remarks
 * Prepare returns an explicit no-call result when current. Simulation and submit recheck
 * the period and governed split. Those checks are client policy, not an encoded deadline:
 * another caller or a week boundary can change the mined outcome. Reconciliation reports
 * actual selected-splitter transfers or a confirmed competing-call no-op. Persist uncertain
 * submissions and recover them through Core; never automatically repeat the call.
 */
export function createEmissionDistributionWriter(
  config: EmissionDistributionWriterConfig,
): Readonly<EmissionDistributionWriter> {
  const reader = createEmissionDistributionReader(config);
  const owned = new WeakSet<PreparedEmissionDistribution>();
  const simulations = new WeakMap<SimulatedTransaction, PreparedEmissionDistribution>();
  const assertOwned = (prepared: PreparedEmissionDistribution) => {
    incentiveRequire(owned.has(prepared), "InvalidInput", "prepare with this distribution writer");
  };
  async function fresh(prepared: PreparedEmissionDistribution, blockNumber?: bigint) {
    const snapshot = await reader.read(blockNumber === undefined ? {} : { blockNumber }),
      initial = prepared.snapshot;
    incentiveRequire(
      snapshot.readiness === "due" &&
        snapshot.activePeriod === initial.activePeriod &&
        snapshot.epochStart === initial.epochStart &&
        snapshot.needle === initial.needle &&
        snapshot.contract.address === prepared.transaction.to &&
        snapshot.contract.contractId === prepared.transaction.contractId &&
        snapshot.upstream.address === initial.upstream.address &&
        snapshot.token === initial.token &&
        snapshot.firstRecipient === initial.firstRecipient &&
        snapshot.secondRecipient === initial.secondRecipient &&
        snapshot.coordinate.blockNumber >= initial.coordinate.blockNumber,
      "IneligibleOperation",
      "distribution period, topology or split changed; prepare again",
    );
    return snapshot;
  }
  return Object.freeze({
    async prepare(input) {
      incentiveRequire(
        typeof input.operationId === "string" && input.operationId.length > 0,
        "InvalidInput",
        "operationId required",
      );
      const account = parseAddress(input.account);
      incentiveRequire(
        account !== `0x${"0".repeat(40)}`,
        "InvalidInput",
        "nonzero distribution caller required",
      );
      const snapshot = await reader.read();
      if (snapshot.readiness === "already-current")
        return Object.freeze({ state: "already-current", snapshot });
      const transaction = Object.freeze({
        operationId: input.operationId,
        contractId: snapshot.contract.contractId,
        coordinate: snapshot.coordinate,
        from: account,
        to: snapshot.contract.address,
        data: data(snapshot),
        value: 0n,
      });
      const prepared = Object.freeze({ state: "prepared" as const, snapshot, transaction });
      owned.add(prepared);
      return prepared;
    },
    async simulate(prepared) {
      assertOwned(prepared);
      const simulation = await config.execution.simulate(
        prepared.transaction,
        async (output, coordinate) => {
          const snapshot = await fresh(prepared, coordinate.blockNumber);
          incentiveRequire(
            snapshot.coordinate.blockHash === coordinate.blockHash &&
              snapshot.coordinate.chainId === coordinate.chainId &&
              snapshot.coordinate.networkId === coordinate.networkId &&
              parseUint(codec.decodeFunction(operation(snapshot), output)[0]) ===
                snapshot.epochStart,
            "IdentityMismatch",
            "exact distribution simulation differs",
          );
        },
      );
      simulations.set(simulation, prepared);
      return simulation;
    },
    async submit(prepared, simulation) {
      assertOwned(prepared);
      incentiveRequire(
        simulations.get(simulation) === prepared,
        "InvalidInput",
        "distribution simulation differs",
      );
      return config.execution.submit(simulation, async () => {
        await fresh(prepared);
      });
    },
    async reconcile(prepared, value) {
      const record = parseSubmissionRecord(value),
        call = prepared.transaction,
        initial = prepared.snapshot;
      incentiveRequire(
        prepared.state === "prepared" &&
          initial.domain === config.domain &&
          initial.coordinate.networkId === config.networkId &&
          initial.coordinate.chainId === getNetwork(config.networkId).evmChainId &&
          record.operationId === call.operationId &&
          record.contractId === initial.contract.contractId &&
          call.contractId === record.contractId &&
          record.targetRole === undefined &&
          call.targetRole === undefined &&
          record.call.from === call.from &&
          parseAddress(call.from) !== `0x${"0".repeat(40)}` &&
          record.call.to === call.to &&
          call.to === initial.contract.address &&
          record.call.data === call.data &&
          call.data === data(initial) &&
          BigInt(record.call.value) === 0n &&
          call.value === 0n &&
          record.networkId === call.coordinate.networkId &&
          record.networkId === initial.coordinate.networkId &&
          BigInt(record.call.chainId) === call.coordinate.chainId &&
          call.coordinate.chainId === initial.coordinate.chainId &&
          BigInt(record.blockNumber) === call.coordinate.blockNumber &&
          call.coordinate.blockNumber === initial.coordinate.blockNumber &&
          record.blockHash === call.coordinate.blockHash &&
          call.coordinate.blockHash === initial.coordinate.blockHash,
        "ReconciliationMismatch",
        "distribution intent differs",
      );
      return config.execution.reconcile(record, async (receipt) => {
        const after = await reader.read({ blockNumber: receipt.blockNumber });
        return verifyEmissionDistributionSettlement({ initial, after, receipt });
      });
    },
  } satisfies EmissionDistributionWriter);
}
