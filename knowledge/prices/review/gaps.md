# Prices gaps

- Qualified reviewers accepted the price module and its contract roots. Current
  feed support remains proposed.
- After the Pyth upgrade, reviewers accepted the proxy, implementation, ABI and
  scoped feed observations. The reads below explain why liveness remains open.
- Both post-upgrade one-hour Pyth reads remained stale, so the evidence does
  not establish live feed support.
- The [private Prices SDK](../../../packages/prices/README.md) implements a
  mainnet Skip reader and deterministic normalization/freshness helpers.
  Public release and wider reader support remain separate review decisions.
- No updater, pusher, credential, subscription, route, trading path, or writer is in scope.
- Off-chain market providers have a source class but no provider instance in the bounded bootstrap.
- DEX observations and quotes require their owning Pools/routing modules and are not produced here.

These gaps prevent support promotion; they do not invalidate the accepted
ownership model or either immutable fixed-block evidence generation.

## September 13 refresh disposition

The current mainnet full-history observation matches the accepted source pins,
ABIs, runtime, implementation history and feed outcomes. Earlier evidence stays
immutable and the new Contracts observation retains its supersession reference.
Fresh current-state captures for both networks still distinguish usable Skip
observations from stale Pyth diagnostics under the explicit one-hour policy.

Testnet's original proxy creation-state storage could not be reread through the
indexed public RPC or the assessed dRPC alternative. Its recent upgrade boundary
is available; that partial history does not satisfy the complete historical
refresh. Other assessed public endpoints failed availability checks. Testnet
full-history evidence remains expired, and unscoped Contracts/Prices checks
continue to reject it. An archive source covering the original creation boundary
would be required to finish that separate historical scope. The current
[network policy](../../../docs/guides/oracle-evidence-refresh.md#testnet-historical-archive-exception)
excludes long-term testnet archive recovery from required maintenance.
Current-state captures cannot replace those historical requests or qualify
testnet reader support.
