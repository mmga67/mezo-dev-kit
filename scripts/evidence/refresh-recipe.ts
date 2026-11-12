import { relative } from "node:path";
import type { RpcRequest, ReadCoordinate } from "@mezo-dev-kit/core";
import type { HexData } from "@mezo-dev-kit/evm";
import { collectInputFiles } from "../lib/generator-inputs.ts";
import { object, objects, text } from "../lib/json.ts";
import { promotionDigest, verifyPromotionInputs, type PromotionInput } from "./promotion-files.ts";
import { resolveRefreshBinding, type RefreshBinding } from "./refresh-binding.ts";
import { chains, contracts, core, evm } from "./refresh-sdk.ts";

interface RecipeRead {
  readonly id: string;
  readonly contractId: string;
  readonly calldata: HexData;
  readonly expected: HexData;
  readonly kind: "configuration" | "state" | "membership" | "minimum";
}
export interface RefreshRecipe {
  readonly coordinate: ReadCoordinate;
  readonly reads: readonly RecipeRead[];
}
interface PreparedRead extends RecipeRead {
  readonly binding: RefreshBinding;
  readonly entry: unknown;
  readonly signature: string;
}
interface Observation {
  readonly id: string;
  readonly kind: RecipeRead["kind"];
  readonly result: HexData | null;
  readonly comparison: "changed" | "unchanged" | "unavailable";
}
export interface RefreshCapture {
  readonly kind: "bounded-refresh-candidate";
  readonly capturedAt: string;
  readonly reviewStatus: "pending-qualified-review";
  readonly supportStatus: "none";
  readonly recipe: unknown;
  readonly inputs: readonly PromotionInput[];
  readonly bindings: readonly { id: string; provenance: string; signature: string }[];
  readonly attempts: readonly {
    provider: number;
    coverage: "complete" | "unavailable";
    stage: string;
  }[];
  readonly coverage: "complete" | "unavailable";
  readonly runtime: "matched" | "unavailable";
  readonly observations: readonly Observation[];
  readonly limitations: readonly string[];
}
const limits = [
  "Candidate block-end observations only; qualified review and domain acceptance remain required. No dates or support are renewed.",
  "Expected result bytes are caller-supplied comparison inputs. Review must verify their indexed baseline provenance; ABI decoding alone does not authenticate the baseline.",
  "Byte equality compares exact ABI results; changed membership/minima require domain interpretation and do not prove bridge eligibility, withdrawal support or delivery.",
  "Provider errors are recorded by phase without URLs, credentials or error bodies. A retry is complete only at the same chain/block/hash; this is not a log-range scan or provider capability claim.",
  "Intermediate same-transaction generations require ordered receipts and traces; this recipe never synthesizes their storage from a block-end read.",
];

export function parseRefreshRecipe(value: unknown): RefreshRecipe {
  const input = object(value, "recipe");
  if (
    Object.keys(input).some(
      (key) => !["networkId", "blockNumber", "blockHash", "reads"].includes(key),
    )
  )
    throw new Error("Recipe accepts only explicit block-end coordinates and reads");
  const network = chains.getNetwork(text(input.networkId, "network"));
  if (network.id === "mezo-testnet")
    throw new Error("Historical testnet refresh is outside this recipe");
  const coordinate = {
    networkId: network.id,
    chainId: network.evmChainId,
    blockNumber: evm.parseUnsignedInteger(input.blockNumber),
    blockHash: evm.parseHash32(input.blockHash),
  };
  const reads = objects(input.reads, "reads").map((r): RecipeRead => {
    if (
      Object.keys(r).some(
        (key) => !["id", "contractId", "calldata", "expected", "kind"].includes(key),
      )
    )
      throw new Error("Unknown read field");
    const id = text(r.id, "read ID");
    if (!/^[a-z][a-z0-9-]{0,79}$/.test(id)) throw new Error("Invalid read ID");
    const kind = r.kind;
    if (kind !== "configuration" && kind !== "state" && kind !== "membership" && kind !== "minimum")
      throw new Error("Invalid read classification");
    const contractId = text(r.contractId, "contract");
    if (!contracts.isContractId(contractId)) throw new Error("Unknown contract ID");
    return {
      id,
      contractId,
      kind,
      calldata: evm.parseHexData(r.calldata),
      expected: evm.parseHexData(r.expected),
    };
  });
  if (
    reads.length === 0 ||
    reads.length > 100 ||
    new Set(reads.map((r) => r.id)).size !== reads.length
  )
    throw new Error("Recipe requires 1..100 unique reads");
  return { coordinate, reads };
}

function signature(entry: unknown): string {
  const fn = object(entry, "function");
  // The existing codec owns recursive tuple signatures and selector validation.
  const param = (value: unknown): string => {
    const p = object(value, "parameter");
    const type = text(p.type, "type");
    return type.startsWith("tuple")
      ? `(${objects(p.components, "components").map(param).join(",")})${type.slice(5)}`
      : type;
  };
  return `${text(fn.name, "function name")}(${objects(fn.inputs, "inputs").map(param).join(",")})`;
}

