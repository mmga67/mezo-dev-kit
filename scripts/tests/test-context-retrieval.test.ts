import { afterEach, expect, test, vi } from "vitest";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import {
  contextAbi,
  contextLinks,
  contextSource,
  contextWindow,
  findContext,
  readContext,
} from "../lib/context-retrieval.ts";
import { checkMemory, memoryIndex, readMemory } from "../lib/memory-store.ts";
import { contextDigest, readContextFile, withContextSnapshot } from "../lib/context-files.ts";
import { contextBatch, parseContextSelections } from "../lib/context-batch.ts";
import { contextCode } from "../lib/context-code.ts";
import { contextSection } from "../lib/context-sections.ts";
import { appendContextTrace, writeContextTraceOutput } from "../lib/context-trace.ts";
import { contextImpact } from "../lib/context-impact.ts";
import { readGeneratorInput, withGeneratorInputs } from "../lib/generator-inputs.ts";
import { loadKnowledgeModule } from "../lib/knowledge-reference.ts";
import { object, objects, parseJson } from "../lib/json.ts";

const repository = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function put(root: string, path: string, value: unknown) {
  await mkdir(dirname(resolve(root, path)), { recursive: true });
  await writeFile(resolve(root, path), JSON.stringify(value));
}
const reference = {
  moduleId: "widgets",
  resourceId: "widget-observations",
  recordId: "small-widget",
};
async function fixture() {
  const root = await mkdtemp(resolve(tmpdir(), "mdk-context-"));
  roots.push(root);
  await put(root, "knowledge/index.json", {
    knowledgeVersion: "0.4",
    moduleId: "knowledge",
    resources: [{ id: "knowledge-module-catalog", path: "records/modules.json" }],
  });
  await put(root, "knowledge/records/modules.json", {
    modules: [{ moduleId: "widgets", indexPath: "widgets/index.json" }],
  });
  await put(root, "knowledge/widgets/index.json", {
    knowledgeVersion: "0.4",
    moduleId: "widgets",
    status: "verified",
    supportStatus: "none",
    resources: [
      {
        id: "widget-observations",
        path: "records/observations.json",
        role: "canonical-record",
        recordIds: ["small-widget", "large-widget"],
        recordCollectionPointer: "/items",
      },
      { id: "widget-source", path: "artifacts/source.json", role: "artifact" },
      { id: "widget-abi", path: "artifacts/abi.json", role: "artifact" },
    ],
  });
  await put(root, "knowledge/widgets/records/observations.json", {
    scope: { network: "synthetic" },
    status: "verified",
    items: [
      {
        id: "small-widget",
        detail: "yellow rotary assembly",
        optional: null,
        evidence: { moduleId: "widgets", resourceId: "widget-source" },
      },
      { id: "large-widget", detail: "yellow fixed assembly" },
    ],
  });
  await put(root, "knowledge/widgets/artifacts/source.json", {
    file_path: "Widget.sol",
    source_code: "line one\nline two",
    additional_sources: [
      { file_path: "lib/Detail.sol", source_code: "hiddenSourceNeedle\nlast line" },
    ],
  });
  await put(root, "knowledge/widgets/artifacts/abi.json", [
    {
      type: "function",
      name: "transfer",
      inputs: [
        { name: "to", type: "address" },
        { name: "amount", type: "uint256" },
      ],
      outputs: [],
      stateMutability: "nonpayable",
    },
    {
      type: "function",
      name: "transfer",
      inputs: [{ name: "id", type: "uint256" }],
      outputs: [],
      stateMutability: "view",
    },
    { type: "error", name: "WidgetMissing", inputs: [] },
  ]);
  await cp(resolve(repository, "agents/memory/schema"), resolve(root, "agents/memory/schema"), {
    recursive: true,
  });
  return root;
}
test("batch fields share sources and preserve conflicting enclosing evidence and null values", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    status: "accepted",
    reviewAfter: "2000-01-01",
    scope: { network: "synthetic" },
    items: [
      {
        id: "small-widget",
        status: "proposed",
        limits: { status: "unverified", value: "12345678901234567890" },
        optional: null,
      },
      { id: "large-widget" },
    ],
  });
  const batch = await contextBatch(root, [
    { id: "amount", kind: "record", reference, pointers: ["/limits/value", "/optional"] },
    { id: "nested", kind: "record", reference: { ...reference, pointer: "/limits/value" } },
  ]);
  expect(Object.values(batch.sources)).toHaveLength(2);
  expect(Object.values(batch.sources)).toContainEqual(
    expect.objectContaining({
      kind: "resource",
      envelope: { status: "accepted", reviewAfter: "2000-01-01", scope: { network: "synthetic" } },
    }),
  );
  expect(batch.items[0]?.source).toBe(batch.items[1]?.source);
  expect(batch.items[0]).toMatchObject({
    envelope: { status: "proposed" },
    data: {
      fields: [
        {
          pointer: "/limits/value",
          value: "12345678901234567890",
          envelopes: [{ pointer: "/limits", envelope: { status: "unverified" } }],
        },
        { pointer: "/optional", value: null },
      ],
    },
  });
  expect(batch.items[1]).toMatchObject({
    envelope: { status: "proposed" },
    pointerEnvelopes: [
      { pointer: "", envelope: { status: "proposed" } },
      { pointer: "/limits", envelope: { status: "unverified" } },
    ],
    data: { value: "12345678901234567890" },
  });
  expect(batch).toMatchObject({
    complete: true,
    hasErrors: false,
    evidenceVerification: "not-performed",
  });
});

