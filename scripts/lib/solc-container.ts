import { createHash } from "node:crypto";
import { object, objects, parseJson, text } from "./json.ts";
import { browserImage } from "./browser-container.ts";

/** Approved historical binaries for isolated source reproduction, never SDK runtime use. */
export const evidenceCompilers = Object.freeze([
  Object.freeze({
    version: "0.8.19+commit.7dd6d404",
    runtime: "glibc",
    sha256: "7a5c1d3dc9a8eba62bb2ec37192c9178ae5fe8a54a56e5573fd3c9c17cd9eb48",
    url: "https://binaries.soliditylang.org/linux-amd64/solc-linux-amd64-v0.8.19+commit.7dd6d404",
  }),
  Object.freeze({
    version: "0.8.24+commit.e11b9ed9",
    runtime: "glibc",
    sha256: "fb03a29a517452b9f12bcf459ef37d0a543765bb3bbc911e70a87d6a37c30d5f",
    url: "https://binaries.soliditylang.org/linux-amd64/solc-linux-amd64-v0.8.24+commit.e11b9ed9",
  }),
  Object.freeze({
    version: "0.8.29+commit.ab55807c",
    runtime: "static",
    sha256: "18d418a40dc04d17656b1b5c8a7b35cfbab8942b51f38d005d5b59e8aa6637e0",
    url: "https://binaries.soliditylang.org/linux-amd64/solc-linux-amd64-v0.8.29+commit.ab55807c",
  }),
]);
type EvidenceCompiler = (typeof evidenceCompilers)[number];

export function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Identify the exact approved binary before any container is built or executed. */
export function validateCompiler(bytes: Uint8Array): EvidenceCompiler {
  const digest = sha256(bytes);
  const compiler = evidenceCompilers.find((candidate) => candidate.sha256 === digest);
  if (!compiler) throw new Error("Compiler checksum differs from the reviewed official binary");
  return compiler;
}

/** Bind the in-container version report to the already verified binary identity. */
export function validateCompilerVersion(compiler: EvidenceCompiler, reported: string): void {
  const lines = reported.trim().split(/\r?\n/);
  const versions = lines.filter((line) => line.startsWith("Version:"));
  if (versions.length !== 1 || versions[0] !== `Version: ${compiler.version}.Linux.g++`)
    throw new Error("Container compiler reports an unexpected version");
}

/** The compiler receives all source bytes through stdin, without filesystem callbacks. */
export function validateCompilerInput(input: string): void {
  const document = object(parseJson(input, "compiler input"), "compiler input");
  if (document.language !== "Solidity") throw new Error("Expected Solidity Standard JSON");
  const sources = object(document.sources, "sources");
  if (Object.keys(sources).length === 0) throw new Error("Expected embedded Solidity sources");
  for (const [path, value] of Object.entries(sources)) {
    const source = object(value, `source ${path}`);
    text(source.content, `source ${path} content`);
    if (source.urls !== undefined) throw new Error("External source URLs are not permitted");
  }
}

/** solc may exit zero even when Standard JSON contains compilation errors. */
export function validateCompilerOutput(output: string): void {
  const document = object(parseJson(output, "compiler output"), "compiler output");
  const errors = document.errors === undefined ? [] : objects(document.errors, "diagnostics");
  for (const error of errors) {
    if (error.severity !== "warning" && error.severity !== "info")
      throw new Error(`Solidity compilation failed: ${text(error.message, "diagnostic message")}`);
  }
  if (Object.keys(object(document.contracts, "compiled contracts")).length === 0)
    throw new Error("Compiler returned no contracts; request contract outputs in outputSelection");
}

export const compilerDockerfile =
  'FROM scratch\nCOPY --chmod=0555 solc /solc\nUSER 65534:65534\nENTRYPOINT ["/solc"]\n';

/** Reuse the already pinned Ubuntu image only for five runtime files; no browser enters the image. */
export function compilerDockerfileFor(compiler: EvidenceCompiler): string {
  if (!evidenceCompilers.includes(compiler)) throw new Error("Unreviewed compiler profile");
  if (compiler.runtime === "static") return compilerDockerfile;
  const source = "/usr/lib/x86_64-linux-gnu";
  const libraries = ["libc.so.6", "libdl.so.2", "libpthread.so.0", "libm.so.6"];
  return [
    `FROM ${browserImage} AS runtime`,
    "FROM scratch",
    `COPY --from=runtime ${source}/ld-linux-x86-64.so.2 /lib64/ld-linux-x86-64.so.2`,
    ...libraries.map(
      (file) => `COPY --from=runtime ${source}/${file} /lib/x86_64-linux-gnu/${file}`,
    ),
    "COPY --chmod=0555 solc /solc",
    "USER 65534:65534",
    'ENTRYPOINT ["/solc"]',
    "",
  ].join("\n");
}

export function compilerRunArguments(image: string, name: string): string[] {
  if (!/^sha256:[a-f0-9]{64}$/.test(image) || !/^mdk-solc-[a-f0-9-]{36}$/.test(name))
    throw new Error("Expected immutable local image ID and unique compiler container name");
  return [
    "run",
    "--rm",
    "--interactive",
    "--name",
    name,
    "--platform=linux/amd64",
    "--network=none",
    "--read-only",
    "--user=65534:65534",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--memory=2g",
    "--memory-swap=2g",
    "--cpus=2",
    "--pids-limit=32",
    image,
  ];
}
