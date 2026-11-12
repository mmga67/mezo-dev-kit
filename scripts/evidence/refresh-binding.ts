import { readFile } from "node:fs/promises";
import { promotionDigest } from "./promotion-files.ts";
import type { ContractResolutionInput, ResolvedContract } from "@mezo-dev-kit/contracts";
import type { Address, Hash32, HexData } from "@mezo-dev-kit/evm";
import { loadKnowledgeReference } from "../lib/knowledge-reference.ts";
import { validateHistoricalIncentiveAbi } from "../lib/historical-incentive-abi.ts";
import { object, objects, text } from "../lib/json.ts";
import { contracts, evm } from "./refresh-sdk.ts";

function blockNumber(value: unknown): bigint {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return evm.parseUnsignedInteger(value);
}

export interface RefreshBinding {
  readonly address: Address;
  readonly readAbi: readonly unknown[];
  readonly provenance: string;
  readonly current?: ResolvedContract;
  readonly expectedBlockHash?: Hash32;
  readonly runtime: {
    readonly addressSha256: string | null;
    readonly codeHash: Hash32 | null;
    readonly codeAddress: Address;
    readonly implementationAddress: Address | null;
    readonly implementationSha256: string | null;
    readonly implementationSlot: HexData | null;
  };
}

/** Resolve block-end state only. A transaction/log position must never be rounded to a block. */
export async function resolveRefreshBinding(
  root: string,
  input: ContractResolutionInput,
): Promise<RefreshBinding> {
  try {
    const current = contracts.resolveContract(input);
    const runtime = contracts.resolveRuntimeIdentity(input);
    const deployments = await loadKnowledgeReference(root, {
      moduleId: "contracts",
      resourceId: "contract-deployments",
    });
    const canonical = objects(object(deployments.document, "deployments").records, "records").find(
      (d) => d.id === current.deploymentId,
    );
    const expected = object(object(canonical, "deployment").runtime, "runtime");
    const validity = object(object(canonical, "deployment").validity, "validity");
    const abiRecord = await loadKnowledgeReference(root, {
      moduleId: "contracts",
      resourceId: "contract-abis",
      recordId: input.contractId,
    });
    const artifact = await loadKnowledgeReference(
      root,
      object(abiRecord.value, "ABI").artifactReference,
    );
    if (
      promotionDigest(await readFile(artifact.path)) !== current.abi.fileSha256 ||
      object(canonical, "deployment").address !== current.address ||
      blockNumber(object(validity.currentCodeFrom, "generation").blockNumber) !==
        current.currentCodeFromBlock ||
      expected.addressCodeSha256 !== runtime.addressCodeSha256 ||
      expected.implementationCodeSha256 !== runtime.implementationCodeSha256
    )
      throw new Error("Built Contracts data differs from canonical inputs; regenerate and build");
    return {
      address: evm.parseAddress(current.address),
      readAbi: current.readAbi,
      provenance: "current-contracts",
      current,
      runtime: {
        addressSha256: runtime.addressCodeSha256,
        codeHash: null,
        codeAddress: evm.parseAddress(current.address),
        implementationAddress:
          current.implementationAddress === null
            ? null
            : evm.parseAddress(current.implementationAddress),
        implementationSha256: runtime.implementationCodeSha256,
        implementationSlot:
          runtime.implementationSlot === null ? null : evm.parseHexData(runtime.implementationSlot),
      },
    };
  } catch (error) {
    if (
      !(error instanceof contracts.ContractRegistryError) ||
      error.code !== "HistoricalGenerationUnsupported"
    )
      throw error;
  }
  try {
    const historical = contracts.resolveHistoricalContractEvidence(input);
    const indexed = await loadKnowledgeReference(root, {
      moduleId: "contracts",
      resourceId: "historical-contract-evidence",
      recordId: historical.generationId,
    });
    const record = object(indexed.value, "historical record");
    for (const key of ["source", "build", "observations"] as const) {
      const source = object(record[key], key);
      const artifact = await loadKnowledgeReference(root, source.reference);
      const digest = promotionDigest(await readFile(artifact.path));
      if (
        digest !== source.sha256 ||
        digest !==
          historical.evidence[
            key === "source"
              ? "sourceSha256"
              : key === "build"
                ? "buildSha256"
                : "observationsSha256"
          ]
      )
        throw new Error("Built historical evidence differs from canonical inputs");
    }
    if (
      record.address !== historical.address ||
      record.implementationAddress !== historical.runtime.implementationAddress ||
      !objects(record.coverage, "coverage").some(
        (c) =>
          blockNumber(c.fromBlock) <= input.blockNumber &&
          input.blockNumber < blockNumber(c.untilExclusiveBlock) &&
          c.blockHash === historical.coordinate.blockHash,
      )
    )
      throw new Error("Built historical coordinate differs from canonical inputs");
    return {
      address: historical.address,
      readAbi: historical.readAbi,
      provenance: historical.generationId,
      expectedBlockHash: historical.coordinate.blockHash,
      runtime: {
        addressSha256: null,
        codeHash: historical.runtime.codeHash,
        codeAddress: historical.runtime.codeAddress,
        implementationAddress: historical.runtime.implementationAddress,
        implementationSha256: null,
        implementationSlot:
          historical.runtime.implementationSlot === null
            ? null
            : evm.parseHexData(historical.runtime.implementationSlot),
      },
    };
  } catch (error) {
    if (
      !(error instanceof contracts.ContractRegistryError) ||
      error.code !== "HistoricalEvidenceUnavailable"
    )
      throw error;
  }
  // This indexed catalog is a separate, accepted maintainer binding, not a public ABI fallback.
  const load = async (resourceId: string) =>
    (await loadKnowledgeReference(root, { moduleId: "contracts", resourceId })).document;
  const bindings = objects(
    object(await load("contract-historical-abi-bindings"), "bindings").records,
    "records",
  );
  const matching = bindings.filter((b) => {
    if (b.contractId !== input.contractId || b.networkId !== input.networkId) return false;
    const range = object(b.generationRange, "range");
    const from = blockNumber(object(range.effectiveFrom, "from").blockNumber);
    const until = blockNumber(object(range.effectiveUntilExclusive, "until").blockNumber);
    return from <= input.blockNumber && input.blockNumber < until;
  });
  if (matching.length !== 1)
    throw new Error(
      "Missing or ambiguous indexed historical binding; transaction-level states require ordered receipt/trace evidence",
    );
  const binding = matching[0]!;
  const deployment = objects(
    object(await load("contract-deployments"), "deployments").records,
    "records",
  ).find((d) => d.id === binding.deploymentId);
  const abi = objects(object(await load("contract-abis"), "ABIs").records, "records").find(
    (a) => a.id === input.contractId,
  );
  const range = object(binding.generationRange, "range");
  const implementation = evm.parseAddress(range.implementationAddress);
  await validateHistoricalIncentiveAbi(
    root,
    {
      moduleId: "contracts",
      resourceId: "contract-historical-abi-bindings",
      recordId: text(binding.id, "binding ID"),
    },
    deployment,
    abi,
    implementation,
  );
  const artifact = await loadKnowledgeReference(root, object(binding.abi, "ABI").artifactReference);
  const runtime = object(binding.runtime, "runtime");
  return {
    address: evm.parseAddress(binding.address),
    readAbi: objects(artifact.value, "ABI"),
    provenance: `indexed-historical-binding:${text(binding.id, "ID")}`,
    runtime: {
      addressSha256: text(runtime.addressCodeSha256, "runtime hash"),
      codeHash: null,
      codeAddress: evm.parseAddress(binding.address),
      implementationAddress: implementation,
      implementationSha256: text(runtime.implementationCodeSha256, "implementation hash"),
      implementationSlot: evm.parseHexData(
        object(object(deployment, "deployment").proxy, "proxy").implementationSlot,
      ),
    },
  };
}
