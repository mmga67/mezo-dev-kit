import { beforeEach, expect, test, vi } from "vitest";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import { createRpcTransport, parseSubmissionRecord } from "@mezo-dev-kit/core";
import type {
  ExecutionClient,
  ExecutionReceipt,
  SimulationVerifier,
  SubmissionRecord,
} from "@mezo-dev-kit/core";
import { createEmissionDistributionWriter } from "../src/index.ts";
import { createEmissionDistributionReader } from "../src/distribution-reader.ts";
import {
  distributionAccount,
  distributionFixture,
  distributionSettlement,
  distributionWeek,
} from "./distribution-fixture.ts";

// This file isolates writer policy; distribution-reader.test.ts replays the actual runtime checks.
vi.mock("../src/distribution-reader.ts", () => ({ createEmissionDistributionReader: vi.fn() }));
beforeEach(() => vi.mocked(createEmissionDistributionReader).mockReset());
function harness() {
  let snapshot = distributionFixture(),
    sends = 0,
    output = snapshot.epochStart,
    verifier: SimulationVerifier | undefined;
  let receipt: ExecutionReceipt | undefined;
  vi.mocked(createEmissionDistributionReader).mockReturnValue({ read: async () => snapshot });
  const encode = () => `0x${output.toString(16).padStart(64, "0")}` as const;
  const execution: ExecutionClient = {
    async simulate(prepared, verify) {
      verifier = verify;
      const call = { ...prepared, chainId: prepared.coordinate.chainId, nonce: 0n };
      await verify?.(encode(), snapshot.coordinate, call);
      return { prepared, call, returnData: encode() };
    },
    async submit(simulation, revalidate) {
      await revalidate(simulation.prepared);
      await verifier?.(encode(), snapshot.coordinate, simulation.call);
      sends++;
      const call = simulation.prepared;
      return {
        schemaVersion: 1,
        operationId: call.operationId,
        networkId: call.coordinate.networkId,
        contractId: call.contractId,
        blockNumber: String(call.coordinate.blockNumber),
        blockHash: call.coordinate.blockHash,
        call: {
          chainId: String(call.coordinate.chainId),
          from: call.from,
          to: call.to,
          data: call.data,
          value: "0",
          nonce: "0",
        },
        hash: null,
        inclusion: null,
      };
    },
    async observe() {
      throw new Error("unused observation");
    },
    async inspectHash() {
      throw new Error("unused hash inspection");
    },
    async reconcile(record, verify) {
      if (!receipt) throw new Error("missing receipt");
      return {
        state: "reconciled",
        record: parseSubmissionRecord(record),
        receipt,
        outcome: await verify(receipt),
      };
    },
  };
  const writer = createEmissionDistributionWriter({
    networkId: "mezo-mainnet",
    domain: "chain",
    registry: createContractRegistry(),
    execution,
    transport: createRpcTransport({
      id: "unused-writer-policy-port",
      request: async () => {
        throw new Error("unexpected RPC");
      },
    }),
    getMezoClientVersion: async () => "unused",
  });
  return {
    writer,
    execution,
    get snapshot() {
      return snapshot;
    },
    get sends() {
      return sends;
    },
    update(value: typeof snapshot) {
      snapshot = value;
    },
    setOutput(value: bigint) {
      output = value;
    },
    setReceipt(value: ExecutionReceipt) {
      receipt = value;
    },
  };
}
const input = { operationId: "explicit-distribution", account: distributionAccount };
test("already-current preparation has no transaction and sends nothing", async () => {
  const h = harness();
  h.update({ ...h.snapshot, activePeriod: h.snapshot.epochStart, readiness: "already-current" });
  expect(await h.writer.prepare(input)).toMatchObject({ state: "already-current" });
  expect(h.sends).toBe(0);
});
test("due preparation submits one zero-value exact update and retains Core uncertainty", async () => {
  const h = harness(),
    prepared = await h.writer.prepare(input);
  expect(prepared.state).toBe("prepared");
  if (prepared.state !== "prepared") throw new Error("expected call");
  expect(prepared.transaction.value).toBe(0n);
  expect(Object.isFrozen(prepared.transaction)).toBe(true);
  const simulation = await h.writer.simulate(prepared);
  expect((await h.writer.submit(prepared, simulation)).operationId).toBe(input.operationId);
  expect(h.sends).toBe(1);
  h.execution.submit = async () => {
    throw new Error("submission uncertain; recover retained intent");
  };
  await expect(h.writer.submit(prepared, simulation)).rejects.toThrow(/uncertain/);
  expect(h.sends).toBe(1);
});
test("foreign objects and incorrect exact simulation output are rejected before sending", async () => {
  const h = harness(),
    other = harness(),
    prepared = await h.writer.prepare(input);
  if (prepared.state !== "prepared") throw new Error("expected call");
  await expect(other.writer.simulate(prepared)).rejects.toMatchObject({ code: "InvalidInput" });
  const simulation = await h.writer.simulate(prepared);
  await expect(h.writer.submit(prepared, { ...simulation })).rejects.toMatchObject({
    code: "InvalidInput",
  });
  h.setOutput(h.snapshot.activePeriod);
  await expect(h.writer.simulate(prepared)).rejects.toMatchObject({ code: "IdentityMismatch" });
  expect(h.sends).toBe(0);
});
test.for(["competitor", "epoch", "needle", "target"] as const)(
  "%s change stops submission before wallet access",
  async (kind) => {
    const h = harness(),
      prepared = await h.writer.prepare(input);
    if (prepared.state !== "prepared") throw new Error("expected call");
    const simulation = await h.writer.simulate(prepared),
      s = h.snapshot;
    if (kind === "competitor")
      h.update({ ...s, activePeriod: s.epochStart, readiness: "already-current" });
    if (kind === "epoch") h.update({ ...s, epochStart: s.epochStart + distributionWeek });
    if (kind === "needle") h.update({ ...s, needle: s.needle + 1n });
    if (kind === "target")
      h.update({ ...s, contract: { ...s.contract, address: s.firstRecipient } });
    await expect(h.writer.submit(prepared, simulation)).rejects.toMatchObject({
      code: "IneligibleOperation",
    });
    expect(h.sends).toBe(0);
  },
);
test("restored exact intent reconciles actual receipt while modified intent rejects", async () => {
  const h = harness(),
    prepared = await h.writer.prepare(input);
  if (prepared.state !== "prepared") throw new Error("expected call");
  const record = await h.writer.submit(prepared, await h.writer.simulate(prepared)),
    settled = distributionSettlement();
  h.update(settled.after);
  h.setReceipt(settled.receipt);
  expect(
    (await h.writer.reconcile(structuredClone(prepared), JSON.parse(JSON.stringify(record))))
      .outcome,
  ).toMatchObject({ kind: "distributed", firstAmount: 80n, secondAmount: 21n });
  const changed: SubmissionRecord = { ...record, call: { ...record.call, value: "1" } };
  await expect(h.writer.reconcile(prepared, changed)).rejects.toMatchObject({
    code: "ReconciliationMismatch",
  });
  h.setReceipt({ ...settled.receipt, logs: [] });
  expect((await h.writer.reconcile(prepared, record)).outcome.kind).toBe("already-distributed");
});
