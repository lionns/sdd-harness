#!/usr/bin/env node
/**
 * Enforces the record budgets and shape rules the harness used to only ask for in prose (D-009).
 * Exit 1 on any violation. Wire this into the project's final check gate.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  ROOT, config, tasks, decisions, journal, traces, knownVersions, changelogName, specIds, section, sddDocLines, lineCount, fileHash,
  budgetContractProblems, checksProblems, taskBudgetSections, docsPath, scriptsPath, closedAtHead, fingerprint, inRepository, outsideFences, stagedElsewhere, GitError,
  TASK_STATES, DECISION_STATES, PATH_NAME, CHECK_PHASES,
} from "./lib/harness.mjs";
import { closureProblems, declarationProblems } from "./lib/review.mjs";
import { renderStatus, renderDecisionIndex } from "./harness-status.mjs";

const problems = [];
const fail = (where, message) => problems.push({ where, message });
const notices = [];

const cfg = config();
const budgets = cfg.budgets ?? {};
const PROFILES = ["solo", "team"];
// Everything that depends on the version reads it as x.y.z, so anything else would quietly switch
// those rules off instead of failing.
if (typeof cfg.harness !== "string" || !/^\d+\.\d+\.\d+$/.test(cfg.harness)) {
  fail("harness.json", `harness must be a version like "0.15.0", got ${JSON.stringify(cfg.harness)}`);
}
const REQUIRED_META = ["id", "title", "status", "profile", "harness", "goal"];

for (const message of budgetContractProblems(budgets)) {
  fail("harness.json", `budget contract ${message}`);
}

// An installed harness is a copy, not a fork (D-033). The lock is verified wherever it is found:
// in the repository that owns the harness it pins the release, and in one that installed it, the
// copy. No lock means no check, so a repository from before 0.9.0 upgrades unchanged.
const lockPath = join(ROOT, "harness.lock");
if (existsSync(lockPath)) {
  let lock = null;
  try {
    lock = JSON.parse(readFileSync(lockPath, "utf8"));
  } catch (error) {
    // The gate must fail in sentences. A corrupt lock is a problem to report, not a stack trace.
    fail("harness.lock", `is not readable JSON — ${error.message}`);
  }
  const mine = lock?.source === cfg.project;
  const change = mine
    ? `run \`node ${scriptsPath("harness-manifest.mjs")}\` to record the change`
    : `propose the change in ${lock?.source}, then reinstall`;
  if (lock && lock.algorithm !== "sha256") {
    fail("harness.lock", `declares algorithm "${lock.algorithm}", which this harness cannot verify — upgrade it`);
  } else if (lock) {
    for (const [path, hash] of Object.entries(lock.files ?? {})) {
      const full = join(ROOT, path);
      if (!existsSync(full)) {
        fail(path, mine
          ? "is listed in harness.lock but missing — restore it, or regenerate the lock if the removal was deliberate"
          : `is listed in harness.lock but missing — reinstall the harness from ${lock.source}`);
        continue;
      }
      let actual = null;
      try {
        actual = fileHash(full);
      } catch (error) {
        fail(path, `is listed in harness.lock but cannot be read — ${error.code ?? error.message}`);
        continue;
      }
      if (actual !== hash) {
        fail(path, `does not match ${mine ? "harness.lock" : `the ${lock.harness} harness`} — ${change}`);
      }
    }
  }
}

if (!PROFILES.includes(cfg.profile)) {
  fail("harness.json", `profile must be one of ${PROFILES.join(" | ")}, got "${cfg.profile}"`);
}
if (cfg.workflow && !["standard", "lean"].includes(cfg.workflow)) {
  fail("harness.json", `workflow must be standard or lean, got "${cfg.workflow}"`);
}
// A bad name falls back to the default when read, so the records stay findable; the mistake is
// still a problem, reported here once instead of as every record appearing to be missing (D-038).
if (cfg.paths !== undefined) {
  if (!cfg.paths || typeof cfg.paths !== "object" || Array.isArray(cfg.paths)) {
    fail("harness.json", "paths must be an object like {\"docs\": \"Docs\", \"scripts\": \"Scripts\"}");
  } else {
    for (const [key, value] of Object.entries(cfg.paths)) {
      if (!["docs", "scripts"].includes(key)) fail("harness.json", `paths.${key} is not a harness directory; use docs or scripts`);
      else if (typeof value !== "string" || !PATH_NAME.test(value)) fail("harness.json", `paths.${key} must be a single directory name, got ${JSON.stringify(value)}`);
    }
  }
}

/** Runs a question git has to answer. A failure is a problem of its own, once, not a missing answer. */
let gitFailed = false;
const askGit = (question) => {
  try {
    return question();
  } catch (error) {
    if (!(error instanceof GitError) && !error.code) throw error;
    if (!gitFailed) fail("git", `${error.message} — new closures cannot be compared until it can`);
    gitFailed = true;
    return undefined;
  }
};

