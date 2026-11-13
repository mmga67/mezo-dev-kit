import {
  assertContextPath,
  contextDigest,
  readContextFile,
  withContextSnapshot,
} from "./context-files.ts";
import {
  contextAbi,
  ContextSelectionError,
  contextPointerEnvelopes,
  contextWindow,
  selectContext,
  type ContextMetadata,
} from "./context-retrieval.ts";
import { resolveJsonPointer, type KnowledgeReference } from "./knowledge-reference.ts";
import { object, text, type JsonObject } from "./json.ts";
import { contextSection } from "./context-sections.ts";

type Selection =
  | { id: string; kind: "record"; reference: KnowledgeReference; pointers?: string[] }
  | {
      id: string;
      kind: "abi";
      reference: KnowledgeReference;
      names?: string[];
      selector?: string;
      view: "entries" | "signatures";
    }
  | {
      id: string;
      kind: "file";
      path: string;
      section?: string;
      symbol?: string;
      start?: number;
      lines?: number;
    };

function keys(value: JsonObject, allowed: string[]): void {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new Error(`Unknown selection fields: ${unknown.join(", ")}`);
}
function strings(value: unknown, name: string): string[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 32 ||
    !value.every((item): item is string => typeof item === "string" && item.length <= 500)
  )
    throw new Error(`${name} must contain 1..32 strings of at most 500 characters`);
  if (new Set(value).size !== value.length) throw new Error(`${name} must be unique`);
  return value;
}

/** Validate the entire plan before any selection runs; unknown keys never silently broaden a read. */
export function parseContextSelections(value: unknown): Selection[] {
  if (!Array.isArray(value) || !value.length || value.length > 32)
    throw new Error("A batch requires 1..32 selections");
  const ids = new Set<string>();
  return value.map((input) => {
    const item = object(input, "selection");
    const id = text(item.id, "selection ID");
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(id) || ids.has(id))
      throw new Error("Selection IDs must be unique, 1..80 letters/digits/dots/dashes/underscores");
    ids.add(id);
    if (item.kind === "file") {
      keys(item, ["id", "kind", "path", "section", "symbol", "start", "lines"]);
      const path = text(item.path, "file path");
      assertContextPath(path);
      if (
        [
          item.section !== undefined,
          item.symbol !== undefined,
          item.start !== undefined || item.lines !== undefined,
        ].filter(Boolean).length > 1
      )
        throw new Error("Choose section, symbol or a line window");
      for (const key of ["start", "lines"])
        if (
          item[key] !== undefined &&
          (!Number.isSafeInteger(item[key]) ||
            Number(item[key]) < 1 ||
            (key === "lines" && Number(item[key]) > 300))
        )
          throw new Error("Use start >= 1 and lines 1..300");
      return {
        id,
        kind: "file",
        path,
        ...(item.section !== undefined ? { section: text(item.section, "section") } : {}),
        ...(item.symbol !== undefined ? { symbol: text(item.symbol, "symbol") } : {}),
        ...(typeof item.start === "number" ? { start: item.start } : {}),
        ...(typeof item.lines === "number" ? { lines: item.lines } : {}),
      };
    }
    if (item.kind !== "record" && item.kind !== "abi")
      throw new Error("Selection kind must be record, abi or file");
    const raw = object(item.reference, "reference");
    keys(raw, ["moduleId", "resourceId", "recordId", "pointer"]);
    const reference: KnowledgeReference = {
      moduleId: text(raw.moduleId, "module ID"),
      resourceId: text(raw.resourceId, "resource ID"),
      ...(raw.recordId !== undefined ? { recordId: text(raw.recordId, "record ID") } : {}),
      ...(raw.pointer !== undefined
        ? { pointer: typeof raw.pointer === "string" ? raw.pointer : text(raw.pointer, "pointer") }
        : {}),
    };
    if (reference.pointer && !/^(?:\/(?:[^~]|~[01])*)*$/.test(reference.pointer))
      throw new Error("Invalid JSON pointer");
    if (item.kind === "record") {
      keys(item, ["id", "kind", "reference", "pointers"]);
      const pointers = item.pointers === undefined ? undefined : strings(item.pointers, "pointers");
      if (pointers?.some((pointer) => pointer !== "" && !/^(?:\/(?:[^~]|~[01])*)+$/.test(pointer)))
        throw new Error("Invalid JSON pointer");
      return { id, kind: "record", reference, ...(pointers ? { pointers } : {}) };
    }
    keys(item, ["id", "kind", "reference", "names", "selector", "view"]);
    if (item.names !== undefined && item.selector !== undefined)
      throw new Error("Choose ABI names or selector");
    if (item.view !== undefined && item.view !== "entries" && item.view !== "signatures")
      throw new Error("ABI view must be entries or signatures");
    return {
      id,
      kind: "abi",
      reference,
      view: item.view === "signatures" ? "signatures" : "entries",
      ...(item.names === undefined ? {} : { names: strings(item.names, "names") }),
      ...(item.selector === undefined ? {} : { selector: text(item.selector, "selector") }),
    };
  });
}

