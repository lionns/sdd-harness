# Journal

> Append-only, newest last. Exactly one line per closed task, seven pipe-separated fields:
> `date | task | state | outcome | files | checks | decisions`. Use `-` for an empty field.
> Prose belongs in the task file, not here.

2026-08-26 | T-001 | done | harness baseline: 32 tests over scripts, real quality gates | 7 files | tests 32/32, check clean | -
2026-08-26 | T-002 | done | canonical path resolution in scripts, 0.2.1 | 11 files | tests 39/39, check clean | D-011
2026-08-27 | T-003 | done | templates/ split from this repo's specs, CLAUDE.md shipped | 21 files | tests 55/55, check clean | D-012
2026-08-27 | T-004 | done | linter enforces closure integrity and the team profile | 8 files | tests 55/55, check clean | D-013
2026-08-27 | T-005 | done | harness-init installs the harness in one command | 4 files | tests 55/55, check clean | D-014
2026-08-27 | T-011 | done | inception gate: foundation decisions before task one, greenfield and brownfield | 14 files | tests 64/64, lint clean | D-020
2026-08-27 | T-012 | done | recorded this repo own foundation; the harness now runs its own inception gate | 7 files | tests 64/64, lint clean | D-021 D-022 D-023 D-024 D-025
2026-08-27 | T-008 | done | Stop-hook gate and three skills; enforcement now runs without the agent | 16 files | tests 73/73, lint clean | D-017
2026-08-27 | T-007 | done | AGENTS.md is the entry point, CLAUDE.md a pointer, roles renamed to ROLES.md | 11 files | tests 81/81, lint clean | D-016
2026-08-27 | T-009 | done | acceptance criteria grammar, documented and deliberately not linted | 2 files | tests 81/81, lint clean | D-018
2026-08-27 | T-010 | done | forward traceability: implements linted, sources required, orphans reported | 5 files | tests 81/81, lint clean | D-019
2026-08-27 | T-006 | done | checks are protected, composition required, task-specific verification linted | 6 files | tests 81/81, lint clean | D-015 D-026
2026-08-27 | T-013 | done | enforcement moved to a git pre-push hook; any agent, or none | 12 files | tests 85/85, lint clean | D-027
2026-08-27 | T-014 | done | README rewritten for adopters; its facts pinned by tests | 2 files | tests 89/89, lint clean | D-028
2026-08-28 | T-015 | done | Stop hook rewritten to the two-level schema; the gate was never firing | 3 files | tests 89/89, lint clean | —
2026-08-28 | T-016 | done | 0.7.1: the dead Stop gate recorded, PATCH widened, adopters told | 6 files | tests 89/89, lint clean | D-029
2026-09-03 | T-017 | done | package.json pinned to the declared harness version, 0.7.1 | 5 files | tests 90/90, lint clean | -
2026-09-03 | T-018 | done | plan and record budgets, and the contract the linter checks both ways | 17 files | tests 97/97, lint clean, docs/sdd 648/650 | D-030,D-031
2026-09-03 | T-019 | done | the split stops counting a quoted heading as a record | 6 files | tests 99/99, lint clean, docs/sdd 649/650 | -
2026-09-03 | T-020 | done | the release history leaves the rules budget for CHANGELOG.md | 9 files | tests 101/101, lint clean, docs/sdd 526/650 | D-032
2026-09-03 | T-021 | done | harness.lock: the linter tells a copy from a fork | 17 files | tests 107/107, lint clean, docs/sdd 528/650 | D-033
2026-09-03 | T-022 | done | the lock fails in sentences, and keys the same on every platform | 6 files | tests 111/111, lint clean | -
2026-09-26 | T-023 | done | opt-in lean workflow ready for fresh-project trials | 32 files | tests 118/118, lint clean | D-034
2026-09-26 | T-025 | done | lean installs omit redundant records and shorten startup context | 38 files | tests 121/121, lint clean | D-035
2026-09-26 | T-026 | done | lean validation follows product impact, consequential choices, and measured resource paths | 37 files | tests 127/127, lint clean | D-036
2026-09-29 | T-027 | done | passive session-to-task usage collection prioritized for the lean pilot | 26 files | tests 138/138, lint clean | D-037
2026-09-30 | T-028 | done | adopters name docs and scripts directories; init refuses case-only collisions | 26 files | tests 144/144, case-sensitive 144/144, lint clean | D-038
2026-12-28 | T-029 | done | closure needs a checked criterion; an id belongs to one file | 5 files | tests 150/150, lint clean | D-039
2026-12-28 | T-030 | done | the harness runs the declared checks; closure needs their recorded success | 27 files | tests 165/165, lint clean | D-040,D-044
2026-12-28 | T-031 | done | evidence names the code it checked; 0.15.0 ready to release | 18 files | tests 178/178, lint clean | D-041
2026-12-28 | T-035 | done | 14 findings of the independent 0.15.0 review confirmed and fixed | 17 files | tests 191/192, 1 skipped, lint clean | -
2026-12-28 | T-036 | done | second 0.15.0 review closed; staged code must be the checked code | 20 files | tests 207/208, 1 skipped, lint clean | D-045
2026-12-28 | T-037 | done | CI on Linux, macOS, and Windows; two CRLF defects fixed | 16 files | tests 208/209, 1 skipped, CI green | -
2026-12-28 | T-032 | done | one turn-end gate for Claude Code, Codex, and Antigravity; 0.16.0 | 25 files | tests 229/230, 1 skipped, lint clean | D-042
2026-12-28 | T-033 | done | CLAUDE.md imports the rules; skills shared from one source | 20 files | tests 232/233, 1 skipped, lint clean | D-043
2026-12-28 | T-034 | done | gate, rules, and skills watched in real sessions of four agents; no CLAUDE.md shipped | 14 files | tests 232/233, 1 skipped, lint clean; 25 live sessions | D-046
2026-12-28 | T-038 | done | findings of the independent 0.16.0 review: gate choice of project and deadlines, installer checks, git hooks kept | 12 files | tests 243/244, 1 skipped, lint clean; 8 live sessions | none
2026-12-28 | T-039 | done | second 0.16.0 review: Codex approval boundary, links out of the project, own pre-push kept, unreadable input named | 11 files | tests 253/254, 1 skipped, lint clean; 4 live sessions | none
2026-12-28 | T-040 | done | harness-review: another vendor's model reviews read-only, and closure answers every finding; 0.17.0 | 38 files | tests 285/286, 1 skipped, lint clean; reviewed by Codex in two rounds, 18 findings fixed | D-047
2026-12-28 | T-041 | done | Codex, Claude Code, and Antigravity watched reviewing read-only; commands in README | 4 files | tests 285/286, 1 skipped, lint clean; live reviews on macOS | D-047