const checksDeclared = cfg.checks !== undefined;
const checksWrong = checksDeclared ? checksProblems(cfg.checks) : [];
for (const message of checksWrong) fail("harness.json", message);
if (cfg.review !== undefined) for (const message of declarationProblems(cfg.review)) fail("harness.json", message);

const decisionIds = new Set(decisions().map((d) => d.id));
const journalIds = new Set(journal().map((e) => e.line.split("|")[1]?.trim()));
const versions = knownVersions();
const changelog = changelogName();
const traceFiles = traces();
const TRACE_NAME = /^\d{4}-\d{2}-\d{2}_([A-Z]+-\d+)_[a-z-]+\.md$/;
const declaredIds = specIds();
/** True when a record's version is at or past `0.<minor>.0`: a new rule binds only later records. */
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const since = (version, minor) => {
  const match = typeof version === "string" ? VERSION.exec(version) : null;
  return Boolean(match) && (Number(match[1]) > 0 || Number(match[2]) >= minor);
};
const currentLeanRules = (version) => since(version, 12);
/** The entries of a phase's latest run: one invocation stamps every command it ran alike (D-040). */
const lastRun = (records, phase) => {
  const last = records.findLast((item) => item?.phase === phase);
  return last?.at === undefined ? [last].filter(Boolean) : records.filter((item) => item?.phase === phase && item.at === last.at);
};
/** True when `version` comes before `other`; false when either is not x.y.z. */
const older = (version, other) => {
  const [a, b] = [version, other].map((value) => VERSION.exec(value ?? "")?.slice(1).map(Number));
  const at = a && b ? a.findIndex((part, i) => part !== b[i]) : -1;
  return at !== -1 && a[at] < b[at];
};
const passed = (record) => record.exitCode === 0 && Array.isArray(record.command) && record.command.length > 0;
const fieldValue = (body, field) => body.match(new RegExp(`^-\\s*${field}:\\s*(.*)$`, "im"))?.[1]?.trim();
const filled = (value) => Boolean(value && !/^(pending|\.\.\.|path\b)/i.test(value));
const specific = (value) => filled(value) && !/^not needed\b/i.test(value);

// An id shared by two files leaves every journal line, evidence file and reference to it ambiguous,
// so this binds records of any version (D-039).
const uniqueIds = (dir, records) => {
  const owners = new Map();
  for (const { id, name } of records) {
    if (id) owners.set(id, [...(owners.get(id) ?? []), name]);
  }
  for (const [id, names] of owners) {
    if (names.length > 1) fail(docsPath(dir), `id ${id} is claimed by ${names.length} files (${names.join(", ")}) — give each its own`);
  }
};
uniqueIds("tasks/", tasks().map(({ name, meta }) => ({ id: meta?.id, name })));
uniqueIds("decisions/", decisions());

// Which closures are finished work is git's answer, not the task's claim (D-044). Asked only when a
// task could be affected, so a project on older versions never pays for it or hears about it.
const closing = tasks().filter((t) => t.meta?.status === "done");
const versioned = since(cfg.harness, 15) && closing.length > 0;
let currentCode; // Hashing the tree is only worth its time when a new closure has to be compared.
const held = versioned ? askGit(() => closedAtHead()) : new Map();
// Before the first commit nothing says which closures are finished, so each is held to what can be
// checked without one: its order, the declared commands, and what is staged (D-045).
const unborn = held === null && inRepository();
if (held === null) {
  notices.push("no git commit to compare with — a closure's declared version and checks were not compared with harness.json (D-044)");
}
if (since(cfg.harness, 15) && !checksDeclared) {
  notices.push("harness.json declares no `checks` — closing a standard task does not prove its checks ran (D-040)");
}
if (checksDeclared && !checksWrong.length && closing.some((t) => since(t.meta.harness, 15))) {
  for (const phase of CHECK_PHASES.filter((name) => !cfg.checks[name].length)) {
    fail("harness.json", `\`checks.${phase}\` is empty — declare the commands this project closes tasks on`);
  }
}

