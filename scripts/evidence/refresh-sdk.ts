import type * as EvidenceSdk from "@mezo-dev-kit/evidence";
import type * as ChainsSdk from "@mezo-dev-kit/chains";
import type * as CoreSdk from "@mezo-dev-kit/core";
import type * as ContractsSdk from "@mezo-dev-kit/contracts";
import type * as EvmSdk from "@mezo-dev-kit/evm";
import { findPackageJSON } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { object, parseJson, text } from "../lib/json.ts";

// Use installed workspace dependencies through their declared public export maps.
// This tool requires the documented workspace build; it adds no root dependency.
async function publicEntry(name: string): Promise<string> {
  const manifest = findPackageJSON(
    name,
    pathToFileURL(
      resolve(
        import.meta.dirname,
        name === "@mezo-dev-kit/evidence"
          ? "../../packages/cli/package.json"
          : "../../packages/evidence/package.json",
      ),
    ),
  );
  if (!manifest) throw new Error("Install the existing workspace dependencies first");
  const metadata = object(parseJson(await readFile(manifest, "utf8"), "package"), "package");
  const entry = text(
    object(object(metadata.exports, "exports")["."], "public export").import,
    "import entry",
  );
  if (!entry.startsWith("./") || entry.split("/").includes(".."))
    throw new Error("Invalid public import target");
  return pathToFileURL(resolve(dirname(manifest), entry)).href;
}
export const evm = (await import(await publicEntry("@mezo-dev-kit/evm"))) as typeof EvmSdk;
export const contracts = (await import(
  await publicEntry("@mezo-dev-kit/contracts")
)) as typeof ContractsSdk;
export const core = (await import(await publicEntry("@mezo-dev-kit/core"))) as typeof CoreSdk;
export const chains = (await import(await publicEntry("@mezo-dev-kit/chains"))) as typeof ChainsSdk;
export const evidence = (await import(
  await publicEntry("@mezo-dev-kit/evidence")
)) as typeof EvidenceSdk;
