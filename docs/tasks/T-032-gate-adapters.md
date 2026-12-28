---
id: T-032
title: Give Codex and Antigravity the turn-end gate
status: ready
profile: solo
harness: 0.14.0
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

- [ ] WHEN records are invalid THE SYSTEM SHALL exit 2 with stderr for `claude` and `codex`, and exit 0 with `decision: continue` JSON for `antigravity`.
- [ ] WHEN the vendor reports that the turn is already a continuation THE SYSTEM SHALL let it stop.
- [ ] WHEN records are valid THE SYSTEM SHALL let the turn end with output that is valid for that vendor.
- [ ] WHEN a session starts in a subdirectory with no project variable set THE SYSTEM SHALL still check the project.
- [ ] WHEN all three flags and `--hooks` are installed together THE SYSTEM SHALL pass lint and lock, and `git push` SHALL still be gated.
- [ ] WHEN `.codex/` or `.agents/` already exists THE SYSTEM SHALL refuse without `--force`, writing nothing.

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
