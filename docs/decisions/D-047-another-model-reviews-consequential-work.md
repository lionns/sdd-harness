# D-047 — Another model reviews consequential work, and closure depends on answering it

- Status: accepted
- Date: 2026-12-28
- Supersedes: none
- Tasks: T-040, T-041

## Context

Four reviews by another vendor's model covered 0.15.0 and 0.16.0. Each ran with every test green and
reported 11 to 14 findings, nearly all confirmed. Both second rounds found many first fixes partial.
`PROTOCOLS.md` asks for a review, but in `standard` nothing shows one happened or was answered.

## Decision

`harness.json` accepts an optional `review.reviewers`: a name for each model vendor and its read-only
command, prompt on stdin, review on stdout. `harness-review <task> --author=<name>` picks a reviewer
other than the author, sends the review protocol, the task, and the range to read, and stores the
answer in `docs/reviews/` and the run in the task's evidence.

A task asks for it with `review: independent`. It then closes only when a reviewer other than the
author has run, every numbered finding has a line in `## Review` saying `fixed` or `rejected` with a
reason, and, if one was critical or high, a second and last round has read the fixes.

## Consequences

- Off until a project declares reviewers: a review sends code to another vendor and spends its quota.
- Routine tasks gain no step. Lean work marked `consequential` may use it as its review evidence.
- The planner chooses which tasks ask, so one can be missed; the skill says when to ask.
- `--author` is declared, not proven, and a reviewer can miss defects. Neither replaces a person.
- Whether another vendor beats a fresh session of the same model is not settled here; T-024 can tell.
- The rule is a script and lint, so `docs/sdd` grows by a few lines. MINOR: 0.17.0.

## References

- `docs/sdd/PROTOCOLS.md` § Review · `T-035`, `T-036`, `T-038`, `T-039`
- arxiv.org/abs/2610.34577, abstract only · `D-006`, `D-034`, `D-040`, `D-041`
