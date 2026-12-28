---
id: T-030
title: Run the checks a project declares and require them at closure
status: done
profile: solo
harness: 0.14.0
role: Implementer
goal: Make closing a task depend on the recorded result of commands declared in harness.json, in both workflows.
decisions: [D-040, D-044]
implements: [FR-21]
---

## Sources

- `docs/decisions/D-040-harness-runs-the-declared-checks.md`
- `docs/decisions/D-044-close-under-the-current-version.md`, added after the review of T-029
- `scripts/harness-evidence.mjs`, `scripts/harness-lint.mjs`, `scripts/harness-init.mjs`
- `templates/harness.json`, `templates/project/quality-gates.md`, `pilot/contract.md`

## Scope

- `checks` in `harness.json`: shape validation, and the notice when it is absent.
- `harness-evidence` runs the declared list for baseline and final, in either workflow.
- Lint requires passing baseline, task-specific, and final evidence for 0.15.0 closures.
- Lint requires a closure `HEAD` does not hold to declare the project's version (D-044).
- Every install receives `harness-evidence.mjs`; a new install declares empty lists, `--adopt` none.
- This repository declares its own checks. Documents, skills, and pilot contracts follow.

## Out of Scope

- Binding evidence to the code state (T-031).
- Detecting a trivial task-specific command.
- Running checks inside the turn-end or pre-push hook, which would make both slow.

## Acceptance Criteria

- [x] WHEN `checks` is declared and a final command fails THE SYSTEM SHALL record its exit code, exit non-zero, and refuse closure.
- [x] WHEN `checks` is declared and a command is passed by hand for baseline or final THE SYSTEM SHALL refuse it.
- [x] WHEN a list is empty THE SYSTEM SHALL refuse closure and name the key to fill.
- [x] WHEN `checks` is absent THE SYSTEM SHALL apply the 0.14.0 rules and print one notice.
- [x] WHEN a standard task records failing tests and is set to `done` THE SYSTEM SHALL fail lint.
- [x] WHEN a task closes declaring an older version than the project's THE SYSTEM SHALL fail lint,
  unless `HEAD` already holds that closure.
- [x] WHEN a fresh install declares a check and closes one task in each workflow THE SYSTEM SHALL pass lint, status, and pre-push together.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/evidence.test.mjs tests/init.test.mjs` (the first is new).

## Assumptions

- D-040 is accepted and T-029 is done before this starts.
- Baseline evidence is recorded before implementation; the harness orders entries, it cannot prove intent.

## Risks

- `npm run check` includes lint, so the final check runs while the task is still `doing`. The skill must state that order.
- An evidence file per task adds noise to diffs. Output is kept only for failures, as today.

## Outcome

- Changes: `harness.json` declares `checks`; `harness-evidence` runs them for baseline and final and
  refuses a command passed by hand. From 0.15.0 a closure in either workflow needs passing runs, a
  new closure's final run must be the declared one, and it must declare the current version.
- Files: `scripts/harness-{evidence,lint,init}.mjs`, `scripts/lib/harness.mjs`, `harness.json`,
  templates, skills, pilot guide, `docs/sdd/{HARNESS,PROTOCOLS}.md`, README, two test files, lock.
- Baseline result: `npm run check` 150/150, by hand; the recorder did not exist for this task yet.
- Final result: `docs/evidence/T-030.json`; `npm run check` 165/165, lint clean.
- Decisions recorded: D-040, D-044.
- Follow-up: T-031 is the first closure these rules bind.

## Review

- Low · `scripts/harness-lint.mjs` · a standard closure committed without evidence passes later runs,
  because `HEAD` holds it · the window D-044 names · CI running the declared checks covers it.
- Low · `scripts/harness-evidence.mjs` · `npm` is `npm.cmd` on Windows and is not started without a
  shell, so the check is recorded as failed · unchanged from 0.14.0 and untested here · own task.
- Self-review by the implementing agent; no independent review was made.

## Trace

- 2026-12-28 — role: Implementer
  - read: D-040, D-044, evidence, lint, init, and lib scripts, lean and init tests, pilot guide
  - did: 13 tests first (12 failed as expected), then the rules, installer, documents, and skills
  - checks: baseline 150/150 by hand; task-specific and final as recorded in evidence
  - assumptions: none beyond those listed
  - blockers: none
