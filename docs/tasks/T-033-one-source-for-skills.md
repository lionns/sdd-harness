---
id: T-033
title: Load the rules in Claude and share skills with every agent
status: done
profile: solo
harness: 0.16.0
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

- [x] `CLAUDE.md` contains the `@AGENTS.md` import and no rule of its own.
- [x] WHEN `--claude` is passed THE SYSTEM SHALL install the skills in `.claude/skills` only.
- [x] WHEN `--codex` or `--antigravity` is passed THE SYSTEM SHALL install them in `.agents/skills` once.
- [x] WHEN any installed copy is edited THE SYSTEM SHALL fail lint through the lock, naming the file.
- [x] WHEN skills and gate are installed together for all three agents THE SYSTEM SHALL pass its own gates.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/init.test.mjs tests/lock.test.mjs`.

## Assumptions

- D-043 is accepted and T-032 is done before this starts.

## Risks

- An adopter's own `CLAUDE.md` is never overwritten without `--force`, so it may lack the import. The installer should say which line to add.

## Outcome

- Changes: `CLAUDE.md` imports `AGENTS.md`; the three skills have one source and two destinations.
- Files: `CLAUDE.md`, `templates/{CLAUDE.md,skills}`, `.agents/skills/`,
  `scripts/harness-{init,manifest}.mjs`, README, CHANGELOG, `harness.lock`, two test files.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-033.json`; `npm run check` 232 passed, 1 skipped, lint clean.
- Not executed: an agent actually loading the import or a skill. That is T-034.
- Decisions recorded: none; D-043 as accepted.
- Follow-up: T-034, including whether OpenCode lists each skill twice.

## Review

- A project with its own `CLAUDE.md` is still refused without `--force`; the message now gives the
  line to add, so keeping the file does not silently leave the rules unloaded.
- The lock pins both copies, and a test keeps vendor names out of the shared skills.
- Reviewed only by the implementing agent.

## Trace

- 2026-12-28 — role: Implementer
  - read: D-043, the installer, the manifest, and the three skills
  - did: 6 failing tests first, then the move and the import
  - checks: recorded in evidence
  - blockers: none
