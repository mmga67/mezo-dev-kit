# SDK package reference

Choose the package for the operation you want to perform. Each reference
shows the methods you can call, the values your app must supply, and how to
interpret the result or handle an error. The runtime packages are private. The separate [project utility](../../packages/cli/README.md)
creates applications and manages matching local guidance.

## Package selection

| Package                                 | Use it for                                                                     | Methods, types, and examples                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `@mezo-dev-kit/musd-borrowing`          | Classic borrower state and direct operations                                   | [Borrowing SDK reference](../../packages/protocols/musd-borrowing/REFERENCE.md)          |
| `@mezo-dev-kit/evm`                     | Typed EVM values, exact units, and bounded ABI codecs                          | [EVM reference](../../packages/evm/REFERENCE.md)                                         |
| `@mezo-dev-kit/chains`                  | Accepted network identities and capability metadata                            | [Chains reference](../../packages/chains/REFERENCE.md)                                   |
| `@mezo-dev-kit/contracts`               | Deployment/runtime identity and read or curated operation ABIs                 | [Contracts reference](../../packages/contracts/REFERENCE.md)                             |
| `@mezo-dev-kit/core`                    | Block-consistent reads, event scans and transaction execution                  | [Core reference](../../packages/core/REFERENCE.md)                                       |
| `@mezo-dev-kit/bridges`                 | Private NTT/Native preparation, NTT recovery and separate delivery observation | [Bridges reference](../../packages/bridges/REFERENCE.md)                                 |
| `@mezo-dev-kit/musd-redemptions`        | Bounded redemption quotes, traced output and direct execution                  | [Redemptions reference](../../packages/protocols/musd-redemptions/REFERENCE.md)          |
| `@mezo-dev-kit/musd-institutional-debt` | Enclave authority, positions, fees and pledged collateral                      | [Institutional reference](../../packages/protocols/musd-institutional-debt/REFERENCE.md) |
| `@mezo-dev-kit/pools`                   | Basic liquidity/fees; CL math, reads and NFT position lifecycle                | [Pools reference](../../packages/protocols/pools/REFERENCE.md)                           |
| `@mezo-dev-kit/swaps`                   | Basic/CL swaps; `/quotes` provides read-only candidate comparison              | [Swaps reference](../../packages/swaps/REFERENCE.md)                                     |
| `@mezo-dev-kit/prices`                  | Explicit scale, freshness and direct Skip observations                         | [Prices reference](../../packages/prices/REFERENCE.md)                                   |
| `@mezo-dev-kit/tokens`                  | Exact balances, allowances and explicit approvals                              | [Token reference](../../packages/tokens/REFERENCE.md)                                    |
| `@mezo-dev-kit/incentives`              | Gauges, locks, voting, fee/bribe and bounded rebase claims                     | [Incentives reference](../../packages/protocols/incentives/REFERENCE.md)                 |
| `@mezo-dev-kit/musd-savings`            | sMUSD principal and MUSD indexed yield                                         | [Savings reference](../../packages/protocols/musd-savings/REFERENCE.md)                  |
| `@mezo-dev-kit/musdc-lending`           | BTC/mUSDC Morpho market, debt, shares, interest, and health                    | [Lending reference](../../packages/protocols/musdc-lending/REFERENCE.md)                 |
| `@mezo-dev-kit/usdc-lending-vault`      | Depositor shares, wrapper yield, previews, and gauge ownership                 | [Vault reference](../../packages/protocols/usdc-lending-vault/REFERENCE.md)              |

Each package reference inventories its public runtime functions, methods on
returned objects, exported types, input units, results, errors, required
integrations, and examples. Package READMEs own support and integration
contracts; export maps and TypeScript declarations define importable APIs.
Reference pages explain those owners and do not introduce additional exports.

For current read-only captures shared by CLI and frontends, use the
[Evidence API](../../packages/evidence/REFERENCE.md) and [junior walkthrough](../guides/EVIDENCE_REFRESH.md).

## Implementation, verification and release

Read package status along four separate dimensions:

