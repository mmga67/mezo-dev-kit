/** Small public capabilities must not pull the canonical deployment/ABI catalog into an app. */
export const SDK_BUNDLE_BUDGETS = [
  {
    name: "savings-calculation",
    code: 'export { calculateSavingsYield } from "@mezo-dev-kit/musd-savings";',
    maxBytes: 4096,
    maxGzip: 1536,
  },
  {
    name: "rpc-adapter",
    code: 'export { createRpcTransport } from "@mezo-dev-kit/core";',
    maxBytes: 32768,
    maxGzip: 10240,
  },
  {
    name: "contract-id",
    code: 'export { isContractId } from "@mezo-dev-kit/contracts";',
    maxBytes: 8192,
    maxGzip: 2048,
  },
  {
    name: "injected-read-client",
    code: 'export { createCoreReadClient } from "@mezo-dev-kit/core";',
    maxBytes: 32768,
    maxGzip: 10240,
  },
] as const;
