import { expect, test } from "vitest";
import { getAtomicSwapRouterProfile, listContractIds, resolveOperation } from "../src/index.ts";

test("atomic profile retains one exact overload without registering a generic command target", () => {
  const p = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
  expect(p.executeAbi.name).toBe("execute");
  expect(p.executeAbi.inputs).toMatchObject([
    { type: "bytes" },
    { type: "bytes[]" },
    { type: "uint256" },
  ]);
  expect(p.readAbi).toHaveLength(4);
  expect(p.factories).toHaveLength(2);
  expect(listContractIds()).not.toContain("mezo-earn.atomic-router");
  expect(() =>
    resolveOperation({
      networkId: "mezo-mainnet",
      contractId: p.anchorContractId,
      blockNumber: p.observedBlock,
      functionName: "execute",
    }),
  ).toThrow();
});
test("atomic profiles reject unsupported networks and cannot mutate the generated catalog", () => {
  expect(() => getAtomicSwapRouterProfile({ networkId: "ethereum-mainnet" as never })).toThrow(
    expect.objectContaining({ code: "AbiUnavailable" }),
  );
  const a = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" }),
    b = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
  expect(a.executeAbi).not.toBe(b.executeAbi);
  expect(a.factories).not.toBe(b.factories);
  expect(a.observedBlock).toBeGreaterThan(0n);
});