test("batch rejects malformed plans before reading and reports failed selections alongside successful ones", async () => {
  expect(() =>
    parseContextSelections([{ id: "x", kind: "record", reference, fields: ["/detail"] }]),
  ).toThrow("Unknown selection fields");
  expect(() =>
    parseContextSelections([{ id: "x", kind: "file", path: "local/private.ts" }]),
  ).toThrow("scope");
  expect(() =>
    parseContextSelections([
      { id: "x", kind: "file", path: "docs/guide.md", symbol: "x", section: "Y" },
    ]),
  ).toThrow("Choose");
  const root = await fixture();
  const result = await contextBatch(root, [
    { id: "missing", kind: "record", reference, pointers: ["/not-present"] },
    { id: "null", kind: "record", reference, pointers: ["/optional"] },
  ]);
  expect(result.items[0]?.error?.code).toBe("SelectionFailed");
  expect(result.items[1]).toMatchObject({ data: { fields: [{ value: null }] } });
  expect(result).toMatchObject({ hasErrors: true, complete: false, nextOffset: null });
});

test("batch pages whole selections and identifies an oversized value without cutting it", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [
      { id: "small-widget", detail: "x".repeat(900), huge: "y".repeat(5000) },
      { id: "large-widget" },
    ],
  });
  const plan = ["one", "two"].map((id) => ({
    id,
    kind: "record",
    reference,
    pointers: ["/detail"],
  }));
  const first = await contextBatch(root, plan, { maxOutputChars: 2000 });
  expect(first.items).toHaveLength(1);
  expect(first).toMatchObject({ nextOffset: 1, complete: false, hasErrors: false });
  expect(JSON.stringify({ ok: true, data: first }).length).toBeLessThanOrEqual(2000);
  expect(first.items[0]).toMatchObject({ data: { fields: [{ value: "x".repeat(900) }] } });
  const second = await contextBatch(root, plan, { offset: 1, maxOutputChars: 2000 });
  expect(second).toMatchObject({ nextOffset: null, hasErrors: false });
  expect(second.items[0]?.id).toBe("two");
  expect(second.requestSha256).toBe(first.requestSha256);
  const oversized = await contextBatch(
    root,
    [{ id: "large", kind: "record", reference, pointers: ["/huge"] }],
    { maxOutputChars: 2000 },
  );
  expect(oversized.items[0]).toMatchObject({ error: { code: "SelectionTooLarge" } });
  expect(oversized.items[0]?.data).toBeUndefined();
  expect(oversized.hasErrors).toBe(true);
});

test("batch ABI selection retains all overloads, absent names and explicit signature inventory", async () => {
  const root = await fixture();
  const abi = { moduleId: "widgets", resourceId: "widget-abi" };
  const result = await contextBatch(root, [
    { id: "methods", kind: "abi", reference: abi, names: ["transfer", "mint"] },
    { id: "inventory", kind: "abi", reference: abi, view: "signatures" },
  ]);
  expect(result.items[0]).toMatchObject({
    data: {
      matches: [{ signature: "transfer(address,uint256)" }, { signature: "transfer(uint256)" }],
      unmatchedNames: ["mint"],
    },
  });
  expect(result.items[0]?.source).toBe(result.items[1]?.source);
  const inventory = object(result.items[1]?.data, "inventory");
  expect(objects(inventory.matches, "matches").every((match) => match.entry === undefined)).toBe(
    true,
  );
});

test("invocation reuse detects concurrent edits and subsequent reads see uncommitted content", async () => {
  const root = await fixture();
  const path = "knowledge/widgets/records/observations.json";
  const snapshot = await withContextSnapshot(async () => [
    await readContextFile(root, path),
    await readContextFile(root, path),
  ]);
  expect(snapshot).toMatchObject({ snapshotFiles: 1, reusedReads: 1, verificationReads: 1 });
  await expect(
    withContextSnapshot(async () => {
      await readContextFile(root, path);
      await writeFile(resolve(root, path), "changed");
    }),
  ).rejects.toThrow("changed during retrieval");
  expect((await withContextSnapshot(() => readContextFile(root, path))).value).toBe("changed");
});

test("section selection keeps subheadings, ignores code fences and rejects ambiguous headings", () => {
  const source = "# Guide\n## Read\ntext\n```md\n## Fake\n```\n### Detail\nmore\n## C#\nlast\n";
  expect(contextSection(source, "Read")).toMatchObject({
    start: 2,
    end: 8,
    content: "## Read\ntext\n```md\n## Fake\n```\n### Detail\nmore",
  });
  expect(contextSection(source, "C#").content).toContain("last");
  expect(() => contextSection(source, "Fake")).toThrow("found 0");
  expect(() => contextSection(`${source}\n## Read\nagain`, "Read")).toThrow("found 2");
});

test("code navigation and selection preserve overloads, imports and package exports without executing source", async () => {
  const root = await fixture();
  await put(root, "packages/example/package.json", {
    name: "synthetic-example",
    exports: { ".": "./dist/index.js" },
  });
  await mkdir(resolve(root, "packages/example/src"));
  await writeFile(
    resolve(root, "packages/example/src/index.ts"),
    'import type { Value } from "./value.js";\nexport function locate(value: string): string;\nexport function locate(value: number): number;\nexport function locate(value: string | number) { throw new Error("never execute"); }\nexport class Registry { read() { return 1; } }\n',
  );
  const map = await contextCode(root, "packages/example/src", { query: "locate", limit: 2 });
  expect(map).toMatchObject({ totalMatches: 3, nextOffset: 2, complete: false });
  expect(map.packages).toMatchObject({
    "packages/example/package.json": {
      name: "synthetic-example",
      exports: { ".": "./dist/index.js" },
    },
  });
  const result = await contextBatch(root, [
    { id: "function", kind: "file", path: "packages/example/src/index.ts", symbol: "locate" },
    { id: "method", kind: "file", path: "packages/example/src/index.ts", symbol: "Registry.read" },
  ]);
  expect(
    objects(object(result.items[0]?.data, "symbol").declarations, "declarations"),
  ).toHaveLength(3);
  expect(Object.values(result.sources)).toContainEqual(
    expect.objectContaining({ imports: [{ kind: "import", specifier: "./value.js" }] }),
  );
  expect(result.items[0]?.source).toBe(result.items[1]?.source);
  expect(result.items[1]).toMatchObject({
    data: { declarations: [{ name: "Registry.read", content: "read() { return 1; }" }] },
  });
  await symlink(resolve(root, "packages/example/src"), resolve(root, "packages/example/linked"));
  await expect(contextCode(root, "packages/example/linked")).rejects.toThrow("symlink");
});

