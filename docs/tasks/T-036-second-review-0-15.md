---
id: T-036
title: Close the findings of the second 0.15.0 review
status: done
profile: solo
harness: 0.15.0
role: Implementer
goal: Fix what the second Codex review found in the fixes of T-035, and stop a closure from being committed with unchecked code.
decisions: [D-040, D-041, D-044, D-045]
implements: [FR-21, FR-22]
---

## Sources

- Codex CLI 0.180.0 review of commit `53b6e96`, read-only, 2026-12-28; findings in § Review
- `docs/decisions/D-045-staged-code-is-the-checked-code.md`
- Owner instruction, 2026-12-28: approve D-045, fix the agreed list, document the rest

## Scope

- One test per finding on the agreed list, failing before its fix.
- The staged-code rule of D-045.
- The accepted limits, written down in `README.md`.

## Out of Scope

- Hashing uncommitted submodule edits, and catching checks redefined to pass a baseline.
- CI, and T-032 to T-034.

## Acceptance Criteria

- [x] WHEN a path is staged with other contents than were checked THE SYSTEM SHALL refuse the closure.
- [x] WHEN the closure is staged THE SYSTEM SHALL require the code it was checked with to be staged.
- [x] WHEN any command of a run changes code, baseline included, THE SYSTEM SHALL not let it close.
- [x] WHEN there is no commit yet THE SYSTEM SHALL still check order and declared commands.
- [x] WHEN two recorders finish together THE SYSTEM SHALL keep both results.
- [x] The remaining agreed findings each have a passing test.
- [x] The accepted limits are in `README.md`.
- [x] WHEN all of it runs with the earlier rules THE SYSTEM SHALL pass the whole suite.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-0.15.test.mjs tests/review-0.15-fixes.test.mjs tests/fingerprint.test.mjs tests/evidence.test.mjs`

## Assumptions

- The harness guards against mistakes, not against someone set on deceiving it.

## Risks

- Unrelated local edits block a staged closure. D-045 accepts that, and the message names the paths.

## Outcome

- Changes: 13 findings confirmed; the agreed ones fixed, the accepted limits documented.
- Files: `scripts/lib/harness.mjs`, `scripts/harness-{lint,evidence}.mjs`, both `pre-push` hooks,
  README, CHANGELOG, PROTOCOLS, lean instructions and foundation, `harness.lock`, D-045, tests.
- Baseline result: T-035's final run was green on the reviewed code. The baseline recorded here ran
  after the fixes, because the recorder it needs is part of them.
- Final result: `docs/evidence/T-036.json`; `npm run check` 207 passed, 1 skipped, lint clean.
- Also run: 14 protections removed one at a time in copies, each caught by a test.
- Not executed: anything on Linux or Windows.
- Decisions recorded: D-045.
- Follow-up: CI on Linux and Windows running the declared checks.

## Review

- High · 1 · a baseline that rewrote code counted, and a restored edit went unseen · fixed between
  commands; within one command it is a documented limit.
- High · 2 · before the first commit any order or command passed · fixed; checks redefined midway
  through a task are a documented limit.
- High · 3 · a commit could take code that was not checked · D-045.
- High · 4 · uncommitted submodule edits · documented limit.
- Medium · 5, 6, 7, 8 · downgrade with the project, hidden git failures, `docs` in another case, a
  path ending in a carriage return · fixed.
- Medium · 9 · `node --run` skips `pretest`, introduced by T-035 · documented where it is suggested.
- Medium · 10 · simultaneous recorders lost a result · locked and replaced atomically.
- Low · 11, 12, 13 · fences, lean adoption order, push hook below the top · fixed.
- These fixes were reviewed only by the implementing agent.

## Trace

- 2026-12-28 — role: Implementer
  - read: the second review, D-040, D-041, D-044, the scripts, hooks, and lean templates
  - did: 16 failing tests first, then the fixes and D-045
  - checks: recorded in evidence
  - blockers: none
