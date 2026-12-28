---
id: T-037
title: Run the declared checks in CI on Linux, macOS, and Windows
status: doing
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

- [ ] WHEN a pull request changes THE SYSTEM SHALL run the declared checks on Linux, macOS, and Windows.
- [ ] WHEN `STATUS.md` is committed stale THE SYSTEM SHALL fail before regenerating it.
- [ ] The whole suite passes on the three platforms, and each skip states its reason.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: the workflow run on pull request 5

## Assumptions

- Node 24 is the declared minimum; Node 26 is run on Linux only, to see what comes next.

## Risks

- Actions are third-party code, so they are pinned by commit and given read access only.

## Trace

- 2026-12-28 — in progress
