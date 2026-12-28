# D-039 — A closed task has criteria, and its id is its own

- Status: accepted
- Date: 2026-12-28
- Supersedes: none
- Tasks: T-029

## Context

D-013 made `done` checkable, but two gaps remain, both reproduced on 0.14.0 on 2026-12-28. The linter
counts unchecked criteria, so a task with no criteria at all has none unchecked and closes. And two
task files sharing one id both pass, which makes every journal line, evidence file, and reference to
that id ambiguous.

## Decision

A `done` task needs at least one checked acceptance criterion. Every task id, and every decision id,
belongs to exactly one file. `harness-lint` fails on either, naming the files involved.

## Consequences

- All 28 task records in this repository already satisfy both rules; no existing record changes.
- An adopter may hold a closed task that goes red on upgrade. The criterion rule therefore binds
  tasks from 0.15.0 onward; the unique-id rule binds always, because a duplicate id has no reading
  under which it is correct.
- Two branches that each create the next id now collide in lint after the merge, not silently.
- A criterion can still be vacuous. D-018 already declined to lint wording, and this keeps to that.

## References

- `scripts/harness-lint.mjs`
- `D-013`, `D-018`, `T-029`
