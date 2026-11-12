import { getAtomicSwapRouterProfile } from "@mezo-dev-kit/contracts";
import { getNetwork } from "@mezo-dev-kit/chains";
import type { ContractRegistry } from "@mezo-dev-kit/contracts";
import { verifyContractRuntime } from "@mezo-dev-kit/core";
import type { ExecutionTargetResolver, ReadCoordinate, RpcTransport } from "@mezo-dev-kit/core";
import { createAbiCodec, parseAddress, parseHash32, parseUint, sha256 } from "@mezo-dev-kit/evm";
import { createTokenReader } from "@mezo-dev-kit/tokens";
import { swapRequire } from "./reader.ts";
import type { BasicSwapReader } from "./reader.ts";
import type { CLSwapReader } from "./cl-types.ts";
import type { AtomicMixedSwapInput, AtomicMixedSwapReader } from "./atomic-types.ts";
import { ATOMIC_SWAP_RECIPE as recipe } from "./atomic.generated.ts";

export function sameAtomicCoordinate(a: ReadCoordinate, b: ReadCoordinate): boolean {
  return (
    a.networkId === b.networkId &&
    a.chainId === b.chainId &&
    a.blockNumber === b.blockNumber &&
    a.blockHash === b.blockHash
  );
}

/** Quote the sole atomic recipe with verified router/factories, direct allowance and custody. */
export function createAtomicMixedSwapReader(config: {
  readonly networkId: "mezo-mainnet";
  readonly registry: ContractRegistry;
  readonly transport: RpcTransport;
  readonly concentratedLiquidity: CLSwapReader;
  readonly basic: BasicSwapReader;
}): Readonly<AtomicMixedSwapReader> {
  const { registry, transport } = config,
    codec = createAbiCodec(),
    tokens = createTokenReader({ transport });
  const profile = getAtomicSwapRouterProfile({ networkId: config.networkId }),
    network = getNetwork(config.networkId);
  return Object.freeze({
    async quote(input) {
      swapRequire(input.recipe === recipe.id, "UnavailableRoute", "atomic recipe unavailable");
      const account = parseAddress(input.account),
        amountIn = parseUint(input.amountIn),
        maxAgeBlocks = parseUint(input.maxAgeBlocks);
      swapRequire(
        BigInt(account) !== BigInt(recipe.routerRecipientSentinel),
        "InvalidInput",
        "caller cannot be the router recipient sentinel",
      );
      const budget = Object.freeze({ ...input.budget });
      const cl = await config.concentratedLiquidity.quote({
        account,
        amountIn,
        maxAgeBlocks,
        budget,
        intermediateAssets: [],
        route: [
          {
            tokenIn: recipe.assets.musdc,
            tokenOut: recipe.assets.musd,
            tickSpacing: recipe.legs[0].tickSpacing,
          },
        ],
        ...(input.blockNumber === undefined ? {} : { blockNumber: parseUint(input.blockNumber) }),
      });
      const coordinate = cl.coordinate,
        first = cl.pools[0]?.snapshot;
      swapRequire(
        coordinate.networkId === config.networkId &&
          coordinate.chainId === network.evmChainId &&
          coordinate.blockNumber >= profile.observedBlock &&
          first !== undefined &&
          cl.pools.length === 1 &&
          cl.route.length === 1 &&
          cl.writeCompatible &&
          cl.account === account &&
          cl.amountIn === amountIn,
        "UnavailableRoute",
        "atomic CL generation or identity differs",
      );
      const basic = await config.basic.quote({
          account,
          amountIn: cl.estimatedAmountOut,
          maxAgeBlocks,
          blockNumber: coordinate.blockNumber,
          intermediateAssets: [],
          route: [
            {
              tokenIn: recipe.assets.musd,
              tokenOut: recipe.assets.musdt,
              stable: recipe.legs[1].stable,
            },
          ],
        }),
        second = basic.pools[0];
      swapRequire(
        second !== undefined &&
          basic.pools.length === 1 &&
          basic.route.length === 1 &&
          basic.writeCompatible &&
          sameAtomicCoordinate(basic.coordinate, coordinate) &&
          basic.account === account &&
          basic.timestamp === cl.timestamp &&
          basic.amountIn === cl.estimatedAmountOut,
        "InconsistentQuote",
        "atomic leg identity or coordinate differs",
      );
      swapRequire(
        cl.inputToken.target.address === recipe.assets.musdc &&
          cl.outputToken.target.address === recipe.assets.musd &&
          basic.inputToken.target.address === recipe.assets.musd &&
          basic.outputToken.target.address === recipe.assets.musdt &&
          first.key.tickSpacing === recipe.legs[0].tickSpacing &&
          second.key.stable &&
          second.poolBalance0 === second.reserve0 &&
          second.poolBalance1 === second.reserve1 &&
          !second.paused &&
          first.pool !== second.pool,
        "UnavailableRoute",
        "atomic asset/pool key or donated pool balance differs",
      );
      swapRequire(
        sha256(await transport.getCode(profile.address, coordinate)).slice(2) ===
          profile.runtimeSha256,
        "UnavailableRoute",
        "atomic router runtime changed",
      );
      async function getter(name: string) {
        const abi = profile.readAbi.find((row) => row.type === "function" && row.name === name);
        swapRequire(abi !== undefined, "UnavailableRoute", "atomic getter unavailable");
        return codec.decodeFunction(
          abi,
          await transport.read({
            ...coordinate,
            contractId: profile.anchorContractId,
            address: profile.address,
            data: codec.encodeFunction(abi, []),
          }),
        )[0];
      }
      for (const factory of profile.factories) {
        const contract = registry.resolve({ ...coordinate, contractId: factory.contractId });
        swapRequire(
          contract.address === factory.address &&
            parseAddress(await getter(factory.getter)) === contract.address,
          "UnavailableRoute",
          "atomic factory binding changed",
        );
        await verifyContractRuntime({ contract, coordinate, transport });
      }
      swapRequire(
        first.factory.address ===
          profile.factories.find((row) => row.contractId === first.factory.contractId)?.address &&
          second.factory ===
            profile.factories.find((row) => row.contractId === "mezo-earn.pool-factory")?.address,
        "UnavailableRoute",
        "atomic pool factories differ",
      );
      for (const binding of profile.initCodeHashes)
        swapRequire(
          parseHash32(await getter(binding.getter)) === binding.value,
          "UnavailableRoute",
          "atomic pool init-code hash differs",
        );
      const bases = [cl.inputToken, cl.outputToken, basic.outputToken];
      const [inputToken, outputToken, custody, routerNativeBalance] = await Promise.all([
        tokens.read({
          coordinate,
          account,
          target: cl.inputToken.target,
          spender: profile.address,
        }),
        tokens.read({
          coordinate,
          account,
          target: basic.outputToken.target,
          spender: profile.address,
        }),
        Promise.all(
          bases.map((token) =>
            tokens.read({
              coordinate,
              account: profile.address,
              target: token.target,
              spender: profile.address,
            }),
          ),
        ),
        transport.getBalance(profile.address, coordinate).then(parseUint),
      ]);
      swapRequire(
        inputToken.decimals === 6n &&
          cl.outputToken.decimals === 18n &&
          outputToken.decimals === 6n &&
          inputToken.balance === cl.inputToken.balance &&
          outputToken.balance === basic.outputToken.balance &&
          cl.outputToken.balance === basic.inputToken.balance,
        "InconsistentQuote",
        "atomic token units or overlapping wallet snapshots differ",
      );
      const anchor = await transport.getBlock(coordinate.blockNumber);
      swapRequire(
        anchor !== undefined &&
          anchor !== null &&
          parseHash32(anchor.hash) === coordinate.blockHash &&
          parseUint(await transport.getChainId()) === coordinate.chainId,
        "InconsistentQuote",
        "atomic quote anchor changed",
      );
      return Object.freeze({
        recipe: input.recipe,
        coordinate,
        timestamp: cl.timestamp,
        account,
        amountIn,
        estimatedIntermediateAmount: cl.estimatedAmountOut,
        estimatedAmountOut: basic.estimatedAmountOut,
        maxAgeBlocks,
        budget,
        router: profile,
        concentratedLiquidity: cl,
        basic,
        inputToken,
        outputToken,
        routerBalances: Object.freeze(custody.map((token) => token.balance)),
        routerNativeBalance,
      });
    },
  } satisfies AtomicMixedSwapReader);
}

/** Verify the fixed atomic destination or input-token approval through the registered factory root. */
export function createAtomicMixedSwapTargetResolver(config: {
  readonly reader: AtomicMixedSwapReader;
  readonly input: Omit<AtomicMixedSwapInput, "blockNumber">;
}): ExecutionTargetResolver {
  return async (input) => {
    const q = await config.reader.quote({
      ...config.input,
      blockNumber: input.coordinate.blockNumber,
    });
    swapRequire(
      sameAtomicCoordinate(q.coordinate, input.coordinate),
      "UnavailableRoute",
      "atomic target coordinate differs",
    );
    if (input.contractId === q.router.anchorContractId && input.role === q.router.targetRole)
      return q.router.address;
    swapRequire(
      input.contractId === q.inputToken.target.contractId &&
        input.role === q.inputToken.target.targetRole,
      "UnavailableRoute",
      "atomic target role unavailable",
    );
    return q.inputToken.target.address;
  };
}
