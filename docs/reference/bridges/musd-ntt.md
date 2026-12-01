# MUSD NTT evidence reference

If someone sent MUSD using Wormhole's Native Token Transfers (NTT), start
with the source and destination chains. The [route table](../../../knowledge/workflows/bridges/generated/reference.md#evidence-backed-route-candidates)
lists transfers between Mezo and Ethereum and between Mezo and Base in both
directions. All four have verified historical evidence and remain unsupported
for public submission.

After a source transaction succeeds, look for a successful destination
receipt with a `TransferRedeemed` event for the same NTT transfer digest.
The [completion rules](../../../knowledge/workflows/bridges/generated/reference.md#provider-completion-rules)
explain which evidence ties the two transactions together. For a worked
Mezo-to-Ethereum example, follow the [bridge cookbook](../../../examples/bridge-musd/README.md).

For contract identity, use the [manager and transceiver records](../../../knowledge/workflows/bridges/generated/reference.md#canonical-contract-references)
for the selected network and check their review status. To retrieve the
machine-readable records, use `bridge-routes`, `bridge-contract-roles`,
`bridge-ntt-lifecycle` and `bridge-musd-ntt-evidence`.
