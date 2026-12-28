import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { makeRepo, cleanup, lint, status, task } from "./helpers/fixture.mjs";

after(cleanup);

const PASS = [process.execPath, "-e", "process.exit(0)"];
const FAIL = [process.execPath, "-e", "console.error('40 tests failed'); process.exit(3)"];
const FILE = "docs/evidence/T-001.json";

const git = (root, ...args) => {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args],
    { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const evidence = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8" });
const entries = (root) => JSON.parse(readFileSync(join(root, FILE), "utf8"));
const configure = (root, change) => {
  const path = join(root, "harness.json");
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  change(cfg);
  writeFileSync(path, JSON.stringify(cfg));
};
const write = (root, contents) => {
  writeFileSync(join(root, "docs/tasks/T-001-a.md"), contents);
  status(root);
};

/** A committed 0.15.0 project with its task open, which is where every closure starts. */
function project({ checks = { baseline: [PASS], final: [PASS] }, config = {}, open = task({ harness: "0.15.0", status: "doing" }) } = {}) {
  const root = makeRepo({
    config: { harness: "0.15.0", ...(checks ? { checks } : {}), ...config },
    tasks: { "T-001-a.md": open },
    journal: "2026-12-28 | T-001 | done | fixture | 1 file | ok | -",
  });
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "start");
  return root;
}
const record = (root) => {
  assert.equal(evidence(root, "baseline").status, 0);
  assert.equal(evidence(root, "task-specific", "--", ...PASS).status, 0);
  return evidence(root, "final");
};

test("WHEN declared checks pass and are recorded a standard task closes", () => {
  const root = project();
  assert.equal(record(root).status, 0);
  write(root, task({ harness: "0.15.0" }));
  const result = lint(root);
  assert.equal(result.code, 0, result.stderr);
});

test("a standard task cannot close on a claim: with no evidence, or with a failed final check", () => {
  const root = project();
  write(root, task({ harness: "0.15.0" }));
  assert.match(lint(root).stderr, /closure needs readable docs\/evidence\/T-001\.json/);

  const failing = project({ checks: { baseline: [PASS], final: [FAIL] } });
  const final = record(failing);
  assert.notEqual(final.status, 0, "a failed check must fail the command that ran it");
  assert.equal(entries(failing).at(-1).exitCode, 3);
  assert.match(entries(failing).at(-1).outputTail, /40 tests failed/);
  write(failing, task({ harness: "0.15.0" }));
  assert.match(lint(failing).stderr, /closure needs a passing recorded final command/);
});

test("every declared command runs and is recorded, and one failure is not hidden by a later pass", () => {
  const root = project({ checks: { baseline: [PASS], final: [FAIL, PASS] } });
  assert.notEqual(record(root).status, 0);
  assert.deepEqual(entries(root).filter((e) => e.phase === "final").map((e) => e.exitCode), [3, 0]);
  write(root, task({ harness: "0.15.0" }));
  assert.match(lint(root).stderr, /closure needs a passing recorded final command/);
});

test("a red baseline can be repaired by running it again", () => {
  const root = project({ checks: { baseline: [FAIL], final: [PASS] } });
  assert.notEqual(evidence(root, "baseline").status, 0);
  configure(root, (cfg) => { cfg.checks.baseline = [PASS]; });
  assert.equal(record(root).status, 0);
  write(root, task({ harness: "0.15.0" }));
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("once checks are declared the agent cannot choose the baseline or final command", () => {
  const root = project();
  for (const phase of ["baseline", "final"]) {
    const result = evidence(root, phase, "--", ...PASS);
    assert.equal(result.status, 2);
    assert.match(result.stderr, new RegExp(`checks\\.${phase}`));
  }
  assert.equal(existsSync(join(root, FILE)), false, "a refused command must record nothing");
});

test("final evidence for other commands than the declared ones does not close a task", () => {
  const root = project();
  record(root);
  configure(root, (cfg) => { cfg.checks.final = [[...PASS, "stricter"]]; });
  write(root, task({ harness: "0.15.0" }));
  assert.match(lint(root).stderr, /does not match `checks\.final`/);
});

test("changing the declared checks later leaves committed closures green", () => {
  const root = project();
  record(root);
  write(root, task({ harness: "0.15.0" }));
  git(root, "add", "-A");
  git(root, "commit", "-qm", "close");
  configure(root, (cfg) => { cfg.checks.final = [[...PASS, "stricter"]]; });
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("an empty list blocks closure and names the key to fill, and blocks nothing before that", () => {
  const root = project({ checks: { baseline: [], final: [] } });
  assert.equal(lint(root).code, 0, "a new install is clean until it closes something");
  assert.match(evidence(root, "final").stderr, /checks\.final.*empty/);
  write(root, task({ harness: "0.15.0" }));
  const { stderr } = lint(root);
  assert.match(stderr, /`checks\.baseline` is empty/);
  assert.match(stderr, /`checks\.final` is empty/);
});

test("without checks the earlier rules hold and one notice says what is missing", () => {
  const root = project({ checks: null });
  write(root, task({ harness: "0.15.0" }));
  const { code, stdout, stderr } = lint(root);
  assert.equal(code, 0, stderr);
  assert.equal(stdout.match(/declares no `checks`/g)?.length, 1);
  assert.match(evidence(root, "final", "--", ...PASS).stderr, /declare `checks` in harness\.json/);
  assert.doesNotMatch(lint(makeRepo({ tasks: { "T-001-a.md": task() } })).stdout, /declares no `checks`/,
    "a project on an older version is not nagged");
});

test("a malformed checks declaration is reported in sentences by both scripts", () => {
  for (const [checks, message] of [
    ["npm test", /checks must be an object/],
    [{ baseline: [PASS] }, /checks\.final must be a list/],
    [{ baseline: ["npm test"], final: [PASS] }, /checks\.baseline\[0\] must be a command as a list/],
    [{ baseline: [[]], final: [PASS] }, /checks\.baseline\[0\] must be a command as a list/],
    [{ baseline: [PASS], final: [PASS], lint: [PASS] }, /checks\.lint is not/],
  ]) {
    const root = project({ checks });
    assert.match(lint(root).stderr, message);
    const run = evidence(root, "baseline");
    assert.equal(run.status, 2);
    assert.match(run.stderr, message);
  }
});

test("a closure cannot declare an older version to avoid newer rules", () => {
  const root = project();
  write(root, task({ harness: "0.14.0" }));
  assert.match(lint(root).stderr, /closes under harness 0\.14\.0, but the project runs 0\.15\.0/);
});

test("a closure HEAD already holds keeps the version it closed under", () => {
  const root = project({ open: task({ harness: "0.14.0" }) });
  assert.equal(lint(root).code, 0, lint(root).stderr);
  // Renaming the file or touching its prose is not a new closure.
  write(root, `${task({ harness: "0.14.0" })}\nTypo fixed.\n`);
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("without a git history lint says it could not compare, and does not fail", () => {
  const root = makeRepo({ config: { harness: "0.15.0" }, tasks: { "T-001-a.md": task({ harness: "0.14.0" }) } });
  const { code, stdout, stderr } = lint(root);
  assert.equal(code, 0, stderr);
  assert.match(stdout, /no git commit to compare/);
});
