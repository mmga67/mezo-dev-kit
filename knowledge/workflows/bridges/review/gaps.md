# Bridge promotion gaps

## Whole-system coverage

The [sourced economic-system explanation](../../../../docs/architecture/mezo-economic-system-composition.md)
covers more of Mezo's published architecture than this module's qualified asset
and route records. The remaining indexing work includes Threshold/tBTC custody,
Bitcoin and Ethereum BTC entry, the wider ERC-20 mapping set, and MEZO Wormhole
NTT destinations including BSC and Solana. These relationships need their own
asset/provider/direction evidence; the MUSD NTT network set cannot stand in for
MEZO's network set. The source links in that explanation are the starting point
for the gaps, not a route-readiness certificate.

Preserve this distinction in retrieval and explanations: a complete catalog of
the maintained routes is not a complete bridge map. Adding published-design
coverage must not silently promote historical observations, contract/network
identities, current preparation, delivery proof, or SDK support. This gap does
not invalidate the narrower recorded route evidence.

## MUSD NTT

The current official deployment repository, three fixed-block manager and
transceiver snapshots, and four direction-specific completed transfers now
establish the bounded deployment graph and historical delivery evidence.
The registry provenance review accepts the Ethereum/Base Network identities and manager/transceiver
Contract records. Existing private workflow review is also accepted; public route
and writer release remain outside that scope:

- Qualified review accepted the bounded knowledge surface, but the
  route surface and writer surface were not promoted to support.
- The private transfer/recovery implementation now covers recipient/instruction
  encoding, current quote construction, explicit token approval composition,
  source custody and ordinary manual recovery. The indexed
  `ntt-transfer-qualification-2026-09-13` record retains pinned source and fresh
  fixed-block observations with proposed support and October 7 maintainer acceptance as-is.
  Package tests and local forks qualify their stated private scope; they do not
  promote routes or writers to supported release status.

The observed capacities are volatile snapshots. Empty transceiver instructions
reverted in fixed-block quote calls; this is evidence that instruction encoding
is required, not a timeless fee or “bridge unavailable” conclusion.

## Private NTT receipt observer review

The private [Bridges reference](../../../../packages/bridges/REFERENCE.md) defines
a bounded source/destination receipt join. It does not promote route or writer
support. The maintainer accepted the existing bounded private review scope as-is on October 7.

At pinned source commit `8742584991b5f4d1ee63ff10fad8d833a460526c`,
`evm/src/interfaces/INttManager.sol` declares both TransferSent overloads. The
original 1.1.0 TypeChain manager artifact omitted the digest-only event and differed
from Solidity on the six-field event's indexed parameters. The maintainer approved
the bounded correction on October 7; the canonical full manager ABI now includes
both source-matched declarations. The original export remains indexed for audit.

The observer uses the correctly represented SendTransceiverMessage event.
`evm/src/libraries/TransceiverStructs.sol` defines its strict manager envelope
and chain-prefixed digest; `evm/src/NttManager/NttManager.sol` emits the same
digest and redeems it in the successful destination mint/unlock transaction.
The four existing completed-transfer records retain their original identities;
private runtime verification does not renew canonical provider/configuration
evidence. The private writer also uses the transceiver envelope and verifies
token custody. Its behavior does not depend on the corrected TransferSent overloads.
The October 7 compatibility review decoded both source-matched overloads in eight
retained logs across Mezo, Ethereum and Base, with 16 negative checks. The concrete
[120-entry ABI correction](../../../contracts/artifacts/ntt-transfer-event-abi-review-2026-10-07.json)
is accepted and applied. All other 118 entries remain unchanged. The canonical
import recipe and validators bind the correction to its pinned source, original
artifact, exact approved digest and retained logs. This is an ABI metadata
correction within the existing generations, not a deployment upgrade.

The manual recovery surface bounds and matches VAA bytes before exact simulation;
guardian validity is established by the deployed transceiver. Historical VAA
replay must use its recorded destination generation and guardian-validity time.
It does not establish today's guardian-set availability. A local queue-limit or
time fixture is not evidence of live administrative authority. Approved-message
execution has source and component coverage; its special approved/unexecuted
state is not an ordinary guardian relay integration claim. New source sends and
historical destination replays remain separate tests, not a newly relayed transfer.

## Relaying semantics

