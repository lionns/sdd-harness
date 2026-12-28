---
id: T-035
title: Close the findings of the independent 0.15.0 review
status: done
profile: solo
harness: 0.15.0
role: Implementer
goal: Reproduce the findings Codex reported on pull request 5, and fix the confirmed ones before 0.15.0 is merged.
decisions: [D-040, D-041, D-044]
implements: [FR-21, FR-22]
---

## Sources

- Codex CLI 0.180.0 review of `a119382..0e3c520`, read-only, 2026-12-28; findings listed in § Review
- `docs/decisions/D-040-harness-runs-the-declared-checks.md`, `D-041-…`, `D-044-…`
- Owner instruction, 2026-12-28: fix the confirmed findings and update the pull request

## Scope

- One test per finding, failing before its fix.
- Fixes that make the code do what D-040, D-041, and D-044 already say.
- Documents and templates the findings show to be wrong.

## Out of Scope

- Changing an accepted decision, or starting `.cmd` files on Windows.
- T-032 to T-034.

## Acceptance Criteria

- [x] WHEN a check changes files while it runs THE SYSTEM SHALL not let that run support a closure.
- [x] WHEN git is present and fails THE SYSTEM SHALL fail lint in a sentence, and record no evidence.
- [x] WHEN code outside the harness's directory changes in the same repository THE SYSTEM SHALL void
  the evidence.
- [x] WHEN the recorded baseline is not the declared one, or comes late, THE SYSTEM SHALL refuse closure.
- [x] WHEN a finished task is moved to an older version THE SYSTEM SHALL fail lint.
- [x] WHEN the docs directory is renamed THE SYSTEM SHALL keep finished tasks finished.
- [x] The remaining findings each have a passing test, or a stated reason for not having one.
- [x] WHEN all of it runs with the earlier rules THE SYSTEM SHALL pass the whole suite.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-0.15.test.mjs tests/fingerprint.test.mjs tests/evidence.test.mjs`

## Assumptions

- D-041 says "tracked and unignored files" with no limit to a subdirectory, so hashing the whole
  repository applies the decision rather than changing it.

## Risks

- In a monorepo, any edit in the same checkout voids open evidence. That is the safe direction.

## Outcome

- Changes: all 14 findings confirmed and fixed; no accepted decision changed.
- Files: `scripts/lib/harness.mjs`, `scripts/harness-{lint,evidence,status}.mjs`, README, CHANGELOG,
  PROTOCOLS, quality gates, two templates, `harness.json`, `harness.lock`, two test files.
- Baseline result: T-031's final run was green on the reviewed code. The baseline recorded here ran
  after the fixes, because the recorder it needs is part of them.
- Final result: `docs/evidence/T-035.json`; `npm run check` 191 passed, 1 skipped, lint clean.
- Not executed: the non-UTF-8 name test, which needs Linux, and anything on Windows.
- Decisions recorded: none. `harness.json` runs `node --run check`, the same script without `npm`.
- Follow-up: run the suite on Linux and Windows in CI.

## Review

- High · 1 · a check that rewrote code was recorded against the result · the run now names no code.
- High · 2 · any git failure skipped the comparisons · now a lint problem; the recorder stops.
- High · 3 · sibling packages in a monorepo were not hashed · the whole repository is.
- Medium · 4 · a hand-picked or late baseline was accepted · it must be the declared one, and first.
- Medium · 5 · the lean migration dropped old versions from the changelog · instructions corrected and
  run on a 0.14.0 install.
- Medium · 6, 7 · finished tasks were lost on a docs rename, or could move to an older version ·
  `HEAD`'s own configuration and version are read.
- Medium · 8, 9 · a directory replaced by a file crashed; some names were misread · fixed.
- Medium · 10 · `npm` does not start on Windows · documents use `node --run`; untested there.
- Medium · 11 · a malformed project version switched rules off · reported.
- Low · 12, 13, 14 · NUL in a command, fenced criteria, adoption order · fixed.
- Found while fixing: a link to a subdirectory looked like having no repository · fixed with a test.
- The fixes themselves were reviewed only by the implementing agent.

## Trace

- 2026-12-28 — role: Implementer
  - read: the review, D-040, D-041, D-044, evidence, lint, status, and lib scripts
  - did: one failing test per finding, then the fixes; finding 5 by hand on two installs
  - checks: recorded in evidence
  - blockers: Docker was not running, so Linux was not tried
