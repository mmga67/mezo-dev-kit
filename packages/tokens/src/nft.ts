import { getNetwork } from "@mezo-dev-kit/chains";
import { resolveEvent, resolveOperation } from "@mezo-dev-kit/contracts";
import { getReceiptLogs, parseSubmissionRecord, verifyContractRuntime } from "@mezo-dev-kit/core";
import type {
  ExecutionClient,
  PreparedTransaction,
  SimulatedTransaction,
} from "@mezo-dev-kit/core";
import { createAbiCodec, parseAddress, parseHash32, parseUint } from "@mezo-dev-kit/evm";
import type { AbiValue } from "@mezo-dev-kit/evm";
import { TokenError } from "./tokens.ts";
import type {
  NftApprovalAction,
  NftApprovalReader,
  NftApprovalReaderConfig,
  NftApprovalScope,
  NftApprovalSnapshot,
  NftApprovalWriter,
  PreparedNftApproval,
} from "./nft-types.ts";

const codec = createAbiCodec();
const zero = parseAddress(`0x${"0".repeat(40)}`);
const contractId = "mezo-earn.cl-position-manager";
function requireInput(condition: unknown, message: string): asserts condition {
  if (!condition) throw new TokenError("InvalidInput", message);
}
function nonzero(value: unknown) {
  const address = parseAddress(value);
  requireInput(address !== zero, "nonzero NFT account/operator required");
  return address;
}
function selection(scope: NftApprovalScope): NftApprovalScope {
  requireInput(scope !== null && typeof scope === "object", "NFT scope required");
  if (scope.kind === "token") {
    const tokenId = parseUint(scope.tokenId);
    requireInput(tokenId > 0n, "positive CL position token ID required");
    return Object.freeze({ kind: "token", tokenId });
  }
  requireInput(scope.kind === "operator", "unknown NFT approval scope");
  return Object.freeze({ kind: "operator", operator: nonzero(scope.operator) });
}
function actionValue(value: NftApprovalAction): NftApprovalAction {
  const scope = selection(value);
  if (scope.kind === "token" && value.kind === "token")
    return Object.freeze({
      ...scope,
      approved: parseAddress(value.approved),
      expectedApproved: parseAddress(value.expectedApproved),
    });
  requireInput(
    scope.kind === "operator" &&
      value.kind === "operator" &&
      typeof value.approved === "boolean" &&
      typeof value.expectedApproved === "boolean",
    "operator approvals require booleans",
  );
  return Object.freeze({
    ...scope,
    approved: value.approved,
    expectedApproved: value.expectedApproved,
  });
}

/**
 * Inspect one explicit CL-manager NFT or collection operator at a coherent mainnet block.
 * Runtime and chain identity are verified on every read. This does not enumerate a wallet,
 * infer beneficial ownership, or verify an operator's economic purpose.
 */
