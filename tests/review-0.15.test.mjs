import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo, cleanup, lint, status, task, version } from "./helpers/fixture.mjs";
import { fingerprint } from "../scripts/lib/harness.mjs";

// The independent review of 0.15.0 (T-035). Each test is one confirmed finding, numbered as reported.
const extra = [];
after(() => { cleanup(); for (const dir of extra) rmSync(dir, { recursive: true, force: true }); });

const js = (code) => [process.execPath, "-e", code];
const PASS = js("process.exit(0)");
const git = (root, ...args) => {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args],
    { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
};
const evidence = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8" });
const ok = (result) => assert.equal(result.status, 0, result.stderr);
const lintWith = (root, env) => spawnSync(process.execPath, [join(root, "scripts/harness-lint.mjs")],
  { cwd: root, encoding: "utf8", env: { ...process.env, ...env } });
const configure = (root, change) => {
  const path = join(root, "harness.json");
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  change(cfg);
  writeFileSync(path, JSON.stringify(cfg));
};
const setTask = (root, contents, docs = "docs") => {
  writeFileSync(join(root, docs, "tasks/T-001-a.md"), contents);
  status(root);
};
const commit = (root, message) => { git(root, "add", "-A"); git(root, "commit", "-qm", message); };
const at = (state, harness = "0.15.0") => task({ harness, status: state });

function project({ checks = { baseline: [PASS], final: [PASS] }, open = at("doing"), config = {}, sdd = {} } = {}) {
  const root = makeRepo({
    config: { harness: "0.15.0", ...(checks ? { checks } : {}), ...config },
    tasks: { "T-001-a.md": open }, sdd,
    journal: "2026-12-28 | T-001 | done | fixture | 1 file | ok | -",
  });
  writeFileSync(join(root, "app.js"), "one\n");
  git(root, "init", "-q");
  commit(root, "start");
  return root;
}
const record = (root) => {
  ok(evidence(root, "baseline"));
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
};

test("1: a check that rewrites code after testing it does not support a closure", () => {
  const root = project();
  ok(evidence(root, "baseline"));
  ok(evidence(root, "task-specific", "--", ...js("require('fs').writeFileSync('app.js', 'rewritten\\n')")));
  ok(evidence(root, "final"));
  setTask(root, at("done"));
  assert.match(lint(root).stderr, /task-specific run changed files/);
  setTask(root, at("doing"));
  record(root);
  setTask(root, at("done"));
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("2: a git failure is a problem, not permission to skip the comparison", () => {
  const root = project();
  setTask(root, at("done", "0.14.0"));
  const broken = { GIT_CONFIG_COUNT: "invalid" };
  const result = lintWith(root, broken);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /git could not/);
  assert.doesNotMatch(result.stderr, /\n\s+at /, "a sentence, not a stack trace");

  const recorder = spawnSync(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", "baseline"],
    { cwd: root, encoding: "utf8", env: { ...process.env, ...broken } });
  assert.equal(recorder.status, 2);
  assert.match(recorder.stderr, /git could not/);
  assert.equal(existsSync(join(root, "docs/evidence/T-001.json")), false);
});

test("3: in a monorepo, a sibling the checks may depend on counts as code", () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "harness-mono-")));
  extra.push(base);
  const root = join(base, "packages/app");
  cpSync(project(), root, { recursive: true });
  rmSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(base, "packages/shared"));
  writeFileSync(join(base, "packages/shared/index.js"), "one\n");
  git(base, "init", "-q");
  commit(base, "start");
  record(root);
  setTask(root, at("done"));
  assert.equal(lint(root).code, 0, lint(root).stderr);
  writeFileSync(join(base, "packages/shared/index.js"), "two\n");
  assert.match(lint(root).stderr, /code changed after the recorded final check/);
});

test("4: a hand-picked or late baseline does not stand in for the declared one", () => {
  const root = project({ checks: null, config: { workflow: "lean" } });
  ok(evidence(root, "baseline", "--", ...PASS));
  configure(root, (cfg) => { delete cfg.workflow; cfg.checks = { baseline: [js("process.exit(1)")], final: [PASS] }; });
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  setTask(root, at("done"));
  assert.match(lint(root).stderr, /baseline was not run from `checks\.baseline`/);

  const late = project();
  ok(evidence(late, "task-specific", "--", ...PASS));
  ok(evidence(late, "baseline"));
  ok(evidence(late, "final"));
  setTask(late, at("done"));
  assert.match(lint(late).stderr, /baseline must run before the task-specific check/);
});

