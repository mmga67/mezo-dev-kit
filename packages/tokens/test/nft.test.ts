import { beforeEach, expect, test, vi } from "vitest";
import type * as CoreModule from "@mezo-dev-kit/core";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import {
  createRpcTransport,
  parseSubmissionRecord,
  verifyContractRuntime,
} from "@mezo-dev-kit/core";
import type {
  ExecutionClient,
  ExecutionReceipt,
  PreparedTransaction,
  SubmissionRecord,
} from "@mezo-dev-kit/core";
import { keccak256, toRpcQuantity } from "@mezo-dev-kit/evm";
import { createNftApprovalReader, createNftApprovalWriter } from "../src/index.ts";
import type {
  NftApprovalAction,
  NftApprovalReaderConfig,
  PreparedNftApproval,
} from "../src/index.ts";

// These unit tests isolate approval policy/settlement. The real runtime verifier is covered
// by Core; the task's separate local-fork integration uses it with observed manager bytes.
vi.mock("@mezo-dev-kit/core", async (importOriginal) => ({
  ...(await importOriginal<typeof CoreModule>()),
  verifyContractRuntime: vi.fn(async () => undefined),
}));
beforeEach(() => vi.mocked(verifyContractRuntime).mockReset().mockResolvedValue(undefined));

const account = "0x0000000000000000000000000000000000000001";
const operator = "0x0000000000000000000000000000000000000002";
const other = "0x0000000000000000000000000000000000000003";
const zero = "0x0000000000000000000000000000000000000000";
const blockNumber = 11703359n;
const blockHash = `0x${"ab".repeat(32)}` as const;
const hash = `0x${"cd".repeat(32)}` as const;
const tokenRevoke = {
  kind: "token",
  tokenId: 12n,
  approved: zero,
  expectedApproved: operator,
} as const;
const operatorRevoke = {
  kind: "operator",
  operator,
  approved: false,
  expectedApproved: true,
} as const;
const word = (value: string | bigint | boolean) =>
  (typeof value === "string" ? value.slice(2) : BigInt(value).toString(16)).padStart(64, "0");

function harness() {
  const state = {
    owner: account as `0x${string}`,
    approved: operator as `0x${string}`,
    operatorApproved: true,
    chain: 31612n,
    blockHash,
    missing: false,
    malformed: false,
    sends: 0,
    uncertain: false,
    record: null as SubmissionRecord | null,
    receipt: null as ExecutionReceipt | null,
  };
  const config = {
    networkId: "mezo-mainnet",
    contractId: "mezo-earn.cl-position-manager",
    registry: createContractRegistry(),
    transport: createRpcTransport({
      id: "synthetic-nft",
      request: async ({ method, params }) => {
        if (method === "eth_chainId") return toRpcQuantity(state.chain);
        if (method === "eth_blockNumber") return toRpcQuantity(blockNumber);
        if (method === "eth_getBlockByNumber")
          return { number: params[0], hash: state.blockHash, timestamp: "0x1" };
        if (method === "eth_call") {
          const call = params[0];
          if (
            !call ||
            typeof call !== "object" ||
            !("data" in call) ||
            typeof call.data !== "string"
          )
            throw new Error("missing call");
          if (state.malformed) return "0x";
          if (call.data.startsWith("0x6352211e")) {
            if (state.missing) throw new Error("nonexistent NFT");
            return `0x${word(state.owner)}`;
          }
          if (call.data.startsWith("0x081812fc")) return `0x${word(state.approved)}`;
          if (call.data.startsWith("0xe985e9c5")) return `0x${word(state.operatorApproved)}`;
        }
        throw new Error(`unexpected method ${method}`);
      },
    }),
  } satisfies NftApprovalReaderConfig;
  const unreachable = async (): Promise<never> => {
    throw new Error("unexpected observation");
  };
  const recordFor = (call: PreparedTransaction): SubmissionRecord => ({
    schemaVersion: 1,
    operationId: call.operationId,
    networkId: call.coordinate.networkId,
    contractId: call.contractId,
    blockNumber: String(call.coordinate.blockNumber),
    blockHash,
    call: {
      chainId: "31612",
      from: call.from,
      to: call.to,
      value: "0",
      data: call.data,
      nonce: "0",
    },
    hash,
    inclusion: null,
  });
  const execution: ExecutionClient = {
    simulate: async (prepared) => ({
      prepared,
      call: { ...prepared, chainId: 31612n, nonce: 0n },
      returnData: "0x",
    }),
    submit: async (simulation, revalidate) => {
      await revalidate(simulation.prepared);
      state.record = recordFor(simulation.prepared);
      state.sends++;
      if (state.uncertain) throw new Error("uncertain send; inspect retained intent");
      return state.record;
    },
    observe: unreachable,
    inspectHash: unreachable,
    reconcile: async (record, verify) => {
      if (!state.receipt) throw new Error("receipt unavailable");
      return {
        state: "reconciled",
        record: parseSubmissionRecord(record),
        receipt: state.receipt,
        outcome: await verify(state.receipt),
      };
    },
  };
  const writer = createNftApprovalWriter({ ...config, execution });
  const prepare = async (action: NftApprovalAction = tokenRevoke): Promise<PreparedNftApproval> => {
    const result = await writer.prepare({ operationId: "revoke-1", account, action });
    if (result.state !== "prepared") throw new Error("expected prepared call");
    return result;
  };
  const mine = (prepared: PreparedNftApproval) => {
    const action = prepared.action;
    const signature =
      action.kind === "token"
        ? "Approval(address,address,uint256)"
        : "ApprovalForAll(address,address,bool)";
    const topics = [
      keccak256(`0x${Buffer.from(signature).toString("hex")}`),
      `0x${word(account)}`,
      `0x${word(action.kind === "token" ? action.approved : action.operator)}`,
    ];
    if (action.kind === "token") {
      topics.push(`0x${word(action.tokenId)}`);
      state.approved = action.approved;
    } else state.operatorApproved = action.approved;
    state.receipt = {
      transactionHash: hash,
      blockHash,
      blockNumber,
      logs: [
        {
          address: prepared.transaction.to,
          transactionHash: hash,
          blockHash,
          blockNumber: toRpcQuantity(blockNumber),
          logIndex: "0x0",
          removed: false,
          topics,
          data: action.kind === "token" ? "0x" : `0x${word(action.approved)}`,
        },
      ],
    };
    return recordFor(prepared.transaction);
  };
  return { config, state, writer, prepare, mine };
}