At the recorded blocks, standard and special Wormhole relaying flags were
false for every MUSD peer. Representative source receipts selected NTT manual
relaying mode, yet all four messages were later delivered. Therefore:

- protocol-level manual mode does not prove the user must manually complete;
- successful off-chain delivery does not prove an automatic-delivery SLA;
- only message and destination evidence determines progress and completion.

## Native Bridge

The [November generation observation](../../../contracts/records/native-bridge-upgrade-2026-11-11.json)
identifies two Ethereum implementation upgrades after the retained October
observation. Slot reads on both sides of each activation agree with the upgrade
events. Both successor generations now have exact isolated creation/runtime
reproduction and full ABI comparisons. Qualified maintainer admission covers their
source/storage, history and generation identities. Current Native workflows select
the latest generation; older accepted evidence remains historical.
USDT's finite minimum and permissive checked settings do not prove bridge
liveness or mUSDT delivery. No USDT route is enabled by this observation.

The subsequent [USDT candidate capture](../records/native-usdt-delivery-2026-11-11.json)
scans the current generation's activation-to-observation range and finds five
source deposits. Its latest deposit has a matching system tuple, sequence and
recipient balance transition with single-transaction consensus coverage. This
bounded historical proof supplements the earlier empty recent scan. The private
USDT source workflow and current observer use its own token profile. Public SDK
replay proves the retained recipient settlement, and an exact historical source
simulation passes without state overrides. Qualified route/release review remains
distinct from generation admission; current transfer eligibility still requires
the operation's live checks.

The [October 6 configuration capture](../artifacts/current-configuration-2026-10-06.json)
retains its original supplemental disposition. The [October 7 continuity capture](../artifacts/private-scope-reverification-2026-10-07.json)
rechecked the minimum policy for all ten mappings under the accepted private review scope. At those October blocks, all ten Mezo mappings remained,
but Ethereum deposit minima for SolvBTC, xSolvBTC, swBTC and USDe equal
`uint256.max`; ordinary deposit amounts therefore fail the source minimum check.
Mapping membership and token count must not be presented as deposit availability.
The observed Mezo withdrawal mappings, minima and capacity remain separate facts.

The [November 12 observations](../artifacts/bridge-reverification-observations-2026-11-12.json)
supersede that configuration as a current-state description. Independent providers
agree at the same recorded blocks: Mezo returns six mappings, and Ethereum reports
six registry entries. USDe, SolvBTC, swBTC and xSolvBTC are absent from the Mezo
mapping list and have zero Ethereum registry values. The current source rejects
a zero registry value as an unenabled token; zero is not a free deposit minimum.
DAI and FBTC remain mapped but have `uint256.max` Ethereum minima, which ordinary
deposit amounts cannot meet. USDC, USDT, cbBTC and T retain finite recorded minima.
Remaining capacity values do not override missing mapping membership.

Qualified review covers these fixed-block observations and their bounded renewal;
it does not approve a new route. The exact removal/minimum-update transactions and their dates have not
been established by this capture. It does not resolve the notice's inconsistent
wording, establish a motive, or prove current withdrawal or deposit eligibility.
The historical route records and their original observations remain intact.

