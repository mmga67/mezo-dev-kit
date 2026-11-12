import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { captureRefreshRecipe, proposeRefresh, verifyRefreshProposal } from "./refresh-recipe.ts";
import { promotionPath } from "./promotion-files.ts";
import { evidence } from "./refresh-sdk.ts";

const root = resolve(import.meta.dirname, "../..");
const [command, input, output, ...environmentNames] = process.argv.slice(2);
try {
  if (
    command === "capture" &&
    input &&
    output &&
    environmentNames.length >= 1 &&
    environmentNames.length <= 3
  ) {
    if (!output.startsWith("local/") || !output.endsWith(".json"))
      throw new Error("Output must be a new local/*.json review packet");
    const requests = environmentNames.map((name) => {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name) || !process.env[name])
        throw new Error("Missing provider URL environment variable");
      const request = evidence.createEvidenceHttpRequest({ url: process.env[name], fetch });
      return (input: { readonly method: string; readonly params: readonly unknown[] }) =>
        request({
          ...input,
          timeoutMs: 30_000,
          maxResponseBytes: 4 * 1024 * 1024,
          signal: new AbortController().signal,
        });
    });
    const path = await promotionPath(root, output);
    const capture = await captureRefreshRecipe(
      root,
      JSON.parse(await readFile(await promotionPath(root, input), "utf8")) as unknown,
      requests,
      () => new Date(),
    );
    await writeFile(path, proposeRefresh(capture), { flag: "wx" });
    process.stdout.write(
      `${JSON.stringify({ output, coverage: capture.coverage, attempts: capture.attempts.length, reviewStatus: capture.reviewStatus })}\n`,
    );
    if (capture.coverage !== "complete") process.exitCode = 1;
  } else if (command === "verify" && input && output && environmentNames.length === 0) {
    await verifyRefreshProposal(
      root,
      await readFile(await promotionPath(root, input), "utf8"),
      output,
      new Date(),
    );
    process.stdout.write(
      "Proposal digest, freshness and inputs match; qualified review and canonical import remain separate.\n",
    );
  } else
    throw new Error(
      "Usage: capture-refresh-recipe.ts capture <recipe.json> <local/packet.json> <RPC_URL_ENV> [ALTERNATE_RPC_URL_ENV] | verify <local/packet.json> <reviewed-sha256>",
    );
} catch {
  // Never echo input, URL, provider errors or environment values, including wrapped causes.
  process.stderr.write(
    "Refresh recipe failed. Check the documented input, build, provider variables and proposal constraints.\n",
  );
  process.exitCode = 1;
}
