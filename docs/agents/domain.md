# Domain Docs

How engineering skills consume this repo's domain documentation.

## Before exploring, read these

- `GLOSSARY.md` at the repo root.
- `docs/adr/`: ADRs that touch the area being changed.

If a file does not exist, proceed silently.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── docs/adr/
└── src/
```

## Use the glossary's vocabulary

Name domain concepts with the terms in `GLOSSARY.md`. Do not drift to synonyms the glossary avoids. If a concept is missing, note it for a later domain-modeling pass.

## Flag ADR conflicts

If work contradicts an existing ADR, surface the conflict explicitly rather than silently overriding it.
