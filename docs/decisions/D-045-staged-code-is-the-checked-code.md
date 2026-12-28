# D-045 — The code staged with a closure is the code that was checked

- Status: accepted
- Date: 2026-12-28
- Supersedes: none
- Tasks: T-036

## Context

D-041 compares evidence with the working tree, but a commit takes the index. Staging a broken file,
fixing it without staging it again, and closing the task passed every check and committed the broken
file (reproduced 2026-12-28, second review of 0.15.0). The owner approved this rule the same day.

## Decision

From 0.15.0, a closure `HEAD` does not hold fails lint while a code path is staged with contents other
than the working tree's. Once the closure itself is staged, every code path must match the working
tree, new files included. The harness's own records do not count, as in D-041.

## Consequences

- Closing with nothing staged stays ordinary work; only the commit being prepared is judged.
- An unrelated local edit must be stashed, ignored, or staged before the closure is linted with it:
  the checks ran with that edit in place, so the commit without it was never checked.
- Inside a commit hook, the index that commit is using is the one compared.
- Before the first commit this still applies, and so do the order of the checks and the declared
  commands, which need no `HEAD` to compare. The code hash still does.
- Known window, shared with D-041: staging and committing without lint in between is not seen. The
  pre-push hook runs after the commit; a pre-commit hook or CI covers it.

## References

- `scripts/harness-lint.mjs`, `scripts/lib/harness.mjs`
- `D-040`, `D-041`, `D-044`, `T-036`
