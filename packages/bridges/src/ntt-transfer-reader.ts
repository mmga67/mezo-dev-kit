import { sha256 } from "@mezo-dev-kit/evm";
import { getNetwork } from "@mezo-dev-kit/chains";
import { getTokenInterface, resolveContract } from "@mezo-dev-kit/contracts";
import type { ContractAbiEntry, ContractId } from "@mezo-dev-kit/contracts";
import { verifyContractRuntime } from "@mezo-dev-kit/core";
import type { ExecutionTargetResolver, ReadCoordinate } from "@mezo-dev-kit/core";
import {
  createAbiCodec,
  parseAddress,
  parseHash32,
  parseHexData,
  parseUint,
} from "@mezo-dev-kit/evm";
import type { AbiValue, Address, Hash32 } from "@mezo-dev-kit/evm";
import { NTT_ROUTES } from "./model.generated.ts";
import type {
  NttEndpointSnapshot,
  NttTransferErrorCode,
  NttTransferReader,
  NttTransferReaderConfig,
  NttTransferTransport,
} from "./ntt-transfer-types.ts";

/**
 * Typed bridges failure. Branch on code rather than parsing the message.
 * Errors from other injected or foundational boundaries can propagate independently.
 */
export class NttTransferError extends Error {
  override readonly name = "NttTransferError";
  readonly code: NttTransferErrorCode;
  constructor(code: NttTransferErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
  }
}
export function nttRequire(
  condition: unknown,
  code: NttTransferErrorCode,
  message: string,
): asserts condition {
  if (!condition) throw new NttTransferError(code, message);
}
export function nttAddress(value: unknown): Address {
  const result = parseAddress(value);
  nttRequire(
    result !== `0x${"0".repeat(40)}`,
    "InvalidInput",
    "zero address is not an NTT recipient or account",
  );
  return result;
}
export function wormholeAddress(address: Address): Hash32 {
  return parseHash32(`0x${"0".repeat(24)}${address.slice(2)}`);
}
function array(value: unknown, length?: number): readonly unknown[] {
  nttRequire(
    Array.isArray(value) && (length === undefined || value.length === length),
    "InvalidConfiguration",
    "unexpected NTT array shape",
  );
  return value;
}
function bool(value: unknown): boolean {
  nttRequire(typeof value === "boolean", "InvalidConfiguration", "expected NTT boolean");
  return value;
}
export function nttTrimAmount(
  amount: bigint,
  sourceDecimals: number,
  destinationDecimals: number,
): Readonly<{
  trimmedAmount: bigint;
  trimmedDecimals: number;
  packedAmount: bigint;
  destinationAmount: bigint;
}> {
  parseUint(amount);
  nttRequire(
    Number.isInteger(sourceDecimals) &&
      Number.isInteger(destinationDecimals) &&
      sourceDecimals >= 0 &&
      sourceDecimals <= 77 &&
      destinationDecimals >= 0 &&
      destinationDecimals <= 77 &&
      amount > 0n,
    "InvalidInput",
    "positive amount and bounded decimal precisions required",
  );
  const decimals = Math.min(8, sourceDecimals, destinationDecimals);
  const divisor = 10n ** BigInt(sourceDecimals - decimals);
  nttRequire(amount % divisor === 0n, "AmountHasDust", "NTT rejects amounts with trimming dust");
  const trimmed = parseUint(amount / divisor, 64);
  const destinationAmount = parseUint(trimmed * 10n ** BigInt(destinationDecimals - decimals));
  return Object.freeze({
    trimmedAmount: trimmed,
    trimmedDecimals: decimals,
    packedAmount: (trimmed << 8n) | BigInt(decimals),
    destinationAmount,
  });
}
const codec = createAbiCodec();
/** Verify only the source token role required by Core's separate approval transaction. */
export function createNttTokenTargetResolver(
  config: Pick<NttTransferReaderConfig, "routeId" | "sourceTransport">,
): ExecutionTargetResolver {
  const route = NTT_ROUTES.find((r) => r.id === config.routeId);
  nttRequire(route, "UnknownRoute", "unknown NTT token approval route");
  const endpoint = route.source,
    transport = config.sourceTransport;
  return async ({ contractId, role, coordinate }) => {
    nttRequire(
      contractId === endpoint.managerId &&
        role === "ntt-source-token" &&
        coordinate.networkId === endpoint.networkId,
      "InvalidInput",
      "NTT source token role or network differs",
    );
    const contract = resolveContract({
      contractId,
      networkId: endpoint.networkId,
      blockNumber: coordinate.blockNumber,
    });
    await verifyContractRuntime({ contract, transport, coordinate });
    const token = parseAddress(
      (
        await nttRead(
          transport,
          coordinate,
          contractId,
          parseAddress(contract.address),
          contract.readAbi,
          "token",
        )
      )[0],
    );
    nttRequire(
      token === parseAddress(endpoint.token),
      "InvalidConfiguration",
      "NTT approval token differs from representation",
    );
    const code = parseHexData(await transport.getCode(token, coordinate));
    nttRequire(
      sha256(code).slice(2) === endpoint.tokenCodeSha256,
      "RuntimeMismatch",
      "NTT approval token runtime differs",
    );
    await nttCheckAnchor(transport, coordinate);
    return token;
  };
}
export async function nttRead(
  transport: NttTransferTransport,
  coordinate: ReadCoordinate,
  contractId: ContractId,
  address: Address,
  abi: readonly ContractAbiEntry[],
  name: string,
  args: readonly AbiValue[] = [],
  signal?: AbortSignal,
): Promise<readonly AbiValue[]> {
  signal?.throwIfAborted();
  const entries = abi.filter((e) => e.type === "function" && e.name === name);
  nttRequire(
    entries.length === 1 && entries[0],
    "InvalidConfiguration",
    "NTT read interface is missing or ambiguous",
  );
  try {
    const raw = await transport.read({
      ...coordinate,
      contractId,
      address,
      data: codec.encodeFunction(entries[0], args),
    });
    signal?.throwIfAborted();
    return codec.decodeFunction(entries[0], raw);
  } catch (cause) {
    signal?.throwIfAborted();
    throw new NttTransferError("TransportFailure", `NTT ${name} read failed`, { cause });
  }
}
type Endpoint = (typeof NTT_ROUTES)[number]["source" | "destination"];
export async function nttCoordinate(
  endpoint: Endpoint,
  transport: NttTransferTransport,
  number: bigint | undefined,
  maxAge: bigint,
  signal?: AbortSignal,
): Promise<Readonly<ReadCoordinate>> {
  signal?.throwIfAborted();
  const network = getNetwork(endpoint.networkId);
  nttRequire(
    parseUint(await transport.getChainId()) === network.evmChainId,
    "ChainMismatch",
    "NTT transport network differs",
  );
  signal?.throwIfAborted();
  const head = parseUint(await transport.getBlockNumber());
  const blockNumber = number === undefined ? head : parseUint(number);
  nttRequire(
    head >= blockNumber && head - blockNumber <= maxAge,
    "StaleQuote",
    "NTT read block is outside the age bound",
  );
  signal?.throwIfAborted();
  const block = await transport.getBlock(blockNumber);
  nttRequire(
    block && parseUint(block.number) === blockNumber,
    "ReorgDetected",
    "NTT read block unavailable",
  );
  return Object.freeze({
    networkId: network.id,
    chainId: network.evmChainId,
    blockNumber,
    blockHash: parseHash32(block.hash),
  });
}
export async function nttCheckAnchor(
  transport: NttTransferTransport,
  coordinate: ReadCoordinate,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  nttRequire(
    parseUint(await transport.getChainId()) === coordinate.chainId,
    "ChainMismatch",
    "NTT transport changed network",
  );
  signal?.throwIfAborted();
  const block = await transport.getBlock(coordinate.blockNumber);
  nttRequire(
    block &&
      parseUint(block.number) === coordinate.blockNumber &&
      parseHash32(block.hash) === coordinate.blockHash,
    "ReorgDetected",
    "NTT read block changed",
  );
}
export async function nttTokenRuntime(
  transport: NttTransferTransport,
  coordinate: ReadCoordinate,
  endpoint: (typeof NTT_ROUTES)[number]["source"],
): Promise<void> {
  const code = parseHexData(await transport.getCode(parseAddress(endpoint.token), coordinate));
  nttRequire(
    sha256(code).slice(2) === endpoint.tokenCodeSha256,
    "RuntimeMismatch",
    "NTT token runtime differs",
  );
}
export async function nttEndpoint(
  endpoint: Endpoint,
  peer: Endpoint,
  transport: NttTransferTransport,
  coordinate: ReadCoordinate,
  signal?: AbortSignal,
): Promise<Readonly<NttEndpointSnapshot>> {
  signal?.throwIfAborted();
  const manager = resolveContract({
    contractId: endpoint.managerId,
    networkId: endpoint.networkId,
    blockNumber: coordinate.blockNumber,
  });
  const transceiver = resolveContract({
    contractId: endpoint.transceiverId,
    networkId: endpoint.networkId,
    blockNumber: coordinate.blockNumber,
  });
  // Both remote identities must resolve at that remote chain's own coordinate (checked by the caller).
  const token = parseAddress(endpoint.token);
  await Promise.all(
    [manager, transceiver].map(async (contract) => {
      signal?.throwIfAborted();
      try {
        await verifyContractRuntime({ transport, contract, coordinate });
      } catch (cause) {
        signal?.throwIfAborted();
        throw new NttTransferError("RuntimeMismatch", "NTT registered runtime differs", { cause });
      }
    }),
  );
  signal?.throwIfAborted();
  const tokenCode = parseHexData(await transport.getCode(token, coordinate));
  nttRequire(
    sha256(tokenCode).slice(2) === endpoint.tokenCodeSha256,
    "RuntimeMismatch",
    "NTT token runtime differs from the captured representation",
  );
  const m = async (name: string, args: readonly AbiValue[] = []) =>
    nttRead(
      transport,
      coordinate,
      endpoint.managerId,
      parseAddress(manager.address),
      manager.readAbi,
      name,
      args,
      signal,
    );
  const t = async (name: string, args: readonly AbiValue[] = []) =>
    nttRead(
      transport,
      coordinate,
      endpoint.transceiverId,
      parseAddress(transceiver.address),
      transceiver.readAbi,
      name,
      args,
      signal,
    );
  const [managerToken, managerMode, managerChain] = await Promise.all([
    m("token"),
    m("mode"),
    m("chainId"),
  ]);
  nttRequire(
    parseAddress(managerToken[0]) === token &&
      parseUint(managerMode[0], 8) === BigInt(endpoint.mode) &&
      parseUint(managerChain[0], 16) === BigInt(endpoint.wormholeChainId),
    "InvalidConfiguration",
    "NTT token, mode or Wormhole chain differs",
  );
  const [managerDecimals, tokenDecimals] = await Promise.all([
    m("tokenDecimals"),
    nttRead(
      transport,
      coordinate,
      endpoint.managerId,
      token,
      getTokenInterface(),
      "decimals",
      [],
      signal,
    ),
  ]);
  nttRequire(
    parseUint(managerDecimals[0], 8) === BigInt(endpoint.decimals) &&
      parseUint(tokenDecimals[0], 8) === BigInt(endpoint.decimals),
    "InvalidConfiguration",
    "NTT token decimals differ",
  );
  nttRequire(
    parseUint((await m("getThreshold"))[0], 8) === 1n,
    "InvalidConfiguration",
    "NTT profile requires exactly one attesting transceiver",
  );
  for (const permission of endpoint.tokenPermissionAbi) {
    nttRequire(
      bool(
        (
          await nttRead(
            transport,
            coordinate,
            endpoint.managerId,
            token,
            endpoint.tokenPermissionAbi,
            permission.name,
            [parseAddress(manager.address)],
            signal,
          )
        )[0],
      ),
      "InvalidConfiguration",
      "NTT manager token mint/burn permission is missing",
    );
  }
  const [enabledValues, infoValues] = await Promise.all([
    m("getTransceivers"),
    m("getTransceiverInfo"),
  ]);
  const enabled = array(enabledValues[0], 1);
  const info = array(array(infoValues[0], 1)[0], 3);
  nttRequire(
    parseAddress(enabled[0]) === transceiver.address && bool(info[0]) && bool(info[1]),
    "InvalidConfiguration",
    "NTT enabled transceiver differs",
  );
  const transceiverIndex = parseUint(info[2], 8);
  const [transceiverManager, transceiverToken] = await Promise.all([
    t("nttManager"),
    t("getNttManagerToken"),
  ]);
  nttRequire(
    parseAddress(transceiverManager[0]) === manager.address &&
      parseAddress(transceiverToken[0]) === token,
    "InvalidConfiguration",
    "NTT transceiver manager/token binding differs",
  );
  const remote = array((await m("getPeer", [BigInt(peer.wormholeChainId)]))[0], 2);
  nttRequire(
    parseUint(remote[1], 8) === BigInt(peer.decimals),
    "InvalidConfiguration",
    "NTT peer decimals differ",
  );
  const [timestamp, managerPaused, transceiverPaused, outboundCapacity, inboundCapacity] =
    await Promise.all([
      transport.getBlockTimestamp(coordinate),
      m("isPaused"),
      t("isPaused"),
      m("getCurrentOutboundCapacity"),
      m("getCurrentInboundCapacity", [BigInt(peer.wormholeChainId)]),
    ]);
  const [rateLimitDuration, nextSequence, standardRelaying, specialRelaying, evmChain] =
    await Promise.all([
      m("rateLimitDuration"),
      m("nextMessageSequence"),
      t("isWormholeRelayingEnabled", [BigInt(peer.wormholeChainId)]),
      t("isSpecialRelayingEnabled", [BigInt(peer.wormholeChainId)]),
      t("isWormholeEvmChain", [BigInt(peer.wormholeChainId)]),
    ]);
  const snapshot = Object.freeze({
    coordinate,
    timestamp: parseUint(timestamp),
    manager: parseAddress(manager.address),
    transceiver: parseAddress(transceiver.address),
    token,
    decimals: endpoint.decimals,
    mode: endpoint.mode === 0 ? ("locking" as const) : ("burning" as const),
    managerPaused: bool(managerPaused[0]),
    transceiverPaused: bool(transceiverPaused[0]),
    transceiverIndex,
    outboundCapacity: parseUint(outboundCapacity[0]),
    inboundCapacity: parseUint(inboundCapacity[0]),
    rateLimitDuration: parseUint(rateLimitDuration[0], 64),
    nextSequence: parseUint(nextSequence[0], 64),
    standardRelayingEnabled: bool(standardRelaying[0]),
    specialRelayingEnabled: bool(specialRelaying[0]),
    wormholeEvmChain: bool(evmChain[0]),
  });
  return snapshot;
}
/**
 * Create current-state inspection and quoting for one explicit token-specific NTT route.
 *
 * @remarks
 * Methods verify both endpoints, runtime, peers, token precision, capacity and fees
 * at separate chain coordinates. Dust that cannot survive NTT trimming is rejected.
 * No wallet is used. A quote does not prove future destination delivery.
 */