async function prepare(
  root: string,
  recipe: RefreshRecipe,
  resolveBinding: typeof resolveRefreshBinding,
): Promise<PreparedRead[]> {
  const bindings = new Map<string, RefreshBinding>();
  const result: PreparedRead[] = [];
  for (const read of recipe.reads) {
    let binding = bindings.get(read.contractId);
    if (!binding) {
      if (!contracts.isContractId(read.contractId)) throw new Error("Unknown contract");
      binding = await resolveBinding(root, {
        contractId: read.contractId,
        networkId: recipe.coordinate.networkId,
        blockNumber: recipe.coordinate.blockNumber,
      });
      bindings.set(read.contractId, binding);
    }
    if (binding.expectedBlockHash && binding.expectedBlockHash !== recipe.coordinate.blockHash)
      throw new Error("Historical observation hash differs");
    const entries = binding.readAbi.filter((e) => {
      const f = object(e, "ABI");
      if (f.type !== "function" || (f.stateMutability !== "view" && f.stateMutability !== "pure"))
        return false;
      const selector = evm.keccak256(`0x${Buffer.from(signature(f)).toString("hex")}`).slice(0, 10);
      return read.calldata.startsWith(selector);
    });
    if (entries.length !== 1)
      throw new Error("Read selector is missing or ambiguous in the selected generation");
    const entry = entries[0]!;
    const selected = signature(entry);
    if (
      (read.kind === "membership" &&
        (selected !== "erc20Mappings()" ||
          read.contractId !== "bridge.native-assets-precompile")) ||
      (read.kind === "minimum" &&
        (selected !== "ERC20Tokens(address)" || read.contractId !== "bridge.native-mezo-bridge"))
    )
      throw new Error("Native classification differs from the selected getter");
    // Validate the baseline result with exactly this ABI, never a current substitute.
    evm.createAbiCodec().decodeFunction(entry, read.expected);
    result.push({ ...read, binding, entry, signature: selected });
  }
  return result;
}

async function verifyBinding(
  binding: RefreshBinding,
  transport: ReturnType<typeof core.createRpcTransport>,
  coordinate: ReadCoordinate,
): Promise<void> {
  if (binding.current)
    return core.verifyContractRuntime({ contract: binding.current, transport, coordinate });
  const runtime = binding.runtime;
  const code = await transport.getCode(runtime.codeAddress, coordinate);
  if (
    (runtime.codeHash !== null && evm.keccak256(code) !== runtime.codeHash) ||
    (runtime.addressSha256 !== null && evm.sha256(code).slice(2) !== runtime.addressSha256)
  )
    throw new Error("Historical runtime differs");
  if (runtime.implementationSlot !== null) {
    const slot = evm.parseHash32(
      await transport.getStorage(binding.address, runtime.implementationSlot, coordinate),
    );
    if (
      runtime.implementationAddress === null ||
      slot !== `0x${"0".repeat(24)}${runtime.implementationAddress.slice(2)}`
    )
      throw new Error("Historical implementation differs");
    if (
      runtime.implementationSha256 !== null &&
      evm.sha256(await transport.getCode(runtime.implementationAddress, coordinate)).slice(2) !==
        runtime.implementationSha256
    )
      throw new Error("Historical implementation code differs");
  }
}

