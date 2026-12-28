# D-046 — Claude Code reads AGENTS.md directly; installs ship no CLAUDE.md

- Status: accepted
- Date: 2026-12-28
- Supersedes: partially D-043
- Tasks: T-034

## Context

D-043 kept `CLAUDE.md` as the import `@AGENTS.md`. In live sessions (T-034, Claude Code 2.1.358) that
works from the project root and fails from a subdirectory: the import then points outside the working
directory, needs an approval dialog, and in headless mode is silently left out. With no `CLAUDE.md`,
the same version loaded `AGENTS.md` from the root and from a subdirectory.

The turn-end hook has a similar limit with no remedy: Claude Code reads the shared
`.claude/settings.json` only from the directory where the session starts.

## Decision

Neither this repository nor a new install has a `CLAUDE.md`. When a project has its own, the installer
leaves it in place and says to add `@AGENTS.md`, since any `CLAUDE.md` hides `AGENTS.md`. `--claude` is
released with its limit stated: the turn-end gate runs only in sessions started at the project root.

## Consequences

- One instruction file serves every supported agent, with no pointer to keep in step.
- Claude Code older than 2.1.277 does not read `AGENTS.md`; such a user adds the one-line `CLAUDE.md`.
- An existing `CLAUDE.md` no longer blocks an install.
- T-034 said an agent failing any observation is not released. This makes one exception, for a limit of
  the vendor that the pre-push hook and CI still cover.

## References

- code.claude.com/docs/en/memory · code.claude.com/docs/en/settings, read 2026-12-28
- `D-016`, `D-042`, `D-043`, `T-033`, `T-034`
