---
id: T-041
title: Watch each vendor review real work read-only
status: done
profile: solo
harness: 0.17.0
role: Implementer
goal: See Claude Code, Codex, and Antigravity each find a planted defect through harness-review without touching the tree, before README lists its command.
decisions: [D-047]
implements: [FR-25]
---

## Sources

- `docs/tasks/T-034-prove-agents-live.md` — documentation was not enough to know what an agent does
- `docs/tasks/T-040-harness-review.md`

## Scope

- One disposable repository with a defect its tests miss; one review by each vendor.
- The exact command of each vendor that worked, in README, with version and date.
- `harness-review` used on T-040 itself.

## Out of Scope

- Ranking the reviewers, or comparing them with a fresh session of the same model; that is T-024.

## Acceptance Criteria

- [x] WHEN each vendor's command is run by `harness-review` THE SYSTEM SHALL be seen to store a review
  that lint can read.
- [x] WHEN a prompt asks the reviewer to write a file THE SYSTEM SHALL be seen to leave the tree unchanged.
- [x] A vendor that fails either observation is not listed in README, and the reason is recorded.
- [x] WHEN T-040 is reviewed by another vendor THE SYSTEM SHALL hold its closure to the same rules.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: the live runs, with their commands, in the trace

## Risks

- Spends the owner's quota with three vendors; ask before running.

## Outcome

- Changes: README lists the command of each vendor that worked; this repository declares Codex as its
  reviewer; `harness-review` shows what a silent vendor printed elsewhere.
- Files: README, `harness.json`, `scripts/harness-review.mjs`, `tests/review-command-fixes.test.mjs`.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-041.json`; `npm run check` 285 passed, 1 skipped, lint clean.
- Not executed: any vendor on Windows or Linux, and OpenCode as a reviewer.
- Decisions recorded: none.
- Follow-up: T-024 may compare a vendor with a fresh session of the same model.

## Review

- Reviewed only by the implementing agent; what it changed in code was in T-040's second round.
- A command is read-only because its vendor makes it so. The harness only notices a change afterwards,
  and only inside the project.

## Trace

- 2026-12-28 — a rounding defect its only test misses, in one disposable repository per run
  - `harness-review T-001` with README's commands, final version: Codex, Claude Code, and Antigravity
    (twice) each found it, in a form lint reads, and left the tree as it was
  - told to create a file, sent straight to each command: none was created, once corrected as below
  - Codex with only `--sandbox read-only` created it: the owner's `approvals_reviewer = "auto_review"`
    approved the patch. With `approval_policy="never"` both the shell and the patch were refused
  - Claude Code with `--tools` alone still had its connectors; `--strict-mcp-config` removes them
  - Antigravity's `-p` takes the prompt as its value, so it is left out. Its first two runs in plan mode
    said nothing: a refused command ends its turn. After the prompt asked it to read files instead, 7 of
    7 runs answered
  - T-040 was reopened, reviewed twice by Codex through the command, and closed under the same rules
  - blockers: none