test("NFT reads verify canonical runtime and preserve actual custody instead of assuming the account owns it", async () => {
  const h = harness();
  h.state.owner = other;
  const snapshot = await createNftApprovalReader(h.config).read({
    account,
    scope: { kind: "token", tokenId: 12n },
  });
  expect(snapshot).toMatchObject({ kind: "token", owner: other, approved: operator });
  expect(verifyContractRuntime).toHaveBeenCalledWith(
    expect.objectContaining({
      contract: snapshot.contract,
      coordinate: snapshot.coordinate,
      transport: h.config.transport,
    }),
  );
});

test("NFT readers reject unsupported network/target and zero/self operators before RPC", () => {
  const h = harness();
  expect(() => createNftApprovalReader({ ...h.config, networkId: "ethereum-mainnet" })).toThrow(
    expect.objectContaining({ code: "InvalidInput" }),
  );
  // Deliberately emulate an untrusted JS caller outside the literal TypeScript target.
  expect(() =>
    createNftApprovalReader({
      ...h.config,
      contractId: "musd.token",
    } as unknown as NftApprovalReaderConfig),
  ).toThrow(expect.objectContaining({ code: "InvalidInput" }));
});

test.for([zero, account] as const)(
  "operator %s is rejected before runtime or approval calls",
  async (selected) => {
    const h = harness();
    await expect(
      createNftApprovalReader(h.config).read({
        account,
        scope: { kind: "operator", operator: selected },
      }),
    ).rejects.toMatchObject({ code: "InvalidInput" });
    expect(verifyContractRuntime).not.toHaveBeenCalled();
  },
);

test("missing NFTs and malformed results reject instead of producing an already-revoked state", async () => {
  const h = harness();
  h.state.missing = true;
  await expect(h.prepare()).rejects.toThrow("nonexistent NFT");
  h.state.missing = false;
  h.state.malformed = true;
  await expect(h.prepare()).rejects.toThrow();
  expect(h.state.sends).toBe(0);
});

test("runtime verification failures propagate and changing chain identity rejects the snapshot", async () => {
  const h = harness();
  vi.mocked(verifyContractRuntime).mockRejectedValueOnce(new Error("runtime differs"));
  await expect(h.prepare()).rejects.toThrow("runtime differs");
  h.state.chain = 1n;
  await expect(h.prepare()).rejects.toMatchObject({ code: "InvalidInput" });
});

