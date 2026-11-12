import { expect, test } from "vitest";
import { verifyEmissionDistributionSettlement } from "../src/distribution-settlement.ts";
import { distributionSettlement, distributionWeek } from "./distribution-fixture.ts";

test.for(["chain", "ecosystem"] as const)(
  "%s distribution counts selected outflows, preserving the integer remainder",
  (domain) => {
    const input = distributionSettlement(domain),
      result = verifyEmissionDistributionSettlement(input);
    expect(result).toMatchObject({
      kind: "distributed",
      firstAmount: 80n,
      secondAmount: 21n,
      previousPeriod: 99n * distributionWeek,
    });
    expect(input.initial.balance).toBe(0n); // Upstream funding can exceed the initial balance.
  },
);
test("due zero-funding distribution is distinct from a competing caller's no-op", () => {
  const input = distributionSettlement("chain", 0n);
  expect(verifyEmissionDistributionSettlement(input)).toMatchObject({
    kind: "distributed",
    firstAmount: 0n,
    secondAmount: 0n,
  });
  expect(
    verifyEmissionDistributionSettlement({ ...input, receipt: { ...input.receipt, logs: [] } }),
  ).toMatchObject({
    kind: "already-distributed",
    previousPeriod: null,
    firstAmount: 0n,
    secondAmount: 0n,
  });
});
test.for([
  "hash",
  "target",
  "domain",
  "token",
  "recipient",
  "needle",
  "period",
  "missing-event",
  "duplicate-event",
  "missing-transfer",
  "extra-transfer",
] as const)("distribution rejects %s mismatch even after EVM success", (kind) => {
  const input = distributionSettlement();
  if (kind === "hash")
    input.after = {
      ...input.after,
      coordinate: { ...input.after.coordinate, blockHash: input.initial.coordinate.blockHash },
    };
  if (kind === "target")
    input.after = {
      ...input.after,
      contract: { ...input.after.contract, address: input.after.token },
    };
  if (kind === "domain") input.after = { ...input.after, domain: "ecosystem" };
  if (kind === "token") input.after = { ...input.after, token: input.after.firstRecipient };
  if (kind === "recipient")
    input.after = { ...input.after, firstRecipient: input.after.secondRecipient };
  if (kind === "needle") input.after = { ...input.after, needle: 81n };
  if (kind === "period") input.after = { ...input.after, activePeriod: input.initial.activePeriod };
  if (kind === "missing-event")
    input.receipt = { ...input.receipt, logs: input.receipt.logs.slice(1) };
  if (kind === "duplicate-event")
    input.receipt = { ...input.receipt, logs: [...input.receipt.logs, input.receipt.logs[0]] };
  if (kind === "missing-transfer")
    input.receipt = { ...input.receipt, logs: input.receipt.logs.slice(0, -1) };
  if (kind === "extra-transfer")
    input.receipt = { ...input.receipt, logs: [...input.receipt.logs, input.receipt.logs[2]] };
  expect(() => verifyEmissionDistributionSettlement(input)).toThrow();
});
