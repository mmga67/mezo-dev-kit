import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build, createLogger } from "vite";
import { SDK_BUNDLE_BUDGETS } from "../lib/sdk-bundle-budgets.ts";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const packageNames = ["evm", "chains", "contracts", "core"] as const;

for (const packageName of packageNames) {
  const packageRoot = resolve(repositoryRoot, "packages", packageName);
  const manifest = parseManifest(await readFile(resolve(packageRoot, "package.json"), "utf8"));
  const files = await readdir(resolve(packageRoot, "dist"));
  if (!files.includes("index.js") || !files.includes("index.d.ts")) {
    throw new Error(`${packageName} is missing its built JavaScript or declaration entrypoint`);
  }
  if (JSON.stringify(manifest.exports).includes("/src/")) {
    throw new Error(`${packageName} export map leaks package source`);
  }
  for (const file of files.filter((candidate) => candidate.endsWith(".js"))) {
    const source = await readFile(resolve(packageRoot, "dist", file), "utf8");
    if (/from\s+["'][^"']*knowledge\//.test(source)) {
      throw new Error(`${packageName} built runtime imports repository knowledge from '${file}'`);
    }
  }
}

const contractData = await readFile(
  resolve(repositoryRoot, "packages/contracts/dist/data.generated.js"),
  "utf8",
);
if (/"stateMutability": "(?:nonpayable|payable)"/.test(contractData)) {
  throw new Error("Contracts built data contains a state-changing function ABI");
}

const coreFiles = await readdir(resolve(repositoryRoot, "packages/core/dist"));
for (const forbidden of [
  "client.js",
  "errors.js",
  "lifecycle.js",
  "model.generated.js",
  "validation.js",
]) {
  if (coreFiles.includes(forbidden))
    throw new Error(`Core build leaked internal proof '${forbidden}'`);
}

runNode(
  resolve(repositoryRoot, "examples"),
  [
    "const packages = await Promise.all([",
    "  import('@mezo-dev-kit/chains'),",
    "  import('@mezo-dev-kit/contracts'),",
    "  import('@mezo-dev-kit/core'),",
    "]);",
    "const expected = [",
    "  ['ChainRegistryError', 'createChainRegistry', 'getNetwork', 'isNetworkId', 'listNetworks'],",
    "  ['ContractRegistryError', 'createContractRegistry', 'getAtomicSwapRouterProfile', 'getNativeAssetProfile', 'getNativeBridgeCalldataAbi', 'getNativeTokenProfile', 'getTokenInterface', 'isContractId', 'listContractIds', 'resolveBasicPoolInterface', 'resolveContract', 'resolveEvent', 'resolveHistoricalContractEvidence', 'resolveOperation', 'resolveRoleInterface', 'resolveRuntimeIdentity', 'resolveVotingInterface', 'resolveVotingRewardInterface'],",
    "  ['CoreReadError', 'EventScanError', 'ExecutionError', 'createCoreReadClient', 'createEventScanner', 'createExecutionClient', 'createMemorySubmissionStore', 'createRpcSigner', 'createRpcTransport', 'getReceiptExecutionFee', 'getReceiptLogs', 'parseSubmissionRecord', 'serializeCoreReadError', 'verifyContractRuntime'],",
    "];",
    "for (let index = 0; index < packages.length; index += 1) {",
    "  const actual = Object.keys(packages[index]).sort();",
    "  if (JSON.stringify(actual) !== JSON.stringify(expected[index])) process.exit(2);",
    "}",
  ].join("\n"),
  0,
  "declared built entrypoints",
);

for (const deepImport of [
  "@mezo-dev-kit/evm/address",
  "@mezo-dev-kit/chains/registry",
  "@mezo-dev-kit/contracts/data.generated",
  "@mezo-dev-kit/core/client",
]) {
  runNode(
    resolve(repositoryRoot, "examples"),
    `await import('${deepImport}');`,
    1,
    `undeclared deep import '${deepImport}'`,
    "ERR_PACKAGE_PATH_NOT_EXPORTED",
  );
}

runNode(
  resolve(repositoryRoot, "examples"),
  [
    "import assert from 'node:assert/strict';",
    "import { EvmValueError, createAbiCodec, parseRpcQuantity, toRpcQuantity, parseUnitsExact, formatUnitsExact, parseAddress, parseUserAddress, parseHash32 } from '@mezo-dev-kit/evm';",
    "import { getTokenInterface } from '@mezo-dev-kit/contracts';",
    "const codec = createAbiCodec();",
    "const approve = getTokenInterface().find(entry => entry.type === 'function' && entry.name === 'approve');",
    "const account = parseAddress('0x' + '11'.repeat(20));",
    "assert.deepEqual(codec.decodeCalldata(approve, codec.encodeFunction(approve, [account, 7n])), [account, 7n]);",
    "assert.throws(() => codec.decodeCalldata(approve, '0x00000000'), EvmValueError);",
    "assert.equal(typeof codec.decodeEventWithHashes, 'function');",
    "assert.equal(parseRpcQuantity(toRpcQuantity(2n ** 256n)), 2n ** 256n);",
    "assert.equal(parseUnitsExact(formatUnitsExact(1234567n, 6), 6), 1234567n);",
    "assert.throws(() => parseRpcQuantity('0x00'), EvmValueError);",
    "assert.throws(() => parseUnitsExact('1.001', 2), { code: 'ExcessPrecision' });",
    "assert.equal(parseAddress('0x' + 'AB'.repeat(20)), '0x' + 'ab'.repeat(20));",
    "assert.equal(parseHash32('0x' + 'AB'.repeat(32)), '0x' + 'ab'.repeat(32));",
    "assert.throws(() => parseUserAddress('0x5aaeb6053F3E94C9b9A09f33669435E7Ef1BeAed'), { code: 'InvalidChecksum' });",
  ].join("\n"),
  0,
  "built EVM value contracts",
);

const temporaryRoot = await mkdtemp(join(tmpdir(), "mdk-missing-artifact-"));
try {
  const packageDirectory = resolve(temporaryRoot, "node_modules/@mezo-dev-kit/core");
  await mkdir(packageDirectory, { recursive: true });
  const coreManifest = await readFile(
    resolve(repositoryRoot, "packages/core/package.json"),
    "utf8",
  );
  await writeFile(resolve(packageDirectory, "package.json"), coreManifest, "utf8");
  runNode(
    temporaryRoot,
    "await import('@mezo-dev-kit/core');",
    1,
    "missing built artifact",
    "ERR_MODULE_NOT_FOUND",
  );
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}

// Run bundle budgets without browser engines as part of the ordinary built check.
// The browser suite repeats these against extracted package artifacts.
const bundleRoot = await mkdtemp(join(tmpdir(), "mdk-bundle-budget-"));
try {
  for (const fixture of SDK_BUNDLE_BUDGETS) {
    const entry = join(bundleRoot, `${fixture.name}.ts`);
    await writeFile(entry, fixture.code);
    const logger = createLogger("silent");
    logger.warn = (message) => {
      throw new Error(message);
    };
    const result = await build({
      configFile: false,
      root: bundleRoot,
      logLevel: "silent",
      customLogger: logger,
      resolve: {
        alias: Object.fromEntries(
          [...packageNames, "musd-savings"].map((name) => [
            `@mezo-dev-kit/${name}`,
            resolve(
              repositoryRoot,
              "packages",
              name === "musd-savings" ? "protocols/musd-savings" : name,
              "dist/index.js",
            ),
          ]),
        ),
      },
      build: { target: "es2022", minify: true, write: false, lib: { entry, formats: ["es"] } },
    });
    const code = (Array.isArray(result) ? result : [result])
      .flatMap((output) => {
        assert("output" in output);
        return output.output.flatMap((item) => {
          if (item.type !== "chunk") return [];
          assert.deepEqual(item.imports, []);
          assert(
            !Object.keys(item.modules).some(
              (path) =>
                path.endsWith("contracts/dist/data.generated.js") &&
                item.modules[path]!.renderedLength > 16384,
            ),
            `${fixture.name} retains deployment data`,
          );
          return [item.code];
        });
      })
      .join("\n");
    assert(Buffer.byteLength(code) < fixture.maxBytes, `${fixture.name} byte budget`);
    assert(gzipSync(code).byteLength < fixture.maxGzip, `${fixture.name} gzip budget`);
  }
} finally {
  await rm(bundleRoot, { recursive: true, force: true });
}
process.stdout.write("Foundational built package boundaries and bundle budgets passed.\n");

function parseManifest(text: string): Readonly<{ exports: unknown }> {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || !("exports" in value)) {
    throw new Error("package manifest has no export map");
  }
  return value;
}

function runNode(
  workingDirectory: string,
  source: string,
  expectedStatus: number,
  label: string,
  expectedStderr?: string,
): void {
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: workingDirectory,
    encoding: "utf8",
  });
  if (result.status !== expectedStatus) {
    throw new Error(`${label} returned ${String(result.status)}: ${result.stderr}`);
  }
  if (expectedStderr && !result.stderr.includes(expectedStderr)) {
    throw new Error(`${label} did not report ${expectedStderr}: ${result.stderr}`);
  }
}
