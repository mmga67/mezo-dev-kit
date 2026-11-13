import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  contextAbi,
  ContextSelectionError,
  contextCatalog,
  contextLinks,
  contextSource,
  contextWindow,
  findContext,
  readContext,
} from "../lib/context-retrieval.ts";
import { assertContextPath, contextDigest, readContextFile } from "../lib/context-files.ts";
import { contextBatch, parseContextSelections } from "../lib/context-batch.ts";
import {
  appendContextTrace,
  summarizeContextResult,
  writeContextTraceOutput,
  type ContextTraceOutputArtifact,
  type ContextTraceSummary,
} from "../lib/context-trace.ts";
import { contextImpact } from "../lib/context-impact.ts";
import { checkMemory, readMemory } from "../lib/memory-store.ts";
import type { KnowledgeReference } from "../lib/knowledge-reference.ts";

const help = `Offline contributor context (run from the repository root):
  pnpm context catalog [--module ID] [--limit N] [--offset N]
  pnpm context find --query TEXT [--module ID] [--compact] [--exact] [--memory-domain DOMAIN] [--local-memory]
  pnpm context read --module ID --resource ID [--record ID] [--pointer /field]
  pnpm context links --module ID --resource ID [--record ID]
  pnpm context impact --path PATH | --module ID --resource ID [--record ID] [--pointer /field]
  pnpm context source --module ID --resource ID [--file EXACT_SOURCE_PATH]
  pnpm context abi --module contracts --resource ID [--name NAME | --selector 0x12345678]
  pnpm context read-file --path RELATIVE_PATH [--start N] [--lines N]
  pnpm context batch --request JSON_ARRAY [--offset N]
  pnpm context code --path FILE_OR_DIRECTORY [--query SYMBOL] [--limit N] [--offset N]
  pnpm context memory-read --scope shared|local --id ID
  pnpm context memory-check [--local-memory]
Find: --limit 1..30 (default 8), --offset N, --include-deprecated.
Find --compact shares evidence metadata; --exact restricts normalized identity/name matches.
Read windows: --start N (default 1), --lines 1..300 (default 80), --max-chars 100..30000 (default 8000).
All: --root PATH, --max-output-chars 2000..60000 (default 24000), --trace LOCAL_JSONL, --help.
Trace: --trace-run ID and --trace-batch ID correlate calls; --trace-output retains exact emitted output. All require --trace.
Batch: record/reference/pointers, abi/reference/names/view, file/path/section|symbol|start/lines.
No network, canonical writes, provider indexes, or automatic freshness/identity verification.
Tracing is opt-in and covers this CLI only; results stay out of the timeline, model token counts are unavailable.
Knowledge search covers canonical records and source catalogs; other indexed resources are metadata-only.
Memory summaries are searched only within --memory-domain or query-matched index metadata.
Use read-file for discovered docs/package references. Local memory requires explicit selection.`;

const startedAt = new Date().toISOString();
const started = performance.now();
const eventId = randomUUID();
let trace:
  | {
      root: string;
      path: string;
      command: string;
      selection: unknown;
      runId: string | null;
      batchId: string | null;
      retainOutput: boolean;
    }
  | undefined;
let outputBytes = 0;
let stderrBytes = 0;
let stdout = "";
let stderr = "";
let failure: string | undefined;
let resultSummary: ContextTraceSummary = { emitted: false };
let readMetrics:
  { snapshotFiles: number; reusedReads: number; verificationReads: number } | undefined;
