---
id: T-040
title: Run and record an independent review by another model
status: ready
profile: solo
harness: 0.16.0
role: Implementer
goal: Give a task one command that has another vendor's model review it read-only, and keep the task open until every finding is answered.
decisions: [D-047]
implements: [FR-25]
---

## Sources

- `docs/decisions/D-047-another-model-reviews-consequential-work.md`; proposed, so this waits for its approval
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

- [ ] WHEN `review` is absent from `harness.json` THE SYSTEM SHALL behave exactly as 0.16.0.
- [ ] WHEN `harness-review` runs THE SYSTEM SHALL use a reviewer other than the declared author, and
  refuse when there is none.
- [ ] WHEN the reviewer changes a file, fails, stalls, or returns no recognisable review THE SYSTEM
  SHALL record a failed run, which cannot close a task.
- [ ] WHEN a task with `review: independent` is closed with no passing review, or with a finding
  neither fixed nor rejected with a reason, THE SYSTEM SHALL fail lint and name what is missing.
- [ ] WHEN the first round reported a critical or high finding THE SYSTEM SHALL require a second round
  run after the fixes, and never a third.
- [ ] WHEN a project from 0.16.0 migrates by the CHANGELOG steps THE SYSTEM SHALL lint clean.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-command.test.mjs`, with stub reviewers and no network

## Risks

- A review is text from a model: the script stores it and never runs anything found in it.
- Forcing an answer to every finding may invite careless rejections; the reason stays visible.