[Mezo's September 29 notice](https://x.com/MezoNetwork/status/2104909462599557387)
names SolvBTC and xSolvBTC for immediate deposit suspension and withdrawal
suspension after thirty days. Calendar arithmetic gives October 29, but no exact
execution time is stated. The notice's action paragraph instead names swBTC and
USDe; its [follow-up](https://x.com/MezoNetwork/status/2104909474813403202) names
SolvBTC and xSolvBTC. Preserve that inconsistency. No future disable transaction
or complete withdrawal-readiness claim follows from the announcement or capture.
The [historical minimum-update capture](../artifacts/native-asset-minimum-history-2026-10-06.json)
resolves the earlier provider-access gap. Across 36 contiguous queries covering
Ethereum blocks 25781632–26132696, four events matched successful receipts and
historical before/after state. swBTC and USDe changed at block 25932893 on
September 8, 13:17:59 UTC; SolvBTC and xSolvBTC changed at block 26076158 on
September 28, 13:09:11 UTC. The latter on-chain action precedes the September 29
notice. Neither change establishes a withdrawal shutdown or resolves the notice's
inconsistent wording. The maintained renewal and October 7 acceptance retain those
limits; original historical coordinates and route scope remain intact.

The previous documentation-only gap is resolved at the evidence layer. The
historical v12 evidence owns Assets Bridge execution generation 5 and the
Ethereum binding; fixed-block reads prove the precompile, source tBTC identity,
ten mappings, and volatile BTC/USDC limits. The post-v13 execution-generation
boundary is now verified at block 11358000: the live client reports v13.0.0,
wrapper-v6 bytecode is unchanged, and `getBridgeOutChains()` fails immediately
before activation but returns Ethereum and Bitcoin at activation and latest.
The Ethereum proxy history identifies the exact implementation active for the
sampled transfers and the newer current implementation. One inbound USDC trace
and one outbound BTC trace establish direction-specific completion rules.

Registry review accepts the Ethereum Network identity, bounded stable Contract
records, ABI snapshots and activation histories. The accepted private workflow
scope covers the two selected directions; other token representations and
untested mappings require their own evidence:

- The v13 evidence blocker is resolved. The separate generation-6 Contract
  deployment record is accepted for bounded registry use; route and writer
  support remain absent.
- The sampled Ethereum proxy implementation was superseded after the traces;
  its current implementation, bytecode, sequence, validators, threshold,
  selected minima, token count, fee, and owner are now fixed-block evidence.
  A writer still requires fresh reads, complete token-specific preconditions,
  approvals/authorizations, recipient encoding, and exact-call simulation.
- The original two-route review traced Ethereum USDC into Mezo and Mezo BTC
  out to Ethereum. The later USDT candidate above has its own evidence and
  review scope. These traces establish no support for the reverse directions,
  other token mappings or delivery to Bitcoin.
- Qualified review accepted the bounded evidence/model surface; public route,
  relayer, quote, and writer support remain separately gated.

The deployed inbound keeper exposes a critical proof boundary: sequence
acceptance may skip a blocked recipient, missing token mapping, or failed ERC-20
mint. A logless system receipt or advanced sequence is therefore progress, not
standalone recipient-delivery proof.

## Private Native observer review

The additional private source/current-delivery slice is indexed as
`native-transfer-qualification-2026-09-15`. It implements current source
preparation, explicit BTC/ERC20 approval composition, exact Core simulation and
source reconciliation for the two initial routes. Token runtime/proxy checks,
Mezo client reporting, mint authority, current limits and fee estimates are
verified separately from historical completion. Current `WithdrawalFailed`
evidence produces a governance-recovery handoff; no retry is implemented.
The source call cannot enforce a future destination fee. The maintainer accepted
the bounded private scope as-is on October 7; wider routes and independent mint
attribution for confounded batches remain excluded. This does not promote route
support or claim a new live transfer.

The private Native observer now joins both saved directions through the explicit
historical Contracts API. Additional source/runtime and consensus-block evidence
is indexed as `native-delivery-qualification-2026-09-12`, with proposed support
and October 7 maintainer acceptance as-is. Ethereum RPC omits non-EVM Cosmos transactions;
its count alone cannot attribute an inbound balance delta. The retained consensus
block has the same hash and one injected transaction. The observer also requires
one bridge entry, stable mapping and exact sequence/recipient state transition.
Pseudo traces are synthesized by the client and do not report actual mint success.

The accepted private review covers the historical profiles, current source
workflow and stated attribution limits. Wider/multi-entry attribution, separate attestation receipts
and other assets remain gaps. Confirmed failed-payout recovery ends at the
governance handoff. The saved replay does not refresh current transaction
preconditions.

## MEZO NTT

Official `ntt-bridge-mezo-mainnet` and testnet repositories were discovered.
The mainnet configuration includes Mezo, Ethereum, Base, BSC, and Solana. It is
not promoted as a complete supported route matrix. The
[private Mezo/Ethereum profile](../records/mezo-ntt-private-routes.json) now uses
separate admitted NTT 1.3.1 contracts, bounded proxy histories and reproduced
executable/ABI evidence with the retained metadata limitations. Both directional
quotes pass at recorded coordinates; one historical Mezo-to-Ethereum message is
joined to its exact Ethereum digest. Source and queue/recovery tests preserve
token-specific identity and manual delivery. Qualified route/release review,
opposite-direction historical delivery, other destinations and Solana
program/account identity remain separate coverage or review gaps.
