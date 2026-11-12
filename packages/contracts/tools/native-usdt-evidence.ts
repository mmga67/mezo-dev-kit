import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseAddress, parseHash32, parseHexData } from "@mezo-dev-kit/evm";
import { loadKnowledgeReference } from "../../../scripts/lib/knowledge-reference.ts";
import { object, objects, text, values } from "../../../scripts/lib/json.ts";

const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const codeHash = (value: unknown) => sha(Buffer.from(parseHexData(value).slice(2), "hex"));
/** Own USDT source semantics and mUSDT runtime; no mUSDC hash substitution is permitted. */
async function buildNativeUsdtEvidence(root: string) {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const resource = await loadKnowledgeReference(root, reference),
      bytes = await readFile(resource.path);
    if (expected !== undefined) assert.equal(sha(bytes), expected, "USDT evidence digest differs");
    digest.update(bytes);
    return object(resource.value, "USDT evidence");
  }
  const ref = (resourceId: string) => ({ moduleId: "contracts", resourceId });
  const route = await load({
    moduleId: "workflows/bridges",
    resourceId: "native-usdt-private-route",
  });
  const profile = await load(route.tokenProfileReference);
  assert.equal(profile.transferBehavior, "usdt-no-return-reset");
  for (const record of [profile, route]) {
    assert.equal(record.status, "verified");
    assert.equal(record.supportStatus, "proposed");
    assert.equal(record.reviewStatus, "pending-qualified-review");
  }
  const source = await load(profile.sourceReference, profile.sourceSha256);
  assert.equal(parseAddress(source.address), parseAddress(profile.tokenAddress));
  assert.equal(
    codeHash(object(source.runtimeBytecode, "USDT bytecode").onchainBytecode),
    profile.addressCodeSha256,
  );
  const sourceAbi = objects(source.abi, "USDT ABI");
  const approve = sourceAbi.find((e) => e.type === "function" && e.name === "approve");
  assert(approve);
  assert.equal(values(approve.outputs, "approve outputs").length, 0);
  const restrictions = [
    "paused",
    "deprecated",
    "upgradedAddress",
    "basisPointsRate",
    "maximumFee",
    "isBlackListed",
  ];
  const sourceReadAbi = sourceAbi.filter(
    (e) => e.type === "function" && restrictions.includes(text(e.name, "function name")),
  );
  assert.equal(sourceReadAbi.length, restrictions.length);
  const observation = await load(profile.observationReference),
    summary = object(observation.summary, "observation");
  assert.equal(object(summary.token, "source token").codeSha256, profile.addressCodeSha256);
  const sourceProbe = objects(observation.requests, "source requests").find(
    (r) => r.method === "eth_getCode" && values(r.params, "params")[0] === profile.tokenAddress,
  );
  assert(sourceProbe);
  assert.equal(
    codeHash(object(sourceProbe.response, "response").result),
    profile.addressCodeSha256,
  );
  const mapped = await load(profile.mappedTokenReference);
  assert.equal(mapped.sourceToken, profile.tokenAddress);
  for (const artifact of objects(mapped.artifacts, "mapped artifacts"))
    await load(artifact.reference, artifact.sha256);
  const mappedSource = await load(ref("musdt-token-implementation-explorer"));
  const minterAbi = objects(mappedSource.abi, "mapped ABI").filter(
    (e) => e.type === "function" && e.name === "minter",
  );
  assert.equal(minterAbi.length, 1);
  const delivery = await load(route.deliveryReference);
  assert.equal(delivery.status, "candidate");
  assert.equal(delivery.reviewStatus, "pending-qualified-review");
  const capture = await load(delivery.evidenceReference, delivery.evidenceSha256);
  const replay = await load(route.deliveryReplayReference, route.deliveryReplaySha256);
  const replayResult = object(replay.result, "public SDK delivery result");
  assert.equal(replayResult.routeId, route.routeId);
  assert.equal(replayResult.state, "completed");
  const trace = object(capture.destinationTrace, "trace"),
    tuple = object(object(trace.result, "result").tuple, "tuple");
  const replayTuple = object(replayResult.tuple, "replayed tuple");
  for (const field of ["sequence", "recipient", "amount"])
    assert.equal(replayTuple[field], tuple[field]);
  assert.equal(replayTuple.sourceToken, tuple.token);
  assert.equal(replayTuple.destinationToken, tuple.mappedToken);
  assert.equal(tuple.token, profile.tokenAddress);
  assert.equal(tuple.mappedToken, mapped.tokenAddress);
  const requests = objects(trace.requests, "destination requests");
  for (const [address, hash] of [
    [mapped.tokenAddress, mapped.addressCodeSha256],
    [mapped.implementationAddress, mapped.implementationCodeSha256],
  ]) {
    const probe = requests.find(
      (r) => r.method === "eth_getCode" && values(r.params, "params")[0] === address,
    );
    assert(probe);
    assert.equal(codeHash(object(probe.response, "response").result), hash);
  }
  const slot = requests.find(
    (r) =>
      r.method === "eth_getStorageAt" &&
      values(r.params, "params")[0] === mapped.tokenAddress &&
      values(r.params, "params")[1] === mapped.implementationSlot,
  );
  assert(slot);
  assert.equal(
    parseHash32(object(slot.response, "slot response").result),
    `0x${"0".repeat(24)}${parseAddress(mapped.implementationAddress).slice(2)}`,
  );
  assert.equal(profile.decimals, 6);
  assert.equal(mapped.decimals, 6);
  return {
    digest: digest.digest("hex"),
    tokens: [
      {
        networkId: "ethereum-mainnet",
        tokenAddress: parseAddress(profile.tokenAddress),
        decimals: 6,
        addressCodeSha256: text(profile.addressCodeSha256, "source runtime"),
        implementationAddress: null,
        implementationSlot: null,
        implementationCodeSha256: null,
        extraReadAbi: sourceReadAbi,
      },
      {
        networkId: "mezo-mainnet",
        tokenAddress: parseAddress(mapped.tokenAddress),
        decimals: 6,
        addressCodeSha256: text(mapped.addressCodeSha256, "mapped runtime"),
        implementationAddress: parseAddress(mapped.implementationAddress),
        implementationSlot: parseHash32(mapped.implementationSlot),
        implementationCodeSha256: text(
          mapped.implementationCodeSha256,
          "mapped implementation runtime",
        ),
        extraReadAbi: minterAbi,
      },
    ],
    route: {
      id: text(route.routeId, "route ID"),
      direction: "inbound-to-mezo",
      source: {
        networkId: "ethereum-mainnet",
        contractId: text(route.sourceContractId, "source ID"),
        token: parseAddress(profile.tokenAddress),
      },
      destination: {
        networkId: "mezo-mainnet",
        contractId: text(route.destinationContractId, "destination ID"),
        token: parseAddress(mapped.tokenAddress),
      },
      targetChain: null,
      sourceTokenBehavior: "usdt-no-return-reset",
      historicalObservation: false,
    },
  };
}

export function validateNativeUsdtEvidence(
  root: string,
): ReturnType<typeof buildNativeUsdtEvidence> {
  return buildNativeUsdtEvidence(root);
}
