# Changelog

Every released version of the SDD harness, newest first. The rules that govern a version — what
`MAJOR`, `MINOR` and `PATCH` mean, and what a change to the harness requires — live in
[`docs/sdd/VERSION.md`](docs/sdd/VERSION.md).

### 0.17.0 — 2026-12-28

Another vendor's model can review the work, and a task that asks for it closes only once every finding
is answered. D-047.

- **`harness-review <task> --author=<name>`** sends the change to a reviewer other than the author,
  stores the answer in `docs/reviews/`, and records the run. A reviewer that fails, stalls, changes a
  file, or answers in no readable form does not count.
- **`review: independent`** in a task requires it. Every finding is `fixed`, or `rejected` with a reason;
  a critical or high one needs a second round after the fixes, which is the last.
- **Off by default.** Nothing is sent until a person declares `review.reviewers` in `harness.json`.
- `docs/reviews/` holds records, so what is in it no longer counts as code in the evidence.

Migration from 0.16.0: as for 0.15.0 below, with `0.17.0` in place of `0.16.0`. Without `review` in
`harness.json` nothing else changes. A task under way whose project already had a `docs/reviews/`
directory runs its checks again.

### 0.16.0 — 2026-12-28

The harness stops depending on one agent for its turn-end check, its rules, and its skills.
D-042, D-043, D-046.

- **One gate.** `.agents/hooks/harness-gate.mjs` runs the linter when a turn ends and answers in the
  format of the agent that asked. It checks the project it is installed in, wherever the session is.
- **`--codex` and `--antigravity`** install that gate with each agent's own configuration file, and
  combine with `--claude`. Both were watched blocking and releasing real sessions (T-034); the README
  lists what each agent did. Codex runs the hook only after you trust it.
- **Rules reach Claude Code from any directory** (D-046). Installs ship no `CLAUDE.md`, since one hides
  `AGENTS.md`. A project that has its own keeps it, and the installer names the line to add.
- **Known limit.** Claude Code reads `.claude/settings.json` only where the session starts, so its
  turn-end check needs a session started at the project root.
- **A broken installation is reported.** With an unreadable `harness.json`, or a linter that is missing,
  crashes, or stalls, the gate says so and blocks once instead of letting the turn end unchecked.
- **`--hooks` leaves existing Git hooks running.** It changes `core.hooksPath` only when nothing else
  uses it, and otherwise prints the line to add. It now works in a package below the repository's top.
- **The installer checks every path before writing any**, `STATUS.md` included, and refuses a link that
  leaves the project, with `--force` too. The lock lists only what the install wrote.
- **Shared skills** (D-043). The same three skills install in `.claude/skills` for Claude Code and in
  `.agents/skills` for Codex and Antigravity, from one source.

Migration from 0.15.0: install 0.16.0 into an empty directory with the same flags, and copy over the
files its `harness.lock` lists, the lock itself, and, in `standard`, `CHANGELOG.md`. In `lean`, keep your
`CHANGELOG.md` and add the heading `### 0.16.0`: finished tasks still need the older ones. Set `harness`
to `0.16.0` in `harness.json`, then run `node scripts/harness-status.mjs`. A `--claude` install also replaces
`.claude/settings.json` and deletes `.claude/hooks/harness-gate.mjs`, now in `.agents/hooks/`.
Delete the `CLAUDE.md` the harness installed, or add the line `@AGENTS.md` if you made it your own.

### 0.15.0 — 2026-12-28

A task closes on what its checks did, not on what its record says they did. D-039, D-040, D-041,
D-044, D-045. Four ways to close a task that had not been verified, all reproduced on 0.14.0, now fail.

- **Declared checks** (D-040). `harness.json` accepts `checks`, with `baseline` and `final` lists of
  commands. `harness-evidence <task> baseline|final` runs them, records their exit codes in
  `docs/evidence/`, and refuses a command passed by hand. Closing a task needs passing baseline,
  task-specific, and final runs in `standard` as well as `lean`. Every install gets the script.
