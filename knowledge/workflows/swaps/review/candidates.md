# Swap and routing candidate inventory

This table records decisions made during the routing evidence review. To see
which routes you can quote or execute with the private package today, use the
[Swaps guide](../../../../packages/swaps/README.md). It distinguishes sequential
mixed swaps from the supported shape of the private atomic recipe.

| Candidate                                                       | Decision                            | Reason                                                                                                                                                               |
| --------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dedicated `workflows/swaps` module                              | Accepted knowledge model            | Routing crosses pool families and consumes transaction lifecycle rules without owning pool accounting or generic execution.                                          |
| Basic Router direct/multi-hop                                   | Evidence-verified, support none     | Accepted Contract/source/ABI, current roots, current `getAmountsOut`, and exact historical two-hop replay are pinned.                                                |
| CL Router direct                                                | Evidence-verified, support none     | Accepted Contract/source/ABI and exact historical `exactInputSingle` replay are pinned; the historical zero minimum is retained as negative evidence.                |
| CL Router multi-hop                                             | Source-verified, support none       | `exactInput` and packed path/payer semantics are reproduced, but no historical multi-hop transaction is used as support proof.                                       |
| Current official Quoter                                         | Retain as gap                       | Official current documentation publishes no Quoter coordinate.                                                                                                       |
| Legacy Universal Router and Quoter                              | Bounded candidate evidence accepted | Independent source/ABI/build and bounded deployment/runtime qualification is retained by Contracts; canonical target admission and supported APIs remain unapproved. |
| Universal Router command expansion / Permit2                    | Disabled                            | Reproducing the legacy Router does not qualify every command, payer path, native behavior or Permit2 fallback.                                                       |
| Atomic basic+CL route                                           | Candidate accepted; SDK unselected  | One legacy Router transaction proves a bounded atomic CL/basic path; the implemented separate-router API remains sequential.                                         |
| Sequential basic+CL plan                                        | Private implementation accepted     | Each leg is a distinct transaction and must be re-quoted, re-simulated, tracked, and reconciled after the prior leg.                                                 |
| Unsafe/basic fee-on-transfer/CL sweep-refund-multicall families | Disabled                            | Their amount, custody, balance, or composition semantics require separate evidence and qualified review.                                                             |
| Public reader/writer                                            | Out of scope                        | Requires a separate package task, interface/dependency decision, fresh exact-call evidence, tests, and qualified review.                                             |
