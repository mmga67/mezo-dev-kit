import { createNftApprovalReader, createNftApprovalWriter } from "@mezo-dev-kit/tokens";
import type {
  NftApprovalReaderConfig,
  NftApprovalScope,
  NftApprovalSnapshot,
} from "@mezo-dev-kit/tokens";
import type { ExecutionClient } from "@mezo-dev-kit/core";
import { parseAddress } from "@mezo-dev-kit/evm";
import type { ReviewTransaction } from "../setup.ts";
import { waitForConfirmation } from "../runtime/wait-for-confirmation.ts";
import { confirmationPolicy } from "../runtime/confirmation-policy.ts";

/** Revoke one selected NFT permission; a satisfied state requires no wallet call. */
export async function revokeNftApproval(
  config: NftApprovalReaderConfig & {
    readonly execution: ExecutionClient;
    readonly review: ReviewTransaction;
  },
  input: {
    readonly operationId: string;
    readonly account: `0x${string}`;
    readonly scope: NftApprovalScope;
  },
  polling = confirmationPolicy,
): Promise<NftApprovalSnapshot> {
  const before = await createNftApprovalReader(config).read(input);
  const writer = createNftApprovalWriter(config);
  const prepared = await writer.prepare({
    operationId: input.operationId,
    account: input.account,
    action:
      before.kind === "token"
        ? {
            kind: "token",
            tokenId: before.tokenId,
            approved: parseAddress(`0x${"0".repeat(40)}`),
            expectedApproved: before.approved,
          }
        : {
            kind: "operator",
            operator: before.operator,
            approved: false,
            expectedApproved: before.approved,
          },
  });
  if (prepared.state === "already-satisfied") return prepared.snapshot;
  const simulation = await writer.simulate(prepared);
  // The UI describes token-only versus collection-wide scope before resolving consent.
  await config.review(simulation);
  const submitted = await writer.submit(prepared, simulation);
  const confirmed = await waitForConfirmation(config.execution, submitted, polling);
  return (await writer.reconcile(prepared, confirmed)).outcome;
}
