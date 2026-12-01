# Institutional MUSD debt candidates

The qualified Level 3 review covered two Enclave identities, the upgraded debt
manager, the accounting rules and observations at the recorded blocks. It
accepted three logical contract identities and their ABIs. The four
implementation source bundles reproduce the corresponding executable bytecode.

## What the review left open

- **Application support.** That review covered the protocol evidence. For the
  private position reader and calculations, see the [SDK package](../../../../../packages/protocols/musd-institutional-debt/README.md).
  The review did not qualify a reader or writer for release.
- **Changing state.** Roles, allowed targets and selectors, UTXOs, caps, rates,
  thresholds, positions and totals all describe specific blocks. Read the
  relevant state again before relying on it.
- **Broader claims.** The review established no liquidation capability,
  combined collateral ratio for classic and institutional debt, product
  backing ratio, strategy exposure or portfolio allocation model.
