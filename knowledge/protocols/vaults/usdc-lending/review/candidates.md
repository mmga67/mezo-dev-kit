# USDC Lending Vault candidates

On 2026-08-25 qualified review accepted two contracts for the registry and
two further roles in the deployed vault system. The distinction matters when
looking up source code or deciding which deployment an observation describes.

| Candidate | What the review established |
| --- | --- |
| MorphoMarketV1AdapterV2 | Accepted as a contract registry identity. The review reproduced the creation and runtime bytecode, checked the full ABI and verified the reverse link to the one market. |
| ERC4626VaultAdapter proxy | Accepted as a current contract registry identity. The review checked the full proxy history, current ABI, executable reproduction and reverse links. |
| VaultV2 | Verified in its current protocol role through the official documentation, relationships at a fixed block, role events and exact runtime code. |
| VaultGauge | Verified in its PoolsVoter role through the accepted voter, current wrapper, documentation and exact runtime code. |

For VaultV2 and VaultGauge, the explorer lacked the deployment's creation
input. Their role in the vault is documented, but promoting either to the
contract registry still needs evidence that meets the manifest's contract
provenance requirements. See the [outstanding gaps](gaps.md).
