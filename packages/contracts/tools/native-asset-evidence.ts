import assert from "node:assert/strict";
import { createAbiCodec, parseRpcQuantity } from "@mezo-dev-kit/evm";
import { createHash } from "node:crypto";
import { object, objects, text } from "../../../scripts/lib/json.ts";

const hash = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Validate only retained source, wrapper and numeric-interface evidence; no execution admission. */
export function validateNativeAssetEvidence(input: {
  readonly profile: unknown;
  readonly source: unknown;
  readonly observation: unknown;
  readonly btcRuntime: unknown;
}): readonly Record<string, unknown>[] {
  const profile = object(input.profile, "native asset profile");
  const source = object(input.source, "native asset source");
  const observation = object(input.observation, "native asset observation");
  assert.equal(profile.status, "candidate");
  assert.equal(profile.supportStatus, "proposed");
  assert.equal(profile.reviewStatus, "pending-qualified-review");
  assert.equal(source.repository, "https://github.com/mezo-org/mezod");
  assert.match(text(source.commit, "commit"), /^[a-f0-9]{40}$/);
  const prefix = `Mezod/${text(source.tag, "tag").replace(/^v/, "")}/`;
  assert.equal(profile.reportedClientVersionPrefix, prefix);
  assert.ok(text(observation.reportedClientVersion, "client version").startsWith(prefix));
  const coordinate = object(observation.coordinate, "coordinate");
  assert.equal(coordinate.networkId, "mezo-mainnet");
  assert.equal(coordinate.chainId, "31612");
  assert.match(text(coordinate.blockNumber, "block"), /^[1-9][0-9]*$/);
  assert.match(text(coordinate.blockHash, "block hash"), /^0x[a-f0-9]{64}$/);
  assert.equal(coordinate.blockHash, observation.recheckedBlockHash);
  assert.match(text(coordinate.blockTimestamp, "block timestamp"), /^[0-9]+$/);
  const started = Date.parse(text(observation.startedAt, "capture start"));
  const completed = Date.parse(text(observation.completedAt, "capture completion"));
  assert.ok(Number.isFinite(started) && Number.isFinite(completed) && completed >= started);
  assert.ok(
    BigInt(text(coordinate.blockTimestamp, "block timestamp")) <=
      BigInt(Math.floor(completed / 1000)),
  );
  const files = objects(source.files, "source files");
  assert.equal(new Set(files.map((row) => row.path)).size, files.length);
  for (const file of files) {
    assert.equal(hash(text(file.content, "source content")), file.sha256);
    assert.equal(
      file.url,
      `https://raw.githubusercontent.com/mezo-org/mezod/${text(source.commit, "commit")}/${text(file.path, "path")}`,
    );
  }
  const read = (path: string) => {
    const row = files.find((file) => file.path === path);
    assert.ok(row, `missing native source ${path}`);
    return text(row.content, "source content");
  };
  const versions = read("x/evm/types/precompile.go");
  const calls = objects(observation.calls, "RPC calls");
  for (const call of calls) assert.equal(object(call.response, "RPC response").error, undefined);
  const chainCall = calls.find((call) => call.method === "eth_chainId");
  const clientCall = calls.find((call) => call.method === "web3_clientVersion");
  assert.ok(chainCall && clientCall);
  assert.equal(
    parseRpcQuantity(object(chainCall.response, "chain response").result).toString(),
    coordinate.chainId,
  );
  assert.equal(
    object(clientCall.response, "client response").result,
    observation.reportedClientVersion,
  );
  const records = objects(profile.records, "profiles");
  assert.deepEqual(
    records.map((row) => row.asset),
    ["btc", "mezo"],
  );
  return records.map((row) => {
    const asset = text(row.asset, "asset");
    const directory = text(row.sourceDirectory, "source directory");
    assert.equal(directory, `precompile/${asset}token`);
    const runtime = object(asset === "btc" ? input.btcRuntime : row.runtime, "runtime");
    assert.equal(runtime.networkId, coordinate.networkId);
    const address = text(runtime.tokenAddress, "address");
    assert.match(address, /^0x[a-f0-9]{40}$/);
    assert.equal(runtime.decimals, 18);
    assert.equal(runtime.implementationAddress, null);
    assert.equal(runtime.implementationSlot, null);
    assert.equal(runtime.implementationCodeSha256, null);
    const name = asset.toUpperCase();
    const sourceAddress = new RegExp(
      `${name}TokenPrecompileAddress\\s*=\\s*"(0x[a-f0-9]{40})"`,
    ).exec(versions)?.[1];
    assert.equal(sourceAddress, address);
    assert.equal(row.nativeGasAsset, asset === "btc");
    assert.deepEqual(row.executionVersions, asset === "btc" ? [0, 1] : [1, 2]);
    const wrapper = [...read(`${directory}/byte_code.go`).matchAll(/"([a-fA-F0-9]+)"/g)]
      .map((match) => match[1])
      .join("");
    assert.ok(wrapper.length > 0);
    assert.equal(hash(Buffer.from(wrapper, "hex")), runtime.addressCodeSha256);
    const code = calls.find(
      (call) =>
        call.method === "eth_getCode" && Array.isArray(call.params) && call.params[0] === address,
    );
    assert.ok(code);
    assert.equal(object(code.response, "code response").result, `0x${wrapper}`);
    assert.equal(
      BigInt(text((code.params as unknown[])[1], "code block")).toString(),
      coordinate.blockNumber,
    );
    const observed = objects(observation.assets, "observed assets").find(
      (item) => item.name === asset,
    );
    assert.ok(observed);
    assert.equal(observed.address, address);
    assert.equal(observed.codeSha256, runtime.addressCodeSha256);
    assert.deepEqual(observed.decimals, ["18"]);
    const abiText = read(`${directory}/abi.json`);
    const fullAbi = objects(JSON.parse(abiText) as unknown, "native ABI");
    const codec = createAbiCodec();
    const decimalEntry = fullAbi.find(
      (entry) => entry.type === "function" && entry.name === "decimals",
    );
    assert.ok(decimalEntry);
    const decimalCall = calls.find(
      (call) =>
        call.method === "eth_call" &&
        Array.isArray(call.params) &&
        object(call.params[0], "call").to === address &&
        object(call.params[0], "call").data === codec.encodeFunction(decimalEntry, []),
    );
    assert.ok(decimalCall && Array.isArray(decimalCall.params));
    assert.equal(parseRpcQuantity(decimalCall.params[1]).toString(), coordinate.blockNumber);
    assert.deepEqual(
      codec.decodeFunction(decimalEntry, object(decimalCall.response, "decimal response").result),
      [18n],
    );
    const names = ["balanceOf", "allowance", "decimals", "approve", "transfer", "transferFrom"];
    const abi = fullAbi.filter(
      (entry) => entry.type === "function" && names.includes(text(entry.name, "ABI name")),
    );
    assert.equal(abi.length, names.length);
    for (const entry of abi) {
      assert.equal(
        entry.stateMutability,
        ["balanceOf", "allowance", "decimals"].includes(text(entry.name, "name"))
          ? "view"
          : "nonpayable",
      );
    }
    return {
      asset,
      networkId: coordinate.networkId,
      tokenAddress: address,
      decimals: runtime.decimals,
      addressCodeSha256: runtime.addressCodeSha256,
      nativeGasAsset: row.nativeGasAsset,
      executionVersions: row.executionVersions,
      reportedClientVersionPrefix: prefix,
      sourceCommit: source.commit,
      interfaceSha256: hash(abiText),
      observedCoordinate: coordinate,
      abi,
    };
  });
}
