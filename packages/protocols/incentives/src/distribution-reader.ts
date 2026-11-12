import { getNetwork } from "@mezo-dev-kit/chains";
import { getNativeAssetProfile, resolveVotingInterface } from "@mezo-dev-kit/contracts";
import type { ContractId, ResolvedContract } from "@mezo-dev-kit/contracts";
import { verifyContractRuntime } from "@mezo-dev-kit/core";
import {
  createAbiCodec,
  parseAddress,
  parseHash32,
  parseHexData,
  parseUint,
  sha256,
} from "@mezo-dev-kit/evm";
import type { AbiValue } from "@mezo-dev-kit/evm";
import { incentiveRequire } from "./escrow-errors.ts";
import { INCENTIVES_MODEL } from "./model.generated.ts";
import type {
  EmissionDistributionReader,
  EmissionDistributionReaderConfig,
} from "./distribution-types.ts";

/**
 * Inspect one permissionless MEZO splitter using canonical code, forward/reverse topology,
 * compiler-derived private token identity and a pinned native-client assertion.
 * Readiness is time-based; an upstream call can increase the balance before distribution.
 */
export function createEmissionDistributionReader(
  config: EmissionDistributionReaderConfig,
): Readonly<EmissionDistributionReader> {
  incentiveRequire(
    config.networkId === "mezo-mainnet" && ["chain", "ecosystem"].includes(config.domain),
    "InvalidInput",
    "mainnet chain/ecosystem splitter required",
  );
  const { registry, transport, domain } = config;
  const network = getNetwork(config.networkId),
    codec = createAbiCodec();
  const native = getNativeAssetProfile({ networkId: network.id, asset: "mezo" });
  const week = BigInt(INCENTIVES_MODEL.week);
  return Object.freeze({
    async read(input = {}) {
      const reportedClientVersion = await config.getMezoClientVersion();
      incentiveRequire(
        typeof reportedClientVersion === "string" &&
          reportedClientVersion.startsWith(native.reportedClientVersionPrefix),
        "IdentityMismatch",
        "native MEZO client assertion differs",
      );
      incentiveRequire(
        parseUint(await transport.getChainId()) === network.evmChainId,
        "IdentityMismatch",
        "distribution chain differs",
      );
      const blockNumber = parseUint(input.blockNumber ?? (await transport.getBlockNumber()));
      const block = await transport.getBlock(blockNumber);
      incentiveRequire(
        block?.number === blockNumber,
        "IdentityMismatch",
        "distribution block unavailable",
      );
      const coordinate = Object.freeze({
        networkId: network.id,
        chainId: network.evmChainId,
        blockNumber,
        blockHash: parseHash32(block.hash),
      });
      const timestamp = parseUint(await transport.getBlockTimestamp(coordinate));
      const resolve = (contractId: ContractId) => registry.resolve({ ...coordinate, contractId });
      const chain = resolve("incentives.mezo-chain-splitter"),
        ecosystem = resolve("incentives.mezo-ecosystem-splitter"),
        minter = resolve("incentives.mezo-minter"),
        escrow = resolve("incentives.ve-mezo"),
        rebase = resolve("incentives.mezo-rebase-distributor"),
        validators = resolve("incentives.validators-voter");
      const pools = domain === "ecosystem" ? resolve("incentives.pools-voter") : null;
      const thirdParty = domain === "ecosystem" ? resolve("incentives.third-party-voter") : null;
      for (const contract of [
        chain,
        ecosystem,
        minter,
        escrow,
        rebase,
        validators,
        pools,
        thirdParty,
      ])
        if (contract !== null) await verifyContractRuntime({ contract, transport, coordinate });
      incentiveRequire(
        sha256(parseHexData(await transport.getCode(native.tokenAddress, coordinate))).slice(2) ===
          native.addressCodeSha256,
        "IdentityMismatch",
        "native MEZO wrapper differs",
      );
      const call = async (
        contract: ResolvedContract,
        name: string,
        args: readonly AbiValue[] = [],
      ) => {
        const matches = contract.readAbi.filter(
          (entry) => entry.type === "function" && entry.name === name,
        );
        const abi = matches[0];
        incentiveRequire(
          matches.length === 1 && abi,
          "IdentityMismatch",
          `distribution getter unavailable: ${name}`,
        );
        return codec.decodeFunction(
          abi,
          await transport.read({
            ...coordinate,
            contractId: contract.contractId,
            address: contract.address,
            data: codec.encodeFunction(abi, args),
          }),
        )[0];
      };
      const number = async (contract: ResolvedContract, name: string) =>
        parseUint(await call(contract, name));
      const expected: readonly (readonly [ResolvedContract, string, `0x${string}`])[] = [
        [chain, "upstream", minter.address],
        [chain, "mezoEcosystemSplitter", ecosystem.address],
        [chain, "validatorsVoter", validators.address],
        [chain, "token", native.tokenAddress],
        [ecosystem, "upstream", chain.address],
        [ecosystem, "token", native.tokenAddress],
        [minter, "mezo", native.tokenAddress],
        [minter, "mezoChainSplitter", chain.address],
        [minter, "veMEZO", escrow.address],
        [minter, "mezoRebaseDistributor", rebase.address],
        [escrow, "token", native.tokenAddress],
        [escrow, "distributor", rebase.address],
        [rebase, "depositor", minter.address],
        [rebase, "token", native.tokenAddress],
        [rebase, "ve", escrow.address],
        [validators, "splitter", chain.address],
        [validators, "rewardToken", native.tokenAddress],
      ];
      for (const [contract, name, address] of expected)
        incentiveRequire(
          parseAddress(await call(contract, name)) === address,
          "IdentityMismatch",
          `distribution topology differs: ${name}`,
        );
      if (pools && thirdParty) {
        for (const [contract, name, address] of [
          [ecosystem, "poolsVoter", pools.address],
          [ecosystem, "thirdPartyVoter", thirdParty.address],
          [pools, "splitter", ecosystem.address],
          [thirdParty, "splitter", ecosystem.address],
          [thirdParty, "rewardToken", native.tokenAddress],
        ] as const)
          incentiveRequire(
            parseAddress(await call(contract, name)) === address,
            "IdentityMismatch",
            `ecosystem topology differs: ${name}`,
          );
        const profile = resolveVotingInterface({ networkId: network.id, domain: "pools" });
        const word = parseHash32(
          await transport.getStorage(
            pools.address,
            parseHash32(`0x${BigInt(profile.rewardTokenSlot).toString(16).padStart(64, "0")}`),
            coordinate,
          ),
        );
        incentiveRequire(
          word.startsWith(`0x${"0".repeat(24)}`) &&
            parseAddress(`0x${word.slice(-40)}`) === native.tokenAddress,
          "IdentityMismatch",
          "PoolsVoter private reward token differs",
        );
      }
      const contract = domain === "chain" ? chain : ecosystem;
      const upstream = domain === "chain" ? minter : chain;
      const [activePeriod, needle, declaredWeek, minterPeriod, maxEpochsPerUpdate, enabled] =
        await Promise.all([
          number(contract, "activePeriod"),
          number(contract, "needle"),
          number(contract, "WEEK"),
          number(minter, "activePeriod"),
          number(minter, "MAX_EPOCHS_PER_UPDATE"),
          call(minter, "emissionsEnabled"),
        ]);
      const epochStart = (timestamp / week) * week;
      incentiveRequire(
        declaredWeek === week &&
          activePeriod % week === 0n &&
          activePeriod <= epochStart &&
          minterPeriod % week === 0n &&
          minterPeriod <= epochStart &&
          needle >= BigInt(INCENTIVES_MODEL.splitterMinimum) &&
          needle <= BigInt(INCENTIVES_MODEL.splitterMaximum) &&
          maxEpochsPerUpdate === BigInt(INCENTIVES_MODEL.emissionCatchUpLimit) &&
          typeof enabled === "boolean",
        "IdentityMismatch",
        "distribution time, percentage or minter bounds differ",
      );
      const balanceAbi = native.abi.find(
        (entry) => entry.type === "function" && entry.name === "balanceOf",
      );
      incentiveRequire(balanceAbi, "IdentityMismatch", "MEZO balance interface unavailable");
      const balance = parseUint(
        codec.decodeFunction(
          balanceAbi,
          await transport.read({
            ...coordinate,
            contractId: contract.contractId,
            address: native.tokenAddress,
            data: codec.encodeFunction(balanceAbi, [contract.address]),
          }),
        )[0],
      );
      const after = await transport.getBlock(blockNumber);
      incentiveRequire(
        after?.number === blockNumber &&
          after.hash === coordinate.blockHash &&
          parseUint(await transport.getChainId()) === coordinate.chainId,
        "IdentityMismatch",
        "distribution anchor changed",
      );
      return Object.freeze({
        domain,
        coordinate,
        timestamp,
        contract,
        upstream,
        token: native.tokenAddress,
        balance,
        firstRecipient: domain === "chain" ? ecosystem.address : pools!.address,
        secondRecipient: domain === "chain" ? validators.address : thirdParty!.address,
        needle,
        activePeriod,
        epochStart,
        nextUpdateAt: activePeriod + week,
        readiness: activePeriod < epochStart ? ("due" as const) : ("already-current" as const),
        reportedClientVersion,
        minter: Object.freeze({
          activePeriod: minterPeriod,
          emissionsEnabled: enabled,
          pendingEpochs: (epochStart - minterPeriod) / week,
          maxEpochsPerUpdate,
        }),
      });
    },
  } satisfies EmissionDistributionReader);
}
