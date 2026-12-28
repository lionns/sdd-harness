---
name: close-task
description: Close an SDD harness task under its active workflow — verify checks, criteria, outcome, acceptance, and generated status. Use when a task in docs/tasks/ is finished or being marked done.
---

# Closing a task

Normative rules are `docs/sdd/HARNESS.md` § Definition of Done and § Final Acceptance Gate. This is
the running order, not a second copy of them.

Read `harness.json` first. For `workflow: lean`, run baseline, task-specific, and final commands
through `node scripts/harness-evidence.mjs` (step 1 below); fill behavior evidence and residual risk in Outcome.
Since 0.12, classify validation and resource impact before work, measure affected paths before
and after, and use the human gate only for product or consequential tasks. Earlier lean tasks keep
per-task human acceptance. Then mark criteria and status done, regenerate STATUS, and run lint.
No JOURNAL or trace is required in lean.

With `review: independent`, first run `node scripts/harness-review.mjs <task> --author=<your vendor>`
and answer every finding, in either workflow (`PROTOCOLS.md` § Independent review).

For `workflow: standard`:

1. Before setting `done`, run `node scripts/harness-evidence.mjs <task> task-specific -- <command>`,
   then `<task> final`, which runs what `harness.json` declares under `checks`. If either fails, the
   task stays `doing`, `review`, or `blocked`. Without `checks`, use `quality-gates.md` by hand.
   Changing code after this voids it: set the task back to `doing` and run both again.
2. Every acceptance criterion in the task file is checked, or it is not done.
3. Fill `## Outcome` in place. Never append history; `git log --follow` on the task file is the
   history.
4. Record the trace — inline `## Trace` under `solo`, a file in `docs/traces/` under `team`. Shape
   and budget in `docs/sdd/PROTOCOLS.md` § Trace.
5. Any new decision exists as its own file in `docs/decisions/` (`TEMPLATES.md` § Decision File).
6. Set `status: done` and the project's current `harness:` version in the front-matter. The state lives there and nowhere else.
7. Append one line to `JOURNAL.md`: seven pipe-separated fields, shape in `TEMPLATES.md`.
8. Regenerate with `node scripts/harness-status.mjs`. Never hand-edit `STATUS.md` or
   `docs/decisions/README.md`.
9. Run `node scripts/harness-lint.mjs`.

`harness-lint` enforces the mechanical half of this. If it rejects the close, the record is wrong —
fix the record, not the linter.
