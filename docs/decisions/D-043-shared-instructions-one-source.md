# D-043 — Instructions and skills have one source for every agent

- Status: accepted
- Date: 2026-12-28
- Supersedes: partially D-016
- Tasks: T-033

## Context

Claude Code skips `AGENTS.md` when a `CLAUDE.md` exists. Ours says "See `AGENTS.md`", which is prose,
not an import, so the rules load only if the model chooses to open the file: the risk D-016 named.
Skills ship only to `.claude/skills`, while Codex, Antigravity, and OpenCode read `.agents/skills`,
which Claude Code does not list among its locations.

## Decision

`CLAUDE.md` becomes a pointer that imports: `@AGENTS.md`. Skills have one source, `templates/skills/`,
which `harness-init` copies to `.claude/skills` for `--claude` and to `.agents/skills` for `--codex`
or `--antigravity`. No copy is edited; the lock pins them all.

## Consequences

- The rules reach Claude Code on every session instead of by the model's choice.
- Keeping `CLAUDE.md` was preferred to deleting it: reading `AGENTS.md` directly needs Claude Code
  2.1.277 or later, and the import does not depend on that version.
- Copies, not symlinks: a symlink can check out as a plain text file on Windows.
- OpenCode reads both directories, so a repository with both layers may list each skill twice. T-034
  observes whether that matters before anything is built for it.
- Skill bodies stay reference-only and vendor-neutral, under the 40-line cap D-017 set.

## References

- code.claude.com/docs/en/memory · learn.chatgpt.com/docs/build-skills, read 2026-12-28
- `D-016`, `D-017`, `D-033`, `T-033`
