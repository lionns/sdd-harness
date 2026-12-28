# D-040 — The harness runs the checks a project declares

- Status: accepted
- Date: 2026-12-28
- Supersedes: partially D-034
- Tasks: T-030

## Context

A standard task closes with a record that says its tests failed, because the linter reads that a
check is named, never its result. Lean records real exit codes but lets the agent choose the command:
`true` passes as baseline and final. Both were reproduced on 0.14.0 on 2026-12-28.

## Decision

`harness.json` accepts `checks`: `{"baseline": [...], "final": [...]}`, each entry a command as an
argument array. `harness-evidence <task> baseline|final` runs every declared command and records the
exit codes; once `checks` is declared it refuses a command passed by hand for those two phases. From
0.15.0, closing a task in either workflow requires passing evidence for both, and for the
task-specific check, whose command stays the task's own.

## Consequences

- The command is fixed in a governed file, so weakening it shows up in a diff that needs approval.
- `checks` absent keeps the 0.14.0 rules and prints one notice, so adopters upgrade without going
  red. New installs declare both lists empty, and an empty list blocks closure until filled.
- Standard projects gain `docs/evidence/`, one file per task; the journal and trace rules stay.
- The task-specific command can still be trivial. It is visible in the record, and catching it is a
  reviewer's job; the linter does not claim otherwise.
- An evidence file can be forged by hand. This stops shortcuts and mistakes, not a determined liar;
  CI running the same declared commands is the independent check.
- Commands come from the repository itself, the same trust as `npm test`.

## References

- `scripts/harness-evidence.mjs`, `docs/project/quality-gates.md`
- `D-015`, `D-034`, `D-035`, `T-030`
