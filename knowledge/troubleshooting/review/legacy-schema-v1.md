# Legacy troubleshooting record notes

For current issue records, follow the [troubleshooting index](../index.json)
to the structural schemas and semantic checks. The notes below describe the
pre-v0.4 records. They used record-kind schema version `1` and the validator
then located at `scripts/validate-troubleshooting-knowledge.ts`.

The historical records used the following fields and evidence requirements.

- stable ID, category, status, severity, review status, and dates;
- one scoped symptom and affected environment/version;
- prerequisites plus deterministic diagnostic steps;
- expected, observed, and control outcomes;
- a verified cause, or an explicit statement that deeper cause is unknown;
- a safe mitigation that does not conceal failure or bypass validation;
- canonical owner links or v0.4 logical references and exact evidence locators;
- at least two repeated cases, or an explicit stronger deterministic
  source/test basis;
- limitations and review/expiry guidance.

The issue record may explain the diagnosis but must not become a second owner
for addresses, ABIs, formulas, or governed parameter values. Human guides route
to stable issue resources and canonical domain owners.
