# SDD Harness

Specification-Driven Development for work done with coding agents. Zero dependencies, Node >= 24.

Version **0.17.0** — changelog in [`CHANGELOG.md`](CHANGELOG.md).

## The problem it solves

Start a project with an agent and it will invent an architecture, skip the tests, and forget by next
session what it decided. Ask it again a week later and it re-derives everything from scratch, badly
and differently. The usual fix is to write more documents, which costs tokens every session and
still depends on the agent reading them.

This harness takes the opposite route: **the fewest records that answer the four questions that
matter — what is the task, what did we decide, what state is everything in, did the checks pass —
and an executable check that enforces them, so compliance costs nothing per session.**

Rules that can be a check are a check. Prose is the fallback, not the mechanism.

## Install

```sh
node scripts/harness-init.mjs ../my-app --project=my-app --hooks
```

| Flag | Effect |
|---|---|
| `--project=<name>` | required |
| `--profile=solo\|team` | In `standard`, `solo` is three roles with an inline trace; `team` has seven responsibilities and separate traces. In `lean`, agent count follows the task. Default `solo` |
| `--workflow=standard\|lean` | `standard` is the current task flow. `lean` installs compact status and tasks, recorded checks, resource assessment, and risk-based human acceptance, without per-task journal or trace. Default `standard` |
| `--hooks` | installs `.githooks/pre-push`, which refuses a push whose records are invalid. Git runs it for every agent, and for a human using none. If the repository already has Git hooks they are left alone, and init prints the line to add to them |
| `--claude` | adds a Claude Code turn-end hook and three skills, catching a bad record a turn earlier. Optional, holds no rules |
| `--codex`, `--antigravity` | the same turn-end gate and skills for Codex and Antigravity. Codex asks you to trust the hook with `/hooks` first; that covers every project around the session that has a `.codex/hooks.json` |
| `--adopt` | the repository already has code — see below |
| `--force` | overwrite; nothing is overwritten without it |
| `--docs-dir` | names the documentation directory, e.g. `Docs` when the repository already has one; recorded as `paths` in `harness.json` |
| `--scripts-dir` | names the scripts directory the same way. Init refuses a name that differs from an existing directory only in letter case |

You get `docs/sdd/`, blank specification templates in `docs/project/`, the scripts that enforce the rules,
`harness.json`, and an `AGENTS.md` telling the agent to read `STATUS.md` first. Standard installs
also get `JOURNAL.md`; lean installs get the `pilot/` guide. Both start lint-clean.

What each agent was seen to do in real sessions on 2026-12-28 (T-034). It holds for these versions:

| Agent | Rules and skills | Stopped by an invalid record at the end of a turn |
|---|---|---|
| Claude Code 2.1.358 | yes, from any directory | only when started at the project root, a limit of the vendor |
| Codex 0.180.0 | yes, from any directory | yes, from any directory, in a trusted project with the hook trusted |
| Antigravity 1.6.4 | yes, from any directory | yes, from any directory |
| OpenCode 2.5.1 | yes, from any directory; needs `--claude`, `--codex`, or `--antigravity` for the skills | no such hook; `--hooks` refused its push |

Where the turn-end check does not run, `--hooks` and CI still do. Claude Code before 2.1.277 does not read
`AGENTS.md`; there, add a `CLAUDE.md` with the line `@AGENTS.md`.

To test the four lean changes in a separate project, install with `--workflow=lean` and read
[`pilot/README.md`](pilot/README.md). It gives a compact task contract, records executed checks,
keeps the human's review on product behavior and consequential decisions, uses parallel agents only for
independent work, and compares full task cost with `standard`. Tokens and human review time are
entered from actual observations; the harness does not infer them.
The pilot also includes [local token measurement](pilot/usage.md), without model calls.

In 0.12, routine lean tasks close on technical evidence. Product work needs a usable preview and
human acceptance; consequential choices need independent verification and human acceptance.
Resource-affecting paths record comparable before/after checks. Stack and deployment proposals
start from the human's operating constraints; production protection also belongs in the hosting
system because a Markdown record cannot authenticate an approval or block a direct deploy command.
Lean installs use a short agent entry point and compact release declaration. The full changelog
stays in this source repository. Completed tasks remain in `docs/tasks/`; lean STATUS shows active
work and pending decisions only.
Use a new test directory for the lean install. Do not use `--force` to turn an existing 0.9
installation into a pilot: that flag can overwrite project-owned files.