export function createNftApprovalReader(
  config: NftApprovalReaderConfig,
): Readonly<NftApprovalReader> {
  requireInput(
    config.networkId === "mezo-mainnet" && config.contractId === contractId,
    "NFT approvals currently support only the mainnet CL position manager",
  );
  const network = getNetwork(config.networkId);
  const { registry, transport } = config;
  return Object.freeze({
    async read(input) {
      const account = nonzero(input.account),
        scope = selection(input.scope);
      if (scope.kind === "operator")
        requireInput(scope.operator !== account, "self operator is invalid");
      const blockNumber = parseUint(input.blockNumber ?? (await transport.getBlockNumber()));
      const block = await transport.getBlock(blockNumber);
      requireInput(block?.number === blockNumber, "NFT block unavailable");
      const coordinate = Object.freeze({
        networkId: network.id,
        chainId: network.evmChainId,
        blockNumber,
        blockHash: parseHash32(block.hash),
      });
      const contract = registry.resolve({ ...coordinate, contractId });
      await verifyContractRuntime({ contract, coordinate, transport });
      const call = async (functionName: string, args: readonly AbiValue[]) => {
        const functionAbi = contract.readAbi.find(
          (entry) => entry.type === "function" && entry.name === functionName,
        );
        requireInput(functionAbi, "NFT read ABI unavailable");
        return codec.decodeFunction(
          functionAbi,
          await transport.read({
            ...coordinate,
            contractId,
            address: contract.address,
            data: codec.encodeFunction(functionAbi, args),
          }),
        )[0];
      };
      let snapshot: NftApprovalSnapshot;
      if (scope.kind === "token") {
        const [owner, approved] = await Promise.all([
          call("ownerOf", [scope.tokenId]),
          call("getApproved", [scope.tokenId]),
        ]);
        snapshot = Object.freeze({
          contract,
          coordinate,
          account,
          ...scope,
          owner: nonzero(owner),
          approved: parseAddress(approved),
        });
      } else {
        const approved = await call("isApprovedForAll", [account, scope.operator]);
        requireInput(typeof approved === "boolean", "invalid operator approval result");
        snapshot = Object.freeze({ contract, coordinate, account, ...scope, approved });
      }
      const after = await transport.getBlock(blockNumber);
      requireInput(
        after?.number === blockNumber &&
          after.hash === coordinate.blockHash &&
          (await transport.getChainId()) === coordinate.chainId,
        "NFT read coordinate changed",
      );
      return snapshot;
    },
  } satisfies NftApprovalReader);
}

function checkSelection(snapshot: NftApprovalSnapshot, action: NftApprovalAction) {
  requireInput(
    snapshot.contract.contractId === contractId && snapshot.coordinate.networkId === "mezo-mainnet",
    "unsupported NFT target",
  );
  requireInput(snapshot.kind === action.kind, "NFT selection differs");
  if (snapshot.kind === "token" && action.kind === "token") {
    requireInput(snapshot.tokenId === action.tokenId, "NFT token differs");
    if (snapshot.owner !== snapshot.account)
      throw new TokenError("OwnerChanged", "account no longer owns this NFT");
    requireInput(action.approved !== snapshot.owner, "cannot approve current owner");
  } else if (snapshot.kind === "operator" && action.kind === "operator") {
    requireInput(
      snapshot.operator === action.operator && action.operator !== snapshot.account,
      "NFT operator differs or equals account",
    );
  }
}
function transaction(
  before: NftApprovalSnapshot,
  action: NftApprovalAction,
  operationId: string,
): Readonly<PreparedTransaction> {
  requireInput(typeof operationId === "string" && operationId.length > 0, "operationId required");
  checkSelection(before, action);
  const operation = resolveOperation({
    ...before.coordinate,
    contractId,
    functionName: action.kind === "token" ? "approve" : "setApprovalForAll",
    inputTypes: action.kind === "token" ? ["address", "uint256"] : ["address", "bool"],
  });
  requireInput(
    before.contract.address === operation.contract.address,
    "NFT target differs from registry",
  );
  return Object.freeze({
    operationId,
    contractId,
    coordinate: before.coordinate,
    from: before.account,
    to: operation.contract.address,
    value: 0n,
    data: codec.encodeFunction(
      operation.functionAbi,
      action.kind === "token"
        ? [action.approved, action.tokenId]
        : [action.operator, action.approved],
    ),
  });
}

/**
 * Create owner-only CL-manager approval and revocation operations over Core.
 * Per-token zero approval and collection-wide false approval are separate actions.
 * Already-satisfied results send nothing. Reconciliation checks both events and state;
 * later custody/approval changes in the receipt block can prevent reconciliation.
 */
