# Harness — Principles, Flow, Gates

Reusable Specification-Driven Development workflow. Project-agnostic: product, design, architecture,
and domain details belong in `docs/project/`.

## Principles

- Specifications are the source of truth for scope and behavior.
- Agents work from written tasks with explicit inputs, outputs, and acceptance criteria.
- Changes stay small enough to review and verify independently.
- Decisions that constrain future work are recorded when made, one file each.
- Reviews prioritize correctness, regressions, security, maintainability, and test coverage.
- Records are budgeted. A record that exceeds its budget is a defect, not a thorough job.
- Context is selected deliberately: enough evidence to avoid guessing, nothing more.

## Profiles

`harness.json` declares the active profile.
The records listed below describe `standard`; `lean` uses the shorter closure described next.

### `solo`

One person plus agents. Roles collapse to **Planner · Implementer · Reviewer**.

- The trace is a bounded block at the bottom of the task file, not a separate file.
- Human validation is implicit: accepting the change is the validation.
- Required records per task: the task file, and one line in `JOURNAL.md`.

### `team`

Multiple people or multiple agent families. `ROLES.md` describes seven responsibilities;
the lean workflow instantiates agents only where work can be separated or reviewed independently.

- Traces are separate files in `docs/traces/`, one per role per task.
- Human validation is an explicit gate with a named validator.
- Required records per task: task file, trace, journal line, validation record.

Both profiles keep the baseline gate and the final acceptance gate. Those gates prevent building on
a broken tree and cost no documentation.

## Opt-in lean workflow

`profile` describes people and review responsibility, not agent count. `workflow` selects records.
The default `standard` keeps the full flow below. `lean` uses `pilot/contract*.md`, a compact
STATUS, and executed-check evidence. It needs no JOURNAL or trace per task. A lean task closes
with passing baseline, task-specific and final commands, behavior evidence, and residual risk.
Since 0.12, routine work closes on technical evidence; product work needs a usable preview and
human acceptance; consequential work also needs an independent verifier. Older lean tasks keep
their per-task human gate. Parallel work names ownership, integration, and a verifier.
The linter checks record shape and exit codes; a human tests product behavior and chooses tradeoffs.

## Inception

`harness.json` lists the `foundation` topics a project settles before task one. Empty or absent
disables the gate. The default seven are the one-way doors — the choices expensive to reverse:

`runtime` · `data` · `boundaries` · `identity` · `deploy` · `tests` · `interface`

Each is settled by exactly one **accepted** decision carrying `- Foundation: <topic>`. A topic the
project does not have is deleted from the list, never recorded as not applicable. A topic the
evidence does not yet settle is an accepted decision *to defer*, carrying a `- Trigger:` line that
names what will force the choice: a deferral is a record, silence is not. Greenfield decides;
brownfield records what the code already does and cites the path proving it.

Nothing outside the list is settled up front — everything else is decided per task, on evidence,
which is what keeps inception from becoming a specification phase. `harness-lint` fails while any
task is past `ready` and a listed topic is unsettled, and only `accepted` counts, so the approval
moment lands where reversal is expensive.
New lean projects record `Human choice: accepted by <person>; evidence: <reply reference>` on each
accepted foundation decision. Deployment also names a manual or guarded automatic release policy;
guarded automation describes its controls.
The record cannot authenticate a reply; ask the human before marking a consequential choice accepted.

## Flow

1. Settle the foundation if this project has not, then define or update the project specifications
   the work depends on.
2. Create a task file from `TEMPLATES.md` in `standard`, or `pilot/contract*.md` in `lean`.
3. Confirm Definition of Ready.
4. Run the baseline: `harness-evidence <task> baseline` runs what `harness.json` declares under
   `checks` (D-040). Proceed only if green.
5. Implement only the approved scope.
6. Run the final checks. Verify against the task acceptance criteria.
7. Review using `PROTOCOLS.md` § Review.
8. In `standard`, record the trace — inline in `solo`, separate file in `team`.
9. Record any new decision as its own file in `docs/decisions/`.
10. Validate, set `status: done`, and append the journal line in `standard` only.
11. Regenerate `STATUS.md`.

