---
id: T-040
title: Run and record an independent review by another model
status: done
profile: solo
harness: 0.17.0
role: Implementer
goal: Give a task one command that has another vendor's model review it read-only, and keep the task open until every finding is answered.
decisions: [D-047]
implements: [FR-25]
review: independent
---

## Sources

- `docs/decisions/D-047-another-model-reviews-consequential-work.md`, accepted by the owner 2026-12-28
- `docs/sdd/PROTOCOLS.md` § Review; `docs/tasks/T-036-second-review-0-15.md`, `docs/tasks/T-039-second-review-0-16.md`

## Scope

- `scripts/harness-review.mjs`: choose the reviewer, build the prompt, run it with a time limit, store
  the review and the run.
- `harness.json` key `review`, validated like `checks`; the lint rules for `review: independent`.
- Installer, manifest, task template, `plan-task` and `close-task` skills, README, CHANGELOG.
- A few lines in `PROTOCOLS.md` § Review and `HARNESS.md`; version 0.17.0.

## Out of Scope

- Choosing reviewers for an adopter, or a default that sends code anywhere.
- Fixing findings automatically, and posting reviews to a pull request.

## Acceptance Criteria

- [x] WHEN `review` is absent from `harness.json` THE SYSTEM SHALL behave exactly as 0.16.0.
- [x] WHEN `harness-review` runs THE SYSTEM SHALL use a reviewer other than the declared author, and
  refuse when there is none.
- [x] WHEN the reviewer changes a file, fails, stalls, or returns no recognisable review THE SYSTEM
  SHALL record a failed run, which cannot close a task.
- [x] WHEN a task with `review: independent` is closed with no passing review, or with a finding
  neither fixed nor rejected with a reason, THE SYSTEM SHALL fail lint and name what is missing.
- [x] WHEN the first round reported a critical or high finding THE SYSTEM SHALL require a second round
  run after the fixes, and never a third.
- [x] WHEN a project from 0.16.0 migrates by the CHANGELOG steps THE SYSTEM SHALL lint clean.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-command.test.mjs`, with stub reviewers and no network

## Risks

- A review is text from a model: the script stores it and never runs anything found in it.
- Forcing an answer to every finding may invite careless rejections; the reason stays visible.

## Outcome

- Changes: `harness-review` runs a declared reviewer and records it; lint holds a task with
  `review: independent` to the answer; version 0.17.0.
- Files: `scripts/harness-review.mjs`, `scripts/lib/review.mjs`, `scripts/lib/evidence.mjs` (moved out
  of `harness-evidence.mjs`), lint, installer, manifest, `docs/sdd/`, skills, README, CHANGELOG.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-040.json`; `npm run check` 285 passed, 1 skipped, lint clean.
- Not executed: reviews on Windows or Linux with a real vendor; T-041 watched them on macOS.
- Decisions recorded: D-047.
- Follow-up: T-024.

## Review

- R1-1 · fixed · the review is read from the evidence whether or not `checks` is declared
- R1-2 · fixed · round two needs round one's answers and the same range, records the verdicts it was
  shown, and lint rejects a verdict changed afterwards. Not covered: an unrelated edit still counts as a
  change, and only the reviewer can tell that it is not the fix
- R1-3 · fixed · file modes and ignored files count; an ignored directory is one entry, said in README
- R1-4 · fixed · one review of a task at a time, by a lock
- R1-5 · fixed · the command offered for a large change carries the same exclusions
- R1-6 · fixed · only the file names the harness writes there are records
- R1-7 · fixed · the verdict ends the answer, a heading says what is wrong, and `incomplete` never passes
- R1-8 · fixed · one snapshot is taken before reading anything and compared before sending

- R2-1 · fixed · the whole reason is recorded and has to match at closure
- R2-2 · fixed · the snapshot comes before the declaration, the task, and the evidence are read
- R2-3 · fixed · a new closure compares the last review with the working tree
- R2-4 · fixed · refused before sending; who reviews does not count as a change, nor does committing
- R2-5 · fixed · what is staged is part of the snapshot
- R2-6 · fixed · a lock left by an interrupted review is named, never cleared
- R2-7 · fixed · one argument list serves the inline diff and the command, quoted for a shell
- R2-8 · fixed · a review is recognised by its first line too, by one rule, and nothing else is replaced
- R2-9 · fixed · nothing may follow the verdict, and a finding states where and what
- R2-10 · fixed · the wait is bounded and fails when the first review ends early

The fixes to the second round were read by nobody else: two rounds are the limit.
Known limits, in README: who wrote the change is declared; fixes after the last round are not reviewed;
an agent can leave `review: independent` out of a plan. Added beyond D-047's wording: code changed after
a review that asked for no change has to be reviewed.

## Trace

- 2026-12-28 — read: lint, evidence, and four earlier reviews · did: command, rules, documents
  - checks: nine deliberate breakages of the rules, each caught by a test
  - checks: CHANGELOG migration followed on real 0.16.0 installs, standard and lean, holding a
    committed 0.16.0 task: no new problem; the command also ran with renamed docs and scripts
  - reopened for T-041: Codex reviewed it through `harness-review`, 8 findings and then 10, all
    confirmed by tests that failed first; both rounds are in `docs/reviews/`
  - blockers: none