test("CLI trace appends measured outcomes and excludes retrieved source payloads", async () => {
  const root = await fixture();
  const command = resolve(repository, "scripts/agents/retrieve-context.ts");
  const path = "local/research/synthetic/trace.jsonl";
  const request = JSON.stringify([
    { id: "detail", kind: "record", reference, pointers: ["/detail"] },
  ]);
  const output = execFileSync(
    process.execPath,
    [command, "batch", "--root", root, "--request", request, "--trace", path],
    { encoding: "utf8" },
  );
  const first = object(parseJson(await readFile(resolve(root, path), "utf8"), "trace"), "trace");
  expect(first).toMatchObject({
    command: "batch",
    outcome: "success",
    outputBytes: Buffer.byteLength(output),
    modelTokens: null,
    selectionEvents: [{ id: "detail", outcome: "returned" }],
  });
  expect(first.elapsedMs).toEqual(expect.any(Number));
  expect(JSON.stringify(first)).not.toContain("yellow rotary assembly");
  const failed = spawnSync(
    process.execPath,
    [command, "batch", "--root", root, "--request", "bad JSON", "--trace", path],
    { encoding: "utf8" },
  );
  expect(failed.status).toBe(1);
  const events = (await readFile(resolve(root, path), "utf8"))
    .trim()
    .split("\n")
    .map((line) => object(parseJson(line, "event"), "event"));
  expect(events).toHaveLength(2);
  expect(events[1]?.outcome).toBe("failed");
  expect(events[1]?.result).toMatchObject({ emitted: false });
  expect(events[1]?.stderrBytes).toEqual(expect.any(Number));
  expect(Number(events[1]?.stderrBytes)).toBeGreaterThan(0);
  await expect(appendContextTrace(root, "scripts/source.ts", {})).rejects.toThrow("Trace must");
  await symlink(resolve(root, path), resolve(root, "local/research/synthetic/link.jsonl"));
  await expect(
    appendContextTrace(root, "local/research/synthetic/link.jsonl", {}),
  ).rejects.toThrow();
  expect((await readFile(resolve(root, path), "utf8")).trim().split("\n")).toHaveLength(2);
});

test("exact normalized record identity outranks incidental mentions", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [
      { id: "small-widget", detail: "exact identity" },
      { id: "large-widget", detail: "smallwidget smallwidget" },
    ],
  });
  const result = await findContext(root, { moduleId: "widgets", query: "smallwidget" });
  expect(result.results[0]?.reference?.recordId).toBe("small-widget");
  expect(result.results[1]?.reference?.recordId).toBe("large-widget");
});

test("compact search shares resource evidence without flattening record status or changing pagination", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    status: "verified",
    reviewAfter: "2000-01-01",
    scope: { network: "synthetic", details: "evidence scope ".repeat(100) },
    items: [
      { id: "small-widget", status: "proposed", detail: "yellow rotary assembly" },
      { id: "large-widget", detail: "yellow fixed assembly" },
    ],
  });
  const legacy = await findContext(root, { query: "yellow" });
  const compact = await findContext(root, { query: "yellow", compact: true });
  expect(compact.results.map(({ id, reference, excerpt }) => ({ id, reference, excerpt }))).toEqual(
    legacy.results.map(({ id, reference, excerpt }) => ({ id, reference, excerpt })),
  );
  expect(compact.coverage).toEqual(legacy.coverage);
  expect(compact.results[0]?.source).toBe(compact.results[1]?.source);
  const resource = compact.sources?.[compact.results[0]?.source ?? ""];
  expect(resource).toMatchObject({
    kind: "resource",
    envelope: { status: "verified", reviewAfter: "2000-01-01" },
    sha256: legacy.results[0]?.metadata.sha256,
  });
  expect(
    compact.results.find((hit) => hit.reference?.recordId === "small-widget")?.metadata,
  ).toEqual({ status: "proposed" });
  expect(compact.sources?.[String(resource?.module)]).toMatchObject({
    kind: "module",
    envelope: { status: "verified", supportStatus: "none" },
  });
  expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(legacy).length);
  const page = await findContext(root, { query: "yellow", compact: true, limit: 1 });
  expect(page).toMatchObject({ totalMatches: 2, complete: false, nextOffset: 1 });
  const next = await findContext(root, { query: "yellow", compact: true, limit: 1, offset: 1 });
  expect(next.nextOffset).toBeNull();
  expect(next.sources?.[next.results[0]?.source ?? ""]).toBeDefined();
  expect(legacy.sources).toBeUndefined();
});

