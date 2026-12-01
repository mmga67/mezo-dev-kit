# Token balances and approvals

`@mezo-dev-kit/tokens` reads ERC-20 balances and allowances and manages explicit approval transactions. It also reads and changes scoped NFT approvals for the mainnet CL position manager. Use it when a protocol workflow needs an approval or an account needs to revoke a selected permission.

## Start here

For a separate application, use [MDK application setup](../../docs/guides/MDK_CLI.md#guided-setup)
to install the private artifacts. Contributors can use the
[workspace quickstart](../../docs/guides/SDK_DEVELOPMENT.md). The pure planner needs no wallet or RPC:

```ts
import { planApproval } from "@mezo-dev-kit/tokens";

const plan = planApproval({ allowance: 5n, requiredAmount: 12n }); // Synthetic token base units.

console.log(plan); // { kind: "reset", amount: 0n, requiredAmount: 12n }
```

The spender already has an allowance of 5 units and needs 12. The planner tells
you to reset the allowance to zero first. Once that transaction confirms,
prepare the approval for 12. Use the [signer-free reader](REFERENCE.md#readerread)
for a verified token/account/spender, or follow the
[approval recipe](../../examples/tokens/README.md) for the explicit transaction lifecycle.

## Approval workflow

1. Supply the protocol-verified asset and spender, then read balance and allowance.
2. Prepare the exact approval amount. Keep an already sufficient allowance.
3. If a nonzero allowance must change, reset it to zero and confirm before preparing the new approval.
4. Simulate, submit, and reconcile the approval; prepare the protocol action again with fresh state.

Amounts use bigint token base units. Approval and protocol action have separate
identities and recovery records in the application-owned Core submission store.
Planning a required amount of zero keeps the existing allowance. To revoke it explicitly,
prepare an approval with `amount: 0n` and the observed `expectedAllowance`.

## Scope

For CL NFTs, [scoped approval APIs](REFERENCE.md#nft-approvals) take one explicit
token ID or collection operator. Per-token zero approval clears only that NFT's
permission; `approved: false` clears the selected operator's collection-wide
permission. These are independent permissions: clearing one does not clear the
other. The account must currently own an NFT to change its token approval;
gauge custody is distinct from beneficial ownership. The application verifies
the intended operator's purpose before granting permission. Existing Incentives
CL gauge approval workflows remain available for that specific staking flow.

This private workspace package uses Core's injected RPC and signer ports. The
protocol supplies verified token/spender identities and a target resolver for
discovered roles. Tokens selects no spender, grants no automatic unlimited
allowance, and does not execute the subsequent protocol action.
Qualified review remains required before release; browser and native-token
integration have their own verification needs.

The [runtime and browser contract](../../docs/guides/BROWSER_APPLICATIONS.md#runtime-and-bundle-contract) describes portable SDK requirements and separate browser qualification.

## Development

From the repository root:

```sh
pnpm --filter @mezo-dev-kit/tokens check
```

The opt-in [NFT fork integration](test/nft-fork.ts) exercises the built public
exports against a verified localhost Anvil fork. It requires a fresh fork and
a read-only source RPC; it submits only to localhost and reverts its snapshot.

See the [contributor guide](../../CONTRIBUTING.md) for workspace setup and review.
