#!/usr/bin/env node
/**
 * Runs a task's checks and records their actual exit status (D-034, D-040).
 *
 *   node scripts/harness-evidence.mjs T-001 baseline|final            runs what harness.json declares
 *   node scripts/harness-evidence.mjs T-001 task-specific -- <command> [args...]
 *
 * With `checks` declared, baseline and final refuse a command passed by hand: the commands a task is
 * held to live in a governed file, not in the hands of whoever is trying to close it.
 */
import { spawnSync } from "node:child_process";
import { ROOT, config, checksProblems, fingerprint, GitError, CHECK_PHASES } from "./lib/harness.mjs";
import { appendEvidence, evidenceName, readEvidence } from "./lib/evidence.mjs";

const stop = (message) => {
  console.error(message);
  process.exit(2);
};

const [taskId, phase, marker, ...given] = process.argv.slice(2);
const phases = ["baseline", "task-specific", "resource-before", "resource-after", "final"];
const cfg = config();
const declares = cfg.checks !== undefined;
const declared = declares && CHECK_PHASES.includes(phase);
const usage = `usage: harness-evidence <T-###> <${phases.join("|")}> -- <command> [args...]`
  + "\n       baseline and final take no command when harness.json declares `checks`";
if (!/^[A-Z]+-\d+$/.test(taskId ?? "") || !phases.includes(phase)) stop(usage);
if (!declares && cfg.workflow !== "lean") {
  stop("harness-evidence: declare `checks` in harness.json first, or enable workflow=lean");
}
if (declares) {
  const problems = checksProblems(cfg.checks);
  if (problems.length) stop(problems.map((p) => `harness-evidence: harness.json ${p}`).join("\n"));
}
if (declared) {
  if (marker !== undefined) stop(`harness-evidence: ${phase} runs \`checks.${phase}\` from harness.json; pass no command`);
  if (!cfg.checks[phase].length) stop(`harness-evidence: \`checks.${phase}\` in harness.json is empty — declare this project's commands`);
} else if (marker !== "--" || !given[0]) {
  stop(usage);
}

const orStop = (action) => {
  try {
    return action();
  } catch (error) {
    return stop(`harness-evidence: ${error.message}`);
  }
};
orStop(() => readEvidence(taskId)); // Before running anything: a result with nowhere to go should not cost a test suite.

// One timestamp per invocation: entries that share it are one run, and a run passes as a whole.
const at = new Date().toISOString();
const codeNow = () => {
  try {
    return fingerprint();
  } catch (error) {
    if (!(error instanceof GitError) && !error.code) throw error;
    return stop(`harness-evidence: cannot name the code being checked, so nothing was recorded: ${error.message}`);
  }
};
let code = codeNow();
let changed = false;
const run = [];
let failed = 0;
for (const [command, ...args] of declared ? cfg.checks[phase] : [given]) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const exitCode = result.status ?? 1;
  const outputTail = exitCode === 0 && !phase.startsWith("resource-")
    ? "" : `${result.stdout ?? ""}${result.stderr ?? ""}`.slice(-1000);
  run.push({ at, phase, command: [command, ...args], exitCode, outputTail });
  failed ||= exitCode;
  console.log(`harness-evidence: ${taskId} ${phase} exited ${exitCode}: ${[command, ...args].join(" ")}`);
  if (exitCode !== 0 && outputTail) console.error(outputTail);
  if (result.error) console.error(`harness-evidence: ${result.error.message}`);
  // After every command, not only the last: a later one may put back what an earlier one changed.
  const now = codeNow();
  changed ||= now !== code;
  code = now;
}
// A check that rewrites files tested something other than what it left behind, so its run names no
// code and cannot support a closure (D-041). Running it again, with nothing left to change, can.
if (changed) console.error("harness-evidence: the checks changed files while running, so this run cannot close a task; run it again");
const seen = changed ? { changed } : code ? { code } : {};
orStop(() => appendEvidence(taskId, run.map((entry) => ({ ...entry, ...(declared ? { declared } : {}), ...seen }))));
console.log(`harness-evidence: recorded in ${evidenceName(taskId)}`);
process.exit(failed);
