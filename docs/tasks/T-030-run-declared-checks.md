---
id: T-030
title: Run the checks a project declares and require them at closure
status: ready
profile: solo
harness: 0.14.0
role: Implementer
goal: Make closing a task depend on the recorded result of commands declared in harness.json, in both workflows.
decisions: [D-040]
implements: [FR-21]
---

## Sources

- `docs/decisions/D-040-harness-runs-the-declared-checks.md`
- `scripts/harness-evidence.mjs`, `scripts/harness-lint.mjs`, `scripts/harness-init.mjs`
- `templates/harness.json`, `templates/project/quality-gates.md`, `pilot/contract.md`

## Scope

- `checks` in `harness.json`: shape validation, and the notice when it is absent.
- `harness-evidence` runs the declared list for baseline and final, in either workflow.
- Lint requires passing baseline, task-specific, and final evidence for 0.15.0 closures.
- Every install receives `harness-evidence.mjs`; a new install declares empty lists, `--adopt` none.
- This repository declares its own checks. Documents, skills, and pilot contracts follow.

## Out of Scope

- Binding evidence to the code state (T-031).
- Detecting a trivial task-specific command.
- Running checks inside the turn-end or pre-push hook, which would make both slow.

## Acceptance Criteria

- [ ] WHEN `checks` is declared and a final command fails THE SYSTEM SHALL record its exit code, exit non-zero, and refuse closure.
- [ ] WHEN `checks` is declared and a command is passed by hand for baseline or final THE SYSTEM SHALL refuse it.
- [ ] WHEN a list is empty THE SYSTEM SHALL refuse closure and name the key to fill.
- [ ] WHEN `checks` is absent THE SYSTEM SHALL apply the 0.14.0 rules and print one notice.
- [ ] WHEN a standard task records failing tests and is set to `done` THE SYSTEM SHALL fail lint.
- [ ] WHEN a fresh install declares a check and closes one task in each workflow THE SYSTEM SHALL pass lint, status, and pre-push together.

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
