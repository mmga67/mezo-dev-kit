import ts from "typescript";
import { lstat, readdir } from "node:fs/promises";
import { dirname, extname, relative, resolve } from "node:path";
import { assertContextPath, contextDigest, readContextFile } from "./context-files.ts";
import { object, parseJson } from "./json.ts";

interface CodeDeclaration {
  name: string;
  kind: string;
  exported: boolean;
  start: number;
  end: number;
  signature: string;
  preview: boolean;
  content: string;
}

interface CodeNavigation {
  path: string;
  results: (Omit<CodeDeclaration, "content"> & { path: string })[];
  sources: Record<string, unknown>;
  packages: Record<string, unknown>;
  totalMatches: number;
  nextOffset: number | null;
  complete: boolean;
  coverage: { files: number; kind: string };
}

/** Syntax navigation only: exports/imports are declarations, not resolved runtime support. */
export function contextDeclarations(
  path: string,
  raw: string,
): { declarations: CodeDeclaration[]; imports: { kind: string; specifier: string }[] } {
  if (!/\.tsx?$/.test(path)) throw new Error("Symbol selection requires a TypeScript or TSX file");
  if (Buffer.byteLength(raw) > 1024 * 1024)
    throw new Error("Code file exceeds 1 MiB; use a bounded line read");
  const source = ts.createSourceFile(
    path,
    raw,
    ts.ScriptTarget.Latest,
    true,
    extname(path) === ".tsx" ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const declarations: CodeDeclaration[] = [];
  const imports: { kind: string; specifier: string }[] = [];
  const add = (node: ts.Node, name: string, exported: boolean) => {
    const start = node.getStart(source);
    let signatureEnd = node.end;
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isConstructorDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node)) &&
      node.body
    )
      signatureEnd = node.body.getStart(source);
    if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node))
      signatureEnd = node.members.pos;
    const signature = raw.slice(start, signatureEnd).trim();
    declarations.push({
      name,
      kind: ts.SyntaxKind[node.kind],
      exported,
      start: source.getLineAndCharacterOfPosition(start).line + 1,
      end: source.getLineAndCharacterOfPosition(node.end).line + 1,
      signature: signature.slice(0, 360),
      preview: signature.length > 360,
      content: raw.slice(start, node.end),
    });
  };
  for (const node of source.statements) {
    const exported =
      ts.canHaveModifiers(node) &&
      (ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ??
        false);
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      imports.push({
        kind: ts.isImportDeclaration(node) ? "import" : "re-export",
        specifier: node.moduleSpecifier.text,
      });
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations)
        add(node, declaration.name.getText(source), exported);
    } else if (
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      const name = node.name?.text ?? "default";
      add(node, name, exported);
      if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        for (const member of node.members) {
          if (member.name) add(member, `${name}.${member.name.getText(source)}`, exported);
        }
      }
    }
  }
  return { declarations, imports };
}

export function selectContextSymbol(
  path: string,
  raw: string,
  name: string,
): {
  declarations: Omit<CodeDeclaration, "signature" | "preview">[];
  imports: { kind: string; specifier: string }[];
} {
  const parsed = contextDeclarations(path, raw);
  const declarations = parsed.declarations.filter((declaration) => declaration.name === name);
  if (!declarations.length)
    throw new Error(`No exact symbol ${JSON.stringify(name)}; use code to discover declarations`);
  return {
    declarations: declarations.map(({ name, kind, exported, start, end, content }) => ({
      name,
      kind,
      exported,
      start,
      end,
      content,
    })),
    imports: parsed.imports,
  };
}

export async function contextCode(
  root: string,
  path: string,
  options: { query?: string; offset?: number; limit?: number } = {},
): Promise<CodeNavigation> {
  assertContextPath(path);
  // Check every ancestor before directory traversal, including the selected directory.
  let current = resolve(root);
  for (const part of path.split("/")) {
    current = resolve(current, part);
    if ((await lstat(current)).isSymbolicLink()) throw new Error("Code scope contains a symlink");
  }
  const files: string[] = [];
  let visited = 0;
  const walk = async (selected: string): Promise<void> => {
    if (++visited > 2000) throw new Error("Code scope exceeds 2000 paths; choose a narrower path");
    const info = await lstat(resolve(root, selected));
    if (info.isSymbolicLink()) throw new Error(`Code scope contains a symlink: ${selected}`);
    if (info.isDirectory()) {
      for (const entry of (await readdir(resolve(root, selected))).sort()) {
        if (entry.startsWith(".") || ["node_modules", "dist", "coverage"].includes(entry)) continue;
        await walk(`${selected}/${entry}`);
      }
    } else if (/\.tsx?$/.test(selected)) {
      if (files.length >= 200)
        throw new Error("Code scope exceeds 200 files; choose a narrower path");
      files.push(selected);
    }
  };
  await walk(path);
  const offset = options.offset ?? 0,
    limit = options.limit ?? 8;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 30
  )
    throw new Error("Use offset >= 0 and limit 1..30");
  if (options.query !== undefined && (!options.query.trim() || options.query.length > 300))
    throw new Error("Code query must contain 1..300 characters");
  const query = options.query?.toLowerCase();
  const matches = [];
  const sources: Record<string, unknown> = {};
  for (const file of files) {
    assertContextPath(file);
    const raw = await readContextFile(root, file);
    if (raw === undefined) throw new Error(`Missing code file: ${file}`);
    const parsed = contextDeclarations(file, raw);
    sources[file] = { sha256: contextDigest(raw), imports: parsed.imports };
    for (const { name, kind, exported, start, end, signature, preview } of parsed.declarations) {
      const declaration = { name, kind, exported, start, end, signature, preview };
      if (!query || declaration.name.toLowerCase().includes(query))
        matches.push({ path: file, ...declaration });
    }
  }
  matches.sort(
    (a, b) =>
      Number(b.name.toLowerCase() === query) - Number(a.name.toLowerCase() === query) ||
      a.path.localeCompare(b.path) ||
      a.start - b.start,
  );
  const selected = matches.slice(offset, offset + limit);
  const packages: Record<string, unknown> = {};
  for (const file of new Set(selected.map((entry) => entry.path))) {
    let directory = dirname(file);
    while (directory !== ".") {
      const raw = await readContextFile(root, `${directory}/package.json`, true);
      if (raw !== undefined) {
        const manifest = object(parseJson(raw, "package manifest"), "package manifest");
        packages[`${directory}/package.json`] = {
          sha256: contextDigest(raw),
          name: manifest.name,
          exports: manifest.exports,
        };
        break;
      }
      directory = dirname(directory);
    }
  }
  return {
    path: relative(root, resolve(root, path)),
    results: selected,
    sources: Object.fromEntries(
      [...new Set(selected.map((entry) => entry.path))].map((file) => [file, sources[file]]),
    ),
    packages,
    totalMatches: matches.length,
    nextOffset: offset + limit < matches.length ? offset + limit : null,
    complete: offset === 0 && matches.length <= limit,
    coverage: {
      files: files.length,
      kind: "TypeScript syntax declarations and static import/re-export specifiers; not typechecking, resolved dependency closure or proof of public API support",
    },
  };
}
