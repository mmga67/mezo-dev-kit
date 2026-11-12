import { expect, test, vi } from "vitest";
import { getTokenInterface } from "@mezo-dev-kit/contracts";
import { createAbiCodec, parseAddress, parseHexData } from "@mezo-dev-kit/evm";
import { createNativeCurrentDeliveryObserver, createNativeDeliveryObserver } from "../src/index.ts";
import { usdtDeliveryFixture } from "./native-usdt-replay.ts";

test("public current observer joins the real USDT source tuple with recipient mUSDT post-state", async () => {
  const f = await usdtDeliveryFixture();
  const result = await createNativeCurrentDeliveryObserver(f.config).observe(f.input);
  expect(result.state).toBe("completed");
  expect(result.tuple).toMatchObject({ sequence: 35786n, amount: 10476780n });
  expect(result.destinations[0]).toMatchObject({
    proof: "delivered",
    settlement: { gross: 10476780n, net: 10476780n, fee: 0n },
  });
  expect(result.completionTransactions).toEqual(f.input.destinationTransactionHashes);
});

test.for([
  "missing-destination",
  "no-recipient-increase",
  "runtime-changed",
  "client-changed",
  "missing-consensus",
] as const)("USDT delivery remains unproven with %s", async (kind) => {
  const f = await usdtDeliveryFixture();
  if (kind === "missing-destination")
    vi.spyOn(f.mezo.transport, "getReceipt").mockResolvedValue(null);
  if (kind === "client-changed") f.client.version = "Mezod/14.0.0/unknown";
  if (kind === "runtime-changed")
    vi.spyOn(f.ethereum.transport, "getCode").mockResolvedValue(parseHexData("0x01"));
  if (kind === "missing-consensus") f.config.getMezoConsensusBlock = async () => null;
  if (kind === "no-recipient-increase") {
    const entry = getTokenInterface().find((e) => e.name === "balanceOf")!;
    const codec = createAbiCodec(),
      recipient = parseAddress("0x4405a93240aa5d60dfec5246c74146b14c64534a");
    const selector = codec.encodeFunction(entry, [recipient]);
    const read = f.mezo.transport.read;
    vi.spyOn(f.mezo.transport, "read").mockImplementation(async (call) =>
      call.data === selector
        ? parseHexData(`0x${4987n.toString(16).padStart(64, "0")}`)
        : read(call),
    );
  }
  const result = await createNativeCurrentDeliveryObserver(f.config).observe(f.input);
  expect(result.state).not.toBe("completed");
  expect(result.completionTransactions).toEqual([]);
  expect(result.state).not.toBe("governance-recovery-required");
});

test("USDT does not inherit the historical Native observer's two-route qualification", async () => {
  const f = await usdtDeliveryFixture();
  expect(() => createNativeDeliveryObserver(f.config)).toThrowError(/historical|route/i);
  expect(f.ethereum.calls).toHaveLength(0);
  expect(f.mezo.calls).toHaveLength(0);
});

test("USDT preparation exposes a confirmed reset then exact approval before modeled source execution", async () => {
  const { nativeTransferFixture } = await import("./native-transfer-fixture.ts");
  const { createNativeTransferReader, createNativeTransferWriter } =
    await import("../src/index.ts");
  const f = await nativeTransferFixture(true, true);
  const reader = createNativeTransferReader(f.config),
    writer = createNativeTransferWriter({ ...f.config, reader, execution: f.execution });
  f.source.state.allowance = 1n;
  const first = await writer.prepare({ operationId: "usdt-reset", quote: f.input });
  expect(first.approval).toMatchObject({
    required: true,
    resetRequired: true,
    requiredAmount: f.input.amount,
  });
  await expect(writer.simulate(first)).rejects.toMatchObject({ code: "ApprovalRequired" });
  f.source.state.allowance = 0n;
  expect(
    (await writer.prepare({ operationId: "usdt-approve", quote: f.input })).approval.resetRequired,
  ).toBe(false);
  f.source.state.allowance = f.input.amount;
  const prepared = await writer.prepare({ operationId: "usdt-send", quote: f.input });
  expect(createAbiCodec().decodeCalldata(f.source.operation, prepared.transaction.data)).toEqual([
    f.source.token,
    f.input.amount,
    f.input.recipient,
  ]);
  expect(prepared.transaction.value).toBe(0n);
  const submitted = await writer.submit(prepared, await writer.simulate(prepared));
  f.source.state.mined = true;
  f.source.state.receiptLogs = f.sourceLogs();
  expect((await writer.reconcile(prepared, submitted)).outcome).toMatchObject({
    state: "source-confirmed",
    tuple: {
      sourceToken: f.source.token,
      destinationToken: f.destination.token,
      amount: f.input.amount,
    },
  });
});

test.for([
  "paused",
  "deprecated",
  "upgradedAddress",
  "basisPointsRate",
  "maximumFee",
  "isBlackListed",
] as const)("USDT rejects changed %s before preparing a transfer", async (name) => {
  const { nativeTransferFixture } = await import("./native-transfer-fixture.ts");
  const { createNativeTransferReader } = await import("../src/index.ts");
  const f = await nativeTransferFixture(true, true);
  f.source.overrides.set(name, [
    name === "upgradedAddress"
      ? f.input.recipient
      : name === "basisPointsRate" || name === "maximumFee"
        ? 1n
        : true,
  ]);
  await expect(createNativeTransferReader(f.config).quote(f.input)).rejects.toThrow();
  expect(f.sent).toHaveLength(0);
});