## Task States

`ready` · `doing` · `review` · `blocked` · `done` · `superseded`

The state lives in the task file front-matter and nowhere else. `STATUS.md` is generated from it.

## Definition of Ready

- The goal is one or two concrete sentences.
- Primary sources are named by path.
- Acceptance criteria are explicit and testable, in the grammar `TEMPLATES.md` gives.
- Scope and out-of-scope are identified.
- Baseline and final checks are named.
- Open questions are resolved, or recorded as labelled assumptions.
- The harness version and profile are recorded in the front-matter.

## Definition of Done

- The requested change is complete and acceptance criteria pass.
- Baseline checks were green before implementation, or an exception is recorded.
- Final checks are green after the change, or an exception is recorded.
- Validation is granted per the active profile and workflow.
- No unrelated changes were introduced.
- New decisions exist as files in `docs/decisions/` and are listed in its index.
- The trace exists per the active profile in `standard`.
- Follow-up work is listed separately, not hidden in the implementation.
- The journal line is appended in `standard`; `STATUS.md` is regenerated in both workflows.

## Baseline Gate

Before new implementation, run the configured checks.

- All green → implementation may start.
- Any failure → implementation must not start. The task moves to `blocked`, unless the task is
  specifically to fix that baseline.
- Record the failure in the task trace in `standard` or the check evidence in `lean`.
- Reprioritizing is a human call; approving unrelated implementation on a red baseline is not.

## Final Acceptance Gate

`harness-lint` enforces the mechanical half of the Definition of Done: a `done` task must have no
unchecked criterion, at least one checked since 0.15 (D-039), and a declared `harness:` version. An
id belongs to one file. In `standard`, it also needs a journal line, and under `team`, a trace file
and named validator (D-013). In `lean`, it needs passing recorded commands, behavior evidence,
residual risk, and the acceptance its task version requires.

Since 0.15, a project that declares `checks` closes tasks in either workflow only on recorded passing
baseline, task-specific, and final runs, and a new closure declares the project's current version
(D-044). The project declares the baseline and final commands; changing them is a governance change.
A task that repairs a red baseline records it again once green.

Two kinds of check must both be green: the ones an agent iterates against, and at least one that
exercises the change together with what already exists. The first kind can be made to pass by
narrowing it, which is why the second is required and why weakening either is a defect.

A change cannot be accepted unless all configured checks pass, task-specific verification passes,
blocking review findings are resolved, the standard trace is complete when required, and required
decisions are recorded.
If final checks fail the task stays `doing`, `review`, or `blocked` — never `done`.

## Human Validation Gate

In `standard` `solo`, accepting the change is the validation — there is no separate ceremony.
In lean 0.12, routine technical tasks close on evidence, while product and consequential tasks
stay in `review` until the human accepts the preview or choice. Earlier lean tasks keep their gate.
First and high-risk production releases need live approval before execution; routine releases
follow the human-approved policy with provider-side protection, monitoring, and rollback.

In `team` it is an explicit gate. Validation must be **stated**: silence, absence of objection, or
an agent review is not approval. The validator receives, in one message:

- Task ID and title, and a summary of what changed.
- Files changed.
- Baseline result, final check result, review result.
- Trace path in `standard`, and decisions recorded.
- Known risks and follow-up work.

## Exceptions

Allowed only with explicit human approval, recorded as a decision file or in the task trace block.
Typical cases: no automated tests exist yet; a known unrelated failure is temporarily accepted; an
environment issue blocks verification; the task is to establish the baseline itself.

An exception record states the skipped check, why, who approved it, and its expiry or follow-up
task. Standing exceptions also belong in `docs/project/quality-gates.md`.

## Change Discipline

- Prefer additive, localized changes.
- Preserve existing work; do not rewrite specifications unless the task says so.
- Do not invent product requirements inside implementation tasks.
- Escalate when sources of truth conflict or acceptance criteria are ambiguous.
- An installed harness is a copy: changes to `docs/sdd/`, `scripts/` and the gates are proposed in
  the repository that owns it, and `harness.lock` fails the lint where a copy drifted instead.
