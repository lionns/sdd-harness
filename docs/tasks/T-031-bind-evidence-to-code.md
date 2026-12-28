---
id: T-031
title: Bind evidence to the code it checked and release 0.15.0
status: ready
profile: solo
harness: 0.14.0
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

- [ ] WHEN code changes after the final check THE SYSTEM SHALL refuse closure and say to run it again.
- [ ] WHEN only harness records change after the final check THE SYSTEM SHALL accept closure.
- [ ] WHEN the task-specific and final entries saw different code THE SYSTEM SHALL refuse closure.
- [ ] WHEN a closure is committed and later work changes the code THE SYSTEM SHALL stay green.
- [ ] WHEN there is no git repository or no commit THE SYSTEM SHALL print a notice and not crash.
- [ ] WHEN the repository path has a space or a symlink, or `paths` is configured THE SYSTEM SHALL produce the same fingerprint.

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
