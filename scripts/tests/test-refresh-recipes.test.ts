import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import type { RpcRequest } from "@mezo-dev-kit/core";
import {
  captureRefreshRecipe,
  parseRefreshRecipe,
  proposeRefresh,
  verifyRefreshProposal,
} from "../evidence/refresh-recipe.ts";
import { resolveRefreshBinding, type RefreshBinding } from "../evidence/refresh-binding.ts";
import { chains, contracts, evm } from "../evidence/refresh-sdk.ts";
import { promotionDigest } from "../evidence/promotion-files.ts";
import { readGeneratorInput } from "../lib/generator-inputs.ts";
import { loadKnowledgeReference } from "../lib/knowledge-reference.ts";
import { object, objects, text } from "../lib/json.ts";

const repository = resolve(import.meta.dirname, "../..");
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const now = () => new Date("2026-11-12T10:00:00Z");
const blockHash = `0x${"12".repeat(32)}`;
const code = "0x6000";
const address = evm.parseAddress(`0x${"01".repeat(20)}`);
const word = (n: bigint) => n.toString(16).padStart(64, "0");

function fixture(kind: "minimum" | "membership" = "minimum") {
  const membership = kind === "membership";
  const networkId = membership ? "mezo-mainnet" : "ethereum-mainnet";
  const entry = {
    type: "function",
    name: membership ? "erc20Mappings" : "ERC20Tokens",
    stateMutability: "view",
    inputs: membership ? [] : [{ name: "token", type: "address" }],
    outputs: [{ type: membership ? "address[]" : "uint256" }],
  };
  const calldata = evm.createAbiCodec().encodeFunction(entry, membership ? [] : [address]);
  const expected = membership ? `0x${word(32n)}${word(1n)}${word(1n)}` : `0x${word(7n)}`;
  const result = membership ? `0x${word(32n)}${word(0n)}` : `0x${word(0n)}`;
  const recipe = {
    networkId,
    blockNumber: "100",
    blockHash,
    reads: [
      {
        id: "selected-config",
        kind,
        contractId: membership ? "bridge.native-assets-precompile" : "bridge.native-mezo-bridge",
        calldata,
        expected,
      },
    ],
  };
  const binding: RefreshBinding = {
    address,
    readAbi: [entry],
    provenance: "synthetic-historical-binding",
    runtime: {
      addressSha256: evm.sha256(evm.parseHexData(code)).slice(2),
      codeHash: null,
      codeAddress: address,
      implementationAddress: null,
      implementationSha256: null,
      implementationSlot: null,
    },
  };
  const calls: string[] = [];
  let called = false;
  const provider =
    (mode: "ok" | "reorg" | "wrong-runtime" = "ok"): RpcRequest =>
    async ({ method }) => {
      calls.push(method);
      if (method === "eth_chainId")
        return evm.toRpcQuantity(chains.getNetwork(networkId).evmChainId);
      if (method === "eth_getBlockByNumber")
        return {
          number: "0x64",
          hash: mode === "reorg" && called ? `0x${"34".repeat(32)}` : blockHash,
          timestamp: "0x1",
        };
      if (method === "eth_getCode") return mode === "wrong-runtime" ? "0x6001" : code;
      if (method === "eth_call") {
        called = true;
        return result;
      }
      throw new Error(`Forbidden RPC ${method}`);
    };
  return { recipe, binding, result, provider, calls };
}

test.for(["minimum", "membership"] as const)(
  "matching runtime cannot conceal a changed Native %s",
  async (kind) => {
    const f = fixture(kind);
    const report = await captureRefreshRecipe(
      repository,
      f.recipe,
      [f.provider()],
      now,
      async () => f.binding,
    );
    expect(report.runtime).toBe("matched");
    expect(report.observations).toEqual([
      { id: "selected-config", kind, result: f.result, comparison: "changed" },
    ]);
    expect(report.reviewStatus).toBe("pending-qualified-review");
    expect(f.calls.every((method) => !method.startsWith("eth_send"))).toBe(true);
  },
);

test("a failed private provider stays visible when an anchored retry succeeds", async () => {
  const f = fixture();
  const report = await captureRefreshRecipe(
    repository,
    f.recipe,
    [
      async () => {
        throw new Error("403 https://private.invalid/secret-key");
      },
      f.provider(),
    ],
    now,
    async () => f.binding,
  );
  expect(report.attempts).toEqual([
    { provider: 1, coverage: "unavailable", stage: "identity" },
    { provider: 2, coverage: "complete", stage: "complete" },
  ]);
  expect(JSON.stringify(report)).not.toMatch(/secret-key|private.invalid|403/);
  expect(report.coverage).toBe("complete");
});

test("an equal configuration result is explicitly unchanged", async () => {
  const f = fixture();
  f.recipe.reads[0]!.expected = f.result;
  const report = await captureRefreshRecipe(
    repository,
    f.recipe,
    [f.provider()],
    now,
    async () => f.binding,
  );
  expect(report.observations[0]?.comparison).toBe("unchanged");
});

test("a file changed after binding was read is rejected before provider access", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "mdk-refresh-input-"));
  roots.push(root);
  const path = resolve(root, "input.json");
  await writeFile(path, "original");
  const f = fixture();
  await expect(
    captureRefreshRecipe(root, f.recipe, [f.provider()], now, async () => {
      await readGeneratorInput(path);
      await writeFile(path, "changed during resolution");
      return f.binding;
    }),
  ).rejects.toThrow();
  expect(f.calls).toEqual([]);
});

