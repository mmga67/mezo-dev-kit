import { createHash } from "node:crypto";
import type * as fileSystem from "node:fs/promises";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import {
  generateAtomicRouterProfile,
  generateAtomicSwapRecipe,
} from "../lib/atomic-swap-generation.ts";
import { loadKnowledgeReference } from "../lib/knowledge-reference.ts";
import { object, objects, text } from "../lib/json.ts";

const fileReads = vi.hoisted(() => ({
  cache: new Map<string, Awaited<ReturnType<typeof fileSystem.readFile>>>(),
  cached: false,
  delayedPath: "",
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof fileSystem>();
  return {
    ...actual,
    readFile: async (...args: Parameters<typeof actual.readFile>) => {
      const key = JSON.stringify(args);
      const bytes = fileReads.cached ? fileReads.cache.get(key) : await actual.readFile(...args);
      if (bytes === undefined) throw new Error(`Unprimed fixture read: ${key}`);
      fileReads.cache.set(key, bytes);
      // Control completion order with microtasks, without clocks or filesystem timing.
      if (args[0] === fileReads.delayedPath)
        for (let turn = 0; turn < 20; turn++) await Promise.resolve();
      return bytes;
    },
  };
});
afterEach(() => {
  fileReads.cache.clear();
  fileReads.cached = false;
  fileReads.delayedPath = "";
});

const root = fileURLToPath(new URL("../../", import.meta.url));
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
test("atomic recipe fingerprint is independent of asset file completion order", async () => {
  const input = await loadKnowledgeReference(root, {
    moduleId: "workflows/swaps",
    resourceId: "musdc-musd-musdt-atomic",
  });
  const rows = objects(object(input.value, "recipe").assets, "assets");
  const first = await loadKnowledgeReference(root, rows[0]!.reference);
  const last = await loadKnowledgeReference(root, rows.at(-1)!.reference);
  expect(first.path).not.toBe(last.path);
  await generateAtomicSwapRecipe(root);
  fileReads.cached = true;
  fileReads.delayedPath = first.path;
  const firstDelayed = await generateAtomicSwapRecipe(root);
  fileReads.delayedPath = last.path;
  const lastDelayed = await generateAtomicSwapRecipe(root);
  expect(firstDelayed.recipe).toEqual(lastDelayed.recipe);
  expect(firstDelayed.digest).toBe(lastDelayed.digest);
});
test("atomic generation binds compiler output, every immutable, observed runtime and canonical asset owners", async () => {
  const router = await generateAtomicRouterProfile(root),
    recipe = await generateAtomicSwapRecipe(root);
  expect(router.profile.runtimeSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(recipe.recipe.commands).toBe("0x0008");
  expect(recipe.recipe.assets.musdc).not.toBe(recipe.recipe.assets.musd);
});
test.for(["digest", "immutable", "runtime", "overload"] as const)(
  "atomic generation rejects altered %s even with a refreshed container digest",
  async (kind) => {
    const scratch = await mkdtemp(join(tmpdir(), "mdk-atomic-source-"));
    try {
      const loaded = await loadKnowledgeReference(root, {
          moduleId: "contracts",
          resourceId: "atomic-swap-router",
        }),
        profile = object(loaded.value, "profile");
      const source = await loadKnowledgeReference(root, profile.sourceReference),
        observation = await loadKnowledgeReference(root, profile.observationReference),
        deployments = await loadKnowledgeReference(root, {
          moduleId: "contracts",
          resourceId: "contract-deployments",
        });
      for (const path of [
        loaded.indexPath,
        loaded.path,
        source.path,
        observation.path,
        deployments.path,
      ]) {
        const target = join(scratch, relative(root, path));
        await mkdir(dirname(target), { recursive: true });
        await copyFile(path, target);
      }
      const sourceDoc = object(source.value, "source"),
        router = object(sourceDoc.router, "router"),
        proof = object(object(router.qualification, "qualification").result, "proof");
      if (kind === "digest") profile.sourceSha256 = "0".repeat(64);
      if (kind === "immutable") {
        const first = objects(proof.bindings, "bindings")[0]!;
        const parameter = object(
          object(proof.constructorParameters, "parameters")[text(first.parameter, "parameter")],
          "parameter",
        );
        parameter.word = "0".repeat(64);
      }
      if (kind === "overload") {
        const output = object(JSON.parse(text(router.output, "output")), "output"),
          compiled = object(
            object(object(output.contracts, "contracts")["contracts/UniversalRouter.sol"], "source")
              .UniversalRouter,
            "router",
          );
        const abi = objects(compiled.abi, "ABI");
        compiled.abi = [
          ...abi,
          abi.find(
            (row) => row.name === "execute" && Array.isArray(row.inputs) && row.inputs.length === 3,
          ),
        ];
        router.output = JSON.stringify(output);
        object(router.receipt, "receipt").outputSha256 = hash(text(router.output, "output"));
      }
      if (kind === "immutable" || kind === "overload") {
        const bytes = JSON.stringify(sourceDoc);
        await writeFile(join(scratch, relative(root, source.path)), bytes);
        profile.sourceSha256 = hash(bytes);
      }
      if (kind === "runtime") {
        const doc = object(observation.value, "observation"),
          code = objects(doc.calls, "calls").find(
            (row) =>
              row.method === "eth_getCode" &&
              Array.isArray(row.params) &&
              row.params[0] === proof.address,
          )!;
        object(code.response, "response").result = "0x00";
        const bytes = JSON.stringify(doc);
        await writeFile(join(scratch, relative(root, observation.path)), bytes);
        profile.observationSha256 = hash(bytes);
      }
      await writeFile(join(scratch, relative(root, loaded.path)), JSON.stringify(profile));
      await expect(generateAtomicRouterProfile(scratch)).rejects.toThrow();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  },
);