for (const task of tasks()) {
  const where = docsPath(`tasks/${task.name}`);
  if (!task.meta) {
    fail(where, "missing YAML front-matter");
    continue;
  }
  for (const key of REQUIRED_META) {
    if (!task.meta[key]) fail(where, `front-matter is missing \`${key}\``);
  }
  if (task.meta.status && !TASK_STATES.includes(task.meta.status)) {
    fail(where, `status "${task.meta.status}" is not one of ${TASK_STATES.join(" | ")}`);
  }
  if (task.meta.profile && !PROFILES.includes(task.meta.profile)) {
    fail(where, `profile "${task.meta.profile}" is not one of ${PROFILES.join(" | ")}`);
  }
  if (task.meta.workflow && !["standard", "lean"].includes(task.meta.workflow)) {
    fail(where, `workflow "${task.meta.workflow}" is not standard or lean`);
  }
  if (cfg.workflow === "lean" && task.meta.harness === cfg.harness && !task.meta.workflow) {
    fail(where, "current-version task in a lean project needs `workflow: lean` (or explicit `standard` for a bootstrap task)");
  }
  if (task.meta.id && !task.name.startsWith(`${task.meta.id}-`)) {
    fail(where, `filename must start with the task id "${task.meta.id}-"`);
  }
  for (const id of task.meta.decisions ?? []) {
    if (!decisionIds.has(id)) fail(where, `references decision ${id}, which has no file`);
  }
  // Forward traceability (D-019): a link to a requirement that does not exist is worse than none.
  for (const id of task.meta.implements ?? []) {
    if (declaredIds.size && !declaredIds.has(id)) {
      fail(where, `implements ${id}, which no file in ${docsPath("project")}/ declares`);
    }
  }

  const taskSections = taskBudgetSections(task.text);
  const planLines = lineCount(taskSections.plan);
  if (planLines > budgets.taskPlanLines) {
    fail(where, `plan is ${planLines} lines, plan budget is ${budgets.taskPlanLines} — split the task`);
  }
  const recordLines = lineCount(taskSections.record);
  if (recordLines > budgets.taskRecordLines) {
    fail(where, `record is ${recordLines} lines, record budget is ${budgets.taskRecordLines} — compress the record`);
  }
  const trace = section(task.text, "Trace");
  if (cfg.profile === "solo" && task.meta.workflow !== "lean" && trace === null && task.meta.status !== "ready") {
    fail(where, "solo profile requires an inline `## Trace` block once work has started");
  }
  if (trace && trace.length > budgets.traceBlockLines) {
    fail(where, `trace block is ${trace.length} lines, budget is ${budgets.traceBlockLines} — compress older rounds`);
  }

  // A version the changelog never declared makes the front-matter unverifiable, so tasks could claim
  // rules that never existed. Skipped entirely when VERSION.md declares nothing (D-013).
  if (task.meta.harness && versions.length && !versions.includes(task.meta.harness)) {
    fail(where, `harness "${task.meta.harness}" is not a version in ${changelog} (${versions.join(", ")})`);
  }

  const reviewed = since(task.meta.harness, 17) && task.meta.review;
  if (reviewed && reviewed !== "independent") fail(where, `review "${reviewed}" is not independent, the only kind there is (D-047)`);

  const newLean = task.meta.workflow === "lean" && currentLeanRules(task.meta.harness);
  const scope = (section(task.text, "Scope") ?? []).join("\n");
  const resourceImpact = fieldValue(scope, "Resource impact");
  if (newLean && ["doing", "review", "done"].includes(task.meta.status)) {
    if (!["routine", "product", "consequential"].includes(task.meta.validation)) {
      fail(where, "current lean task needs validation: routine|product|consequential before work starts");
    }
    if (!/^(none|measured)\s+\S/i.test(resourceImpact ?? "")) {
      fail(where, "current lean task needs - Resource impact: none|measured with a reason or affected path");
    }
  }

  // Finished work keeps the version it closed under. Moving it up to the current one is closing it
  // again, under the current rules; moving it anywhere else would only shed rules.
  const heldVersion = held?.get(String(task.meta.id));
  const isNewClosure = versioned && Boolean(held) && task.meta.status === "done" && heldVersion !== task.meta.harness;
  if (isNewClosure && heldVersion !== undefined
      && (task.meta.harness !== cfg.harness || older(task.meta.harness, heldVersion))) {
    fail(where, `HEAD holds this closure under harness ${heldVersion} — restore that version, or close the task again under ${cfg.harness} (D-044)`);
  } else if (isNewClosure && task.meta.harness && task.meta.harness !== cfg.harness) {
    fail(where, `closes under harness ${task.meta.harness}, but the project runs ${cfg.harness} — declare the current version and meet its rules (D-044)`);
  }

  // Closure integrity: `done` is a claim the Definition of Done makes checkable (D-013).
  if (task.meta.status === "done") {
    if (task.meta.workflow !== "lean" && task.meta.id && !journalIds.has(task.meta.id)) {
      fail(where, `status is done but JOURNAL.md has no line for ${task.meta.id}`);
    }
    const criteria = outsideFences(section(task.text, "Acceptance Criteria") ?? []);
    const unchecked = criteria.filter((l) => /^\s*-\s*\[ \]/.test(l));
    if (unchecked.length) {
      fail(where, `status is done but ${unchecked.length} acceptance criteria are still unchecked`);
    } else if (since(task.meta.harness, 15) && !criteria.some((l) => /^\s*-\s*\[x\]\s*\S/i.test(l))) {
      // Nothing unchecked is not the same as something met: a task may never have stated one (D-039).
      fail(where, "status is done but `## Acceptance Criteria` has no checked criterion");
    }
    if (!(section(task.text, "Sources") ?? []).some((l) => l.trim())) {
      fail(where, "status is done but `## Sources` is empty — a closed task must record what defined it");
    }
    // The configured gate is the same for every task, so on its own it verifies nothing specific to
    // this change. Something had to be checked that only this task could break (D-015).
    const verification = (section(task.text, "Verification") ?? []).join("\n");
    if (!/^-\s*Task-specific:\s*\S/im.test(verification)) {
      fail(where, "status is done but `## Verification` names no task-specific check");
    }
    if (task.meta.workflow === "lean") {
      const agents = (section(task.text, "Agents") ?? []).join("\n");
      const mode = agents.match(/^-\s*Mode:\s*(single|parallel)\s*$/im)?.[1];
      if (!mode) fail(where, "lean closure needs `## Agents` with `- Mode: single|parallel`");
      if (mode === "parallel") {
        for (const field of ["Ownership", "Integration", "Verifier"]) {
          if (!filled(fieldValue(agents, field))) {
            fail(where, `parallel lean task needs - ${field}: in ## Agents`);
          }
        }
        if (/^self\b/i.test(fieldValue(agents, "Verifier") ?? "")) {
          fail(where, "parallel lean task needs a verifier distinct from the implementers");
        }
      }
      const outcome = (section(task.text, "Outcome") ?? []).join("\n");
      for (const field of ["Behavior evidence", "Residual risk"]) {
        if (!filled(fieldValue(outcome, field))) {
          fail(where, `lean closure needs - ${field}: in ## Outcome`);
        }
      }
      if (newLean) {
        const human = fieldValue(outcome, "Human decision");
        if (["product", "consequential"].includes(task.meta.validation)
            && !/^accepted by\s+\S/i.test(human ?? "")) {
          fail(where, "product or consequential lean closure needs - Human decision: accepted by <person>");
        }
        if (task.meta.validation === "product" && !specific(fieldValue(outcome, "Preview"))) {
          fail(where, "product lean closure needs a usable - Preview: in ## Outcome");
        }
        if (task.meta.validation === "consequential") {
          if (!filled(fieldValue(agents, "Verifier")) || /^self\b/i.test(fieldValue(agents, "Verifier") ?? "")) {
            fail(where, "consequential lean closure needs an independent - Verifier: in ## Agents");
          }
          if (!specific(fieldValue(outcome, "Review evidence"))) {
            fail(where, "consequential lean closure needs - Review evidence: in ## Outcome");
          }
        }
        if (/^measured\b/i.test(resourceImpact ?? "") && !specific(fieldValue(outcome, "Resource evidence"))) {
          fail(where, "measured lean closure needs - Resource evidence: in ## Outcome");
        }
      } else if (!/^-\s*Human decision:\s*accepted by\s+\S/im.test(outcome)) {
        fail(where, "lean closure needs - Human decision: accepted by <person> in ## Outcome");
      }
    }
    // Lean always closed on recorded checks; since 0.15 so does any task once the project declares
    // them. A standard closure from before the declaration is history and has no file to show.
    const lean = task.meta.workflow === "lean";
    const closure = lean ? "lean closure" : "closure";
    const evidencePath = join(ROOT, docsPath(`evidence/${task.meta.id}.json`));
    if (lean || (checksDeclared && since(task.meta.harness, 15)
        && (existsSync(evidencePath) || !held || isNewClosure))) {
      let records;
      try {
        records = JSON.parse(readFileSync(evidencePath, "utf8"));
      } catch {
        fail(where, `${closure} needs readable ${docsPath(`evidence/${task.meta.id}.json`)} from harness-evidence`);
      }
      if (records !== undefined) {
        if (!Array.isArray(records)) {
          fail(where, `${docsPath(`evidence/${task.meta.id}.json`)} must be an array`);
        } else {
          for (const phase of ["baseline", "task-specific", "final"]) {
            const run = lastRun(records, phase);
            if (!run.length || !run.every(passed)) fail(where, `${closure} needs a passing recorded ${phase} command`);
          }
          const fresh = (isNewClosure || unborn) && since(task.meta.harness, 15);
          const orCommit = unborn ? ", or commit finished work first" : "";
          // Only for a closure being made now: the declared checks may change once it is history, and
          // a baseline legitimately predates a task that changes them.
          if (fresh && checksDeclared) {
            const baseline = lastRun(records, "baseline");
            if (baseline.length && !baseline.every((item) => item.declared === true)) {
              fail(where, "the recorded baseline was not run from `checks.baseline` in harness.json — set the task back to `doing` and run baseline, task-specific, and final in order (D-040)");
            } else if (baseline.some((item) => item.changed)) {
              fail(where, "the recorded baseline run changed files, so it did not check the code it left — set the task back to `doing` and run baseline, task-specific, and final in order (D-041)");
            } else if (records.findLastIndex((item) => item?.phase === "baseline")
                > records.findLastIndex((item) => item?.phase === "task-specific")) {
              fail(where, "the baseline must run before the task-specific check — set the task back to `doing` and run baseline, task-specific, and final in order (D-040)");
            }
          }
          const ran = JSON.stringify(lastRun(records, "final").map((item) => item.command));
          if ((fresh || isNewClosure) && checksDeclared && !checksWrong.length && cfg.checks.final.length
              && ran !== "[]" && ran !== JSON.stringify(cfg.checks.final)) {
            fail(where, `the recorded final run does not match \`checks.final\` in harness.json — run it again${orCommit}`);
          }
          if (isNewClosure && since(task.meta.harness, 15)) {
            const [specificRun, finalRun] = ["task-specific", "final"].map((phase) => lastRun(records, phase)[0]);
            const [specificCode, finalCode] = [specificRun?.code, finalRun?.code];
            currentCode ??= askGit(() => fingerprint());
            // A declared check is often this linter, which cannot pass while the closure is still wrong.
            const again = "set the task back to `doing`, run the task-specific and final checks again, then close it (D-041)";
            if (specificRun?.changed || finalRun?.changed) {
              fail(where, `the recorded ${specificRun?.changed ? "task-specific" : "final"} run changed files, so it did not check the code it left — ${again}`);
            } else if (!specificCode || !finalCode) {
              fail(where, `the recorded evidence does not name the code it checked — ${again}`);
            } else if (specificCode !== finalCode) {
              fail(where, `the task-specific and final checks saw different code — ${again}`);
            } else if (currentCode && finalCode !== currentCode) {
              fail(where, `code changed after the recorded final check — ${again}`);
            }
          }
          const elsewhere = fresh ? askGit(() => stagedElsewhere(task.name)) ?? [] : [];
          if (elsewhere.length) {
            const more = elsewhere.length > 3 ? `, and ${elsewhere.length - 3} more` : "";
            fail(where, `what is staged is not the code that was checked: ${elsewhere.slice(0, 3).join(", ")}${more} — stage it as checked, or set it aside and run the checks again (D-045)`);
          }
          if (records.length && records.at(-1)?.phase !== "final") {
            fail(where, "the last recorded check must be final; rerun it after any later check");
          }
          if (newLean && /^measured\b/i.test(resourceImpact ?? "")) {
            const baseline = records.findLastIndex((item) => item?.phase === "baseline");
            const before = records.findLastIndex((item) => item?.phase === "resource-before");
            const taskCheck = records.findLastIndex((item) => item?.phase === "task-specific");
            const after = records.findLastIndex((item) => item?.phase === "resource-after");
            const final = records.findLastIndex((item) => item?.phase === "final");
            for (const [phase, index] of [["resource-before", before], ["resource-after", after]]) {
              const record = records[index];
              if (!record || record.exitCode !== 0 || !Array.isArray(record.command)
                  || !record.command.length || typeof record.outputTail !== "string"
                  || !record.outputTail.trim()) {
                fail(where, `measured lean closure needs a passing recorded ${phase} command with output`);
              }
            }
            if ([baseline, before, taskCheck, after, final].every((index) => index >= 0)
                && !(baseline < before && before < taskCheck && taskCheck < after && after < final)) {
              fail(where, "measured checks must run baseline, resource-before, task-specific, resource-after, final in order");
            }
            if (before >= 0 && after >= 0
                && JSON.stringify(records[before]?.command) !== JSON.stringify(records[after]?.command)) {
              fail(where, "resource-before and resource-after must use the same command");
            }
          }
        }
      }
    }
    if (since(task.meta.harness, 17)) {
      let runs = [];
      try {
        runs = JSON.parse(readFileSync(evidencePath, "utf8"));
      } catch { /* No evidence, or none that can be read, is no review. */ }
      if (!Array.isArray(runs)) runs = [];
      // A review that was run is answered even if the task has since stopped asking for one, and with
      // or without declared `checks`, which are another rule.
      if (reviewed === "independent" || runs.some((item) => item?.phase === "review" && item.exitCode === 0)) {
        if (isNewClosure) currentCode ??= askGit(() => fingerprint());
        for (const message of closureProblems(task.meta.id, task.text, runs, isNewClosure ? currentCode : undefined)) fail(where, message);
      }
    }
  }

  if (cfg.profile === "team") {
    const own = traceFiles.filter((t) => TRACE_NAME.exec(t.name)?.[1] === task.meta.id);
    if (task.meta.workflow !== "lean" && task.meta.status !== "ready" && own.length === 0) {
      fail(where, `team profile requires a trace file at ${docsPath("traces")}/<YYYY-MM-DD>_${task.meta.id}_<role>.md`);
    }
    const validation = section(task.text, "Validation") ?? [];
    if (task.meta.workflow !== "lean" && task.meta.status === "done"
        && !/^-\s*Validated by:\s*\S/m.test(validation.join("\n"))) {
      fail(where, "team profile requires a `## Validation` section with a `- Validated by:` line");
    }
  }
}

