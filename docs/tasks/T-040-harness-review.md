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
- Final result: `docs/evidence/T-040.json`; `npm run check` 268 passed, 1 skipped, lint clean.
- Not executed: a real reviewer. Every run here used a stub; T-041 watches the vendors.
- Decisions recorded: D-047.
- Follow-up: T-041, which also reviews this task.

## Review

- Reviewed only by the implementing agent, so far.
- Added beyond D-047's wording: when the last review asked for no change, code changed after it has to
  be reviewed. Otherwise a task could close on a review of different code.
- Known limits, in README: who wrote the change is declared; fixes after the last round are not
  reviewed; an agent can leave `review: independent` out of a plan.
- The range defaults to uncommitted work. With part of it already committed, `--base` has to say so;
  the command prints what it sends.

## Trace

- 2026-12-28 — read: lint, evidence, and four earlier reviews · did: command, rules, documents
  - checks: nine deliberate breakages of the rules, each caught by a test
  - checks: CHANGELOG migration followed on real 0.16.0 installs, standard and lean, holding a
    committed 0.16.0 task: no new problem; the command also ran with renamed docs and scripts
  - blockers: none
