# Core reads and execution

`@mezo-dev-kit/core` coordinates contract reads, explicit transaction execution, and bounded event scans. It checks shared chain and transaction conditions while protocol packages interpret values and outcomes.

## Start here

For a separate application, use the [standalone project setup](../../docs/guides/MDK_CLI.md#guided-setup)
to obtain a matching private package set. Contributors can build this checkout
with the [SDK setup guide](../../docs/guides/SDK_DEVELOPMENT.md).

Start with [`createRpcTransport`](REFERENCE.md#createrpctransport) and pass the
result to a domain reader or `createCoreReadClient`; neither requires a signer.
The [Core client example](../../examples/core/README.md) shows a focused workflow,
and the [API reference](REFERENCE.md) covers exact inputs, results and failures.

## Choose a client

| Task                                                         | Start with                                               |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| Read several contracts at one block                          | `createCoreReadClient`                                   |
| Prepare, simulate, submit, and track an explicit transaction | `createExecutionClient`                                  |
| Adapt an application-owned RPC request function              | `createRpcTransport` and, for signing, `createRpcSigner` |
| Scan a bounded event range and resume from a checkpoint      | `createEventScanner`                                     |

Applications supply the transport and its timeouts/cancellation policy.
The standard transport caps provider requests at eight by default; tune
`maxConcurrentRequests` for the endpoint. Generic coherent reads also run in
groups of eight, configurable with `maxConcurrentReads`. See
[request scheduling](REFERENCE.md#rpc-requests-and-application-policy) for
queued block lookup sharing and cancellation.
Execution also requires an explicit signer, confirmation policy, and submission
store. The [transport contract](REFERENCE.md#implementing-the-transport) explains
how every request preserves its chain, block number, and hash.

## Handle results explicitly

Required read failures reject the logical read. Optional failures return
`unavailable`; raw values remain `unknown` until the owning protocol decodes
and validates them. Never display an unavailable value as zero.

Save the intent and submission record for each transaction, including each
[token approval](../tokens/README.md). If the wallet or RPC connection drops,
inspect the existing submission before retrying. When you have a hash, use it
to find the confirmed receipt. Then use the protocol package to check whether
the action produced the result the user agreed to.

## Scope

Core is a private workspace package. Execution currently supports explicitly
selected EOAs without delegated code; smart-account integration is outside its
API. It selects no provider, stores no credentials, and supplies no wallet UI.
Protocol packages retain their own verification and release boundaries.

[Event scan coverage](REFERENCE.md#bounded-event-scanning) describes the checked
query range. Applications own checkpoint persistence; a complete scan does not
prove a protocol action or cross-chain delivery completed.

## Development

Start reading source at [the public entrypoint](src/index.ts). Follow
[read-client.ts](src/read-client.ts) for coherent reads,
[execution.ts](src/execution.ts) and [its types](src/execution-types.ts) for
submission and observation, [rpc.ts](src/rpc.ts) for adapters, and
[events.ts](src/events.ts) for bounded scans. Matching behavior tests live in
[`test/`](test/).

[`src/internal/proof/`](src/internal/proof/) retains the original combined
client and knowledge-derived lifecycle model for `test/core.test.ts`.
It is not a public client or part of the built entrypoint. Its generator and
tests remain maintained independently of the current read/execution API.

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/core check
```

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