for (const t of traceFiles) {
  const where = docsPath(`traces/${t.name}`);
  if (!TRACE_NAME.test(t.name)) {
    fail(where, "filename must match <YYYY-MM-DD>_<T-###>_<role>.md");
  }
  const lines = lineCount(t.text);
  if (lines > budgets.traceBlockLines) {
    fail(where, `${lines} lines, budget is ${budgets.traceBlockLines} — compress older rounds`);
  }
}

for (const decision of decisions()) {
  const where = docsPath(`decisions/${decision.name}`);
  if (!/^D-\d{3}-[a-z0-9-]+\.md$/.test(decision.name)) {
    fail(where, "filename must match D-###-kebab-slug.md");
  }
  if (!DECISION_STATES.includes(decision.status)) {
    fail(where, `status "${decision.status}" is not one of ${DECISION_STATES.join(" | ")}`);
  }
  if (!decision.title.startsWith(decision.id)) {
    fail(where, `heading must start with "${decision.id} — "`);
  }
  const lines = lineCount(decision.text);
  if (lines > budgets.decisionFileLines) {
    fail(where, `${lines} lines exceeds the ${budgets.decisionFileLines}-line budget`);
  }
  if (cfg.workflow === "lean" && currentLeanRules(cfg.harness)
      && decision.foundation && decision.status === "accepted") {
    if (!/^-\s*Human choice:\s*accepted by\s+[^;]+;\s*evidence:\s*\S/im.test(decision.text)) {
      fail(where, "new lean foundation decision needs - Human choice: accepted by <person>; evidence: <reference>");
    }
    if (decision.foundation === "deploy") {
      const policy = fieldValue(decision.text, "Release policy");
      if (!/^(manual|guarded-auto)\b/i.test(policy ?? "")) {
        fail(where, "lean deploy foundation needs - Release policy: manual|guarded-auto");
      }
      if (/^guarded-auto\b/i.test(policy ?? "") && !specific(fieldValue(decision.text, "Release controls"))) {
        fail(where, "guarded-auto deploy foundation needs - Release controls: with monitoring and rollback");
      }
    }
  }
}