- **Evidence names its code** (D-041). Each entry carries a hash of the code it saw. Changing code
  after the final check voids it until the checks run again, and so does a check that rewrites files.
  The whole repository counts, siblings in a monorepo included; the harness's own records do not.
- **Staged code** (D-045). A closure is refused when what is staged is not the code that was checked.
- **Criteria and ids** (D-039). A closed task needs at least one checked criterion. A task or
  decision id claimed by two files fails, whatever version it closed under.
- **Current version** (D-044). A new closure declares the project's version, so an older one cannot be
  used to avoid newer rules, and a finished task cannot be moved to one.
- **Failures are reported.** When git is there and cannot answer, or `harness` is not `x.y.z`, lint
  fails and says so instead of skipping what depends on it.
- **Windows.** A clone with CRLF no longer reports `STATUS.md` as stale, and `.githooks/.gitattributes`
  keeps the push hook runnable. This repository now runs its checks on Linux, macOS, and Windows.

Migration from 0.14.0: there is no in-place upgrade, and `--force` overwrites project-owned files.
Install 0.15.0 into an empty directory with the same flags, and copy over the files its
`harness.lock` lists, the lock itself, and `CHANGELOG.md`. Then set `harness` to `0.15.0` and add
`checks`, for example
`{"baseline": [["node", "--run", "test"]], "final": [["node", "--run", "test"]]}`. `node --run` skips
`pretest` and `posttest`; list them if your checks need them. In `lean`, keep your
`CHANGELOG.md` and add the heading `### 0.15.0` to it: the installed one names only its own version,
and finished tasks need theirs. Without `checks` the earlier closure rules hold and lint prints a
notice. Tasks already closed in git stay as they are; an open
one moves to `harness: 0.15.0` when it closes. Rename any duplicated id. Evidence can still be edited
by hand, so run the declared checks in CI too.

### 0.14.0 — 2026-09-30

A project may name its documentation and scripts directories with `paths` in `harness.json`, for
example `{"docs": "Docs", "scripts": "Scripts"}` when the repository already versions those (D-038).
Every script, both hooks, and the lock resolve them at run time, so vendored files stay identical.
`harness-init` accepts `--docs-dir` and `--scripts-dir` and refuses a name that differs from an
existing directory only in letter case — the silent collision a case-insensitive disk used to allow.
Without `paths` nothing changes. Moving an existing install means copying the vendored files into
the named directories, adding `paths`, and regenerating the lock keyed by the installed paths.

### 0.13.0 — 2026-09-29

The pilot can collect recorded agent usage from explicitly selected local Codex and Claude logs
without model calls or dependencies (D-037). It associates sessions and optional time intervals
with tasks, deduplicates response records, normalizes cache accounting, and keeps incomplete
coverage missing in paired totals. Summaries load usage reports directly. Costs remain unknown;
this is recorded usage, not a bill. Older Codex logs and other providers require future adapters.

### 0.12.0 — 2026-09-26

Opt-in lean tasks now classify routine, product, and consequential validation (D-036). Routine
technical work closes on recorded checks; product work provides a preview and human acceptance;
consequential work also needs independent verification. Affected runtime paths record comparable
resource commands before and after. New lean foundation choices record human acceptance and a
deployment release policy. Existing lean task versions and standard keep their prior closure rules.
The harness records approvals but cannot authenticate a person or block a direct deployment;
production protection must also exist in the hosting system.

### 0.11.0 — 2026-09-26

The opt-in lean workflow removes repeated records and reduces startup context. D-035.
Fresh lean installs have a compact STATUS, no per-task JOURNAL or trace requirement, a short
AGENTS.md, and a one-version release declaration. The task outcome and executed-check evidence
remain the closure record. Successful checks omit output excerpts; failures retain a bounded tail.
Paired measurements now include documentation time. Standard installs keep their existing records.

### 0.10.0 — 2026-09-26

