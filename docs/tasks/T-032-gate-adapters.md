---
id: T-032
title: Give Codex and Antigravity the turn-end gate
status: done
profile: solo
harness: 0.16.0
role: Implementer
goal: Make one gate check harness records at the end of a turn in Claude Code, Codex, and Antigravity, from any directory of the project.
decisions: [D-042]
implements: [FR-23]
---

## Sources

- `docs/decisions/D-042-one-gate-many-agents.md`
- `templates/claude/hooks/harness-gate.mjs`, `scripts/harness-init.mjs`, `scripts/harness-manifest.mjs`
- Vendor hook documentation cited in D-042; read it again before coding, it changes

## Scope

- `.agents/hooks/harness-gate.mjs`: root discovery, one linter call, three output formats.
- Configuration: `.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json`.
- `--codex` and `--antigravity`, combinable with `--claude`; lock entries only for what was installed.
- The installer prints the Codex trust step.
- Replace the Claude hook here and in `templates/`.

## Out of Scope

- Hooks for tool calls or session start.
- Adapters for OpenCode, Cursor, Copilot, or Gemini CLI.
- Claiming support in the README before T-034.

## Acceptance Criteria

- [x] WHEN records are invalid THE SYSTEM SHALL exit 2 with stderr for `claude` and `codex`, and exit 0 with `decision: continue` JSON for `antigravity`.
- [x] WHEN the vendor reports that the turn is already a continuation THE SYSTEM SHALL let it stop.
- [x] WHEN records are valid THE SYSTEM SHALL let the turn end with output that is valid for that vendor.
- [x] WHEN a session starts in a subdirectory with no project variable set THE SYSTEM SHALL still check the project.
- [x] WHEN all three flags and `--hooks` are installed together THE SYSTEM SHALL pass lint and lock, and `git push` SHALL still be gated.
- [x] WHEN `.codex/` or `.agents/` already exists THE SYSTEM SHALL refuse without `--force`, writing nothing.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/hooks.test.mjs tests/init.test.mjs`, with one recorded payload per vendor.

## Assumptions

- D-042 is accepted and 0.15.0 is released before this starts.
- Payload shapes come from documentation, not observation, until T-034.

## Risks

- Passing fixtures can encode a misread contract, which is how the 0.5.0 gate shipped dead. T-034 exists for that.
- `--force` would overwrite an adopter's own hook file; the refusal must name it.

## Outcome

- Changes: one gate and three configuration files, `--codex` and `--antigravity`, version 0.16.0.
- Files: `templates/{agents,claude,codex,antigravity}/`, their installed copies here,
  `scripts/harness-{init,manifest}.mjs`, README, AGENTS, CHANGELOG, VERSION, `harness.lock`, tests.
- Baseline result: green before any change, recorded in evidence.
- Final result: `docs/evidence/T-032.json`; `npm run check` 229 passed, 1 skipped, lint clean.
- Not executed: any real session of Codex, Antigravity, or Claude Code. That is T-034.
- Decisions recorded: none; D-042 as accepted.
- Follow-up: T-034. In Claude Code, whether settings load when a session starts below the project
  root is the vendor's behavior and has to be observed there.

## Review

- The gate checks the project it is installed in first, and walks up from the session only when it is
  installed for the user. The session directory can belong to another repository.
- Codex's documentation suggests the git root to locate a hook. That misses a project below it, so the
  command walks up to the gate instead, with no shell syntax that differs on Windows.
- Reviewed only by the implementing agent.

## Trace

- 2026-12-28 — role: Implementer
  - read: D-042, the current gate and installer, and the three vendors' hook pages again
  - did: 29 failing tests first, each running the configured command through a shell
  - checks: recorded in evidence
  - blockers: none