// Inception gate (D-020). The foundation topics a project declares must each be settled by one
// accepted decision before any task leaves `ready`. An absent or empty list disables the gate, so a
// project that predates 0.4.0 keeps working and a brownfield adopter can record before declaring.
const foundation = Array.isArray(cfg.foundation) ? cfg.foundation : [];
const settled = new Map();
for (const decision of decisions()) {
  if (!decision.foundation) continue;
  const where = docsPath(`decisions/${decision.name}`);
  if (foundation.length && !foundation.includes(decision.foundation)) {
    fail(where, `foundation topic "${decision.foundation}" is not one of ${foundation.join(" | ")} in harness.json`);
    continue;
  }
  if (decision.status !== "accepted") continue;
  settled.set(decision.foundation, [...(settled.get(decision.foundation) ?? []), decision.name]);
}
for (const [topic, files] of settled) {
  if (files.length > 1) {
    fail(`${docsPath("decisions")}/`, `foundation topic "${topic}" is settled by ${files.length} accepted decisions (${files.join(", ")}) — supersede one`);
  }
}
const started = tasks().filter((t) => t.meta?.status && t.meta.status !== "ready");
const missing = foundation.filter((topic) => !settled.has(topic));
if (started.length && missing.length) {
  fail("harness.json", `${started.length} task(s) past ready while the foundation is unsettled: ${missing.join(", ")} — record each as an accepted decision carrying \`- Foundation: <topic>\` before implementing (D-020)`);
}

