import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { validateMezoNttEvidence } from "../../packages/contracts/tools/mezo-ntt-evidence.ts";
import { validateNativeUsdtEvidence } from "../../packages/contracts/tools/native-usdt-evidence.ts";
import { object, objects, parseJson } from "../lib/json.ts";
import { loadKnowledgeReference } from "../lib/knowledge-reference.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
test("MEZO and USDT private projections bind their own admitted identities and token evidence", async () => {
  const mezo = await validateMezoNttEvidence(root),
    usdt = await validateNativeUsdtEvidence(root);
  expect(mezo.routes.map((r) => r.source.networkId).sort()).toEqual([
    "ethereum-mainnet",
    "mezo-mainnet",
  ]);
  for (const r of mezo.routes) {
    expect(r.source.managerId).toBe("bridge.mezo-ntt-manager");
    expect(r.source.decimals).toBe(18);
  }
  expect(usdt.route.id).toBe("mezo-native-usdt-ethereum-to-mezo");
  expect(usdt.route.historicalObservation).toBe(false);
  expect(usdt.tokens.map((p) => p.decimals)).toEqual([6, 6]);
  expect(usdt.tokens[0]?.extraReadAbi.some((e) => e.name === "isBlackListed")).toBe(true);
});

test.for([
  "unaccepted-root",
  "wrong-manager",
  "wrong-abi",
  "duplicate-direction",
  "wrong-usdt-runtime",
  "wrong-mapped-slot",
] as const)("bridge projection rejects %s without trusting the declared profile", async (kind) => {
  const scratch = await mkdtemp(join(tmpdir(), "mdk-bridge-projection-"));
  try {
    // Copy only indexed resources used by these two projections, with their indexes.
    const resources: [string, string][] = [
      ["workflows/bridges", "mezo-ntt-private-routes"],
      ["workflows/bridges", "native-usdt-private-route"],
      ["workflows/bridges", "native-usdt-delivery-2026-11-11"],
      ["workflows/bridges", "native-usdt-delivery-rpc-2026-11-11"],
      ["workflows/bridges", "native-usdt-public-replay-2026-11-11"],
      ...[
        "contract-deployments",
        "contract-mezo-ntt-admission-2026-11-11",
        "mezo-ntt-source-2026-11-11",
        "mezo-ntt-builds-2026-11-11",
        "mezo-ntt-history-2026-11-11",
        "mezo-ntt-runtime-2026-11-11",
        "abi.bridge.mezo-ntt-manager",
        "abi.bridge.mezo-wormhole-transceiver",
        "native-usdt-token-profile",
        "native-usdt-source-2026-11-11",
        "native-bridge-upgrade-rpc-2026-11-11",
        "musdt-token-runtime",
        "musdt-token-proxy-explorer",
        "musdt-token-implementation-explorer",
        "musdt-token-runtime-probe",
      ].map((id): [string, string] => ["contracts", id]),
    ];
    const paths = new Map<string, string>();
    for (const [moduleId, resourceId] of resources) {
      const loaded = await loadKnowledgeReference(root, { moduleId, resourceId });
      for (const source of [loaded.indexPath, loaded.path]) {
        const destination = join(scratch, relative(root, source));
        await mkdir(dirname(destination), { recursive: true });
        await copyFile(source, destination);
      }
      paths.set(resourceId, join(scratch, relative(root, loaded.path)));
    }
    const resourceId =
      kind === "wrong-abi"
        ? "abi.bridge.mezo-ntt-manager"
        : kind === "duplicate-direction"
          ? "mezo-ntt-private-routes"
          : kind === "wrong-usdt-runtime"
            ? "native-usdt-token-profile"
            : kind === "wrong-mapped-slot"
              ? "musdt-token-runtime"
              : "contract-deployments";
    const path = paths.get(resourceId)!;
    const data = parseJson(await readFile(path, "utf8"), resourceId);
    if (kind === "wrong-abi")
      objects(data, "ABI").find((e) => e.name === "tokenDecimals")!.name = "wrongDecimals";
    else {
      const document = object(data, "document");
      if (kind === "duplicate-direction") {
        const routes = objects(document.routes, "routes");
        routes[1]!.sourceNetworkId = routes[0]!.sourceNetworkId;
        routes[1]!.destinationNetworkId = routes[0]!.destinationNetworkId;
      } else if (kind === "wrong-usdt-runtime") document.addressCodeSha256 = "0".repeat(64);
      else if (kind === "wrong-mapped-slot") document.implementationSlot = `0x${"1".repeat(64)}`;
      else {
        const record = objects(document.records, "deployments").find(
          (r) => r.contractId === "bridge.mezo-ntt-manager" && r.networkId === "mezo-mainnet",
        )!;
        if (kind === "unaccepted-root") record.reviewStatus = "pending-qualified-review";
        else record.address = `0x${"a".repeat(40)}`;
      }
    }
    await writeFile(path, JSON.stringify(data));
    await expect(
      kind.startsWith("wrong-usdt") || kind.startsWith("wrong-mapped")
        ? validateNativeUsdtEvidence(scratch)
        : validateMezoNttEvidence(scratch),
    ).rejects.toThrow();
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test.for(["source", "dependency"] as const)(
  "Native client compatibility rejects changed %s even with a refreshed capture digest",
  async (kind) => {
    const { createHash } = await import("node:crypto");
    const { validateNativeClientCompatibility } =
      await import("../lib/native-client-compatibility.ts");
    const scratch = await mkdtemp(join(tmpdir(), "mdk-client-compatibility-"));
    try {
      const paths = new Map<string, string>();
      for (const resourceId of [
        "native-client-v13-0-1-compatibility",
        "native-client-v13-0-1-source",
        "native-transfer-client-source",
        "native-transfer-qualification-2026-09-15",
      ]) {
        const loaded = await loadKnowledgeReference(root, {
          moduleId: "workflows/bridges",
          resourceId,
        });
        for (const path of [loaded.indexPath, loaded.path]) {
          const destination = join(scratch, relative(root, path));
          await mkdir(dirname(destination), { recursive: true });
          await copyFile(path, destination);
        }
        paths.set(resourceId, join(scratch, relative(root, loaded.path)));
      }
      expect((await validateNativeClientCompatibility(scratch)).reportedVersionPrefixes).toEqual([
        "Mezod/13.0.0/",
        "Mezod/13.0.1/",
      ]);
      const sourcePath = paths.get("native-client-v13-0-1-source")!;
      const source = object(parseJson(await readFile(sourcePath, "utf8"), "source"), "source");
      const file = objects(source.files, "files").find(
        (f) => f.path === (kind === "source" ? "x/bridge/keeper/assets_locked.go" : "go.mod"),
      )!;
      file.content = `${String(file.content)}\n// changed semantics`;
      const sha = (input: string) => createHash("sha256").update(input).digest("hex");
      file.sha256 = sha(String(file.content));
      const bytes = JSON.stringify(source);
      await writeFile(sourcePath, bytes);
      const profilePath = paths.get("native-client-v13-0-1-compatibility")!;
      const profile = object(parseJson(await readFile(profilePath, "utf8"), "profile"), "profile");
      profile.sourceSha256 = sha(bytes);
      await writeFile(profilePath, JSON.stringify(profile));
      await expect(validateNativeClientCompatibility(scratch)).rejects.toThrow();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  },
);
