---
id: T-031
title: Bind evidence to the code it checked and release 0.15.0
status: done
profile: solo
harness: 0.15.0
role: Implementer
goal: Make evidence stop counting once the code it checked has changed, then release T-029 to T-031 as 0.15.0.
decisions: [D-041]
implements: [FR-22]
---

## Sources

- `docs/decisions/D-041-evidence-names-the-code-it-checked.md`
- `scripts/harness-evidence.mjs`, `scripts/lib/harness.mjs`
- `docs/sdd/VERSION.md` § Change Rules

## Scope

- One fingerprint function in `scripts/lib/harness.mjs`, used by both evidence and lint.
- Exclusions: tasks, decisions, traces, evidence, `STATUS.md`, `JOURNAL.md`, under configured `paths`.
- Lint compares it for closures `HEAD` does not hold yet.
- Release 0.15.0: version, changelog with migration notes, manifests, contracts, and lock.

## Out of Scope

- Re-verifying tasks whose closure is already committed.
- Signing evidence or preventing forgery.
- A CI workflow file; D-027 leaves CI to each project.

## Acceptance Criteria

- [x] WHEN code changes after the final check THE SYSTEM SHALL refuse closure and say to run it again.
- [x] WHEN only harness records change after the final check THE SYSTEM SHALL accept closure.
- [x] WHEN the task-specific and final entries saw different code THE SYSTEM SHALL refuse closure.
- [x] WHEN a closure is committed and later work changes the code THE SYSTEM SHALL stay green.
- [x] WHEN there is no git repository or no commit THE SYSTEM SHALL print a notice and not crash.
- [x] WHEN the repository path has a space or a symlink, or `paths` is configured THE SYSTEM SHALL produce the same fingerprint.

## Verification

- Baseline: `npm run check`
- Final: `npm run check`
- Task-specific: `node --test tests/fingerprint.test.mjs tests/configured-paths.test.mjs` (the first is new).

## Assumptions

- D-041 is accepted and T-030 is done before this starts.
- Hashing every file is fast enough for the turn-end hook's 30-second limit; measure on a large repository.

## Risks

- A check that writes a tracked file changes the fingerprint it just recorded. Take it after the command and document the case.
- Submodules and very large repositories need an explicit test or a recorded limit.

## Outcome

- Changes: evidence entries carry a hash of the code they saw, and a new closure fails when that code
  is not the working tree's, or differs between its task-specific and final runs. Prepares 0.15.0 for release.
- Files: `scripts/lib/harness.mjs`, `scripts/harness-{evidence,lint}.mjs`,
  `tests/fingerprint.test.mjs`, PROTOCOLS, VERSION, CHANGELOG, README, close-task skill, contracts,
  `harness.json`, `package.json`, `harness.lock`.
- Baseline result and final result: `docs/evidence/T-031.json`; `npm run check` 178/178, lint clean.
- Measured: 0.93 s to hash 30,000 files, against the turn-end hook's 30-second limit.
- This task is the first closed under these rules. An edit to `CHANGELOG.md` after its final check
  was rejected until the checks ran again.
- Decisions recorded: D-041.
- Follow-up: CI for this repository; an in-place upgrade, which D-024 already names.

## Review

- Medium · `tests/fingerprint.test.mjs` · nine deliberate breakages were tried and one, inherited git
  variables, went undetected because both fixture repositories held the same files · fixed; the test
  now fails without the protection.
- Medium · `scripts/harness-lint.mjs` · a closed task with stale evidence could not pass a final check
  that runs the linter, and the message did not say how out · fixed; it says to reopen the task first.
- Low · `scripts/lib/harness.mjs` · uncommitted edits inside a submodule are not seen · documented.
- Low · a file made executable without other changes does not alter the hash · D-041 covers paths and
  contents only.
- Self-review by the implementing agent; no independent review was made.

## Trace

- 2026-12-28 — role: Implementer
  - read: D-041, D-044, evidence, lint, and lib scripts
  - did: 13 tests and the implementation together, then breakages to prove the tests; release files
  - checks: recorded in evidence
  - assumptions: hashing speed, now measured
  - blockers: none