const JOURNAL_FIELDS = 7;
for (const entry of journal()) {
  const where = `JOURNAL.md:${entry.number}`;
  const fields = entry.line.split("|").map((f) => f.trim());
  if (fields.length !== JOURNAL_FIELDS) {
    fail(where, `expected ${JOURNAL_FIELDS} pipe-separated fields, found ${fields.length}`);
    continue;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields[0])) fail(where, `"${fields[0]}" is not a YYYY-MM-DD date`);
  if (!/^[A-Z]+-\d+$/.test(fields[1])) fail(where, `"${fields[1]}" is not a task id`);
  if (!TASK_STATES.includes(fields[2])) fail(where, `"${fields[2]}" is not a task state`);
}

const sdd = sddDocLines();
if (sdd > budgets.sddDocsTotalLines) {
  fail(`${docsPath("sdd")}/`, `${sdd} lines exceeds the ${budgets.sddDocsTotalLines}-line budget for harness docs`);
}

for (const [path, render] of [["STATUS.md", renderStatus], [docsPath("decisions/README.md"), renderDecisionIndex]]) {
  const full = join(ROOT, path);
  const current = existsSync(full) ? readFileSync(full, "utf8") : null;
  // A Windows checkout may hold the same file with CRLF, which is not a stale one (T-037).
  if (current?.replace(/\r\n/g, "\n") !== render()) fail(path, `stale — run \`node ${scriptsPath("harness-status.mjs")}\``);
}

// A backlog is not a defect, so this never changes the exit code — it only makes the gap between
// what was specified and what was built visible at zero cost per session (D-019).
const implemented = new Set(tasks().flatMap((t) => t.meta?.implements ?? []));
const unimplemented = [...declaredIds].filter((id) => !implemented.has(id));

if (problems.length === 0) {
  console.log(`harness-lint: clean (${tasks().length} tasks, ${decisionIds.size} decisions, ${docsPath("sdd")} ${sdd}/${budgets.sddDocsTotalLines} lines)`);
  if (unimplemented.length) {
    const shown = unimplemented.slice(0, 5).join(", ");
    const rest = unimplemented.length > 5 ? `, +${unimplemented.length - 5} more` : "";
    console.log(`harness-lint: ${unimplemented.length} spec id(s) no task implements — ${shown}${rest}`);
  }
  for (const notice of notices) console.log(`harness-lint: ${notice}`);
  process.exit(0);
}
console.error(`harness-lint: ${problems.length} problem(s)\n`);
for (const p of problems) console.error(`  ${p.where}\n    ${p.message}`);
process.exit(1);
