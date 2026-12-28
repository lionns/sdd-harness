# D-042 — One turn-end gate, one thin adapter per agent

- Status: accepted
- Date: 2026-12-28
- Supersedes: partially D-017
- Tasks: T-032, T-034

## Context

D-027 allowed other vendors their own layer; only Claude Code has one. Codex and Antigravity now
document a turn-end hook, with incompatible contracts: Codex takes exit 2 with stderr, Antigravity
ignores a non-zero exit and needs exit 0 with JSON. Today's gate also trusts the session directory,
so without `CLAUDE_PROJECT_DIR` a session started in a subdirectory is never checked.

## Decision

One gate, `.agents/hooks/harness-gate.mjs`, finds the project by walking up to `harness.json`, runs
the linter, and answers in the format its argument names: `claude`, `codex`, or `antigravity`.
`harness-init` gains `--codex` and `--antigravity` beside `--claude`; each installs the gate and only
its own configuration file. Git and CI stay the mechanism for every other agent.

## Consequences

- The verdict is written once; an adapter holds a contract, never a rule (NFR-6).
- Gemini is served through Antigravity. Gemini CLI, already replaced for unpaid users, gets no layer.
- OpenCode has no confirmed turn-end hook, so it relies on `AGENTS.md`, skills, git, and CI.
- Codex runs a project hook only after the user trusts it, and again after it changes. The installer
  says so; it cannot do it for them.
- Vendor contracts drift, and a wrong shape fails silently, as D-029 showed. No adapter is announced
  as supported until T-034 has watched it block a real session.
- `.claude/hooks/harness-gate.mjs` moves, so upgrading a `--claude` install replaces two files.

## References

- learn.chatgpt.com/docs/hooks · antigravity.google/docs/hooks, read 2026-12-28
- `D-017`, `D-027`, `D-029`, `T-032`, `T-034`
