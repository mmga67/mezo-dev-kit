import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadKnowledgeReference } from "./knowledge-reference.ts";
import { object, objects, text } from "./json.ts";

const hash = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Preserve compiler/source/runtime binding while projecting only the bounded candidate. */
export async function generateAtomicRouterProfile(
  root: string,
): Promise<{ digest: string; profile: Readonly<Record<string, unknown>> }> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const result = await loadKnowledgeReference(root, reference),
      bytes = await readFile(result.path);
    if (expected !== undefined)
      assert.equal(hash(bytes), expected, "atomic evidence digest changed");
    digest.update(bytes);
    return object(result.value, "atomic evidence");
  }
  const profile = await load({ moduleId: "contracts", resourceId: "atomic-swap-router" });
  assert.equal(profile.status, "candidate");
  assert.equal(profile.supportStatus, "proposed");
  assert.equal(profile.reviewStatus, "pending-qualified-review");
  assert.equal(profile.anchorContractId, "mezo-earn.cl-factory");
  assert.equal(profile.targetRole, "atomic-mixed-router");
  assert.equal(profile.functionSignature, "execute(bytes,bytes[],uint256)");
  const source = await load(profile.sourceReference, profile.sourceSha256),
    observation = await load(profile.observationReference, profile.observationSha256);
  const router = object(source.router, "router"),
    receipt = object(router.receipt, "compiler receipt");
  assert.equal(hash(text(router.input, "compiler input")), receipt.inputSha256);
  assert.equal(hash(text(router.output, "compiler output")), receipt.outputSha256);
  assert.equal(receipt.disposition, "compiled");
  const output = object(JSON.parse(text(router.output, "output")), "output"),
    contracts = object(output.contracts, "contracts");
  const compiled = object(
    object(contracts["contracts/UniversalRouter.sol"], "source").UniversalRouter,
    "compiled router",
  );
  const runtime = object(object(compiled.evm, "evm").deployedBytecode, "runtime");
  const proof = object(object(router.qualification, "qualification").result, "proof");
  assert.equal(proof.outcome, "matched");
  assert.equal(proof.fullRuntimeAfterBoundImmutables, true);
  const parameters = object(proof.constructorParameters, "constructor parameters"),
    references = object(runtime.immutableReferences, "immutable references");
  let bytes = text(runtime.object, "compiled bytes");
  const bindings = objects(proof.bindings, "bindings");
  assert.deepEqual(bindings.map((row) => row.id).sort(), Object.keys(references).sort());
  for (const binding of bindings) {
    const parameter = object(parameters[text(binding.parameter, "parameter")], "parameter");
    assert.equal(binding.value, parameter.value);
    assert.deepEqual(binding.ranges, references[text(binding.id, "immutable id")]);
    const word = text(parameter.word, "word");
    assert.match(word, /^[0-9a-f]{64}$/);
    for (const range of objects(binding.ranges, "ranges")) {
      assert.equal(range.length, 32);
      assert.ok(Number.isSafeInteger(range.start) && Number(range.start) >= 0);
      const start = Number(range.start) * 2;
      assert.equal(bytes.slice(start, start + 64), "0".repeat(64));
      bytes = bytes.slice(0, start) + word + bytes.slice(start + 64);
    }
  }
  const runtimeSha256 = hash(Buffer.from(bytes, "hex")),
    observed = object(observation.result, "observed router");
  assert.equal(runtimeSha256, proof.runtimeSha256);
  assert.equal(observed.runtimeSha256, runtimeSha256);
  assert.equal(observed.router, proof.address);
  const code = objects(observation.calls, "RPC calls").find(
    (row) =>
      row.method === "eth_getCode" && Array.isArray(row.params) && row.params[0] === proof.address,
  );
  assert.ok(code);
  assert.equal(object(code.response, "code response").result, `0x${bytes}`);
  const abi = objects(compiled.abi, "ABI");
  const execute = abi.filter(
    (row) =>
      row.type === "function" &&
      row.name === "execute" &&
      Array.isArray(row.inputs) &&
      row.inputs.length === 3,
  );
  assert.equal(execute.length, 1);
  assert.deepEqual(
    objects(execute[0]!.inputs, "inputs").map((row) => row.type),
    ["bytes", "bytes[]", "uint256"],
  );
  assert.deepEqual(execute[0]!.outputs, []);
  const getters = object(observed.getters, "getters");
  const factories = await Promise.all(
    objects(profile.factories, "factories").map(async (row) => {
      const parameter = object(parameters[text(row.parameter, "parameter")], "parameter");
      const deployment = await load({
        moduleId: "contracts",
        resourceId: "contract-deployments",
        recordId: `${text(row.contractId, "factory")}@mezo-mainnet`,
      });
      assert.equal(parameter.value, deployment.address);
      assert.equal(getters[text(row.getter, "getter")], deployment.address);
      return { contractId: row.contractId, getter: row.getter, address: deployment.address };
    }),
  );
  const initCodeHashes = objects(profile.initCodeHashes, "init hashes").map((row) => {
    const value = object(parameters[text(row.parameter, "parameter")], "parameter").value;
    assert.equal(getters[text(row.getter, "getter")], value);
    return { getter: row.getter, value };
  });
  const requiredNames = [...factories, ...initCodeHashes].map((row) => row.getter);
  const selected = abi.filter((row) => row.type === "function" && requiredNames.includes(row.name));
  assert.equal(selected.length, 4);
  return {
    digest: digest.digest("hex"),
    profile: {
      networkId: "mezo-mainnet",
      address: proof.address,
      anchorContractId: profile.anchorContractId,
      targetRole: profile.targetRole,
      runtimeSha256,
      observedBlock: object(observation.coordinate, "coordinate").blockNumber,
      executeAbi: execute[0],
      readAbi: selected,
      factories,
      initCodeHashes,
    },
  };
}