test("exact search excludes incidental content and discovers exact artifact identities", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [{ id: "small-widget" }, { id: "large-widget", detail: "smallwidget" }],
  });
  const result = await findContext(root, { query: "smallwidget", exact: true, compact: true });
  expect(result.results.map((hit) => hit.reference?.recordId)).toEqual(["small-widget"]);
  expect(result.coverage).toMatchObject({ matchMode: "exact-identity" });
  expect(
    (
      await findContext(root, {
        query: "widgets:widget-observations#small-widget",
        exact: true,
      })
    ).results.map((hit) => hit.reference?.recordId),
  ).toEqual(["small-widget"]);
  expect((await findContext(root, { query: "absent", exact: true })).results).toEqual([]);
  const artifact = await findContext(root, { query: "widgetsource", exact: true, compact: true });
  expect(artifact.results[0]).toMatchObject({
    reference: { moduleId: "widgets", resourceId: "widget-source" },
    metadata: { contentSearched: false },
  });
});

test("undeclared artifact records and non-bundle source reads give usable recovery without accepting the wrong selector", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [{ id: "small-widget" }, { id: "large-widget" }],
    artifacts: [{ id: "source-widget", path: "Widget.sol" }],
  });
  await expect(readContext(root, { ...reference, recordId: "source-widget" })).rejects.toThrow(
    /not declared.*\/items.*\/artifacts\/0/s,
  );
  const batch = await contextBatch(root, [
    { id: "wrong", kind: "record", reference: { ...reference, recordId: "source-widget" } },
  ]);
  expect(batch.items[0]?.error?.code).toBe("UndeclaredRecord");
  expect(batch.items[0]?.error?.message).toContain("pnpm context read --module widgets");
  await expect(contextSource(root, reference, undefined, {})).rejects.toThrow(
    /source.*retained.*bundle.*read --module widgets --resource widget-observations/s,
  );
  const recovered = await readContext(root, {
    moduleId: "widgets",
    resourceId: "widget-observations",
    pointer: "/artifacts/0",
  });
  expect(JSON.parse(recovered.content)).toEqual({ id: "source-widget", path: "Widget.sol" });
});

test("CLI traces correlate invocations and expose pagination and partial failures without raw results", async () => {
  const root = await fixture();
  const command = resolve(repository, "scripts/agents/retrieve-context.ts");
  const path = "local/research/synthetic/correlated.jsonl";
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [
        command,
        ...args,
        "--root",
        root,
        "--trace",
        path,
        "--trace-run",
        "lookup-1",
        "--trace-batch",
        "parallel-a",
      ],
      { encoding: "utf8" },
    );
  const first = run("find", "--query", "yellow", "--compact", "--limit", "1");
  expect(first.status).toBe(0);
  const mixed = run(
    "batch",
    "--request",
    JSON.stringify([
      { id: "present", kind: "record", reference, pointers: ["/detail"] },
      { id: "missing", kind: "record", reference, pointers: ["/absent"] },
    ]),
  );
  expect(mixed.status).toBe(1);
  const events = (await readFile(resolve(root, path), "utf8"))
    .trim()
    .split("\n")
    .map((line) => object(parseJson(line, "trace"), "trace"));
  expect(events[0]).toMatchObject({
    version: 2,
    runId: "lookup-1",
    batchId: "parallel-a",
    outcome: "success",
    result: { emitted: true, complete: false, nextOffset: 1, totalMatches: 2, returnedMatches: 1 },
  });
  expect(events[1]).toMatchObject({
    outcome: "partial",
    error: "BatchSelectionFailed",
    result: {
      emitted: true,
      complete: false,
      nextOffset: null,
      totalSelections: 2,
      returnedSelections: 1,
      failedSelections: 1,
    },
  });
  expect(events[0]?.eventId).toEqual(expect.any(String));
  expect(events[1]?.eventId).not.toBe(events[0]?.eventId);
  expect(events[1]?.stderrBytes).toBe(0);
  expect(JSON.stringify(events)).not.toContain("yellow rotary assembly");
  const noTrace = spawnSync(
    process.execPath,
    [command, "find", "--query", "yellow", "--root", root, "--trace-run", "orphan"],
    { encoding: "utf8" },
  );
  expect(noTrace.status).toBe(1);
  expect(noTrace.stderr).toContain("require --trace");
});

test("parallel CLI invocations retain separate complete trace events with shared correlation", async () => {
  const root = await fixture();
  const command = resolve(repository, "scripts/agents/retrieve-context.ts");
  const path = "local/research/synthetic/parallel.jsonl";
  await Promise.all(
    ["smallwidget", "largewidget"].map((query) =>
      promisify(execFile)(process.execPath, [
        command,
        "find",
        "--query",
        query,
        "--exact",
        "--compact",
        "--root",
        root,
        "--trace",
        path,
        "--trace-run",
        "parallel-run",
        "--trace-batch",
        "a",
        "--trace-output",
      ]),
    ),
  );
  const events = (await readFile(resolve(root, path), "utf8"))
    .trim()
    .split("\n")
    .map((line) => object(parseJson(line, "trace"), "trace"));
  expect(events).toHaveLength(2);
  expect(new Set(events.map((event) => event.eventId)).size).toBe(2);
  for (const event of events) {
    expect(event).toMatchObject({
      runId: "parallel-run",
      batchId: "a",
      outcome: "success",
      result: { emitted: true, complete: true, returnedMatches: 1 },
    });
    expect(Date.parse(String(event.finishedAt))).toBeGreaterThanOrEqual(
      Date.parse(String(event.startedAt)),
    );
    const artifact = object(event.outputArtifact, "output artifact");
    const output = await readFile(resolve(root, String(artifact.path)), "utf8");
    expect(artifact.sha256).toBe(contextDigest(output));
    expect(object(parseJson(output, "output receipt"), "output receipt").stdout).toContain(
      String(object(event.selection, "selection").query),
    );
  }
});