export function createNttTransferReader(
  config: NttTransferReaderConfig,
): Readonly<NttTransferReader> {
  const route = NTT_ROUTES.find((r) => r.id === config.routeId);
  nttRequire(route, "UnknownRoute", "unknown NTT route");
  const { sourceTransport, destinationTransport } = config;
  return Object.freeze<NttTransferReader>({
    async quote(input) {
      const account = nttAddress(input.account),
        recipient = nttAddress(input.recipient),
        refundRecipient = nttAddress(input.refundRecipient);
      const amount = parseUint(input.amount),
        maxNativeFee = parseUint(input.maxNativeFee),
        maxSourceAgeBlocks = parseUint(input.maxSourceAgeBlocks),
        maxDestinationAgeBlocks = parseUint(input.maxDestinationAgeBlocks),
        shouldQueue = input.shouldQueue;
      nttRequire(
        typeof shouldQueue === "boolean",
        "InvalidInput",
        "explicit outbound queue consent required",
      );
      const trimmed = nttTrimAmount(amount, route.source.decimals, route.destination.decimals);
      const sourceNumber =
          input.sourceBlockNumber === undefined ? undefined : parseUint(input.sourceBlockNumber),
        destinationNumber =
          input.destinationBlockNumber === undefined
            ? undefined
            : parseUint(input.destinationBlockNumber),
        signal = input.signal;
      const [sourceCoordinate, destinationCoordinate] = await Promise.all([
        nttCoordinate(route.source, sourceTransport, sourceNumber, maxSourceAgeBlocks, signal),
        nttCoordinate(
          route.destination,
          destinationTransport,
          destinationNumber,
          maxDestinationAgeBlocks,
          signal,
        ),
      ]);
      const [source, destination] = await Promise.all([
        nttEndpoint(route.source, route.destination, sourceTransport, sourceCoordinate, signal),
        nttEndpoint(
          route.destination,
          route.source,
          destinationTransport,
          destinationCoordinate,
          signal,
        ),
      ]);
      for (const [endpoint, remote, transport, side, other] of [
        [route.source, route.destination, sourceTransport, source, destination],
        [route.destination, route.source, destinationTransport, destination, source],
      ] as const) {
        const manager = resolveContract({
          contractId: endpoint.managerId,
          networkId: endpoint.networkId,
          blockNumber: side.coordinate.blockNumber,
        });
        const transceiver = resolveContract({
          contractId: endpoint.transceiverId,
          networkId: endpoint.networkId,
          blockNumber: side.coordinate.blockNumber,
        });
        const peer = array(
          (
            await nttRead(
              transport,
              side.coordinate,
              endpoint.managerId,
              side.manager,
              manager.readAbi,
              "getPeer",
              [BigInt(remote.wormholeChainId)],
              signal,
            )
          )[0],
          2,
        );
        const peerTransceiver = (
          await nttRead(
            transport,
            side.coordinate,
            endpoint.transceiverId,
            side.transceiver,
            transceiver.readAbi,
            "getWormholePeer",
            [BigInt(remote.wormholeChainId)],
            signal,
          )
        )[0];
        nttRequire(
          parseHash32(peer[0]) === wormholeAddress(other.manager) &&
            parseHash32(peerTransceiver) === wormholeAddress(other.transceiver),
          "InvalidConfiguration",
          "NTT peer manager/transceiver differs",
        );
      }
      nttRequire(
        ![source.manager, source.transceiver, source.token].includes(account) &&
          ![destination.manager, destination.transceiver, destination.token].includes(recipient),
        "InvalidInput",
        "NTT account or recipient conflicts with route custody",
      );
      const instructions = parseHexData(
        `0x01${source.transceiverIndex.toString(16).padStart(2, "0")}0101`,
      );
      const transceiver = resolveContract({
        contractId: route.source.transceiverId,
        networkId: route.source.networkId,
        blockNumber: sourceCoordinate.blockNumber,
      });
      // The view manager quote uses the enabled count; _prepareForTransfer uses registered count.
      // Reproduce the latter's sole enabled transceiver quote with explicit manual instruction.
      signal?.throwIfAborted();
      const [feeValues, balanceValues, allowanceValues, nativeValue] = await Promise.all([
        nttRead(
          sourceTransport,
          sourceCoordinate,
          route.source.transceiverId,
          source.transceiver,
          transceiver.readAbi,
          "quoteDeliveryPrice",
          [BigInt(route.destination.wormholeChainId), [source.transceiverIndex, "0x01"]],
          signal,
        ),
        nttRead(
          sourceTransport,
          sourceCoordinate,
          route.source.managerId,
          source.token,
          getTokenInterface(),
          "balanceOf",
          [account],
          signal,
        ),
        nttRead(
          sourceTransport,
          sourceCoordinate,
          route.source.managerId,
          source.token,
          getTokenInterface(),
          "allowance",
          [account, source.manager],
          signal,
        ),
        sourceTransport.getBalance(account, sourceCoordinate),
      ]);
      signal?.throwIfAborted();
      const nativeFee = parseUint(feeValues[0]),
        tokenBalance = parseUint(balanceValues[0]),
        allowance = parseUint(allowanceValues[0]),
        nativeBalance = parseUint(nativeValue);
      await Promise.all([
        nttCoordinate(
          route.source,
          sourceTransport,
          sourceCoordinate.blockNumber,
          maxSourceAgeBlocks,
          signal,
        ),
        nttCoordinate(
          route.destination,
          destinationTransport,
          destinationCoordinate.blockNumber,
          maxDestinationAgeBlocks,
          signal,
        ),
      ]);
      await Promise.all([
        nttCheckAnchor(sourceTransport, sourceCoordinate, signal),
        nttCheckAnchor(destinationTransport, destinationCoordinate, signal),
      ]);
      return Object.freeze({
        routeId: route.id,
        account,
        recipient,
        refundRecipient,
        amount,
        ...trimmed,
        shouldQueue,
        source,
        destination,
        relayMode: "manual" as const,
        instructions,
        nativeFee,
        maxNativeFee,
        nativeBalance,
        tokenBalance,
        allowance,
        sourceWouldQueue: amount > source.outboundCapacity,
        destinationWouldQueue: trimmed.destinationAmount > destination.inboundCapacity,
        maxSourceAgeBlocks,
        maxDestinationAgeBlocks,
      });
    },
  });
}