`--hooks` sets `core.hooksPath` when the target is already a git repo with no hooks of its own, otherwise
it prints what to run or add. That setting is per clone, so run `node scripts/harness-lint.mjs` in CI as the backstop.

## First: settle the foundation

This is the part that stops an agent inventing your architecture.

Before any task can leave `ready`, each topic your `harness.json` lists needs **one accepted
decision** in `docs/decisions/` carrying `- Foundation: <topic>`. The defaults are the choices that
are expensive to reverse:

`runtime` · `data` · `boundaries` · `identity` · `deploy` · `tests` · `interface`

- **Delete** a topic your project does not have. A CLI has no `interface`; drop it rather than
  writing "not applicable".
- **Deferring is allowed** — as an accepted decision *to defer*, with a `- Trigger:` line naming
  what will force the choice. A deferral is a record; silence is not.
- **Nothing else** is decided up front. Everything beyond the list is decided per task, on evidence.
  That is what keeps this from becoming a specification phase.

Seven decisions of forty lines each is about two hundred lines, once, for the whole project.

`--adopt` inverts this for an existing codebase: it declares no topics, so your in-flight work does
not go red on arrival, and ships `T-001` — the task that records what your code already decides,
citing the file that proves each, then declares them.

The `tests` decision matters most: it is what makes the baseline gate mean something instead of
passing trivially because nothing is configured yet.

## Then: declare your checks

A task closes on what its checks did, not on what its record says they did. Name the commands once:

```json
"checks": {
  "baseline": [["node", "--run", "test"]],
  "final": [["node", "--run", "test"], ["node", "--run", "test:integration"]]
}
```

Commands start without a shell. `node --run <script>` runs a `package.json` script on every platform;
on Windows `npm` is a `.cmd` file that cannot be started this way. Unlike `npm test`, it skips `pretest`
and `posttest`: list those as commands of their own if your checks depend on them.

A new install declares both lists empty, and an empty list blocks closing a task. `--adopt` and
projects from before 0.15 declare none, which keeps the earlier rules and prints a notice until you
do. The commands live in a governed file, so weakening one shows up in a diff that needs approval.

This catches shortcuts and mistakes, not someone set on getting around it. It does not see:

- an evidence file edited by hand, or checks redefined halfway through a task;
- uncommitted edits inside a submodule, which counts by the commit it is on;
- one command that changes code and puts it back before it ends;
- a closure committed before the linter ran on it.

Run the same commands in CI to cover them.

## Another model's review

Optional, and off until you declare who reviews. A review **sends your code to that vendor and spends
that account's quota**, so the harness runs only what `harness.json` names:

```json
"review": { "reviewers": { "codex": ["codex", "exec", "--sandbox", "read-only", "-c", "approval_policy=\"never\"", "--ephemeral", "-"] } }
```

Each entry is a vendor's name and a read-only command that takes the prompt on stdin and prints the
answer. These found a planted defect, and created no file when told to, on 2026-12-28 (T-041, macOS):

| Vendor | Command |
|---|---|
| Codex 0.180.0 | the one above. Without `approval_policy="never"`, a user setting that approves requests by itself let it write |
| Claude Code 2.1.358 | `["claude", "-p", "--tools", "Read,Grep,Glob", "--strict-mcp-config", "--no-session-persistence"]`. Without its last but one option it keeps your connectors to other services |
| Antigravity 1.6.4 | `["agy", "--mode", "plan", "--sandbox", "--output-format", "text"]`, without `-p`, which takes the prompt as its value |

Mark a task `review: independent`, then:

```sh
node scripts/harness-review.mjs T-004 --author=claude   # --base=<commit> when the work is committed
```

It picks a reviewer other than the author and keeps the answer in `docs/reviews/`. The task closes once
every finding is answered as `fixed`, or `rejected` with a reason. A critical or high finding calls for
a second round after the fixes, and there is never a third.

A review does not count if a file changed while it ran, so leave the project alone meanwhile. Ignored
directories such as `node_modules` are not looked into, nor is anything outside the project.

It cannot tell who really wrote the change, whether a finding you call fixed is, or whether fixes made
after the last round are right. An agent can also leave `review: independent` out, so look for it when
you accept a plan.

