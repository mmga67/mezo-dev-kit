import { expect, test } from "vitest";
import { createRpcTransport } from "../src/index.ts";
const coordinate = {
  networkId: "mezo-mainnet",
  chainId: 31612n,
  blockNumber: 10n,
  blockHash: `0x${"ab".repeat(32)}`,
} as const;
const account = `0x${"11".repeat(20)}` as const;
test("native balance uses the pinned block and rejects malformed quantities or reorgs", async () => {
  let balance: unknown = "0xff",
    reorg = false,
    read = false;
  const transport = createRpcTransport({
    id: "balance",
    request: async ({ method, params }) => {
      if (method === "eth_getBlockByNumber")
        return {
          number: "0xa",
          timestamp: "0x1",
          hash: reorg && read ? `0x${"cd".repeat(32)}` : coordinate.blockHash,
        };
      if (method === "eth_getBalance") {
        expect(params).toEqual([account, "0xa"]);
        read = true;
        return balance;
      }
      throw new Error("unexpected RPC");
    },
  });
  expect(await transport.getBalance(account, coordinate)).toBe(255n);
  balance = "0x00";
  await expect(transport.getBalance(account, coordinate)).rejects.toThrow();
  balance = "0xff";
  reorg = true;
  read = false;
  await expect(transport.getBalance(account, coordinate)).rejects.toThrow("changed during");
});

function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
test("concurrent guarded reads share only queued block checks and keep both barriers", async () => {
  const started = barrier(),
    finish = barrier();
  let blocks = 0,
    balances = 0,
    active = 0,
    maximum = 0;
  const transport = createRpcTransport({
    id: "group",
    maxConcurrentRequests: 3,
    request: async ({ method }) => {
      active++;
      maximum = Math.max(maximum, active);
      try {
        if (method === "eth_getBlockByNumber") {
          blocks++;
          return { number: "0xa", hash: coordinate.blockHash, timestamp: "0x1" };
        }
        if (method === "eth_getBalance") {
          if (++balances === 3) started.release();
          await finish.promise;
          return "0x1";
        }
        throw new Error("unexpected RPC");
      } finally {
        active--;
      }
    },
  });
  const result = Promise.all(
    Array.from({ length: 3 }, () => transport.getBalance(account, coordinate)),
  );
  await started.promise;
  expect(blocks).toBe(1);
  finish.release();
  expect(await result).toEqual([1n, 1n, 1n]);
  expect(blocks).toBe(2);
  expect(maximum).toBe(3);
  await transport.getBlock(coordinate.blockNumber);
  expect(blocks).toBe(3); // A completed block response is never cached.
});
test("a newly requested block check never joins a provider request already in flight", async () => {
  const first = barrier(),
    second = barrier(),
    finish = barrier();
  let calls = 0;
  const transport = createRpcTransport({
    id: "fresh-check",
    request: async () => {
      const call = ++calls;
      (call === 1 ? first : second).release();
      await finish.promise;
      return {
        number: "0xa",
        timestamp: "0x1",
        hash: call === 1 ? coordinate.blockHash : `0x${"cd".repeat(32)}`,
      };
    },
  });
  const before = transport.getBlock(10n);
  await first.promise;
  const after = transport.getBlock(10n);
  await second.promise;
  finish.release();
  const values = await Promise.all([before, after]);
  expect(values[0]?.hash).not.toBe(values[1]?.hash);
  expect(calls).toBe(2);
});
test("request limit bounds a large batch and queued cancellation prevents further RPC", async () => {
  const started = barrier(),
    finish = barrier(),
    abort = new AbortController();
  let calls = 0;
  const transport = createRpcTransport({
    id: "bounded",
    maxConcurrentRequests: 2,
    signal: abort.signal,
    request: async () => {
      if (++calls === 2) started.release();
      await finish.promise;
      return "0x1";
    },
  });
  const results = Promise.allSettled(Array.from({ length: 20 }, () => transport.getChainId()));
  await started.promise;
  expect(calls).toBe(2);
  abort.abort();
  finish.release();
  const settled = await results;
  expect(calls).toBe(2);
  expect(settled.every((item) => item.status === "rejected")).toBe(true);
});
test("provider failure releases capacity without retrying or caching failure", async () => {
  let calls = 0;
  const transport = createRpcTransport({
    id: "failure",
    maxConcurrentRequests: 1,
    request: async () => {
      if (++calls === 1) throw new Error("offline");
      return "0x1";
    },
  });
  const result = await Promise.allSettled([transport.getChainId(), transport.getChainId()]);
  expect(result.map((item) => item.status)).toEqual(["rejected", "fulfilled"]);
  expect(calls).toBe(2);
});
test("reorg after concurrent state reads invalidates every guarded result", async () => {
  const started = barrier(),
    finish = barrier();
  let reads = 0,
    changed = false;
  const transport = createRpcTransport({
    id: "group-reorg",
    request: async ({ method }) => {
      if (method === "eth_getBlockByNumber")
        return {
          number: "0xa",
          timestamp: "0x1",
          hash: changed ? `0x${"cd".repeat(32)}` : coordinate.blockHash,
        };
      if (++reads === 2) started.release();
      await finish.promise;
      return "0x1";
    },
  });
  const settled = Promise.allSettled([
    transport.getBalance(account, coordinate),
    transport.getBalance(account, coordinate),
  ]);
  await started.promise;
  changed = true;
  finish.release();
  expect(
    (await settled).every(
      (item) =>
        item.status === "rejected" &&
        item.reason instanceof Error &&
        item.reason.message.includes("changed during"),
    ),
  ).toBe(true);
});
test("queued block lookup sharing keeps distinct coordinates separate", async () => {
  const calls: unknown[] = [];
  const transport = createRpcTransport({
    id: "coordinates",
    request: async ({ params }) => {
      calls.push(params);
      return { number: params[0], hash: coordinate.blockHash, timestamp: "0x1" };
    },
  });
  const blocks = await Promise.all([transport.getBlock(10n), transport.getBlock(11n)]);
  expect(blocks.map((block) => block?.number)).toEqual([10n, 11n]);
  expect(calls).toHaveLength(2);
});
test.for([0, -1, 1.5, NaN, Infinity])(
  "rejects invalid request concurrency %s",
  (maxConcurrentRequests) => {
    expect(() =>
      createRpcTransport({ id: "invalid", maxConcurrentRequests, request: async () => null }),
    ).toThrow(TypeError);
  },
);