test("6: renaming the docs directory does not reopen finished work", () => {
  const root = project({ open: at("done", "0.14.0") });
  assert.equal(lint(root).code, 0, lint(root).stderr);
  renameSync(join(root, "docs"), join(root, "papeles"));
  configure(root, (cfg) => { cfg.paths = { docs: "papeles" }; });
  status(root);
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("7: a finished task cannot be moved to an older version, but may be closed again under the current one", () => {
  const root = project();
  record(root);
  setTask(root, at("done"));
  commit(root, "close");
  setTask(root, at("done", "0.14.0"));
  assert.match(lint(root).stderr, /HEAD holds this closure under harness 0\.15\.0/);

  const old = project({ open: at("done", "0.14.0") });
  setTask(old, at("done"));
  assert.match(lint(old).stderr, /closure needs readable/, "moving up means meeting the current rules");
});

test("8: swapping a directory and a file is a change, not a crash", () => {
  const root = project();
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "assets/child.js"), "x\n");
  commit(root, "assets");
  const before = fingerprint(root);
  rmSync(join(root, "assets"), { recursive: true });
  writeFileSync(join(root, "assets"), "now a file\n");
  assert.notEqual(fingerprint(root), before);

  rmSync(join(root, "app.js"));
  mkdirSync(join(root, "app.js"));
  writeFileSync(join(root, "app.js/index.js"), "x\n");
  const swapped = fingerprint(root);
  git(root, "commit", "-q", "--allow-empty", "-m", "unrelated");
  assert.equal(fingerprint(root), swapped, "an ordinary directory must not be read as the parent's commit");
});

test("9: names git would misread are hashed as themselves", { skip: process.platform === "win32" }, () => {
  const root = project();
  writeFileSync(join(root, "app.js\r"), "carriage\n");
  const before = fingerprint(root);
  writeFileSync(join(root, "app.js\r"), "changed\n");
  assert.notEqual(fingerprint(root), before);

  const base = realpathSync(mkdtempSync(join(tmpdir(), "harness\nline-")));
  extra.push(base);
  cpSync(root, join(base, "app"), { recursive: true });
  assert.equal(fingerprint(join(base, "app")), fingerprint(root));
});

test("9: a name that is not UTF-8 still counts", { skip: process.platform !== "linux" }, () => {
  const root = project();
  const name = Buffer.concat([Buffer.from(`${root}/`), Buffer.from([0x66, 0xff, 0x2e, 0x6a, 0x73])]);
  const before = fingerprint(root);
  writeFileSync(name, "x\n");
  const added = fingerprint(root);
  assert.notEqual(added, before);
  writeFileSync(name, "y\n");
  assert.notEqual(fingerprint(root), added);
});

test("10: the documented check runs a package script without the npm shim", () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");
  for (const path of ["README.md", "templates/T-001-record-the-foundation.md", "harness.json"]) {
    assert.doesNotMatch(read(path), /\["npm"/, `${path} must not declare a command Windows cannot start`);
  }
  const root = project({ checks: { baseline: [["node", "--run", "good"]], final: [["node", "--run", "bad"]] } });
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { good: "node -e 0", bad: "node -e \"process.exit(4)\"" } }));
  ok(evidence(root, "baseline"));
  assert.notEqual(evidence(root, "final").status, 0, "the script's failure must reach the record");
});

test("11: a project version that is not x.y.z is reported, not read as an old one", () => {
  for (const harness of ["0.15", "", 15, null, { toString: null }]) {
    const root = project();
    configure(root, (cfg) => { cfg.harness = harness; });
    const { code, stderr } = lint(root);
    assert.equal(code, 1);
    assert.match(stderr, /harness\.json\n\s+harness must be a version like/, JSON.stringify(harness));
  }
});

test("12: a command the system cannot start is refused where it is declared", () => {
  const root = project({ checks: { baseline: [["node", "a\0b"]], final: [PASS] } });
  assert.match(lint(root).stderr, /checks\.baseline\[0\]/);
  const run = evidence(root, "baseline");
  assert.equal(run.status, 2);
  assert.match(run.stderr, /checks\.baseline\[0\]/);
});

test("13: an example inside a code fence is not a criterion, checked or unchecked", () => {
  const criteria = (body) => at("done").replace("- [x] Done.", body);
  const only = makeRepo({ tasks: { "T-001-a.md": criteria("```md\n- [x] Example.\n```") } });
  assert.match(lint(only).stderr, /no checked criterion/);
  const both = makeRepo({ tasks: { "T-001-a.md": criteria("- [x] Done.\n\n~~~md\n- [ ] Example.\n~~~") } });
  assert.equal(lint(both).code, 0, lint(both).stderr);
  const nested = makeRepo({ tasks: { "T-001-a.md": criteria("- [x] Done.\n    - [ ] Not yet.") } });
  assert.match(lint(nested).stderr, /1 acceptance criteria are still unchecked/);
});

test("14: an adopted project is told to declare its checks before its first baseline", () => {
  const init = fileURLToPath(new URL("../scripts/harness-init.mjs", import.meta.url));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "harness-adopt-")));
  extra.push(dir);
  ok(spawnSync(process.execPath, [init, dir, "--project=x", "--adopt"], { encoding: "utf8" }));
  assert.match(readFileSync(join(dir, "AGENTS.md"), "utf8"), /declares no `checks`/);
  assert.match(readFileSync(join(dir, "docs/tasks/T-001-record-the-foundation.md"), "utf8"), /Declare `checks` first/);
});
