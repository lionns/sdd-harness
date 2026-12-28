# Harness Version

Version: `0.16.0` · Status: `Experimental lean mode` · Date: 2026-12-28

The active version, profile, and workflow for a project live in its `harness.json`. This file holds the rules;
the release history is `CHANGELOG.md`, at the repository root.

## Versioning Rules

- `MAJOR` — incompatible governance, workflow, role, or protocol changes.
- `MINOR` — backward-compatible additions to protocols, templates, roles, gates, or records.
- `PATCH` — clarifications, formatting, and fixes that restore already-documented behavior.

## Change Rules

- Changes to `docs/sdd/`, `harness.json`, or `scripts/` require explicit human approval, in both profiles.
- An accepted governance change gets a decision file in `docs/decisions/`.
- A change that alters harness behavior bumps the version and adds a `CHANGELOG.md` entry.
- Tasks record the version they ran under, in their front-matter.
- A project may stay on an older version. `0.1.0` remains valid for projects that have not migrated.
- `workflow: standard` preserves the journal and trace rules. `workflow: lean` is an opt-in pilot;
  its task outcome and executed-check evidence replace those duplicate records.
- Lean tasks through 0.11 keep their per-task human acceptance; 0.12 uses risk-based validation.
- 0.13 adds optional local usage collection to the pilot; task closure gates stay unchanged.
- 0.15 closes tasks on declared, recorded checks. Finished work keeps the version, and the rules, it
  closed under; git decides what is finished (D-044).
- 0.16 adds optional turn-end hooks for more agents; closure rules stay as in 0.15.