test("opt-in trace receipts preserve exact success, partial and failed CLI output", async () => {
  const root = await fixture();
  const command = resolve(repository, "scripts/agents/retrieve-context.ts");
  const path = "local/research/synthetic/receipts.jsonl";
  const selections = [
    { id: "present", kind: "record", reference, pointers: ["/detail"] },
    { id: "missing", kind: "record", reference, pointers: ["/absent"] },
  ];
  const attempts = [
    { request: JSON.stringify(selections.slice(0, 1)), outcome: "success", status: 0 },
    { request: JSON.stringify(selections), outcome: "partial", status: 1 },
    { request: "bad JSON", outcome: "failed", status: 1 },
  ];
  for (const attempt of attempts) {
    const result = spawnSync(
      process.execPath,
      [
        command,
        "batch",
        "--root",
        root,
        "--request",
        attempt.request,
        "--trace",
        path,
        "--trace-output",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(attempt.status);
    const lines = (await readFile(resolve(root, path), "utf8")).trim().split("\n");
    const event = object(parseJson(lines.at(-1) ?? "", "trace"), "trace");
    expect(event.outcome).toBe(attempt.outcome);
    expect(event.outputCapture).toBe("retained");
    const receipt = object(event.outputArtifact, "output artifact");
    const output = await readFile(resolve(root, String(receipt.path)), "utf8");
    expect(receipt).toMatchObject({
      bytes: Buffer.byteLength(output),
      sha256: contextDigest(output),
    });
    expect(JSON.parse(output)).toEqual({ stdout: result.stdout, stderr: result.stderr });
    expect(event.outputBytes).toBe(Buffer.byteLength(result.stdout));
    expect(event.stderrBytes).toBe(Buffer.byteLength(result.stderr));
    expect(JSON.stringify(event)).not.toContain("yellow rotary assembly");
  }
  const orphan = spawnSync(process.execPath, [command, "--help", "--trace-output"], {
    encoding: "utf8",
  });
  expect(orphan.status).toBe(1);
  expect(orphan.stderr).toContain("require --trace");
});

test("output receipts preserve UTF-8 bytes and reject replacement, oversized and escaping paths", async () => {
  const root = await fixture();
  const path = "local/research/synthetic/receipt.jsonl";
  const id = "00000000-0000-4000-8000-000000000001";
  const streams = { stdout: "λ\n", stderr: "é\n" };
  const receipt = await writeContextTraceOutput(root, path, id, streams);
  const bytes = await readFile(resolve(root, receipt.path));
  expect(receipt.bytes).toBe(bytes.length);
  expect(receipt.sha256).toBe(contextDigest(bytes.toString("utf8")));
  expect(JSON.parse(bytes.toString("utf8"))).toEqual(streams);
  await expect(
    writeContextTraceOutput(root, path, id, { stdout: "replacement", stderr: "" }),
  ).rejects.toThrow();
  expect(await readFile(resolve(root, receipt.path))).toEqual(bytes);
  await expect(
    writeContextTraceOutput(root, "local/research/../escape.jsonl", id, streams),
  ).rejects.toThrow("Trace must");
  await expect(writeContextTraceOutput(root, path, "../escape", streams)).rejects.toThrow("UUID");
  await expect(
    writeContextTraceOutput(root, path, id, { stdout: "x".repeat(1024 * 1024), stderr: "" }),
  ).rejects.toThrow("1 MiB");
  await symlink(resolve(root, "local/research/synthetic"), resolve(root, "local/research/linked"));
  await expect(
    writeContextTraceOutput(root, "local/research/linked/trace.jsonl", id, streams),
  ).rejects.toThrow("symlink");
});

test("failed output capture is surfaced without reporting a retained receipt", async () => {
  const root = await fixture();
  await mkdir(resolve(root, "local/research"), { recursive: true });
  await symlink(resolve(root, "knowledge"), resolve(root, "local/research/linked"));
  const result = spawnSync(
    process.execPath,
    [
      resolve(repository, "scripts/agents/retrieve-context.ts"),
      "--help",
      "--root",
      root,
      "--trace",
      "local/research/linked/trace.jsonl",
      "--trace-output",
    ],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(result.stdout).toContain("Offline contributor context");
  expect(result.stderr).toContain("OutputArtifactWriteFailed");
  expect(result.stderr).toContain("TraceWriteFailed");
  await expect(readFile(resolve(root, "knowledge/trace.jsonl"))).rejects.toThrow();
});

test("impact follows source digests through indirect consumers and separates prose review", async () => {
  const root = await fixture();
  await mkdir(resolve(root, "docs"));
  await writeFile(resolve(root, "docs/manifest"), "Synthetic baseline\n");
  await writeFile(
    resolve(root, "docs/guide.md"),
    "Use [the model](../knowledge/widgets/records/model.json).\n",
  );
  await writeFile(resolve(root, "docs/navigation.md"), "See [the guide](guide.md).\n");
  const indexPath = resolve(root, "knowledge/widgets/index.json");
  const original = object(
    parseJson(await readFile(indexPath, "utf8"), "fixture index"),
    "fixture index",
  );
  await put(root, "knowledge/widgets/index.json", {
    ...original,
    resources: [
      ...objects(original.resources, "fixture resources"),
      { id: "sources", path: "sources/catalog.json", role: "source-catalog" },
      { id: "model", path: "records/model.json", role: "canonical-record" },
      { id: "review", path: "review/conflict.md", role: "review" },
      {
        id: "projection",
        path: "generated/reference.md",
        role: "generated",
        generatedFrom: [{ moduleId: "widgets", resourceId: "model" }],
      },
    ],
  });
  await put(root, "knowledge/widgets/sources/catalog.json", {
    records: [
      { kind: "accepted-project-baseline", path: "../../docs/manifest", sha256: "synthetic" },
      { kind: "official-source", path: "upstream/absent.sol", sha256: "upstream" },
    ],
  });
  await put(root, "knowledge/widgets/records/model.json", {
    source: { moduleId: "widgets", resourceId: "sources" },
    cycle: { moduleId: "widgets", resourceId: "projection" },
  });
  await mkdir(resolve(root, "knowledge/widgets/generated"));
  await writeFile(resolve(root, "knowledge/widgets/generated/reference.md"), "Derived\n");
  await mkdir(resolve(root, "knowledge/widgets/review"));
  await writeFile(
    resolve(root, "knowledge/widgets/review/conflict.md"),
    "Review the sources and widgets:model conflict.\n",
  );
  const result = await contextImpact(root, { path: "docs/manifest" });
  expect(result.dependents.map(({ path }) => path)).toEqual([
    "knowledge/widgets/generated/reference.md",
    "knowledge/widgets/records/model.json",
    "knowledge/widgets/sources/catalog.json",
  ]);
  expect(result.reviewCandidates.map(({ path }) => path)).toEqual([
    "docs/guide.md",
    "knowledge/widgets/review/conflict.md",
  ]);
  expect(result.reviewCandidates[0]?.mentions).toContain("knowledge/widgets/records/model.json");
  expect(result.unresolvedReferences).toEqual([]);
  expect(result.coverage.allDeclaredReferencesResolved).toBe(true);
  expect(result.networkRequests).toBe(0);
  expect(result.writes).toBe(0);
  expect(await readFile(resolve(root, "docs/manifest"), "utf8")).toBe("Synthetic baseline\n");
});

test("executed generator reads expose index dependencies and transitive projections", async () => {
  const root = await fixture();
  const output = "packages/example/src/model.generated.ts";
  await put(root, output, {});
  await withGeneratorInputs(root, "example", output, false, async () => {
    await loadKnowledgeModule(root, "widgets");
  });
  const downstream = "packages/evidence/src/inputs.generated.ts";
  await put(root, downstream, {});
  await withGeneratorInputs(root, "evidence", downstream, false, async () => {
    await readGeneratorInput(resolve(root, output));
  });
  const result = await contextImpact(root, { path: "knowledge/widgets/index.json" });
  expect(result.dependents.map((entry) => entry.path)).toEqual([downstream, output]);
  expect(
    result.dependents.flatMap((entry) => entry.reasons).every((r) => r.basis === "generator-input"),
  ).toBe(true);
  await expect(
    withGeneratorInputs(root, "example", output, true, async () => {
      await loadKnowledgeModule(root, "widgets");
      await readGeneratorInput(resolve(root, "knowledge/widgets/records/observations.json"));
    }),
  ).rejects.toThrow("dependencies drifted");
  expect(result.coverage.limitations).toContainEqual(
    expect.stringContaining("uninstrumented imports"),
  );
});

test("generator dependency manifests cannot introduce private or missing paths", async () => {
  const root = await fixture();
  await put(root, "scripts/generated/input-dependencies/unsafe.json", {
    output: "knowledge/widgets/index.json",
    inputs: ["local/private.json"],
  });
  await expect(contextImpact(root, { path: "knowledge/widgets/index.json" })).rejects.toThrow(
    "maintained repository source",
  );
});

test("impact exposes unresolved dependencies without claiming an empty graph is complete", async () => {
  const root = await fixture();
  await put(root, "knowledge/widgets/records/observations.json", {
    related: { moduleId: "widgets", resourceId: "missing" },
  });
  const result = await contextImpact(root, { path: "knowledge/widgets/records/observations.json" });
  expect(result.unresolvedReferences).toEqual([
    {
      consumer: "knowledge/widgets/records/observations.json",
      reference: "widgets:missing",
    },
  ]);
  expect(result.coverage.allDeclaredReferencesResolved).toBe(false);
  expect(result.requiredReview).toContainEqual(
    expect.stringContaining("even when text matching finds none"),
  );
});

test("impact validates record selection and keeps private paths and symlinks outside its input", async () => {
  const root = await fixture();
  const selected = await contextImpact(root, { reference });
  expect(selected.seed).toBe("knowledge/widgets/records/observations.json");
  expect(selected.coverage.granularity).toContain("entire resource");
  await expect(
    contextImpact(root, { reference: { ...reference, recordId: "absent" } }),
  ).rejects.toThrow();
  await expect(contextImpact(root, { path: "local/private.json" })).rejects.toThrow(
    "maintained repository source",
  );
  await expect(contextImpact(root, { path: "../outside.json" })).rejects.toThrow(
    "maintained repository source",
  );
  await symlink(
    resolve(root, "knowledge/widgets/records/observations.json"),
    resolve(root, "linked.json"),
  );
  await expect(contextImpact(root, { path: "linked.json" })).rejects.toThrow("symlink");
});

async function memory(root: string, scope: "shared" | "local", status = "verified") {
  const directory = scope === "shared" ? "agents/memory/seed" : ".mdk/memory";
  const metadata = {
    id: "widget-routing",
    domain: "widgets",
    status,
    title: "Widget evidence routing",
    path: "widget-routing.json",
  };
  await put(root, `${directory}/index.json`, {
    schemaVersion: 1,
    kind: "memory-index",
    scope,
    entries: [metadata],
  });
  const entry = {
    schemaVersion: 1,
    id: metadata.id,
    domain: metadata.domain,
    status,
    title: metadata.title,
    summary: "Use the indexed owner for rotary assembly behavior; recheck after source changes.",
    sources: ["knowledge/widgets/index.json"],
    related: ["knowledge/widgets/index.json"],
    updated: "2026-09-15",
  };
  await put(root, `${directory}/widget-routing.json`, entry);
  return { directory, entry };
}

test("find searches record values, exposes coverage and pagination, and observes edited files without a stale index", async () => {
  const root = await fixture();
  const fetch = vi.fn(() => {
    throw new Error("Network forbidden");
  });
  vi.stubGlobal("fetch", fetch);
  const found = await findContext(root, { query: "yellow", limit: 1 });
  expect(found.totalMatches).toBe(2);
  expect(found.complete).toBe(false);
  expect(found.nextOffset).toBe(1);
  expect(found.results[0]?.reference?.recordId).toBeDefined();
  const next = await findContext(root, { query: "yellow", offset: 1, limit: 1 });
  expect(next.nextOffset).toBeNull();
  expect(next.results[0]?.id).not.toBe(found.results[0]?.id);
  expect((await findContext(root, { query: "hiddenSourceNeedle" })).totalMatches).toBe(0);
  expect(found.coverage.otherResources).toContain("metadata only");
  const before = await readContext(root, reference);
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [{ id: "small-widget", detail: "new phrase" }, { id: "large-widget" }],
  });
  expect((await findContext(root, { query: "new phrase" })).totalMatches).toBe(1);
  expect((await readContext(root, reference)).sha256).not.toBe(before.sha256);
  expect(fetch).not.toHaveBeenCalled();
});

test("record and field selection uses the declared collection, keeps null distinct from missing and follows exact references", async () => {
  const root = await fixture();
  const result = await readContext(root, { ...reference, pointer: "/optional" });
  expect(result.content).toBe("null");
  expect(result.complete).toBe(true);
  expect(result.resourceEnvelope.scope).toEqual({ network: "synthetic" });
  await expect(readContext(root, { ...reference, pointer: "/missing" })).rejects.toThrow(
    "has no 'missing'",
  );
  await expect(readContext(root, { ...reference, recordId: "guessed-widget" })).rejects.toThrow(
    "not declared",
  );
  expect((await contextLinks(root, reference)).links).toEqual([
    { moduleId: "widgets", resourceId: "widget-source" },
  ]);
});

test("read windows provide continuation and never silently truncate a long line", () => {
  const first = contextWindow("one\ntwo\nthree", { lines: 2 });
  expect(first.content).toBe("one\ntwo");
  expect(first.nextStart).toBe(3);
  expect(first.complete).toBe(false);
  expect(contextWindow("x".repeat(9000)).hint).toContain("JSON pointer");
  expect(contextWindow("x".repeat(9000)).content).toBe("");
  expect(() => contextWindow("one", { start: 2 })).toThrow("exceeds");
});

test("source inspection lists retained paths, selects one file and rejects invented paths", async () => {
  const root = await fixture();
  const source = { moduleId: "widgets", resourceId: "widget-source" };
  const listing = await contextSource(root, source, undefined, {});
  expect("files" in listing && listing.files.map((entry) => entry.path)).toEqual([
    "Widget.sol",
    "lib/Detail.sol",
  ]);
  const selected = await contextSource(root, source, "lib/Detail.sol", { lines: 1 });
  expect("content" in selected && selected.content).toBe("hiddenSourceNeedle");
  expect(selected.evidenceVerification).toBe("not-performed");
  await expect(contextSource(root, source, "../guessed.sol", {})).rejects.toThrow("not retained");
});

test("ABI inspection preserves overloads and computes selector candidates without an RPC getter guess", async () => {
  const root = await fixture();
  const abi = { moduleId: "widgets", resourceId: "widget-abi" };
  expect((await contextAbi(root, abi, "transfer")).matches).toHaveLength(2);
  const matched = await contextAbi(root, abi, undefined, "0xa9059cbb");
  expect(matched.matches[0]?.signature).toBe("transfer(address,uint256)");
  expect((await contextAbi(root, abi, "guessedGetter")).matches).toEqual([]);
  await expect(contextAbi(root, abi, undefined, "0x01")).rejects.toThrow("four bytes");
});

test("memory remains optional, locally scoped and subordinate to canonical evidence", async () => {
  const root = await fixture();
  expect((await memoryIndex(root, "local")).present).toBe(false);
  await memory(root, "shared", "promoted");
  await memory(root, "local", "discovered");
  const found = await findContext(root, { query: "rotary", memoryDomain: "widgets" });
  expect(found.results.filter((entry) => entry.kind === "memory").map((entry) => entry.id)).toEqual(
    ["memory:shared:widget-routing"],
  );
  expect(found.results.find((entry) => entry.kind === "memory")?.metadata.authority).toBe(
    "supporting-context",
  );
  const local = await findContext(root, {
    query: "rotary",
    memoryDomain: "widgets",
    localMemory: true,
  });
  expect(local.results.filter((entry) => entry.kind === "memory")).toHaveLength(2);
  expect((await checkMemory(root, ["shared", "local"])).valid).toBe(true);
  await memory(root, "shared", "deprecated");
  expect(
    (await findContext(root, { query: "rotary", memoryDomain: "widgets" })).results.some(
      (entry) => entry.kind === "memory",
    ),
  ).toBe(false);
  expect(
    (
      await findContext(root, { query: "rotary", memoryDomain: "widgets", includeDeprecated: true })
    ).results.some((entry) => entry.kind === "memory"),
  ).toBe(true);
});

test("memory checks reject schema violations, index drift, unindexed entries and shared discoveries", async () => {
  const root = await fixture();
  const stored = await memory(root, "shared");
  await put(root, `${stored.directory}/widget-routing.json`, {
    ...stored.entry,
    updated: "2026-02-30",
  });
  await expect(checkMemory(root, ["shared"])).rejects.toThrow("invalid date");
  await put(root, `${stored.directory}/widget-routing.json`, {
    ...stored.entry,
    summary: "x".repeat(801),
  });
  await expect(checkMemory(root, ["shared"])).rejects.toThrow("too long");
  await put(root, `${stored.directory}/widget-routing.json`, {
    ...stored.entry,
    title: "Other title",
  });
  await expect(readMemory(root, "shared", "widget-routing")).rejects.toThrow(
    "index/entry mismatch",
  );
  await put(root, `${stored.directory}/widget-routing.json`, stored.entry);
  await put(root, `${stored.directory}/orphan.json`, stored.entry);
  await expect(checkMemory(root, ["shared"])).rejects.toThrow("Unindexed");
  await rm(resolve(root, `${stored.directory}/orphan.json`));
  await memory(root, "shared", "discovered");
  await expect(checkMemory(root, ["shared"])).rejects.toThrow("must remain local");
});

test("context reads reject symlinks and traversal without returning external contents", async () => {
  const root = await fixture();
  await symlink(
    resolve(root, "knowledge/widgets/records/observations.json"),
    resolve(root, "linked.json"),
  );
  await expect(readContextFile(root, "linked.json")).rejects.toThrow("symlink");
  await expect(readContextFile(root, "../outside.json")).rejects.toThrow("inside");
  await mkdir(resolve(root, ".mdk"));
  await symlink(resolve(root, "knowledge"), resolve(root, ".mdk/memory"));
  await expect(memoryIndex(root, "local")).rejects.toThrow("symlink");
});

test("search rejects broken catalog identities, escaped resource paths and missing indexed files", async () => {
  const root = await fixture();
  const path = "knowledge/widgets/index.json";
  const index: unknown = JSON.parse(await readFile(resolve(root, path), "utf8"));
  if (typeof index !== "object" || index === null || !("resources" in index))
    throw new Error("Fixture index missing");
  await put(root, path, {
    ...index,
    resources: [{ id: "escape", path: "../index.json", role: "canonical-record" }],
  });
  await expect(findContext(root, { query: "widget" })).rejects.toThrow("escapes module");
  await put(root, path, index);
  await rm(resolve(root, "knowledge/widgets/records/observations.json"));
  await expect(findContext(root, { query: "widget" })).rejects.toThrow("ENOENT");
  await put(root, "knowledge/records/modules.json", {
    modules: [
      { moduleId: "widgets", indexPath: "widgets/index.json" },
      { moduleId: "widgets", indexPath: "widgets/index.json" },
    ],
  });
  await expect(findContext(root, { query: "widget" })).rejects.toThrow(
    "Duplicate knowledge module",
  );
});

test("memory schema changes cannot silently bypass validation", async () => {
  const root = await fixture();
  await memory(root, "shared");
  const path = "agents/memory/schema/memory-entry.schema.json";
  const schema: unknown = JSON.parse(await readFile(resolve(root, path), "utf8"));
  if (typeof schema !== "object" || schema === null) throw new Error("Fixture schema missing");
  await put(root, path, { ...schema, unsupportedConstraint: true });
  await expect(checkMemory(root, ["shared"])).rejects.toThrow("Unsupported memory schema keyword");
});

test("the contributor command runs from a fresh fixture and reports usable structured results", async () => {
  const root = await fixture();
  const run = (...args: string[]) =>
    execFileSync(
      process.execPath,
      [resolve(repository, "scripts/agents/retrieve-context.ts"), ...args, "--root", root],
      { encoding: "utf8" },
    );
  const result: unknown = JSON.parse(
    run(
      "read",
      "--module",
      "widgets",
      "--resource",
      "widget-observations",
      "--record",
      "small-widget",
      "--pointer",
      "/detail",
    ),
  );
  expect(result).toMatchObject({ ok: true, data: { content: "yellow rotary assembly" } });
  expect(
    JSON.parse(run("impact", "--path", "knowledge/widgets/artifacts/source.json", "--limit", "1")),
  ).toMatchObject({
    ok: true,
    data: {
      seed: "knowledge/widgets/artifacts/source.json",
      totals: { dependents: 1 },
      networkRequests: 0,
      writes: 0,
    },
  });
  expect(() =>
    run("impact", "--path", "knowledge/widgets/artifacts/source.json", "--module", "widgets"),
  ).toThrow();
  expect(() =>
    run("impact", "--path", "knowledge/widgets/artifacts/source.json", "--limit", "0"),
  ).toThrow();
  expect(() => run("find", "--query", "yellow", "--file", "guess")).toThrow();
  const oversized = spawnSync(
    process.execPath,
    [
      resolve(repository, "scripts/agents/retrieve-context.ts"),
      "read",
      "--module",
      "widgets",
      "--resource",
      "widget-observations",
      "--root",
      root,
      "--max-output-chars",
      "2000",
    ],
    { encoding: "utf8" },
  );
  // Enlarge one selected value, then verify the final boundary returns complete
  // error JSON instead of a truncated JSON success object.
  await put(root, "knowledge/widgets/records/observations.json", {
    items: [{ id: "small-widget", detail: "x".repeat(3000) }, { id: "large-widget" }],
  });
  const bounded = spawnSync(
    process.execPath,
    [
      resolve(repository, "scripts/agents/retrieve-context.ts"),
      "read",
      "--module",
      "widgets",
      "--resource",
      "widget-observations",
      "--root",
      root,
      "--max-output-chars",
      "2000",
    ],
    { encoding: "utf8" },
  );
  expect(oversized.status).toBe(0);
  expect(bounded.status).toBe(1);
  expect(JSON.parse(bounded.stdout) as unknown).toMatchObject({
    ok: false,
    code: "OutputTooLarge",
  });
  expect(
    await readFile(resolve(root, "knowledge/widgets/records/observations.json"), "utf8"),
  ).toContain("x".repeat(3000));
});
