# mUSDC lending candidates

When looking up the BTC/mUSDC market, distinguish the contracts it depends on
from the market itself. The reviewed records identify them as follows.

| Item | What the review accepted | How to look it up |
| --- | --- | --- |
| Morpho | Contract registry identity | Use the reviewed deployment and its full ABI. |
| AdaptiveCurveIrm | Contract registry identity | Use the reviewed deployment and its full ABI. |
| BTC/mUSDC oracle proxy | Market dependency | Use the reviewed proxy and ABI together with the accepted Skip feed identity. |
| BTC/mUSDC market | Stable market ID | Match the exact market tuple and its `CreateMarket` event. |

The market ID identifies the configuration in Morpho. For its components,
use the [market records](../index.json) and the [lending overview](../README.md).
