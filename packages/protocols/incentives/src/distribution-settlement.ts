import { getReceiptLogs } from "@mezo-dev-kit/core";
import type { ExecutionReceipt } from "@mezo-dev-kit/core";
import { createAbiCodec, parseUint } from "@mezo-dev-kit/evm";
import { decodeTokenTransfers } from "@mezo-dev-kit/tokens";
import { incentiveRequire } from "./escrow-errors.ts";
import { INCENTIVES_MODEL } from "./model.generated.ts";
import type {
  EmissionDistributionOutcome,
  EmissionDistributionSnapshot,
} from "./distribution-types.ts";

/** Compare a single selected distribution, never upstream funding or downstream gauge claims. */
export function verifyEmissionDistributionSettlement(input: {
  readonly initial: EmissionDistributionSnapshot;
  readonly after: EmissionDistributionSnapshot;
  readonly receipt: ExecutionReceipt;
}): Readonly<EmissionDistributionOutcome> {
  const { initial, after, receipt } = input;
  const requireMatch = (condition: unknown, message: string) => {
    incentiveRequire(condition, "ReconciliationMismatch", message);
  };
  requireMatch(
    after.coordinate.blockNumber === receipt.blockNumber &&
      receipt.blockNumber >= initial.coordinate.blockNumber &&
      after.coordinate.blockHash === receipt.blockHash &&
      after.coordinate.networkId === initial.coordinate.networkId &&
      after.coordinate.chainId === initial.coordinate.chainId &&
      after.domain === initial.domain &&
      after.contract.address === initial.contract.address &&
      after.contract.contractId === initial.contract.contractId &&
      after.upstream.address === initial.upstream.address &&
      after.token === initial.token &&
      after.firstRecipient === initial.firstRecipient &&
      after.secondRecipient === initial.secondRecipient &&
      after.needle === initial.needle &&
      after.activePeriod === after.epochStart &&
      after.activePeriod >= initial.epochStart &&
      initial.readiness === "due",
    "distribution receipt identity, topology or period differs",
  );
  const eventAbi = after.contract.readAbi.find(
    (row) => row.type === "event" && row.name === "PeriodUpdated",
  );
  incentiveRequire(eventAbi, "IdentityMismatch", "distribution event unavailable");
  const codec = createAbiCodec();
  const events = getReceiptLogs(receipt, after.contract.address)
    .map((log) => codec.decodeEvent(eventAbi, log))
    .filter((row) => row !== null);
  const transfers = decodeTokenTransfers(receipt, after.token).filter(
    (row) => row.from === after.contract.address,
  );
  if (events.length === 0) {
    requireMatch(
      transfers.length === 0 && after.activePeriod > initial.activePeriod,
      "no-op distribution has unexpected transfers or no period progress",
    );
    return Object.freeze({
      kind: "already-distributed",
      snapshot: after,
      previousPeriod: null,
      period: after.activePeriod,
      firstAmount: 0n,
      secondAmount: 0n,
    });
  }
  requireMatch(events.length === 1, "selected splitter event count differs");
  const event = events[0]!;
  const previousPeriod = parseUint(event[0]),
    period = parseUint(event[1]),
    firstAmount = parseUint(event[2]),
    secondAmount = parseUint(event[3]);
  const week = BigInt(INCENTIVES_MODEL.week),
    total = parseUint(firstAmount + secondAmount);
  requireMatch(
    previousPeriod % week === 0n &&
      previousPeriod >= initial.activePeriod &&
      previousPeriod < period &&
      period === after.activePeriod &&
      firstAmount === (total * after.needle) / BigInt(INCENTIVES_MODEL.splitterMaximum),
    "distribution periods or integer split differ",
  );
  const expected = [
    [after.firstRecipient, firstAmount],
    [after.secondRecipient, secondAmount],
  ] as const;
  requireMatch(
    transfers.length === expected.filter(([, amount]) => amount > 0n).length &&
      expected.every(
        ([to, amount]) =>
          amount === 0n ||
          transfers.filter((row) => row.to === to && row.amount === amount).length === 1,
      ),
    "distribution transfer recipients, amounts or coverage differ",
  );
  return Object.freeze({
    kind: "distributed",
    snapshot: after,
    previousPeriod,
    period,
    firstAmount,
    secondAmount,
  });
}
