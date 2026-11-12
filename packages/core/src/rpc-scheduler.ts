import type { RpcRequest } from "./rpc.ts";

interface PendingRequest {
  readonly input: Parameters<RpcRequest>[0];
  readonly promise: Promise<unknown>;
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: unknown) => void;
  readonly blockKey: string | undefined;
  readonly abort: () => void;
}

/** Owns queued read RPCs; provider calls and all rejections are handled by run(). */
export function scheduleRpcRequests(
  request: RpcRequest,
  concurrency: number,
  signal?: AbortSignal,
): RpcRequest {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throw new TypeError("RPC request concurrency must be a positive safe integer");
  const queue: PendingRequest[] = [];
  const blocks = new Map<string, PendingRequest>();
  let active = 0,
    scheduled = false;
  function forgetBlock(entry: PendingRequest): void {
    if (entry.blockKey !== undefined && blocks.get(entry.blockKey) === entry)
      blocks.delete(entry.blockKey);
  }
  function pump(): void {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      while (active < concurrency && queue.length > 0) {
        const entry = queue.shift()!;
        // Remove before dispatch: a later guard must not join an earlier RPC.
        forgetBlock(entry);
        active++;
        run(entry).catch(entry.reject);
      }
    });
  }
  async function run(entry: PendingRequest): Promise<void> {
    try {
      signal?.throwIfAborted();
      const value = await request(entry.input);
      signal?.throwIfAborted();
      entry.resolve(value);
    } catch (cause) {
      entry.reject(cause);
    } finally {
      signal?.removeEventListener("abort", entry.abort);
      active--;
      pump();
    }
  }
  return async (input) => {
    signal?.throwIfAborted();
    // Only identical block lookups share a not-yet-started call. Never cache
    // state, nonce, simulation, receipt, in-flight or completed provider results.
    const blockKey =
      input.method === "eth_getBlockByNumber" ? JSON.stringify(input.params) : undefined;
    const existing = blockKey === undefined ? undefined : blocks.get(blockKey);
    if (existing) return existing.promise;
    let resolve!: PendingRequest["resolve"], reject!: PendingRequest["reject"];
    const promise = new Promise<unknown>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const entry: PendingRequest = {
      input,
      promise,
      resolve,
      reject,
      blockKey,
      abort: () => {
        const index = queue.indexOf(entry);
        if (index !== -1) queue.splice(index, 1);
        forgetBlock(entry);
        signal?.removeEventListener("abort", entry.abort);
        reject(signal?.reason);
      },
    };
    queue.push(entry);
    if (blockKey !== undefined) blocks.set(blockKey, entry);
    signal?.addEventListener("abort", entry.abort, { once: true });
    pump();
    return promise;
  };
}
