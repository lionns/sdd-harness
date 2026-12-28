# D-041 — Evidence names the code it checked

- Status: accepted
- Date: 2026-12-28
- Supersedes: none
- Tasks: T-031

## Context

Evidence records when a command passed, not what it passed against. On 0.14.0 a file added after the
final check left the closed task clean (reproduced 2026-12-28). Green evidence for code that no longer
exists is the most misleading record the harness can hold.

## Decision

Each evidence entry carries a fingerprint: a hash over the paths and git blob ids of tracked and
unignored files, excluding the harness's own records. At closure, the task-specific and final entries
must share one fingerprint, and it must equal the working tree's. The comparison with the tree applies
while the task's `done` is uncommitted; once `HEAD` holds the closure, later work may change the code.

## Consequences

- Editing code after the final check means running the final check again, which is the point.
- Records are excluded so that writing the outcome and closing the task does not void its evidence.
- Known window: a closure committed without lint having run is not compared afterwards. Checking
  commits instead was rejected, because a rebase or squash changes the tree and fails honest work.
  CI covers the window by running the declared checks on what was pushed.
- Without a git repository or a first commit there is nothing to compare; lint says so in a notice.
- Hashing uses `git hash-object`, so line-ending filters match what git stores, on any platform.

## References

- `scripts/harness-evidence.mjs`, `scripts/lib/harness.mjs`
- `D-011`, `D-022`, `D-040`, `T-031`
