# Memory lifecycle examples

Compare the four fictional entries below to see where an observation belongs
while it awaits verification, after review, when its decision moves into a
canonical document, and when it becomes stale. Each example uses the same
provider-neutral memory schemas as the live stores.

| File                                                    | Store example | Status       | Purpose                                       |
| ------------------------------------------------------- | ------------- | ------------ | --------------------------------------------- |
| [Discovered observation](example-discovered-local.json) | local         | `discovered` | Unverified observation retained for follow-up |
| [Verified pointer](example-verified-shared.json)        | shared        | `verified`   | Reviewed compact pointer                      |
| [Promoted pointer](example-promoted-pointer.json)       | shared        | `promoted`   | Canonical owner now contains the decision     |
| [Deprecated context](example-deprecated-context.json)   | shared        | `deprecated` | Stale context routes to its replacement       |

[Local](local-index.example.json) and [shared](shared-index.example.json) indexes show the matching
selection metadata. The examples intentionally contain no credentials,
private endpoints, personal data, deployed addresses, ABIs, or raw logs.

Use the manual validation procedure in the
[memory management guide](../../MEMORY_MANAGEMENT.md#validate-an-entry-manually). Do not copy these
fixtures into a live store as real findings.
