---
id: T-029
title: Require criteria at closure and one file per id
status: done
profile: solo
harness: 0.14.0
role: Implementer
goal: Make harness-lint reject a closed task that states no acceptance criterion, and any id claimed by two files.
decisions: [D-039]
implements: [FR-20]
---

## Sources

- `docs/decisions/D-039-closure-needs-criteria-and-unique-ids.md`
- `scripts/harness-lint.mjs` § closure integrity
- `tests/lint.test.mjs`

## Scope

- Lint rule: a `done` task from 0.15.0 onward has at least one checked criterion.
- Lint rule: a task id or decision id appears in exactly one file, at any version.
- Definition of Done wording in `docs/sdd/HARNESS.md`, inside the existing line budget.

## Out of Scope

- Judging whether a criterion is meaningful (D-018).
- Renumbering a duplicate automatically.
- Releasing: 0.15.0 ships once, at the end of T-031.

## Acceptance Criteria

- [x] WHEN a 0.15.0 task is `done` with no criterion THE SYSTEM SHALL exit non-zero naming the file.
- [x] WHEN a task closed under 0.14.0 or earlier has no criterion THE SYSTEM SHALL not report it.
- [x] WHEN two task files or two decision files share an id THE SYSTEM SHALL name both files.
- [x] WHEN both rules and an existing rule are broken together THE SYSTEM SHALL report all of them in one run.
- [x] This repository's own records pass without edits.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/lint.test.mjs`, including the two false greens reproduced on 2026-12-28.

## Assumptions

- D-039 is accepted before this starts.
- PR #4 is merged, so `main` holds 0.14.0.

## Risks

- An adopter with a duplicate id goes red on upgrade. Intended; the message names both files.

## Outcome

- Changes: from 0.15.0 a closed task needs a checked criterion; at any version, a task or decision id
  claimed by two files fails and both are named. Both rules run beside the existing ones.
- Files: `scripts/harness-lint.mjs`, `tests/lint.test.mjs`, `docs/sdd/HARNESS.md`, `README.md`,
  `harness.lock`.
- Baseline result: `npm run check` 144/144, lint clean (2026-12-28).
- Final result: `npm run check` 150/150, lint clean, `docs/sdd` 590/650 lines. In a fresh install,
  both false greens reproduced on 2026-12-28 now exit 1, and the corrected record exits 0.
- Decisions recorded: D-039.
- Follow-up: T-030 should settle the first finding below, which weakens its own rule as well.

## Review

- Medium · `scripts/harness-lint.mjs` · a new task can declare an older `harness:` version and avoid
  a rule that binds from 0.15.0 · the same already holds for the 0.12 lean rules · require a task
  that `HEAD` does not hold as closed to declare the project's version.
- Self-review by the implementing agent; no independent review was made.

## Trace

- 2026-12-28 — role: Implementer
  - read: D-039, `scripts/harness-lint.mjs`, `tests/lint.test.mjs`, `tests/helpers/fixture.mjs`
  - did: six tests first (three failed as expected), then both rules, documents, and lock
  - checks: `node --test tests/lint.test.mjs` 46/46; `npm run check` as in Outcome
  - assumptions: D-039 accepted by the owner and PR #4 merged, both on 2026-12-28
  - blockers: none