test.for(["reorg", "wrong-runtime"] as const)(
  "%s keeps every configuration claim unavailable",
  async (mode) => {
    const f = fixture();
    const report = await captureRefreshRecipe(
      repository,
      f.recipe,
      [f.provider(mode)],
      now,
      async () => f.binding,
    );
    expect(report.coverage).toBe("unavailable");
    expect(report.observations).toEqual([
      { id: "selected-config", kind: "minimum", result: null, comparison: "unavailable" },
    ]);
    if (mode === "wrong-runtime") expect(f.calls).not.toContain("eth_call");
    await expect(
      verifyRefreshProposal(
        repository,
        proposeRefresh(report),
        promotionDigest(proposeRefresh(report)),
        now(),
      ),
    ).rejects.toThrow("Incomplete");
  },
);

test("a changed anchor cannot be repaired by retrying a different block hash", async () => {
  const f = fixture();
  const report = await captureRefreshRecipe(
    repository,
    f.recipe,
    [f.provider("reorg"), f.provider("reorg")],
    now,
    async () => f.binding,
  );
  expect(report.attempts.map((attempt) => attempt.coverage)).toEqual([
    "unavailable",
    "unavailable",
  ]);
  expect(report.attempts[1]?.stage).toBe("anchor-before");
});

test("read-only selection rejects a writer selector before making requests", async () => {
  const f = fixture();
  const writer = {
    type: "function",
    name: "setValue",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  };
  f.recipe.reads[0]!.calldata = evm.createAbiCodec().encodeFunction(writer);
  await expect(
    captureRefreshRecipe(repository, f.recipe, [f.provider()], now, async () => ({
      ...f.binding,
      readAbi: [writer],
    })),
  ).rejects.toThrow("selector");
  expect(f.calls).toEqual([]);
});

test("transaction positions and unclassified input fields never become block-end evidence", () => {
  const f = fixture();
  expect(() => parseRefreshRecipe({ ...f.recipe, transactionIndex: 4 })).toThrow("block-end");
  expect(() =>
    parseRefreshRecipe({ ...f.recipe, reads: [{ ...f.recipe.reads[0], credential: "private" }] }),
  ).toThrow("Unknown read field");
});

test("review validation rejects changed inputs, stale captures and different reviewed bytes", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "mdk-refresh-"));
  roots.push(root);
  const path = resolve(root, "input.json");
  await writeFile(path, "original");
  const f = fixture();
  const report = await captureRefreshRecipe(root, f.recipe, [f.provider()], now, async () => {
    await readGeneratorInput(path);
    return f.binding;
  });
  const proposal = proposeRefresh(report),
    digest = promotionDigest(proposal);
  await expect(verifyRefreshProposal(root, proposal, digest, now())).resolves.toBeUndefined();
  await expect(
    verifyRefreshProposal(root, proposal, digest, new Date("2026-11-13T10:00:00Z")),
  ).rejects.toThrow("stale");
  await expect(verifyRefreshProposal(root, `${proposal} `, digest, now())).rejects.toThrow(
    "digest differs",
  );
  await writeFile(path, "concurrent change");
  await expect(verifyRefreshProposal(root, proposal, digest, now())).rejects.toThrow();
  expect(await readFile(path, "utf8")).toBe("concurrent change");
});

test("a canonical historical incentive binding selects the old ABI and respects its end boundary", async () => {
  const loaded = await loadKnowledgeReference(repository, {
    moduleId: "contracts",
    resourceId: "contract-historical-abi-bindings",
  });
  const indexed = objects(object(loaded.document, "catalog").records, "records")[0]!;
  const range = object(indexed.generationRange, "range");
  const contractId = text(indexed.contractId, "contract");
  if (!contracts.isContractId(contractId)) throw new Error("Fixture owner has unknown contract");
  const input = {
    contractId,
    networkId: "mezo-mainnet" as const,
    blockNumber: evm.parseUnsignedInteger(String(object(range.effectiveFrom, "from").blockNumber)),
  };
  const old = await resolveRefreshBinding(repository, input);
  expect(old.provenance).toBe(`indexed-historical-binding:${String(indexed.id)}`);
  expect(old.runtime.implementationAddress).toBe(range.implementationAddress);
  const current = await resolveRefreshBinding(repository, {
    ...input,
    blockNumber: evm.parseUnsignedInteger(
      String(object(range.effectiveUntilExclusive, "until").blockNumber),
    ),
  });
  expect(current.provenance).toBe("current-contracts");
  expect(current.runtime.implementationAddress).not.toBe(old.runtime.implementationAddress);
  await expect(
    resolveRefreshBinding(repository, { ...input, blockNumber: input.blockNumber - 1n }),
  ).rejects.toThrow();
});

test("public historical observations retain their exact indexed block hash and source digests", async () => {
  const loaded = await loadKnowledgeReference(repository, {
    moduleId: "contracts",
    resourceId: "historical-contract-evidence",
  });
  const indexed = objects(object(loaded.document, "catalog").records, "records")[0]!;
  const coordinate = objects(indexed.coverage, "coverage")[0]!;
  const contractId = text(indexed.contractId, "contract");
  if (!contracts.isContractId(contractId)) throw new Error("Unknown fixture contract");
  const binding = await resolveRefreshBinding(repository, {
    contractId,
    networkId: chains.getNetwork(text(indexed.networkId, "network")).id,
    blockNumber: evm.parseUnsignedInteger(coordinate.fromBlock),
  });
  expect(binding.provenance).toBe(indexed.id);
  expect(binding.expectedBlockHash).toBe(coordinate.blockHash);
  expect(binding.runtime.codeHash).not.toBeNull();
});