An opt-in lean workflow can be installed and measured without changing the standard task path.
D-034. Use `--workflow=lean` to install `pilot/` and `scripts/harness-evidence.mjs`. Lean tasks
close only with recorded passing baseline, task-specific, and final commands, observable behavior
evidence, explicit human acceptance, and a coordination record if agents worked in parallel.
`pilot/summarize.mjs` compares paired runs, leaving unavailable token and cost data missing.

### 0.9.0 — 2026-09-03

The release history leaves the rules budget, and an installed harness can prove it is one.
D-032, D-033.

- **`CHANGELOG.md`.** The history moves to the repository root and `docs/sdd/VERSION.md` keeps the
  rules. `knownVersions` reads the new path and falls back to the old one, so a repository upgrades
  before moving its own history, or without ever moving it.
- **`harness.lock`.** `harness-init` installs a hash manifest of the vendored surface, and
  `harness-lint` verifies it wherever it finds one: a drifted copy fails, naming the file and the
  repository the change belongs in. No lock, no check. Regenerate it with
  `node scripts/harness-manifest.mjs` in the commit that changes governance.

### 0.8.1 — 2026-09-03

Budget keys now fail when missing or unenforced. To migrate from 0.7.1, replace `taskFileLines`
with `taskPlanLines` and `taskRecordLines`, and remove `journalEntryLines`. D-031.

### 0.8.0 — 2026-09-03

Task plans and execution records have separate limits. D-030.

- **Split task budgets.** `taskPlanLines` covers everything before the first `## Outcome`, while
  `taskRecordLines` covers that heading through EOF. A task without the heading is entirely plan,
  and a heading inside a fenced code block is not one.

### 0.7.1 — 2026-08-28

The `Stop` gate 0.5.0 announced had never run. D-029.

- **Malformed hook shape.** `.claude/settings.json` placed the command directly in the `Stop` array
  instead of inside a matcher group, which Claude Code discards without erroring. Any repo that ran
  `harness-init --claude` between 0.5.0 and 0.7.0 holds a gate that never fired: re-run it with
  `--force`, or wrap the command in `{"hooks": [ ... ]}` by hand. `--hooks` and
  `.githooks/pre-push` (D-027) were never affected, so records stayed enforced at push.
- **`PATCH` widened** to admit fixes that restore already-documented behavior (D-029). The old
  wording covered only non-behavioral edits, which left a restored gate with no version to ship in.

### 0.7.0 — 2026-08-27

The enforcement gate stops belonging to one agent. D-027.

- **`.githooks/pre-push`** (D-027). `harness-init --hooks` installs it and wires `core.hooksPath`
  when the target is a git repository. Git runs it for every agent and for a human using none, so
  the rules are enforced regardless of what is in the room. `core.hooksPath` is per clone, which
  makes CI the backstop rather than an extra.
- **`--claude`** now carries the `Stop` hook and the skills, renamed from `--hooks` in 0.5.0. A
  vendor layer is an accelerator that catches a broken record earlier; it holds no rule, and a test
  keeps it that way. Any future vendor gets its own flag on the same terms.

### 0.6.0 — 2026-08-27

`AGENTS.md` becomes the entry point, and the checks — plus the criteria that drive them — get rules
of their own. D-015, D-016, D-018, D-019, D-026.

- **`AGENTS.md`** (D-016). Holds the rules; `CLAUDE.md` is a three-line pointer, tested so it cannot
  grow a second rule set. The roles document is now `ROLES.md`, which frees the name.
- **Checks are protected** (D-015). Weakening, skipping, or narrowing one to reach green is a
  defect; a `done` task must name a task-specific check; the gate requires a check that exercises
  the change in composition, not only in isolation.
- **Forward traceability** (D-019). Tasks may declare `implements: [FR-1]`, linted for existence. A
  `done` task needs a non-empty `## Sources`. Unimplemented ids are reported, never failed.
- **Criteria grammar** (D-018). `WHEN <trigger> THE SYSTEM SHALL <observable result>`, documented
  and deliberately not linted.
- **Budget 600 → 650** (D-026), after deleting 26 lines of duplication to pay for it first.

### 0.5.0 — 2026-08-27

Moves enforcement off the agent's memory and into a hook. D-017.