test.for([tokenRevoke, operatorRevoke])(
  "$kind revoke has exact target/value and reconciles event plus state",
  async (action) => {
    const h = harness(),
      prepared = await h.prepare(action);
    expect(prepared.transaction).toMatchObject({
      contractId: h.config.contractId,
      from: account,
      value: 0n,
    });
    expect(prepared.transaction.data).toBe(
      action.kind === "token"
        ? `0x095ea7b3${word(zero)}${word(12n)}`
        : `0xa22cb465${word(operator)}${word(false)}`,
    );
    const simulation = await h.writer.simulate(prepared);
    await h.writer.submit(prepared, simulation);
    expect(h.state.sends).toBe(1);
    const record = h.mine(prepared);
    const result = await h.writer.reconcile(
      structuredClone(prepared),
      JSON.parse(JSON.stringify(record)),
    );
    expect(result.outcome.approved).toBe(action.approved);
  },
);

test.for([tokenRevoke, operatorRevoke])(
  "$kind desired state already present returns no transaction, even after an earlier revoke",
  async (action) => {
    const h = harness();
    h.state.approved = zero;
    h.state.operatorApproved = false;
    await expect(
      h.writer.prepare({ account, operationId: "repeat", action }),
    ).resolves.toMatchObject({ state: "already-satisfied" });
    expect(h.state.sends).toBe(0);
  },
);

test("idempotence cannot mask changed NFT custody and current owners cannot approve themselves", async () => {
  const h = harness();
  h.state.owner = other;
  h.state.approved = zero;
  await expect(h.prepare()).rejects.toMatchObject({ code: "OwnerChanged" });
  h.state.owner = account;
  await expect(h.prepare({ ...tokenRevoke, approved: account })).rejects.toMatchObject({
    code: "InvalidInput",
  });
});

test("stale approvals require review and explicit positive grants remain separate calls", async () => {
  const h = harness();
  h.state.approved = other;
  await expect(h.prepare()).rejects.toMatchObject({ code: "StaleApproval" });
  h.state.approved = zero;
  const grant = await h.prepare({ ...tokenRevoke, approved: operator, expectedApproved: zero });
  expect(grant.transaction.data).toBe(`0x095ea7b3${word(operator)}${word(12n)}`);
  h.state.operatorApproved = false;
  const all = await h.prepare({ ...operatorRevoke, approved: true, expectedApproved: false });
  expect(all.transaction.data).toBe(`0xa22cb465${word(operator)}${word(true)}`);
});

test.for(["custody", "approval"] as const)(
  "changed %s before submission prevents signing",
  async (change) => {
    const h = harness(),
      prepared = await h.prepare(),
      simulation = await h.writer.simulate(prepared);
    if (change === "custody") h.state.owner = other;
    else h.state.approved = other;
    await expect(h.writer.submit(prepared, simulation)).rejects.toMatchObject({
      code: change === "custody" ? "OwnerChanged" : "StaleApproval",
    });
    expect(h.state.sends).toBe(0);
  },
);

test("foreign preparation/simulation cannot submit and uncertain submission is not retried by Tokens", async () => {
  const h = harness(),
    prepared = await h.prepare();
  await expect(h.writer.simulate(structuredClone(prepared))).rejects.toMatchObject({
    code: "InvalidInput",
  });
  const simulation = await h.writer.simulate(prepared);
  await expect(h.writer.submit(prepared, { ...simulation })).rejects.toMatchObject({
    code: "InvalidInput",
  });
  h.state.uncertain = true;
  await expect(h.writer.submit(prepared, simulation)).rejects.toThrow("uncertain send");
  expect(h.state.sends).toBe(1);
  expect(h.state.record?.operationId).toBe("revoke-1");
});

test.for(["intent", "missing-event", "custody", "post-state"] as const)(
  "reconciliation rejects changed %s despite successful receipt",
  async (change) => {
    const h = harness(),
      prepared = await h.prepare(),
      record = h.mine(prepared);
    if (change === "missing-event") h.state.receipt = { ...h.state.receipt!, logs: [] };
    if (change === "custody") h.state.owner = other;
    if (change === "post-state") h.state.approved = operator;
    await expect(
      h.writer.reconcile(
        prepared,
        change === "intent" ? { ...record, call: { ...record.call, to: other } } : record,
      ),
    ).rejects.toMatchObject({
      code: "ReconciliationMismatch",
    });
  },
);