## The loop

Once the foundation exists, every task follows these gates.

1. **Read** `STATUS.md`, `harness.json`, and the task file. That is the whole context for most work.
2. **Baseline gate.** `node scripts/harness-evidence.mjs T-004 baseline` runs the commands
   `harness.json` declares and records what happened. Red means the task is `blocked`, not started —
   unless the task is to fix the baseline.
3. **Implement** only what the task scopes.
4. **Final gate.** Same checks, green, plus a check specific to this change and at least one that
   exercises it against what already exists: `… T-004 task-specific -- <command>`, then
   `… T-004 final`.
5. **Close.** Fill `## Outcome`, obtain human acceptance when the task requires it, set `status: done`, and
   regenerate `STATUS.md`. In `standard`, also record the trace and append one journal line.
   In `lean`, keep observable behavior evidence. Both keep the executed-check file.

A task is a file with its state in the front-matter and nowhere else:

```md
---
id: T-004
title: Reject a done task with no journal line
status: done
profile: solo
harness: 0.7.0
goal: Make the Definition of Done checkable rather than described.
decisions: [D-013]
implements: [FR-3]
---
```

`STATUS.md` and `docs/decisions/README.md` are generated from those files. Never edit them by hand;
`harness-status` regenerates them; `harness-lint` fails if what is on disk differs.

## What the linter enforces

`node scripts/harness-lint.mjs` exits non-zero on any of it, and reports every violation in one run:

- **Budgets** — task, trace, decision, journal, and total harness-doc lines. The numbers live in
  `harness.json`. Hitting one means split the task; raising one is a governance change.
- **Closure** — a `done` task needs its acceptance criteria checked, and at least one of them since
  0.15; a nonempty `## Sources`; a task-specific check in `## Verification`; and a declared
  `harness:` version. `standard` also needs a journal line and trace; `lean` needs recorded checks,
  behavior evidence, resource classification, and human acceptance only for product or
  consequential work since 0.12.
- **Checks** — since 0.15, with `checks` declared, a closure without a passing recorded baseline,
  task-specific, and final run, or whose final run was not the declared one.
- **Freshness** — a new closure whose code changed during or after its recorded checks. In a monorepo
  the whole repository counts, because a package's checks may read its siblings.
- **Staging** — a new closure while a file is staged with other contents than were checked, or, once
  the closure itself is staged, while any code it was checked with is not.
- **Version** — a new closure that declares an older version than the project's to avoid its rules.
- **Identity** — a task or decision id claimed by two files.
- **Foundation** — no task past `ready` while a declared topic has no accepted decision.
- **Traceability** — an `implements:` id that no `docs/project/*.json` declares. Ids no task
  implements are reported without failing: a backlog is not a defect.
- **Staleness** — generated files that no longer match their sources.

## Commands

```sh
npm run check                     # tests, regenerate, lint — in that order
node scripts/harness-status.mjs   # regenerate STATUS.md and the decision index
node scripts/harness-lint.mjs     # enforce; exit 1 on any violation
node scripts/harness-evidence.mjs # run a task's checks and record the result
node scripts/harness-review.mjs   # have another vendor's model review a task
npm run init -- <dir> --project=x # install into another repository
npm test                          # this repo's own suite
```

## Where things live

```
harness.json          version, profile, foundation topics, declared checks, record budgets
AGENTS.md             what the agent reads first; no CLAUDE.md, which would hide it from Claude Code
STATUS.md             generated — all work in standard; active work and pending decisions in lean
JOURNAL.md            standard only — append-only, one line per closed task
docs/sdd/             the harness: README (routing), HARNESS, ROLES, PROTOCOLS, TEMPLATES, VERSION
docs/project/         your specifications — brief, requirements, architecture, quality gates
docs/tasks/           one file per task
docs/decisions/       one file per decision, immutable once accepted, generated index
docs/evidence/        one file per task: the checks that ran and their exit codes
docs/traces/          standard team profile only; standard solo keeps the trace inline
```

[`docs/sdd/README.md`](docs/sdd/README.md) is the routing index: it says which harness document to
open for which job, and asks you not to read the rest.

---

This repository is the harness, and runs under it. If you are changing the harness rather than using
it, start at [`AGENTS.md`](AGENTS.md) — the governance rules bind every change here.
