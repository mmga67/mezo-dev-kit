/** Opt-in built-public-API proof. All mutations are confined to a verified localhost Anvil fork. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { getNetwork } from "@mezo-dev-kit/chains";
import { createContractRegistry, getAtomicSwapRouterProfile } from "@mezo-dev-kit/contracts";
import {
  createExecutionClient,
  createMemorySubmissionStore,
  createRpcSigner,
  createRpcTransport,
} from "@mezo-dev-kit/core";
import type { RpcRequest } from "@mezo-dev-kit/core";
import {
  createAbiCodec,
  parseAddress,
  parseHash32,
  parseUint,
  toRpcQuantity,
} from "@mezo-dev-kit/evm";
import { createBasicPoolReader, createCLPoolReader } from "@mezo-dev-kit/pools";
import {
  createAtomicMixedSwapReader,
  createAtomicMixedSwapTargetResolver,
  createAtomicMixedSwapWriter,
  createBasicSwapReader,
  createCLSwapReader,
} from "@mezo-dev-kit/swaps";
import type { AtomicMixedSwapInput } from "@mezo-dev-kit/swaps";
import { verifyLocalForkParent } from "../../../scripts/lib/local-native-fixture.ts";

function object(value: unknown): Record<string, unknown> {
  assert(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}
const [localUrl, sourceUrl, outputPath] = process.argv.slice(2);
assert(
  localUrl && sourceUrl && outputPath,
  "usage: atomic-fork.ts <localhost-anvil-url> <read-only-source-rpc> <receipt.json>",
);
assert(["127.0.0.1", "localhost", "[::1]"].includes(new URL(localUrl).hostname));
const calls = new Map<string, { method: string; params: readonly unknown[]; result: unknown }>();
let id = 0;
const request: RpcRequest = async ({ method, params }) => {
  const response = await fetch(localUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    signal: AbortSignal.timeout(60000),
  });
  assert(response.ok);
  const body = object(await response.json());
  if (body.error) throw new Error(JSON.stringify(body.error));
  if (/^(eth_(call|get|blockNumber|chainId)|web3_clientVersion)/.test(method))
    calls.set(JSON.stringify([method, params]), { method, params, result: body.result });
  return body.result;
};
const version = await request({ method: "web3_clientVersion", params: [] });
assert(typeof version === "string" && version.toLowerCase().includes("anvil"));
const transport = createRpcTransport({ id: "isolated-atomic-fork", request }),
  registry = createContractRegistry(),
  network = getNetwork("mezo-mainnet"),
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
const snapshot = await request({ method: "evm_snapshot", params: [] });
const accounts = await request({ method: "eth_accounts", params: [] });
assert(Array.isArray(accounts));
const account = parseAddress(accounts[0]),
  profile = getAtomicSwapRouterProfile({ networkId: "mezo-mainnet" });
const input: AtomicMixedSwapInput = {
  recipe: "musdc-musd-musdt-atomic",
  account,
  amountIn: 1000000n,
  maxAgeBlocks: 100n,
  budget: { maxSteps: 128, maxBitmapWords: 32, maxCrossedTicks: 32 },
};
const basic = createBasicPoolReader({ networkId: "mezo-mainnet", registry, transport }),
  concentratedLiquidity = createCLPoolReader({ networkId: "mezo-mainnet", registry, transport });
const reader = createAtomicMixedSwapReader({
  networkId: "mezo-mainnet",
  registry,
  transport,
  basic: createBasicSwapReader({ networkId: "mezo-mainnet", registry, transport, pools: basic }),
  concentratedLiquidity: createCLSwapReader({
    networkId: "mezo-mainnet",
    registry,
    transport,
    pools: concentratedLiquidity,
  }),
});
async function send(from: `0x${string}`, to: `0x${string}`, data: `0x${string}`, value = 0n) {
  const hash = parseHash32(
    await request({
      method: "eth_sendTransaction",
      params: [{ from, to, data, value: toRpcQuantity(value), gas: "0x7a1200" }],
    }),
  );
  for (let attempt = 0; attempt < 60; attempt++) {
    const receipt = await transport.getReceipt(hash);
    if (receipt) return object(receipt);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("local receipt timed out");
}
try {
  const abi: unknown = JSON.parse(
    await readFile(
      new URL("../../../knowledge/contracts/artifacts/abis/musd/token.json", import.meta.url),
      "utf8",
    ),
  );
  assert(Array.isArray(abi));
  const method = (name: string): unknown => {
    const entry: unknown = abi.find((row: unknown) => object(row).name === name);
    assert(entry);
    return entry;
  };
  const initial = await reader.quote(input),
    musdc = initial.inputToken.target.address,
    musd = initial.concentratedLiquidity.outputToken.target.address,
    musdt = initial.outputToken.target.address;
  for (const [holderId, token, amount] of [
    ["lending.morpho", musdc, 100n * 10n ** 6n],
    ["musd.gas-pool", musd, 10n ** 18n],
  ] as const) {
    const holder = registry.resolve({
      contractId: holderId,
      networkId: network.id,
      blockNumber,
    }).address;
    await request({ method: "anvil_impersonateAccount", params: [holder] });
    try {
      await request({ method: "anvil_setBalance", params: [holder, toRpcQuantity(10n ** 18n)] });
      assert.equal(
        (await send(holder, token, codec.encodeFunction(method("transfer"), [account, amount])))
          .status,
        "0x1",
      );
    } finally {
      await request({ method: "anvil_stopImpersonatingAccount", params: [holder] });
    }
  }
  assert.equal(
    (
      await send(
        account,
        musdc,
        codec.encodeFunction(method("approve"), [profile.address, 100n * 10n ** 6n]),
      )
    ).status,
    "0x1",
  );
  const execution = createExecutionClient({
    network,
    registry,
    transport,
    signer: createRpcSigner({ account, request }),
    store: createMemorySubmissionStore(),
    maxBlockAge: 100n,
    confirmations: 1n,
    resolveTarget: createAtomicMixedSwapTargetResolver({ reader, input }),
  });
  const writer = createAtomicMixedSwapWriter({
    reader,
    basic,
    concentratedLiquidity,
    execution,
    transport,
  });
  const quote = await reader.quote(input),
    bounds = {
      minIntermediateAmount: (quote.estimatedIntermediateAmount * 99n) / 100n,
      minAmountOut: (quote.estimatedAmountOut * 99n) / 100n,
      deadline: quote.timestamp + 1800n,
      maxDeadlineSeconds: 1800n,
      maxBlockAge: 100n,
    };
  const prepared = await writer.prepare({ ...input, operationId: "atomic-fork-success", bounds });
  const decoded = codec.decodeCalldata(profile.executeAbi, prepared.transaction.data),
    payloads = decoded[1];
  assert(Array.isArray(payloads) && typeof payloads[1] === "string");
  // Raise only the second command's minimum; the first leg still has its original valid input/minimum.
  const second = payloads[1],
    impossible = (quote.estimatedAmountOut * 2n).toString(16).padStart(64, "0");
  const badData = codec.encodeFunction(profile.executeAbi, [
    decoded[0]!,
    [payloads[0]!, `0x${second.slice(2, 130)}${impossible}${second.slice(194)}`],
    decoded[2]!,
  ]);
  const tracked = [
    account,
    profile.address,
    quote.concentratedLiquidity.pools[0]!.snapshot.pool,
    quote.basic.pools[0]!.pool,
  ];
  async function balances() {
    const values: unknown[] = [];
    for (const token of [musdc, musd, musdt])
      for (const owner of tracked)
        values.push(
          await request({
            method: "eth_call",
            params: [
              { to: token, data: codec.encodeFunction(method("balanceOf"), [owner]) },
              "latest",
            ],
          }),
        );
    return values;
  }
  const beforeFailure = await balances(),
    failed = await send(account, profile.address, badData);
  assert.equal(failed.status, "0x0");
  assert.deepEqual(await balances(), beforeFailure);
  // A reverted transaction consumed the nonce. Obtain a new writer-owned preparation.
  const p = await writer.prepare({
    ...input,
    operationId: "atomic-fork-success-after-rollback",
    bounds,
  });
  const record = await writer.submit(p, await writer.simulate(p));
  assert(record.hash);
  for (let attempt = 0; attempt < 60 && !(await transport.getReceipt(record.hash)); attempt++)
    await new Promise((resolve) => setTimeout(resolve, 500));
  const outcome = await writer.reconcile(p, record);
  assert(outcome.outcome.boundsSatisfied);
  process.stdout.write(
    `First atomic swap reconciled: ${outcome.outcome.amountOut} mUSDT base units; rollback verified.\n`,
  );
  for (const token of [musdc, musd, musdt])
    assert.equal(
      (await send(account, token, codec.encodeFunction(method("transfer"), [profile.address, 1n])))
        .status,
      "0x1",
    );
  // Local native-balance fixture only; receive() rejects ordinary sender deposits.
  await request({
    method: "anvil_setBalance",
    params: [
      profile.address,
      toRpcQuantity(parseUint(await transport.getBalance(profile.address, quote.coordinate)) + 1n),
    ],
  });
  const strayQuote = await reader.quote(input);
  assert(
    strayQuote.routerBalances.every((value) => value > 0n) && strayQuote.routerNativeBalance > 0n,
  );
  const strayPrepared = await writer.prepare({
    ...input,
    operationId: "atomic-fork-stray-custody",
    bounds,
  });
  const strayRecord = await writer.submit(strayPrepared, await writer.simulate(strayPrepared));
  assert(strayRecord.hash);
  for (let attempt = 0; attempt < 60 && !(await transport.getReceipt(strayRecord.hash)); attempt++)
    await new Promise((resolve) => setTimeout(resolve, 500));
  const strayOutcome = await writer.reconcile(strayPrepared, strayRecord);
  assert(strayOutcome.outcome.boundsSatisfied);
  const proof = {
    parent: { blockNumber, blockHash: parent.hash },
    account,
    input,
    failed,
    prepared: strayPrepared,
    record: strayRecord,
    outcome: strayOutcome,
    calls: [...calls.values()],
  };
  await writeFile(
    outputPath,
    JSON.stringify(
      proof,
      (_, value: unknown) => (typeof value === "bigint" ? value.toString() : value),
      2,
    ) + "\n",
  );
  const secondPool = strayQuote.basic.pools[0]!.pool;
  assert.equal(
    (await send(account, musd, codec.encodeFunction(method("transfer"), [secondPool, 1n]))).status,
    "0x1",
  );
  await assert.rejects(reader.quote(input), { code: "UnavailableRoute" });
  process.stdout.write(`Stray custody unchanged; donation rejected; proof: ${outputPath}\n`);
} finally {
  assert(await request({ method: "evm_revert", params: [snapshot] }));
}