interface BatchItem {
  id: string;
  source?: string;
  reference?: KnowledgeReference;
  envelope?: JsonObject;
  pointerEnvelopes?: ContextMetadata["pointerEnvelopes"];
  data?: unknown;
  error?: { code: string; message: string; requiredChars?: number };
}
export interface ContextBatch {
  requestSha256: string;
  sources: Record<string, JsonObject>;
  items: BatchItem[];
  totalSelections: number;
  nextOffset: number | null;
  complete: boolean;
  hasErrors: boolean;
  evidenceVerification: "not-performed";
}

function intern(sources: Record<string, JsonObject>, value: JsonObject): string {
  const encoded = JSON.stringify(value);
  const existing = Object.entries(sources).find(([, source]) => JSON.stringify(source) === encoded);
  if (existing) return existing[0];
  const id = `s${Object.keys(sources).length}`;
  sources[id] = value;
  return id;
}

function knowledgeSource(
  sources: Record<string, JsonObject>,
  metadata: ContextMetadata,
): Pick<BatchItem, "source" | "reference" | "envelope" | "pointerEnvelopes"> {
  const module = intern(sources, {
    kind: "module",
    moduleId: metadata.reference.moduleId,
    envelope: metadata.moduleEnvelope,
  });
  const source = intern(sources, {
    kind: "resource",
    module,
    path: metadata.path,
    sha256: metadata.sha256,
    role: metadata.role,
    envelope: metadata.resourceEnvelope,
  });
  return {
    source,
    reference: metadata.reference,
    envelope: metadata.recordEnvelope ?? metadata.selectedEnvelope,
    ...(metadata.pointerEnvelopes?.length ? { pointerEnvelopes: metadata.pointerEnvelopes } : {}),
  };
}

async function select(
  root: string,
  selection: Selection,
  sources: Record<string, JsonObject>,
): Promise<BatchItem> {
  if (selection.kind === "record") {
    const { value, metadata } = await selectContext(root, selection.reference);
    const data = selection.pointers
      ? {
          fields: selection.pointers.map((pointer) => ({
            pointer,
            value: resolveJsonPointer(value, pointer),
            envelopes: contextPointerEnvelopes(value, pointer).filter(
              (entry) => entry.pointer !== "",
            ),
          })),
        }
      : { value };
    return { id: selection.id, ...knowledgeSource(sources, metadata), data };
  }
  if (selection.kind === "abi") {
    // Compute the canonical interface once so a multi-name request preserves every overload.
    const result = await contextAbi(root, selection.reference, undefined, selection.selector);
    const matches = result.matches.filter(
      (match) => !selection.names || selection.names.includes(String(match.entry.name)),
    );
    return {
      id: selection.id,
      ...knowledgeSource(sources, result),
      data: {
        matches:
          selection.view === "entries"
            ? matches
            : matches.map(({ entry, ...match }) => ({
                ...match,
                type: entry.type,
                stateMutability: entry.stateMutability,
              })),
        unmatchedNames:
          selection.names?.filter((name) => !matches.some((match) => match.entry.name === name)) ??
          [],
        interpretation: result.interpretation,
      },
    };
  }
  const raw = await readContextFile(root, selection.path);
  if (raw === undefined) throw new Error("Missing context file");
  let data: unknown;
  let imports: { kind: string; specifier: string }[] | undefined;
  if (selection.section !== undefined) {
    if (!/\.(?:md|mdx)$/.test(selection.path) && selection.path !== "docs/manifest")
      throw new Error("Section selection requires Markdown");
    data = contextSection(raw, selection.section);
  } else if (selection.symbol !== undefined) {
    const selected = (await import("./context-code.ts")).selectContextSymbol(
      selection.path,
      raw,
      selection.symbol,
    );
    data = { declarations: selected.declarations };
    imports = selected.imports;
  } else
    data = contextWindow(raw, {
      ...(selection.start !== undefined ? { start: selection.start } : {}),
      ...(selection.lines !== undefined ? { lines: selection.lines } : {}),
      maxChars: 30000,
    });
  const source = intern(sources, {
    kind: "file",
    path: selection.path,
    sha256: contextDigest(raw),
    authority: "file-owner",
    ...(imports ? { imports } : {}),
  });
  return { id: selection.id, source, data };
}

