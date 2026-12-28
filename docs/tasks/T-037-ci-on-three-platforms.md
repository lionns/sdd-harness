---
id: T-037
title: Run the declared checks in CI on Linux, macOS, and Windows
status: done
profile: solo
harness: 0.15.0
role: Implementer
goal: Run this repository's checks on every platform an adopter may use, and fix what fails there.
decisions: [D-040, D-041, D-045]
implements: [FR-21, FR-22]
---

## Sources

- Owner instruction, 2026-12-28: add the CI to pull request 5 and fix what fails
- `docs/decisions/D-041-evidence-names-the-code-it-checked.md` and D-045, which name CI as the cover
  for a closure committed without lint
- `docs/project/quality-gates.md`

## Scope

- One GitHub Actions workflow running the linter and the declared checks.
- Fixes for what fails on a platform, each covered by a test that runs there.

## Out of Scope

- Shipping a workflow to adopters, branch protection, or any release step.

## Acceptance Criteria

- [x] WHEN a pull request changes THE SYSTEM SHALL run the declared checks on Linux, macOS, and Windows.
- [x] WHEN `STATUS.md` is committed stale THE SYSTEM SHALL fail before regenerating it.
- [x] The whole suite passes on the three platforms, and each skip states its reason.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: the workflow run on pull request 5

## Assumptions

- Node 24 is the declared minimum; Node 26 is run on Linux only, to see what comes next.

## Risks

- Actions are third-party code, so they are pinned by commit and given read access only.

## Outcome

- Changes: a workflow for Linux, macOS, and Windows; two Windows defects of the harness fixed.
- Files: `.github/workflows/check.yml`, `scripts/harness-{lint,init}.mjs`, `.gitattributes` for both
  hook directories, CHANGELOG, quality gates, `harness.lock`, five test files.
- Baseline result: green on macOS before the change; Windows had never been run.
- Final result: `docs/evidence/T-037.json`; `npm run check` 208 passed, 1 skipped on macOS.
- Also run: run 52346537937, green on Linux with Node 24 and 26, macOS, and Windows with Node 24.
- Not executed: a real agent session on Windows, and an install from Windows used on another system.
- Decisions recorded: none; the workflow is the CI that D-041 and D-045 already name.
- Follow-up: requiring the check before a merge is a repository setting, left to the owner.

## Review

- High · any clone with CRLF failed lint as stale · line endings are ignored in that comparison.
- High · with CRLF the push hook could not run, so nothing could be pushed · it is always checked out
  with LF.
- Medium · a hook added from Windows is not executable elsewhere · the installer says how to fix it.
- Low · two tests assumed Unix · one now runs the hook through git, the other checks the notice.
- Reviewed only by the implementing agent.

## Trace

- 2026-12-28 — role: Implementer
  - read: the CI logs of each failing run, installer, manifest, and hook tests
  - did: reproduced the CRLF defects locally in a clone, then fixed them with a test
  - checks: recorded in evidence, and the run above
  - blockers: none