/** Caller owns bounded requests/timeouts and provider selection. No mutation RPC is reachable. */
export async function captureRefreshRecipe(
  root: string,
  value: unknown,
  providers: readonly RpcRequest[],
  now: () => Date,
  resolveBinding: typeof resolveRefreshBinding = resolveRefreshBinding,
): Promise<RefreshCapture> {
  const recipe = parseRefreshRecipe(value);
  if (providers.length < 1 || providers.length > 3)
    throw new Error("Use one to three explicitly selected providers");
  const capturedAt = now().toISOString();
  const prepared = await collectInputFiles(() => prepare(root, recipe, resolveBinding));
  const inputs = prepared.inputs.map((input) => ({ ...input, path: relative(root, input.path) }));
  await verifyPromotionInputs(root, inputs);
  const attempts: { provider: number; coverage: "complete" | "unavailable"; stage: string }[] = [];
  let observations: Observation[] = [];
  for (const [index, request] of providers.entries()) {
    let stage = "identity";
    try {
      const transport = core.createRpcTransport({
        id: `refresh-provider-${index + 1}`,
        request,
        maxConcurrentRequests: 1,
      });
      if ((await transport.getChainId()) !== recipe.coordinate.chainId)
        throw new Error("Chain differs");
      const anchor = async () => {
        if (
          (await transport.getBlock(recipe.coordinate.blockNumber))?.hash !==
          recipe.coordinate.blockHash
        )
          throw new Error("Anchor differs");
      };
      stage = "anchor-before";
      await anchor();
      stage = "runtime";
      for (const binding of new Set(prepared.value.map((read) => read.binding)))
        await verifyBinding(binding, transport, recipe.coordinate);
      const candidates: Observation[] = [];
      for (const read of prepared.value) {
        stage = `read:${read.id}`;
        const result = evm.parseHexData(
          await request({
            method: "eth_call",
            params: [
              { to: read.binding.address, data: read.calldata },
              evm.toRpcQuantity(recipe.coordinate.blockNumber),
            ],
          }),
        );
        evm.createAbiCodec().decodeFunction(read.entry, result);
        candidates.push({
          id: read.id,
          kind: read.kind,
          result,
          comparison: result === read.expected ? "unchanged" : "changed",
        });
      }
      stage = "anchor-after";
      await anchor();
      if ((await transport.getChainId()) !== recipe.coordinate.chainId)
        throw new Error("Chain changed");
      observations = candidates;
      attempts.push({ provider: index + 1, coverage: "complete", stage: "complete" });
      break;
    } catch {
      // Provider messages may include private URLs/keys. Never serialize them or their causes.
      attempts.push({ provider: index + 1, coverage: "unavailable", stage });
    }
  }
  await verifyPromotionInputs(root, inputs);
  const complete = attempts.some((attempt) => attempt.coverage === "complete");
  return {
    kind: "bounded-refresh-candidate",
    capturedAt,
    reviewStatus: "pending-qualified-review",
    supportStatus: "none",
    recipe: {
      networkId: recipe.coordinate.networkId,
      blockNumber: recipe.coordinate.blockNumber.toString(),
      blockHash: recipe.coordinate.blockHash,
      reads: recipe.reads,
    },
    inputs,
    bindings: prepared.value.map((read) => ({
      id: read.id,
      provenance: read.binding.provenance,
      signature: read.signature,
      address: read.binding.address,
      runtime: read.binding.runtime,
    })),
    attempts,
    coverage: complete ? "complete" : "unavailable",
    runtime: complete ? "matched" : "unavailable",
    observations: complete
      ? observations
      : recipe.reads.map((read) => ({
          id: read.id,
          kind: read.kind,
          result: null,
          comparison: "unavailable",
        })),
    limitations: limits,
  };
}

/** Review packets bind the capture and canonical inputs, but contain no canonical mutations. */
export function proposeRefresh(capture: RefreshCapture): string {
  const serialized = JSON.stringify(capture);
  return `${JSON.stringify({ kind: "refresh-review-packet", captureSha256: promotionDigest(serialized), capture, reviewRequired: ["qualified domain review", "separate canonical import and checks"], canonicalMutation: false }, null, 2)}\n`;
}

/** Must pass immediately before consuming a reviewed packet in an owning domain importer. */
export async function verifyRefreshProposal(
  root: string,
  bytes: string,
  reviewedDigest: string,
  asOf: Date,
): Promise<void> {
  if (promotionDigest(bytes) !== reviewedDigest)
    throw new Error("Reviewed proposal digest differs");
  const proposal = object(JSON.parse(bytes) as unknown, "proposal");
  const capture = object(proposal.capture, "capture");
  if (
    proposal.kind !== "refresh-review-packet" ||
    proposal.canonicalMutation !== false ||
    capture.kind !== "bounded-refresh-candidate" ||
    capture.reviewStatus !== "pending-qualified-review" ||
    capture.supportStatus !== "none" ||
    capture.coverage !== "complete" ||
    capture.runtime !== "matched"
  )
    throw new Error("Incomplete or unsupported refresh proposal");
  if (promotionDigest(JSON.stringify(capture)) !== proposal.captureSha256)
    throw new Error("Capture digest differs");
  const recipe = parseRefreshRecipe(capture.recipe);
  const observations = objects(capture.observations, "observations");
  if (
    observations.length !== recipe.reads.length ||
    new Set(observations.map((read) => read.id)).size !== observations.length
  )
    throw new Error("Proposal observation coverage differs from its recipe");
  for (const read of recipe.reads) {
    const observation = observations.find((item) => item.id === read.id);
    if (
      observation?.kind !== read.kind ||
      observation.comparison !==
        (evm.parseHexData(observation.result) === read.expected ? "unchanged" : "changed")
    )
      throw new Error("Proposal comparison differs from its recipe");
  }
  const age = asOf.getTime() - Date.parse(text(capture.capturedAt, "capturedAt"));
  if (!Number.isFinite(age) || age < 0 || age >= 86_400_000)
    throw new Error("Refresh proposal is stale or future-dated");
  await verifyPromotionInputs(
    root,
    objects(capture.inputs, "inputs").map((input) => ({
      path: text(input.path, "path"),
      sha256: text(input.sha256, "sha256"),
    })),
  );
}