/** Bound the serialized response at selection boundaries; never cut a value, ABI or declaration. */
export async function contextBatch(
  root: string,
  input: unknown,
  options: {
    offset?: number;
    maxOutputChars?: number;
    onSelection?: (event: { id: string; outcome: string }) => void;
    onReads?: (metrics: {
      snapshotFiles: number;
      reusedReads: number;
      verificationReads: number;
    }) => void;
  } = {},
): Promise<ContextBatch> {
  const selections = parseContextSelections(input);
  const offset = options.offset ?? 0,
    budget = options.maxOutputChars ?? 24000;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= selections.length)
    throw new Error("Batch offset must select an existing item");
  if (!Number.isSafeInteger(budget) || budget < 2000 || budget > 60000)
    throw new Error("max-output-chars must be 2000..60000");
  const { value, snapshotFiles, reusedReads, verificationReads } = await withContextSnapshot(
    async () => {
      let result: ContextBatch = {
        requestSha256: contextDigest(JSON.stringify(selections)),
        sources: {},
        items: [],
        totalSelections: selections.length,
        nextOffset: null,
        complete: false,
        hasErrors: false,
        evidenceVerification: "not-performed",
      };
      for (let index = offset; index < selections.length; index++) {
        const selection = selections[index];
        if (!selection) throw new Error("Missing batch selection");
        const sources = { ...result.sources };
        let item: BatchItem;
        try {
          item = await select(root, selection, sources);
        } catch (error) {
          item = {
            id: selection.id,
            error: {
              code: error instanceof ContextSelectionError ? error.code : "SelectionFailed",
              message: error instanceof Error ? error.message : "Selection failed",
            },
          };
        }
        const candidate: ContextBatch = {
          ...result,
          sources: item.error ? result.sources : sources,
          items: [...result.items, item],
          hasErrors: result.hasErrors || Boolean(item.error),
          nextOffset: index + 1 < selections.length ? index + 1 : null,
        };
        candidate.complete = offset === 0 && candidate.nextOffset === null && !candidate.hasErrors;
        const size = JSON.stringify({ ok: !candidate.hasErrors, data: candidate }).length;
        if (size > budget) {
          if (result.items.length) {
            result.nextOffset = index;
            options.onSelection?.({ id: selection.id, outcome: "deferred-output-budget" });
            break;
          }
          result.items.push({
            id: selection.id,
            error: {
              code: "SelectionTooLarge",
              requiredChars: size,
              message:
                "Narrow this selection or increase max-output-chars; no partial value returned",
            },
          });
          result.hasErrors = true;
          result.nextOffset = index + 1 < selections.length ? index + 1 : null;
          options.onSelection?.({ id: selection.id, outcome: "selection-too-large" });
          break;
        }
        result = candidate;
        options.onSelection?.({ id: selection.id, outcome: item.error ? "failed" : "returned" });
      }
      return result;
    },
  );
  options.onReads?.({ snapshotFiles, reusedReads, verificationReads });
  return value;
}