- **Stop gate.** `harness-init --hooks` installs `.claude/settings.json`, a `Stop` hook running
  `harness-lint`, and three skills. A failing check blocks the turn and hands the report back, so a
  broken record is caught without the agent having read any rule that session.
- **Standalone, not a plugin.** Checked into the adopting repo, so it needs no install and reaches
  every teammate (D-024). The `hooks` object is format-identical to a plugin's, so converting later
  is a copy. Without `--hooks` the install is byte-identical to 0.4.0.

### 0.4.0 — 2026-08-27

Gives the harness a project inception phase. Architecture, design, and test strategy become accepted
decisions before task one, instead of prose an agent fills in and the next session trusts. D-020.

- **Foundation gate.** `harness.json` lists `foundation` topics; each needs one accepted decision
  carrying `- Foundation: <topic>`. `harness-lint` fails while any task is past `ready` and a topic
  is unsettled. An absent or empty list disables the gate, so 0.3.0 projects upgrade unchanged.
- **`harness-init --adopt`.** A brownfield install declares no topics and ships `T-001`, the task
  that records what the code already decides and then declares them.
- **Greenfield installs** declare the default seven, so the gate is on before the first task moves.

### 0.3.0 — 2026-08-27

Makes adoption one command and makes `done` a claim the tooling checks. D-012, D-013, D-014.

- **`templates/`** (D-012). Adopters copy pristine templates plus the `CLAUDE.md` entry point the
  harness needs to take effect. `docs/project/` is now this repo's own filled specification.
- **Closure integrity** (D-013). `harness-lint` rejects a `done` task with no journal line for its
  id, with an unchecked acceptance criterion, or with a `harness:` version this file never declared.
- **`team` is enforced** (D-013). A task past `ready` needs a trace file in `docs/traces/`, whose
  name shape and 25-line budget are linted; a `done` task needs a `## Validation` section naming a
  validator. Previously all of this lived only in prose.
- **`harness-init`** (D-014). `node scripts/harness-init.mjs <target> --project=<name>` installs the
  harness and leaves the result lint-clean. Refuses to overwrite without `--force`.

### 0.2.1 — 2026-08-26

Fixes path resolution in the enforcement scripts. No rule, budget, or record shape changes. D-011.

- **Canonical paths.** `harness-status` no longer exits 0 without generating when the repo path
  contains a symlink, and neither script fails on a path containing a space.
- **One line count.** `sddDocLines` uses the same `lineCount` as the budget checks; a trailing
  newline is no longer a line. Reported `docs/sdd/` totals drop by one per file.
- **Tests.** `npm test` covers the library, both renderers, and the `harness-lint` CLI contract.

### 0.2.0 — 2026-08-25

Reduces the records a project must produce, and makes what remains diffable. Decisions D-007…D-010.

- **Profiles** (D-007). `harness.json` selects `solo` (3 roles, inline trace, implicit validation) or
  `team` (7 roles, trace files, explicit validation gate). Both keep the baseline and final gates.
- **Decisions as files** (D-008). One `D-###-*.md` per decision with a generated index, replacing the
  monolithic `DECISION_LOG.md` that had reached 794 lines in a live project.
- **Enforced budgets** (D-009). Limits moved from prose into `harness.json` and `scripts/harness-lint.mjs`:
  task 120 lines, trace block 25, decision 40, journal entry 1, `docs/sdd/` total 600.
- **Generated `STATUS.md` + append-only `JOURNAL.md`** (D-010). Session start costs one file, not ten.
- **Consolidation.** The eleven `docs/sdd/` documents became five: `README`, `HARNESS`, `AGENTS`,
  `PROTOCOLS`, `TEMPLATES` (plus `VERSION`). 1,164 lines → 525.
- **`docs/plans/` → `docs/tasks/`.** Task state now lives only in front-matter.

### 0.1.0 — 2026-05-31

Initial reusable SDD harness: routing index, principles and flow, agent protocol and roles, task,
review, trace, context and workflow protocols, human validation gate, baseline and final gates,
decision log, project specification templates.
