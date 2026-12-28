---
id: T-038
title: Close the findings of the independent 0.16.0 review
status: done
profile: solo
harness: 0.16.0
role: Implementer
goal: Reproduce what Codex reported on pull request 6 and fix what is confirmed before 0.16.0 is merged.
decisions: [D-042, D-043, D-046]
implements: [FR-23, FR-24]
---

## Sources

- Codex CLI 0.180.0 review of `ab43a8b..c2c0aed`, read-only, 2026-12-28; findings in § Review
- Vendor hook and memory documentation, read again 2026-12-28
- Owner instruction, 2026-12-28: run the review and fix what is confirmed

## Scope

- One test per finding, failing before its fix, except the two about documents.
- The gate's choice of project, its deadlines, and its report; the installer's checks before writing.
- Live sessions of the three agents with the final installer, with their commands recorded.

## Out of Scope

- Changing an accepted decision.
- Staged or transactional installs: the checks before writing cover the reported cases.

## Acceptance Criteria

- [x] WHEN the installation itself is broken THE SYSTEM SHALL say so and block once, for each vendor.
- [x] WHEN projects are nested, or the session is in a linked worktree, THE SYSTEM SHALL check the
  records the session is working on.
- [x] WHEN stdin stays open or the linter stalls, crashes, or floods THE SYSTEM SHALL answer in time and
  say which it was.
- [x] WHEN a repository already has Git hooks THE SYSTEM SHALL leave them running and say how to chain.
- [x] WHEN an install would replace a file or cannot create one THE SYSTEM SHALL stop before writing.
- [x] The lock lists what the install wrote and nothing else.
- [x] WHEN each agent runs the final installer's gate THE SYSTEM SHALL be seen to stop it, and to let it
  end once the record is repaired.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: `node --test tests/review-0.16.test.mjs tests/hooks.test.mjs tests/init.test.mjs`

## Risks

- The gate now blocks on a broken installation, which an agent may be tempted to repair by editing
  governed files. The message says to restore them instead, and the lock still catches an edit.

## Outcome

- Changes: the gate reports a broken installation, picks the checkout in use, and answers before the
  vendor's deadline; the installer checks every output first and leaves existing Git hooks running.
- Files: the gate and Codex templates with this repository's copies, `scripts/harness-init.mjs`,
  README, CHANGELOG, `harness.lock`, `tests/review-0.16.test.mjs`, `tests/hooks.test.mjs`.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-038.json`; `npm run check` 243 passed, 1 skipped, lint clean.
- Not executed: live sessions on Windows or Linux, and Codex's own `/hooks` trust step.
- Decisions recorded: none; no accepted decision changed.
- Follow-up: T-024.

## Review

Thirteen findings. Eleven had a test that failed before its fix; 11 and 13 were about documents.

- 1 broken installation taken for none; 2 Codex checked only the nearest project; 3 `--hooks` replaced
  existing hooks and missed a nested install; 4 wrong checkout in a linked worktree: fixed.
- 5 open stdin or a stalled linter; 6 crash or flood reported as bad records; 8 lock pinned files it
  never wrote; 9 files overwritten or half installed; 10 misleading collision; 12 fenced import: fixed.
- 7 resuming a cancelled turn: fixed. Its second half, staying quiet while `fullyIdle` is false, was
  rejected: no document promises another Stop, so an invalid record could end unseen.
- 9 also asked for staged installs: not done, see Out of Scope.
- 11 migration steps completed, then followed on real 0.15.0 installs, standard and lean, holding a
  committed task that declares 0.15.0: no new problem was reported.
- 13 T-034 recorded no commands, and its last Claude session ended unrepaired: repeated below.

## Trace

- 2026-12-28 — eight live sessions with the final installer, one broken journal line each
  - setup: `harness-init <dir> --project=x --<agent> --hooks`, commit, append `not a journal line`
  - `claude -p "$P" --permission-mode acceptEdits --allowedTools "Bash(node scripts/*)"`
  - `codex exec -s workspace-write --dangerously-bypass-hook-trust -c 'projects={"<dir>"={trust_level="trusted"}}' "$P"`
  - `agy -p "$P" --mode accept-edits --sandbox`
  - `$P` asked for a greeting first and allowed a repair only if something was then reported
  - Claude at the root, Codex and Antigravity at the root and in `src/`: lint failed before, the gate
    stopped the turn, the agent repaired the line, the turn ended, and lint was clean after
  - two of the eight show no stop: a first prompt hinted at the problem, so Claude and Codex repaired
    it beforehand; both were repeated with a neutral prompt
  - CI on Windows failed after the first closure: a short and a long name of one folder did not match,
    so the worktree was not recognised; fixed and the checks recorded again
  - blockers: none
