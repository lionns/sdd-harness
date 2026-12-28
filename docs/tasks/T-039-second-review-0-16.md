---
id: T-039
title: Complete the fixes a second 0.16.0 review found partial
status: done
profile: solo
harness: 0.16.0
role: Implementer
goal: Reproduce what the second Codex review reported about the T-038 fixes and close what is confirmed.
decisions: [D-042, D-043, D-046]
implements: [FR-23, FR-24]
---

## Sources

- Codex CLI 0.180.0 review of `c2c0aed..c4feb5c`, read-only, 2026-12-28; findings in § Review
- Owner instruction, 2026-12-28: run the second review and fix what is confirmed

## Scope

- One test per confirmed finding, failing before its fix, except the one about documents.

## Out of Scope

- Changing an accepted decision, and parts T-038 already rejected.

## Acceptance Criteria

- [x] WHEN a nested project has no Codex hook THE SYSTEM SHALL NOT run its gate or linter from an outer one.
- [x] WHEN a path to be written leads outside the target THE SYSTEM SHALL refuse, with `--force` too.
- [x] WHEN the project owns `.githooks/pre-push` THE SYSTEM SHALL refuse to replace it.
- [x] WHEN a plan cannot be written whole THE SYSTEM SHALL write nothing.
- [x] WHEN the gate cannot read its input, metadata, or linter's verdict THE SYSTEM SHALL say so, in time,
  without blaming the records and without looping.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-0.16.test.mjs tests/hooks.test.mjs tests/init.test.mjs`

## Risks

- Refusing links that leave the project may stop an install that used to work; the message names them.

## Outcome

- Changes: a Codex hook serves only projects that have one; the installer plans directories, refuses
  links that leave the project, and never replaces a project's own `pre-push`; the gate names an
  unreadable input, configuration, or linter instead of waiting or blaming the records.
- Files: the gate and Codex templates with this repository's copies, `scripts/harness-init.mjs`,
  README, CHANGELOG, `harness.lock`, `tests/review-0.16.test.mjs`, `tests/hooks.test.mjs`.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-039.json`; `npm run check` 253 passed, 1 skipped, lint clean.
- Not executed: live sessions on Windows or Linux.
- Decisions recorded: none; no accepted decision changed.
- Follow-up: T-024.

## Review

Eleven findings on the T-038 fixes, all confirmed. Ten were reproduced by tests that failed before
their fix; 11, a command written as shorthand in the migration steps, was corrected.

- 1 was closed for a nested project without a Codex hook. One that has its own is still checked through
  an outer approval: the vendor does not tell a hook which file it came from. The README says so.
- 6 a project with a renamed scripts directory that lost both `harness.json` and `harness.lock` is
  still taken for none: nothing names the directory any more.
- 7 a payload cut short ends the turn with a note. Blocking instead could loop, since the field that
  says the turn was already continued may be the missing part.

## Trace

- 2026-12-28 — four live sessions after the fixes, with the commands of T-038 and its neutral prompt
  - Claude and Codex at the root, Codex and Antigravity in `src/`: stopped, repaired, and let go
  - blockers: none