const selectionEvents: { id: string; outcome: string }[] = [];
const emit = (output: string) => {
  outputBytes += Buffer.byteLength(output);
  if (trace?.retainOutput) stdout += output;
  process.stdout.write(output);
};
const emitError = (output: string) => {
  stderrBytes += Buffer.byteLength(output);
  if (trace?.retainOutput) stderr += output;
  process.stderr.write(output);
};
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean" },
      root: { type: "string" },
      module: { type: "string" },
      resource: { type: "string" },
      record: { type: "string" },
      pointer: { type: "string" },
      query: { type: "string" },
      "memory-domain": { type: "string" },
      "local-memory": { type: "boolean" },
      "include-deprecated": { type: "boolean" },
      compact: { type: "boolean" },
      exact: { type: "boolean" },
      scope: { type: "string" },
      id: { type: "string" },
      path: { type: "string" },
      file: { type: "string" },
      name: { type: "string" },
      selector: { type: "string" },
      start: { type: "string" },
      lines: { type: "string" },
      "max-chars": { type: "string" },
      "max-output-chars": { type: "string" },
      limit: { type: "string" },
      offset: { type: "string" },
      request: { type: "string" },
      trace: { type: "string" },
      "trace-run": { type: "string" },
      "trace-batch": { type: "string" },
      "trace-output": { type: "boolean" },
    },
  });
  const root = resolve(values.root ?? resolve(dirname(fileURLToPath(import.meta.url)), "../.."));
  if (
    !values.trace &&
    (values["trace-run"] !== undefined ||
      values["trace-batch"] !== undefined ||
      values["trace-output"])
  )
    throw new Error("--trace-run, --trace-batch and --trace-output require --trace");
  if (values.trace) {
    const request = values.request;
    const selection = { ...values };
    delete selection.request;
    delete selection.trace;
    delete selection.root;
    delete selection["trace-run"];
    delete selection["trace-batch"];
    delete selection["trace-output"];
    trace = {
      root,
      path: values.trace,
      command: positionals[0] ?? "help",
      runId: values["trace-run"] ?? null,
      batchId: values["trace-batch"] ?? null,
      retainOutput: values["trace-output"] ?? false,
      selection: {
        ...selection,
        ...(request === undefined ? {} : { requestSha256: contextDigest(request) }),
      },
    };
    for (const id of [trace.runId, trace.batchId])
      if (id !== null && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(id))
        throw new Error(
          "Trace correlation IDs must be 1..100 letters/digits/dots/dashes/underscores/colons, starting with a letter or digit",
        );
  }
  if (values.help || positionals.length === 0) {
    emit(`${help}\n`);
    resultSummary = { emitted: true, complete: true };
  } else {
    const [command] = positionals;
    if (positionals.length !== 1 || !command) throw new Error("Provide one command; use --help");
    const number = (value: string | undefined, fallback: number): number => {
      if (value === undefined) return fallback;
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
        throw new Error("Numeric options must be nonnegative safe integers");
      return Number(value);
    };
    const window = {
      start: number(values.start, 1),
      lines: number(values.lines, 80),
      maxChars: number(values["max-chars"], 8000),
    };
    const reference = (): KnowledgeReference => {
      if (!values.module || !values.resource)
        throw new Error("Provide --module and --resource from catalog/find results");
      return {
        moduleId: values.module,
        resourceId: values.resource,
        ...(values.record === undefined ? {} : { recordId: values.record }),
        ...(values.pointer === undefined ? {} : { pointer: values.pointer }),
      };
    };
    const allowed: Record<string, readonly string[]> = {
      catalog: ["module", "limit", "offset"],
      find: [
        "query",
        "module",
        "memory-domain",
        "local-memory",
        "include-deprecated",
        "offset",
        "limit",
        "compact",
        "exact",
      ],
      read: ["module", "resource", "record", "pointer", "start", "lines", "max-chars"],
      links: ["module", "resource", "record", "pointer"],
      impact: ["path", "module", "resource", "record", "pointer", "limit", "offset"],
      source: ["module", "resource", "record", "pointer", "file", "start", "lines", "max-chars"],
      abi: ["module", "resource", "record", "pointer", "name", "selector"],
      "read-file": ["path", "start", "lines", "max-chars"],
      batch: ["request", "offset"],
      code: ["path", "query", "limit", "offset"],
      "memory-read": ["scope", "id", "start", "lines", "max-chars"],
      "memory-check": ["local-memory"],
    };
    const permitted = allowed[command];
    if (!permitted) throw new Error("Unknown command; use --help");
    for (const key of Object.keys(values))
      if (
        ![
          "root",
          "trace",
          "trace-run",
          "trace-batch",
          "trace-output",
          "max-output-chars",
          ...permitted,
        ].includes(key)
      )
        throw new Error(`--${key} does not apply to ${command}`);
    let result: unknown;
    let ok = true;
    const maxOutput = number(values["max-output-chars"], 24000);
    if (maxOutput < 2000 || maxOutput > 60000)
      throw new Error("max-output-chars must be 2000..60000");
    switch (command) {
      case "catalog": {
        const catalog = await contextCatalog(root, values.module);
        const entries = values.module
          ? catalog.map((entry) => ({
              moduleId: entry.moduleId,
              resourceId: entry.resource.id,
              role: entry.resource.role,
              path: entry.path,
              recordCount: entry.resource.recordIds?.length ?? 0,
              recordCollectionPointer: entry.resource.recordCollectionPointer,
            }))
          : [...new Set(catalog.map((entry) => entry.moduleId))].map((moduleId) => ({
              moduleId,
              resources: catalog.filter((entry) => entry.moduleId === moduleId).length,
            }));
        const offset = number(values.offset, 0),
          limit = number(values.limit, 20);
        if (limit < 1 || limit > 30) throw new Error("Use limit 1..30");
        result = {
          entries: entries.slice(offset, offset + limit),
          total: entries.length,
          complete: offset === 0 && entries.length <= limit,
          nextOffset: offset + limit < entries.length ? offset + limit : null,
        };
        break;
      }
      case "find":
        if (!values.query) throw new Error("Provide --query; use catalog to discover identifiers");
        result = await findContext(root, {
          query: values.query,
          ...(values.module ? { moduleId: values.module } : {}),
          ...(values["memory-domain"] ? { memoryDomain: values["memory-domain"] } : {}),
          localMemory: values["local-memory"] === true,
          includeDeprecated: values["include-deprecated"] === true,
          compact: values.compact === true,
          exact: values.exact === true,
          offset: number(values.offset, 0),
          limit: number(values.limit, 8),
        });
        break;
      case "read":
        result = await readContext(root, reference(), window);
        break;
      case "links":
        result = await contextLinks(root, reference());
        break;
      case "impact": {
        if (values.path && (values.module || values.resource || values.record || values.pointer))
          throw new Error("Choose --path or a logical reference, not both");
        const report = await contextImpact(
          root,
          values.path ? { path: values.path } : { reference: reference() },
        );
        const offset = number(values.offset, 0),
          limit = number(values.limit, 10);
        if (
          !Number.isSafeInteger(offset) ||
          offset < 0 ||
          !Number.isSafeInteger(limit) ||
          limit < 1 ||
          limit > 30
        )
          throw new Error("Use offset >= 0 and limit 1..30");
        const total = Math.max(
          report.dependents.length,
          report.reviewCandidates.length,
          report.unresolvedReferences.length,
        );
        result = {
          ...report,
          dependents: report.dependents.slice(offset, offset + limit),
          reviewCandidates: report.reviewCandidates.slice(offset, offset + limit),
          unresolvedReferences: report.unresolvedReferences.slice(offset, offset + limit),
          totals: {
            dependents: report.dependents.length,
            reviewCandidates: report.reviewCandidates.length,
            unresolvedReferences: report.unresolvedReferences.length,
          },
          complete: offset === 0 && total <= limit,
          nextOffset: offset + limit < total ? offset + limit : null,
        };
        break;
      }
      case "source":
        result = await contextSource(root, reference(), values.file, window);
        break;
      case "abi":
        result = await contextAbi(root, reference(), values.name, values.selector);
        break;
      case "read-file": {
        if (!values.path) throw new Error("Provide a previously discovered --path");
        assertContextPath(values.path);
        const raw = await readContextFile(root, values.path);
        if (raw === undefined) throw new Error("Missing context file");
        result = {
          path: values.path,
          sha256: contextDigest(raw),
          authority: "file-owner",
          ...contextWindow(raw, window),
        };
        break;
      }
      case "batch": {
        if (!values.request || values.request.length > 50000)
          throw new Error("Provide --request JSON of at most 50000 characters");
        let request: unknown;
        try {
          request = JSON.parse(values.request);
        } catch {
          throw new Error("Invalid batch JSON; provide a JSON array of selections");
        }
        const selections = parseContextSelections(request);
        if (trace)
          trace.selection = {
            selections,
            offset: number(values.offset, 0),
            maxOutputChars: maxOutput,
          };
        const batch = await contextBatch(root, selections, {
          offset: number(values.offset, 0),
          maxOutputChars: maxOutput,
          onSelection: (event) => selectionEvents.push(event),
          onReads: (metrics) => {
            readMetrics = metrics;
          },
        });
        result = batch;
        ok = !batch.hasErrors;
        break;
      }
      case "code": {
        if (!values.path)
          throw new Error("Provide a discovered --path to a file or scoped directory");
        result = await (
          await import("../lib/context-code.ts")
        ).contextCode(root, values.path, {
          ...(values.query === undefined ? {} : { query: values.query }),
          offset: number(values.offset, 0),
          limit: number(values.limit, 8),
        });
        break;
      }
      case "memory-read": {
        if ((values.scope !== "shared" && values.scope !== "local") || !values.id)
          throw new Error("Provide --scope shared|local and an indexed --id");
        const { entry, ...metadata } = await readMemory(root, values.scope, values.id);
        result = { ...metadata, ...contextWindow(entry, window) };
        break;
      }
      case "memory-check":
        result = await checkMemory(root, values["local-memory"] ? ["shared", "local"] : ["shared"]);
        break;
    }
    const output = JSON.stringify(
      { ok, data: result },
      null,
      command === "batch" || values.compact ? undefined : 2,
    );
    if (output.length > maxOutput) {
      emit(
        `${JSON.stringify({ ok: false, code: "OutputTooLarge", totalChars: output.length, maxOutputChars: maxOutput, hint: "Narrow --module, --record, --pointer, --name, --selector, --limit or --lines. No partial JSON was emitted." })}\n`,
      );
      process.exitCode = 1;
      failure = "OutputTooLarge";
    } else {
      emit(`${output}\n`);
      resultSummary = { emitted: true, ...summarizeContextResult(result) };
      if (!ok) {
        process.exitCode = 1;
        failure = "BatchSelectionFailed";
      }
    }
  }
} catch (error) {
  failure = error instanceof Error ? error.message : "Context retrieval failed";
  emitError(
    `${JSON.stringify({ ok: false, error: failure, ...(error instanceof ContextSelectionError ? { code: error.code } : {}) })}\n`,
  );
  process.exitCode = 1;
} finally {
  if (trace) {
    let outputArtifact: ContextTraceOutputArtifact | undefined;
    if (trace.retainOutput) {
      try {
        outputArtifact = await writeContextTraceOutput(trace.root, trace.path, eventId, {
          stdout,
          stderr,
        });
      } catch (error) {
        failure ??= "OutputArtifactWriteFailed";
        emitError(
          `${JSON.stringify({ ok: false, code: "OutputArtifactWriteFailed", error: error instanceof Error ? error.message : "Output capture failed" })}\n`,
        );
        process.exitCode = 1;
      }
    }
    try {
      await appendContextTrace(trace.root, trace.path, {
        version: 2,
        eventId,
        runId: trace.runId,
        batchId: trace.batchId,
        startedAt,
        finishedAt: new Date().toISOString(),
        elapsedMs: performance.now() - started,
        command: trace.command,
        selection: trace.selection,
        selectionEvents,
        outcome: failure
          ? Number(resultSummary.returnedSelections ?? 0) > 0
            ? "partial"
            : "failed"
          : "success",
        ...(failure ? { error: failure } : {}),
        outputBytes,
        stderrBytes,
        outputCapture: trace.retainOutput
          ? outputArtifact
            ? "retained"
            : "failed"
          : "not-requested",
        ...(outputArtifact ? { outputArtifact } : {}),
        result: resultSummary,
        ...(readMetrics ? { readMetrics } : {}),
        modelTokens: null,
        cachedModelTokens: null,
        scope: "this CLI invocation only; source payloads excluded from timeline",
      });
    } catch (error) {
      emitError(
        `${JSON.stringify({ ok: false, code: "TraceWriteFailed", error: error instanceof Error ? error.message : "Trace write failed" })}\n`,
      );
      process.exitCode = 1;
    }
  }
}
