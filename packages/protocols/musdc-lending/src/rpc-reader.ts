import { createAbiCodec, parseHexData, parseHash32, parseUint } from "@mezo-dev-kit/evm";
import type { AbiValue } from "@mezo-dev-kit/evm";
import { getTokenInterface } from "@mezo-dev-kit/contracts";
import type { ContractRegistry } from "@mezo-dev-kit/contracts";
import type { RpcTransport, ExecutionTargetResolver } from "@mezo-dev-kit/core";
import { createLendingReader } from "./reader.ts";
import type { LendingAbiValue, LendingReader, LendingReaderConfig } from "./types.ts";
import { LENDING_MODEL } from "./model.generated.ts";
import { LendingReadError } from "./errors.ts";

/**
 * Compose the lending reader with MDK's ABI and Core RPC adapters.
 *
 * @param config - Explicit mainnet identity, Contracts registry and RpcTransport.
 * @returns The same LendingReader contract as createLendingReader; the application
 * still owns endpoint selection, request policy and the maximum accepted price age.
 * Construction performs no RPC and needs no signer. Supply maxPriceAgeSeconds
 * to read; required failures reject and optional results retain availability.
 */
export function createLendingRpcReader(config: {
  readonly networkId: LendingReaderConfig["networkId"];
  readonly registry: ContractRegistry;
  readonly transport: RpcTransport;
}): Readonly<LendingReader> {
  return createLendingReader(createLendingRpcConfig(config));
}
/**
 * Assemble Lending's ABI, timestamp and token-balance adapters over Core RPC.
 *
 * @remarks
 * This local composition performs no reads or market verification. Pass it to
 * createLendingReader for the validated reader contract. Vault reuses these ports
 * through this public helper; ordinary applications can use createLendingRpcReader.
 */
export function createLendingRpcConfig(config: {
  readonly networkId: LendingReaderConfig["networkId"];
  readonly registry: ContractRegistry;
  readonly transport: RpcTransport;
}): Readonly<LendingReaderConfig> {
  const codec = createAbiCodec();
  const transport = config.transport;
  function value(input: LendingAbiValue): AbiValue {
    return typeof input === "string"
      ? parseHexData(input)
      : typeof input === "bigint"
        ? input
        : input.map(value);
  }
  const balance = getTokenInterface().find((entry) => entry.name === "balanceOf");
  return {
    ...config,
    transport: {
      ...transport,
      getBlock: async (number) => {
        const block = await transport.getBlock(number);
        if (!block) return null;
        if (parseUint(block.number) !== number)
          throw new LendingReadError("InconsistentCoordinate", "block number");
        const blockHash = parseHash32(block.hash);
        const chainId = parseUint(await transport.getChainId());
        return {
          ...block,
          timestamp:
            block.timestamp === undefined
              ? parseUint(
                  await transport.getBlockTimestamp({
                    networkId: config.networkId,
                    chainId,
                    blockNumber: number,
                    blockHash,
                  }),
                )
              : parseUint(block.timestamp),
        };
      },
      getCode: (input) => transport.getCode(input.address, input),
      getStorage: (input) => transport.getStorage(input.address, input.slot, input),
      getTokenBalance: async (input) =>
        parseUint(
          codec.decodeFunction(
            balance,
            await transport.read({
              ...input,
              contractId: "lending.morpho",
              address: input.token,
              data: codec.encodeFunction(balance, [input.account]),
            }),
          )[0],
        ),
    },
    codec: {
      encodeRead: (input) => codec.encodeFunction(input.abi[0], input.args.map(value)),
      decodeRead: (input) => {
        const values = codec.decodeFunction(input.abi[0], input.data);
        return values.length === 1 ? values[0] : values;
      },
    },
  };
}
/**
 * Resolve token approval destinations through the verified current Morpho market tuple.
 * Construction performs no RPC; invocation rereads the configured account at Core's
 * requested block and checks network/chain/hash. Only the loan-token and collateral-token
 * roles on lending.morpho are accepted. This resolver supplies no transaction consent.
 */
export function createLendingTargetResolver(config: {
  readonly reader: LendingReader;
  readonly account: `0x${string}`;
  readonly maxPriceAgeSeconds: bigint;
}): ExecutionTargetResolver {
  return async (input) => {
    if (
      input.contractId !== "lending.morpho" ||
      (input.role !== "loan-token" && input.role !== "collateral-token")
    )
      throw new LendingReadError("InvalidValue", "execution target");
    const snapshot = await config.reader.read({
      account: config.account,
      maxPriceAgeSeconds: config.maxPriceAgeSeconds,
      blockNumber: input.coordinate.blockNumber,
    });
    if (
      snapshot.coordinate.blockHash !== input.coordinate.blockHash ||
      snapshot.coordinate.chainId !== input.coordinate.chainId ||
      snapshot.coordinate.networkId !== input.coordinate.networkId
    )
      throw new LendingReadError("InconsistentCoordinate", "execution target");
    return input.role === "loan-token" ? LENDING_MODEL.loanToken : LENDING_MODEL.collateralToken;
  };
}
