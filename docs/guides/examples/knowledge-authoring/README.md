# Synthetic knowledge-authoring example

`synthetic-widget-catalog/` is a documentation-only v0.4 module used by the
[knowledge-authoring guide](../../KNOWLEDGE_AUTHORING.md). It is deliberately
outside the canonical `knowledge/` tree and root catalog. Every name, value,
timestamp, source, and observation is fictional; nothing here is Mezo evidence
or a support claim.

Start with the [widget specification](synthetic-widget-catalog/artifacts/widget-specification.json).
Follow the [observation](synthetic-widget-catalog/evidence/observations.json) to the
[widget record](synthetic-widget-catalog/records/widgets.json), then open the
[generated reference](synthetic-widget-catalog/generated/reference.md) to see what the reader gets.
The checks can all pass while the record still awaits review.

Do not copy the example lifecycle values, source classification, or module ID
into a real module. Follow the guide to copy the module into a temporary
repository, exercise it, and delete that disposable directory afterward.