export function createNftApprovalWriter(
  config: NftApprovalReaderConfig & {
    readonly execution: ExecutionClient;
  },
): Readonly<NftApprovalWriter> {
  const reader = createNftApprovalReader(config);
  const owned = new WeakSet<PreparedNftApproval>();
  const simulations = new WeakMap<SimulatedTransaction, PreparedNftApproval>();
  const assertOwned = (prepared: PreparedNftApproval) => {
    requireInput(owned.has(prepared), "prepare NFT approval with this writer");
  };
  return Object.freeze({
    async prepare(input) {
      const action = actionValue(input.action);
      const before = await reader.read({ account: input.account, scope: action });
      const call = transaction(before, action, input.operationId);
      if (before.approved === action.approved)
        return Object.freeze({ state: "already-satisfied" as const, snapshot: before });
      if (before.approved !== action.expectedApproved)
        throw new TokenError("StaleApproval", "NFT approval changed; review the current selection");
      const prepared = Object.freeze({
        state: "prepared" as const,
        before,
        action,
        transaction: call,
      });
      owned.add(prepared);
      return prepared;
    },
    async simulate(prepared) {
      assertOwned(prepared);
      const result = await config.execution.simulate(prepared.transaction);
      simulations.set(result, prepared);
      return result;
    },
    async submit(prepared, simulation) {
      assertOwned(prepared);
      requireInput(simulations.get(simulation) === prepared, "NFT simulation differs");
      return config.execution.submit(simulation, async () => {
        const fresh = await reader.read({
          account: prepared.before.account,
          scope: prepared.action,
        });
        checkSelection(fresh, prepared.action);
        if (fresh.approved !== prepared.before.approved)
          throw new TokenError("StaleApproval", "NFT approval changed before signing");
      });
    },
    async reconcile(prepared, value) {
      // Reconstruction is allowed after restart, but all retained intent fields must agree.
      const action = actionValue(prepared.action);
      const call = transaction(prepared.before, action, prepared.transaction.operationId);
      const record = parseSubmissionRecord(value);
      if (
        prepared.state !== "prepared" ||
        prepared.transaction.targetRole !== undefined ||
        prepared.transaction.contractId !== call.contractId ||
        prepared.transaction.to !== call.to ||
        prepared.transaction.from !== call.from ||
        prepared.transaction.value !== 0n ||
        prepared.transaction.data !== call.data ||
        record.operationId !== call.operationId ||
        record.contractId !== call.contractId ||
        record.targetRole !== undefined ||
        record.networkId !== call.coordinate.networkId ||
        record.call.from !== call.from ||
        record.call.to !== call.to ||
        record.call.data !== call.data ||
        BigInt(record.call.value) !== 0n ||
        BigInt(record.call.chainId) !== call.coordinate.chainId
      )
        throw new TokenError("ReconciliationMismatch", "NFT approval intent differs");
      const eventName = action.kind === "token" ? "Approval" : "ApprovalForAll";
      const event = resolveEvent({ ...call.coordinate, contractId, eventName });
      return config.execution.reconcile(record, async (receipt) => {
        const events = getReceiptLogs(receipt, call.to)
          .map((log) => codec.decodeEvent(event, log))
          .filter(
            (values) =>
              values !== null &&
              values[0] === call.from &&
              (action.kind === "token"
                ? values[2] === action.tokenId
                : values[1] === action.operator),
          );
        if (
          events.length !== 1 ||
          (action.kind === "token" ? events[0]?.[1] : events[0]?.[2]) !== action.approved
        )
          throw new TokenError("ReconciliationMismatch", "NFT approval event differs");
        const outcome = await reader.read({
          account: call.from,
          scope: action,
          blockNumber: receipt.blockNumber,
        });
        if (
          outcome.coordinate.blockHash !== receipt.blockHash ||
          outcome.approved !== action.approved ||
          (outcome.kind === "token" && outcome.owner !== call.from)
        )
          throw new TokenError(
            "ReconciliationMismatch",
            "NFT approval post-state or custody differs",
          );
        return outcome;
      });
    },
  } satisfies NftApprovalWriter);
}