/** Resolve recipe assets through their canonical owners; no copied deployment addresses. */
export async function generateAtomicSwapRecipe(root: string): Promise<{
  digest: string;
  recipe: {
    id: unknown;
    assets: Readonly<Record<string, string>>;
    legs: unknown;
    commands: unknown;
    payloadTypes: unknown;
    routerRecipientSentinel: string;
  };
}> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const result = await loadKnowledgeReference(root, reference);
    const bytes = await readFile(result.path);
    if (expected !== undefined)
      assert.equal(hash(bytes), expected, "atomic recipe evidence digest changed");
    digest.update(bytes);
    return object(result.value, "atomic recipe input");
  }
  const recipe = await load({ moduleId: "workflows/swaps", resourceId: "musdc-musd-musdt-atomic" });
  assert.equal(recipe.status, "candidate");
  assert.equal(recipe.reviewStatus, "pending-qualified-review");
  assert.equal(recipe.commands, "0x0008");
  assert.equal(recipe.value, "0");
  assert.equal(recipe.secondAmount, "0");
  assert.deepEqual(recipe.payerIsUser, [true, false]);
  assert.deepEqual(recipe.isUni, [false, false]);
  assert.deepEqual(recipe.payloadTypes, ["address", "uint256", "uint256", "bytes", "bool", "bool"]);
  // load updates the input digest; hash assets in their declared order.
  const entries: [string, string][] = [];
  for (const row of objects(recipe.assets, "assets")) {
    const asset = await load(row.reference);
    entries.push([
      text(row.alias, "alias"),
      text(asset[text(row.field, "field")], "asset address"),
    ]);
  }
  const assets = Object.fromEntries<string>(entries);
  assert.deepEqual(Object.keys(assets), ["musdc", "musd", "musdt"]);
  assert.equal(new Set(Object.values(assets)).size, 3);
  const router = await load(recipe.routerReference);
  const source = await load(router.sourceReference, router.sourceSha256);
  const compilerInput = object(
    JSON.parse(text(object(source.router, "router").input, "compiler input")),
    "compiler input",
  );
  const constants = text(
    object(
      object(compilerInput.sources, "sources")[
        "node_modules/@uniswap/v4-periphery/src/libraries/ActionConstants.sol"
      ],
      "action constants",
    ).content,
    "constant source",
  );
  const sentinel = /address\s+internal\s+constant\s+ADDRESS_THIS\s*=\s*address\((\d+)\);/.exec(
    constants,
  );
  assert.ok(sentinel);
  assert.equal(recipe.routerRecipientSentinel, sentinel[1]);
  const observation = await load(router.observationReference, router.observationSha256),
    observed = object(observation.result, "observation");
  const cl = object(observed.cl, "CL pool"),
    basic = object(observed.basic, "basic pool");
  const legs = objects(recipe.legs, "legs");
  assert.equal(legs.length, 2);
  assert.deepEqual(
    legs.map((leg) => [leg.family, leg.tokenIn, leg.tokenOut]),
    [
      ["concentrated", "musdc", "musd"],
      ["basic", "musd", "musdt"],
    ],
  );
  assert.deepEqual(object(cl.key, "CL key"), {
    token0: assets.musdc,
    token1: assets.musd,
    tickSpacing: legs[0]!.tickSpacing,
  });
  assert.deepEqual(object(basic.key, "basic key"), {
    token0: assets.musd,
    token1: assets.musdt,
    stable: true,
  });
  assert.equal(legs[1]!.stable, true);
  assert.equal(cl.writeCompatible, true);
  assert.equal(basic.writeCompatible, true);
  return {
    digest: digest.digest("hex"),
    recipe: {
      id: recipe.id,
      assets,
      legs: recipe.legs,
      commands: recipe.commands,
      payloadTypes: recipe.payloadTypes,
      routerRecipientSentinel: text(recipe.routerRecipientSentinel, "router recipient sentinel"),
    },
  };
}
