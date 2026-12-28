# D-044 — A task closes under the project's current version

- Status: accepted
- Date: 2026-12-28
- Supersedes: none
- Tasks: T-030

## Context

New rules bind tasks from the version that introduced them, so that upgrading does not turn finished
work red. A task states its own version, though, so a new task can declare `0.14.0` and avoid every
rule that came later. The review of T-029 found this; the 0.12 lean rules had the same hole. The
owner approved closing it in T-030 on 2026-12-28.

## Decision

From 0.15.0, a task whose closure `HEAD` does not hold yet must declare the version in
`harness.json`. A closure `HEAD` already holds keeps the version, and the rules, it closed under.

## Consequences

- "Finished work" is decided by git rather than by the task's own claim.
- A task planned before an upgrade and closed after it moves to the new version, and meets its rules.
- Known window, shared with D-041: a closure committed without lint having run counts as held. So
  does a held task that is reopened and closed again.
- Without git or a first commit nothing can be compared; lint says so in a notice and does not fail.
- A release task declares the version it releases, so the harness is the first to meet its own rules.

## References

- `scripts/harness-lint.mjs`, `scripts/lib/harness.mjs`
- `D-004`, `D-039`, `D-040`, `D-041`, `T-030`
