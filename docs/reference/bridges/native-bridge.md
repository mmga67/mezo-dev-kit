# Native Bridge evidence reference

Start with the asset, direction and recipient of the transfer you're
investigating. The [Native Bridge reference](../../../knowledge/workflows/bridges/generated/reference.md#provider-completion-rules)
explains what counts as delivery in each direction. For an ERC-20 transfer
into Mezo, the system transaction can succeed and the accepted sequence can
advance while the recipient's token delivery remains unverified. Check the
recipient's state or equivalent delivery evidence.

Choose the reference that matches your next question:

- To prepare or recover a transfer in the private SDK, read the [Native SDK
  requirements](../../../packages/bridges/REFERENCE.md#private-native-source-preparation).
  The [source qualification record](../../../knowledge/workflows/bridges/evidence/native-transfer-2026-09-15.json)
  shows the scope of the historical checks. Public routes and writers remain unsupported.
- To identify which contract handled an older transaction, check the
  [Ethereum successor deployments](../../../knowledge/contracts/evidence/native-generations-2026-11-11.json)
  and the [Mezo client compatibility record](../../../knowledge/workflows/bridges/records/native-client-v13-0-1-compatibility.json).
  Match the record to the transaction's block. The August 18 wrapper observation
  is historical. The later observation at block 11358000 identifies wrapper v6
  and execution generation 6 for that block.
- To inspect the supported scope of private USDT preparation, use the [USDT
  inbound route record](../../../knowledge/workflows/bridges/records/native-usdt-private-route.json).

For structured lookups, use `bridge-routes`, `bridge-contract-roles`,
`bridge-native-lifecycle` and `bridge-native-evidence` in the
[bridge module](../../../knowledge/workflows/bridges/README.md).
