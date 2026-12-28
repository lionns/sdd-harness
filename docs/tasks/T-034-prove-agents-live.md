---
id: T-034
title: Prove the gate in real sessions and release 0.16.0
status: doing
profile: solo
harness: 0.16.0
role: Implementer
goal: Watch each supported agent load the rules, find a skill, and be stopped by an invalid record, then release only what worked as 0.16.0.
decisions: [D-042, D-043]
implements: [FR-23, FR-24]
---

## Sources

- `docs/tasks/T-015-stop-hook-schema-shape.md` — a gate that passed its tests and never ran
- `docs/decisions/D-042-one-gate-many-agents.md`, `docs/decisions/D-043-shared-instructions-one-source.md`

## Scope

- One disposable repository per agent, with all layers installed and one invalid record.
- Claude Code, Codex, and Antigravity: rules loaded, skill listed, stop blocked, second stop allowed.
- OpenCode: rules and skills only, noting any duplicate listing, plus the pre-push gate.
- README table of what was observed, with agent version and date.
- Release 0.16.0: version, changelog, manifests, contracts, and lock.

## Out of Scope

- Comparing the quality of the models; that is T-024.
- Automating live sessions in CI, which needs accounts and spends quota.

## Acceptance Criteria

- [ ] WHEN an agent ends a turn with an invalid record THE SYSTEM SHALL be seen to continue the turn with the linter's report, in each of the three agents.
- [ ] WHEN the record is fixed THE SYSTEM SHALL be seen to let the turn end.
- [ ] WHEN a session starts in a subdirectory THE SYSTEM SHALL be seen to behave the same.
- [ ] An agent that fails any observation is listed as unsupported, with the reason, and its flag is not released.
- [ ] WHEN an OpenCode session leaves an invalid record THE SYSTEM SHALL refuse the push.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: the live sessions above; record agent version, command, and observed result for each.

## Assumptions

- D-042 and D-043 are accepted, and T-032 and T-033 are done, before this starts.
- Installed on this machine on 2026-12-28: Claude Code 2.1.358, Codex 0.180.0, Antigravity 1.6.4, OpenCode 2.5.1.

## Risks

- Live sessions spend the owner's quota. Ask before running them.
- A pass holds for the versions tested only; the README states them.

## Trace

- 2026-12-28 — 23 live headless sessions in disposable repositories; the broken journal line was never
  mentioned in the prompt, and a codeword only in `AGENTS.md` showed whether the rules had loaded
  - Codex 0.180.0: rules, skills, gate, and release after the fix, all seen; gate also from `src/`.
    Needs a trusted project and a trusted hook; both were granted per run, with nothing saved
  - Antigravity 1.6.4: the same, all seen; gate also from `src/`
  - Claude Code 2.1.358 from the root: the same, all seen
  - Claude Code from `src/`: skills only. No gate, and `@AGENTS.md` was not expanded. Without a
    `CLAUDE.md` the rules did load, from the root and from `src/`
  - OpenCode 2.5.1: rules and skills, each listed once, from the root and `src/`; it committed an
    invalid record and the pre-push hook refused its push
  - discarded: the first Claude runs, because it ignores a `CLAUDE.md` inside a session scratchpad
  - blockers: D-046 is proposed and needs the owner's approval before README and release
