/** Opt-in integration against a fresh localhost Anvil fork; never submits to the source RPC. */
import assert from "node:assert/strict";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createContractRegistry } from "@mezo-dev-kit/contracts";
import {
  createExecutionClient,
  createMemorySubmissionStore,
  createRpcTransport,
} from "@mezo-dev-kit/core";
import type { ExecutionSigner, RpcRequest } from "@mezo-dev-kit/core";
import {
  createAbiCodec,
  parseAddress,
  parseHash32,
  parseUint,
  toRpcQuantity,
} from "@mezo-dev-kit/evm";
import { createNftApprovalReader, createNftApprovalWriter } from "@mezo-dev-kit/tokens";
import type { NftApprovalAction } from "@mezo-dev-kit/tokens";
import { verifyLocalForkParent } from "../../../scripts/lib/local-native-fixture.ts";

function object(value: unknown): Record<string, unknown> {
  assert(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}
const [localUrl, sourceUrl] = process.argv.slice(2);
assert(
  localUrl && sourceUrl && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(localUrl).hostname),
  "usage: node test/nft-fork.ts <localhost-anvil-url> <read-only-source-rpc>",
);
let id = 0;
const request: RpcRequest = async (input) => {
  const callId = ++id;
  const response = await fetch(localUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: callId, ...input }),
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok);
  const body = object(await response.json());
  assert.equal(body.id, callId);
  if (body.error) throw new Error(JSON.stringify(body.error));
  return body.result;
};
const version = await request({ method: "web3_clientVersion", params: [] });
assert(typeof version === "string" && version.toLowerCase().includes("anvil"));
const transport = createRpcTransport({ id: "local-nft-fork", request });
const network = getNetwork("mezo-mainnet"),
  registry = createContractRegistry(),
  codec = createAbiCodec();
const blockNumber = parseUint(await transport.getBlockNumber()),
  parent = await transport.getBlock(blockNumber);
assert(parent);
await verifyLocalForkParent({
  sourceUrl,
  blockNumber,
  blockHash: parseHash32(parent.hash),
  chainId: network.evmChainId,
});
const manager = registry.resolve({
  networkId: network.id,
  contractId: "mezo-earn.cl-position-manager",
  blockNumber,
});
const coordinate = {
  networkId: network.id,
  chainId: network.evmChainId,
  blockNumber,
  blockHash: parseHash32(parent.hash),
};
const enumerate = manager.readAbi.find(
  (entry) => entry.name === "tokenByIndex" && entry.type === "function",
);
assert(enumerate);
// One explicit enumerable NFT, not a scan or a claim of complete wallet coverage.
const tokenId = parseUint(
  codec.decodeFunction(
    enumerate,
    await transport.read({
      ...coordinate,
      contractId: manager.contractId,
      address: manager.address,
      data: codec.encodeFunction(enumerate, [0n]),
    }),
  )[0],
);
const accounts = await request({ method: "eth_accounts", params: [] });
assert(Array.isArray(accounts));
const operator = parseAddress(accounts[0]);
const config = {
  networkId: network.id,
  contractId: "mezo-earn.cl-position-manager" as const,
  registry,
  transport,
};
const reader = createNftApprovalReader(config);
const initial = await reader.read({ account: operator, scope: { kind: "token", tokenId } });
assert(initial.kind === "token" && initial.owner !== operator);
const account = initial.owner;
const snapshot = await request({ method: "evm_snapshot", params: [] });
try {
  await request({ method: "anvil_impersonateAccount", params: [account] });
  await request({ method: "anvil_setBalance", params: [account, toRpcQuantity(10n ** 18n)] });
  // The signer is explicitly a local impersonation port after localhost, Anvil and parent checks.
  const signer: ExecutionSigner = {
    getAddress: async () => account,
    getChainId: async () => transport.getChainId(),
    sendTransaction: async (call) =>
      request({
        method: "eth_sendTransaction",
        params: [
          {
            from: call.from,
            to: call.to,
            data: call.data,
            value: toRpcQuantity(call.value),
            nonce: toRpcQuantity(call.nonce),
            chainId: toRpcQuantity(call.chainId),
            gas: "0x7a120",
            gasPrice: "0x3b9aca00",
          },
        ],
      }),
  };
  const execution = createExecutionClient({
    network,
    registry,
    transport,
    signer,
    store: createMemorySubmissionStore(),
    maxBlockAge: 20n,
    confirmations: 1n,
  });
  const writer = createNftApprovalWriter({ ...config, execution });
  let sequence = 0;
  const run = async (action: NftApprovalAction) => {
    const prepared = await writer.prepare({
      account,
      action,
      operationId: `nft-fork-${++sequence}`,
    });
    assert.equal(prepared.state, "prepared");
    assert(prepared.state === "prepared");
    const simulation = await writer.simulate(prepared);
    const record = await writer.submit(prepared, simulation);
    const result = await writer.reconcile(prepared, JSON.parse(JSON.stringify(record)));
    assert.equal(result.outcome.approved, action.approved);
    process.stdout.write(`${action.kind} ${String(action.approved)} reconciled: ${record.hash}\n`);
    return prepared;
  };
  await run({ kind: "token", tokenId, approved: operator, expectedApproved: initial.approved });
  const zero = parseAddress(`0x${"0".repeat(40)}`);
  await run({ kind: "token", tokenId, approved: zero, expectedApproved: operator });
  assert.equal(
    (
      await writer.prepare({
        account,
        operationId: "repeat-revoke",
        action: {
          kind: "token",
          tokenId,
          approved: zero,
          expectedApproved: operator,
        },
      })
    ).state,
    "already-satisfied",
  );
  const beforeOperator = await reader.read({ account, scope: { kind: "operator", operator } });
  assert(beforeOperator.kind === "operator" && beforeOperator.approved === false);
  await run({ kind: "operator", operator, approved: true, expectedApproved: false });
  await run({ kind: "operator", operator, approved: false, expectedApproved: true });
  const stale = await writer.prepare({
    account,
    operationId: "stale-approval",
    action: {
      kind: "token",
      tokenId,
      approved: operator,
      expectedApproved: zero,
    },
  });
  assert(stale.state === "prepared");
  const simulated = await writer.simulate(stale);
  await assert.rejects(
    writer.prepare({
      account: operator,
      operationId: "wrong-owner",
      action: {
        kind: "token",
        tokenId,
        approved: zero,
        expectedApproved: zero,
      },
    }),
    (error: unknown) => object(error).code === "OwnerChanged",
  );
  // Change only approval through the public writer, then prove the earlier call cannot submit.
  await run({ kind: "token", tokenId, approved: operator, expectedApproved: zero });
  await assert.rejects(
    writer.submit(stale, simulated),
    (error: unknown) => object(error).code === "StaleApproval",
  );
  process.stdout.write(
    `NFT fork integration passed at parent ${blockNumber}/${coordinate.blockHash}; token ${tokenId}.\n`,
  );
} finally {
  await request({ method: "evm_revert", params: [snapshot] });
  await request({ method: "anvil_stopImpersonatingAccount", params: [account] });
}
