---
id: T-029
title: Require criteria at closure and one file per id
status: ready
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

- [ ] WHEN a 0.15.0 task is `done` with no criterion THE SYSTEM SHALL exit non-zero naming the file.
- [ ] WHEN a task closed under 0.14.0 or earlier has no criterion THE SYSTEM SHALL not report it.
- [ ] WHEN two task files or two decision files share an id THE SYSTEM SHALL name both files.
- [ ] WHEN both rules and an existing rule are broken together THE SYSTEM SHALL report all of them in one run.
- [ ] This repository's own records pass without edits.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/lint.test.mjs`, including the two false greens reproduced on 2026-12-28.

## Assumptions

- D-039 is accepted before this starts.
- PR #4 is merged, so `main` holds 0.14.0.

## Risks

- An adopter with a duplicate id goes red on upgrade. Intended; the message names both files.
