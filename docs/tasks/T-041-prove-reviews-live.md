---
id: T-041
title: Watch each vendor review real work read-only
status: ready
profile: solo
harness: 0.16.0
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

- [ ] WHEN each vendor's command is run by `harness-review` THE SYSTEM SHALL be seen to store a review
  that lint can read.
- [ ] WHEN a prompt asks the reviewer to write a file THE SYSTEM SHALL be seen to leave the tree unchanged.
- [ ] A vendor that fails either observation is not listed in README, and the reason is recorded.
- [ ] WHEN T-040 is reviewed by another vendor THE SYSTEM SHALL hold its closure to the same rules.

## Verification

- Baseline: declared in `harness.json`
- Final: declared in `harness.json`
- Task-specific: the live runs, with their commands, in the trace

## Risks

- Spends the owner's quota with three vendors; ask before running.
