---
id: T-033
title: Load the rules in Claude and share skills with every agent
status: ready
profile: solo
harness: 0.14.0
role: Implementer
goal: Make CLAUDE.md import AGENTS.md, and install the same three skills where each supported agent looks for them.
decisions: [D-043]
implements: [FR-24]
---

## Sources

- `docs/decisions/D-043-shared-instructions-one-source.md`
- `templates/CLAUDE.md`, `templates/claude/skills/`
- `scripts/harness-init.mjs`, `scripts/harness-manifest.mjs`

## Scope

- `@AGENTS.md` in `CLAUDE.md`, here and in `templates/`, still at most three lines.
- Move the skills to `templates/skills/`; copy them per flag as D-043 says.
- A test that every installed copy equals its source.

## Out of Scope

- New skills, or vendor-specific skill metadata.
- Generating `GEMINI.md`; Antigravity reads `AGENTS.md`.
- Rewriting `AGENTS.md`.

## Acceptance Criteria

- [ ] `CLAUDE.md` contains the `@AGENTS.md` import and no rule of its own.
- [ ] WHEN `--claude` is passed THE SYSTEM SHALL install the skills in `.claude/skills` only.
- [ ] WHEN `--codex` or `--antigravity` is passed THE SYSTEM SHALL install them in `.agents/skills` once.
- [ ] WHEN any installed copy is edited THE SYSTEM SHALL fail lint through the lock, naming the file.
- [ ] WHEN skills and gate are installed together for all three agents THE SYSTEM SHALL pass its own gates.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/init.test.mjs tests/lock.test.mjs`.

## Assumptions

- D-043 is accepted and T-032 is done before this starts.

## Risks

- An adopter's own `CLAUDE.md` is never overwritten without `--force`, so it may lack the import. The installer should say which line to add.
