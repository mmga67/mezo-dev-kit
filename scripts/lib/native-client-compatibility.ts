import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadKnowledgeReference } from "./knowledge-reference.ts";
import { object, objects, text } from "./json.ts";

/** Compare the captured client sources; a reported version is not engine attestation. */
export async function validateNativeClientCompatibility(root: string): Promise<{
  digest: string;
  reportedVersionPrefixes: string[];
}> {
  const digest = createHash("sha256");
  async function load(reference: unknown, expected?: unknown) {
    const resource = await loadKnowledgeReference(root, reference);
    const bytes = await readFile(resource.path);
    if (expected !== undefined)
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected);
    digest.update(bytes);
    return object(resource.value, "Native client evidence");
  }
  const profile = await load({
    moduleId: "workflows/bridges",
    resourceId: "native-client-v13-0-1-compatibility",
  });
  assert.equal(profile.status, "verified");
  assert.equal(profile.supportStatus, "proposed");
  assert.equal(profile.reviewStatus, "pending-qualified-review");
  const base = await load(profile.baseQualificationReference);
  const old = await load(profile.previousSourceReference);
  const current = await load(profile.sourceReference, profile.sourceSha256);
  assert.equal(old.commit, profile.previousCommit);
  assert.equal(current.previousCommit, old.commit);
  assert.equal(current.commit, profile.commit);
  const baseClient = object(base.client, "base client");
  assert.equal(baseClient.commit, old.commit);
  const previousFiles = object(old.files, "previous files");
  const files = objects(current.files, "current files");
  const paths = Object.keys(previousFiles).filter(
    (path) => !path.startsWith("cosmos-sdk-") && !path.startsWith("cometbft-"),
  );
  assert.equal(files.length, paths.length);
  assert.equal(new Set(files.map((f) => f.path)).size, files.length);
  for (const path of paths) {
    const before = text(object(previousFiles[path], path).content, "previous source");
    const file = files.find((f) => f.path === path);
    assert(file, `Missing current source ${path}`);
    const after = text(file.content, "current source");
    assert.equal(createHash("sha256").update(after).digest("hex"), file.sha256);
    if (path === "go.mod") {
      const toolchain = `toolchain ${text(profile.toolchain, "toolchain")}`;
      assert.equal(after.split("\n").filter((line) => line === toolchain).length, 1);
      assert.equal(after.replace(`${toolchain}\n\n`, ""), before, "Native dependencies changed");
    } else assert.equal(after, before, `Native source changed: ${path}`);
  }
  const prefix = text(profile.reportedVersionPrefix, "version prefix");
  assert.match(prefix, /^Mezod\/\d+\.\d+\.\d+\/$/);
  return {
    digest: digest.digest("hex"),
    reportedVersionPrefixes: [text(baseClient.reportedVersionPrefix, "base version"), prefix],
  };
}