| Dimension                      | Evidence to inspect                                                        | What it establishes                                                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Implementation                 | Package exports, declarations and source                                   | Which APIs exist and what they accept/return.                                                                                            |
| Verification                   | Tests and recorded integration runs, including fixtures and coordinates    | Which behavior was exercised, in which environment. A test file alone is not a successful run.                                           |
| Protocol support               | Canonical capability records and the required qualified review disposition | Whether an operation/deployment has been accepted for its stated use. Module-level acceptance does not promote every embedded operation. |
| Distribution and compatibility | Package metadata, released artifacts and runtime checks                    | How consumers obtain the package and which runtime/version contract is offered.                                                          |

The runtime packages expose documented workspace entrypoints while remaining
unpublished. For a chosen operation, check the owning package's README for
support and integration scope and its reference for exact verification limits.
A source implementation, accepted evidence record, and released capability
establish different things.

## Setup

- **In an MDK checkout:** follow [workspace setup](../guides/SDK_DEVELOPMENT.md#install-and-verify-the-workspace).
  Declare the selected `workspace:*` dependency in the consumer and import its
  public package entrypoint.
- **In an independent application:** follow [private artifact setup](../guides/MDK_CLI.md#start-here)
  and the [application integration guide](../guides/EXTERNAL_APPLICATIONS.md).

Built declarations and JavaScript are emitted to package `dist/` directories.
A missing build is distinct from an unavailable export; inspect the package
manifest and build instructions before changing an import.

## Integration sequence

For example, to display MUSD Savings in an app, follow the
[account read](../../examples/save-musd/read.ts) alongside the steps below.
The other protocol readers use the same foundations.

1. Get the user's account address and validate it with EVM. When a different
   operation also takes a token amount, convert its decimal text into bigint
   base units using the token's verified precision.
2. Select the Mezo network and connect your RPC provider. The network metadata
   identifies the chain. Your app supplies the provider and builds the Core
   transport that the reader will use.
3. Give `createSavingsRpcReader` the network, Contracts registry and transport.
   For an mUSDC market or vault account, use `createLendingRpcReader` or
   `createVaultRpcReader` respectively. The protocol package handles decoding.
   Each package reference also describes the lower-level ports for custom integrations.
4. Read the account at a chosen block or let the reader select the head. Keep
   the network, block number, hash and timestamp where available.
5. Check each result's status before displaying its value. An account can have
   a known Savings principal while its yield is unavailable. Showing zero yield
   in that case would misstate the user's earnings.

## Cookbook recipes

The [cookbook](../../examples/README.md) covers foundations, borrowing, liquidity,
swaps, bridges, Savings, lending, vaults, CL positions, voting and redemptions.
Start with the function for one operation. For a longer workflow, such as a
deposit followed by a withdrawal, the folder's guide shows what to carry from
one transaction to the next.

Contributors verify TypeScript, lint, build and imports against public exports.
Helper tests and browser qualification remain independent checks. Compilation
and import checks do not qualify transaction behavior or refresh evidence.

## Transaction boundary

For a [token swap](../../examples/README.md#follow-one-transaction), the swap
package prepares the call and identifies any required approval. After an
approval confirms it prepares the swap again. Your app shows the user the
exact simulated call for each transaction. If they accept, the wallet can
sign and send it. Core tracks the submission and its receipt. The swap writer
then checks how many tokens reached the wallet and compares the amount with
the requested minimum.

The wallet handles signing and fee selection. Your app supplies RPC timeouts
and durable storage. The [connection guide](../../examples/SETUP.md#follow-one-transaction)
shows where to supply those inputs. See the [transaction lifecycle](transaction-lifecycle.md)
for confirmation and recovery, and each package reference for the limits
checked in advance and the guarantees enforced on-chain.

## Maintaining the references

Update the owning package's reference, README, and typechecked cookbook recipe with any
public export, input, result, error, unit, or support change. Cover methods on
returned clients as well as top-level exports. Keep future API proposals out of
the current method inventory. Validate examples against built public entrypoints
and run applicable checks from [CONTRIBUTING](../../CONTRIBUTING.md#verification).
