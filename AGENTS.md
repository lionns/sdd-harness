# AGENTS.md

This repo *is* the SDD harness. It also runs under it — the gates and budgets here are the ones it
imposes on every project that adopts it.

## Read first, every session

1. `STATUS.md` — every task, decision, and journal entry, in one generated file.
2. `harness.json` — the active harness version, profile, workflow, and record budgets.
3. The assigned task file in `docs/tasks/`.

If those three answer the question, stop reading. `docs/sdd/README.md` is the routing index.

## Rules that bind every change

- `docs/project/` is the authority for scope and behavior. Do not invent requirements inside an
  implementation task.
- No new implementation on a red baseline. Run `node scripts/harness-evidence.mjs <task> baseline`
  first; if it fails, the task is `blocked`, not started — unless the task is to repair it.
- A change is done only when that script's `task-specific` and `final` runs are green; it runs
  `npm run check`, as `harness.json` declares. Never report `done` while a check fails.
- Keep changes inside the task's scope. No opportunistic refactors.
- Label assumptions as assumptions. Cite a file, command, or observation.
- Record the inline `## Trace` block, append the journal line, regenerate `STATUS.md`.

## Repo-specific

- Zero runtime dependencies. Node >= 24, built-ins only. Nothing enters `package.json`.
- `docs/sdd/` has the hard line budget declared in `harness.json`. Consolidate rather than add.
- New behavior in `scripts/` ships with a test in `tests/`.
- `templates/` is what adopters copy — never put this repo's own content there (D-012).
- `docs/project/` is this repo's own filled specification, not a template.

## Never edit by hand

`STATUS.md` and `docs/decisions/README.md` are generated. Run `npm run status`.

## Governance

Everything in `docs/sdd/`, `harness.json`, and `scripts/` is the governance surface: explicit human
approval, a decision file, and a `VERSION.md` entry when behavior changes. Propose; do not apply.

## Commands

```sh
npm test          # node --test, no dependencies
npm run status    # regenerate STATUS.md and the decision index
npm run lint      # enforce budgets, record shape, and closure integrity
npm run check     # all three, in order
```

`.githooks/pre-push` runs `harness-lint` before any push — enable it once per clone with
`git config core.hooksPath .githooks`. `.claude/`, `.codex/`, and `.agents/` add the same check
when a turn ends, through one gate.
