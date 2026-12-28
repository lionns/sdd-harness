import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo, lint, status, task } from "./helpers/fixture.mjs";
import { PASS, at, commit, configure, evidence, extra, git, js, ok, project, record, setTask } from "./helpers/closure.mjs";
import { closedAtHead, fingerprint } from "../scripts/lib/harness.mjs";

// The second review, of the fixes above (T-036), and the staged-code rule it led to (D-045).
const write = (file, contents) => js(`require('fs').writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(contents)})`);
const close = (root, harness) => { setTask(root, at("done", harness)); return lint(root); };
const unborn = () => {
  const root = project();
  rmSync(join(root, ".git"), { recursive: true });
  git(root, "init", "-q");
  return root;
};
const nestedRepo = (root) => {
  const nested = join(root, "vendor");
  mkdirSync(nested);
  writeFileSync(join(nested, "index.js"), "one\n");
  git(nested, "init", "-q");
  commit(nested, "nested");
  return nested;
};

test("a baseline that rewrites code does not support a closure", () => {
  const root = project({ checks: { baseline: [write("app.js", "two\n")], final: [PASS] } });
  record(root);
  assert.match(close(root).stderr, /recorded baseline run changed files/);
});

test("a run that changes code between its commands and restores it is seen", () => {
  const root = project({ checks: { baseline: [PASS], final: [write("app.js", "fixed\n"), PASS, write("app.js", "one\n")] } });
  record(root);
  assert.match(close(root).stderr, /recorded final run changed files/);
});

test("before the first commit, the order and the declared commands still count", () => {
  const late = unborn();
  ok(evidence(late, "task-specific", "--", ...PASS));
  ok(evidence(late, "baseline"));
  ok(evidence(late, "final"));
  assert.match(close(late).stderr, /baseline must run before the task-specific check/);

  const other = unborn();
  record(other);
  assert.equal(close(other).code, 0, lint(other).stderr);
  configure(other, (cfg) => { cfg.checks.final = [js("process.exit(1)")]; });
  assert.match(lint(other).stderr, /does not match `checks\.final`.*commit finished work/);
  commit(other, "first");
  assert.equal(lint(other).code, 0, lint(other).stderr);
});

test("D-045: a closure is refused while other code than the checked one is staged", () => {
  const root = project();
  writeFileSync(join(root, "app.js"), "broken\n");
  git(root, "add", "app.js");
  writeFileSync(join(root, "app.js"), "fixed\n");
  record(root);
  assert.match(close(root).stderr, /staged.*app\.js.*D-045/);
  git(root, "add", "app.js");
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("D-045: once the closure is staged, all the code it was checked with must be too", () => {
  const root = project();
  writeFileSync(join(root, "app.js"), "fixed\n");
  writeFileSync(join(root, "new.js"), "new\n");
  record(root);
  assert.equal(close(root).code, 0, "nothing staged yet is ordinary work");
  git(root, "add", "docs", "STATUS.md");
  assert.match(lint(root).stderr, /app\.js, new\.js.*D-045/);
  git(root, "add", "app.js");
  assert.match(lint(root).stderr, /staged.*new\.js/);
  git(root, "add", "new.js");
  assert.equal(lint(root).code, 0, lint(root).stderr);
  appendFileSync(join(root, "docs/tasks/T-001-a.md"), "\nA later note.\n");
  status(root);
  assert.equal(lint(root).code, 0, "the harness's own records are not code");
});

test("D-045: a commit hook is judged by the index that commit is using", () => {
  const root = project();
  writeFileSync(join(root, ".git/hooks/pre-commit"), `#!/bin/sh\nexec "${process.execPath}" scripts/harness-lint.mjs\n`, { mode: 0o755 });
  writeFileSync(join(root, "app.js"), "broken\n");
  git(root, "add", "app.js");
  writeFileSync(join(root, "app.js"), "fixed\n");
  record(root);
  close(root);
  const attempt = (...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", "commit", "-qm", "x", ...args], { cwd: root, encoding: "utf8" });
  git(root, "add", "docs", "STATUS.md");
  assert.match(attempt().stderr, /D-045/);
  const all = attempt("-a");
  assert.equal(all.status, 0, all.stderr);
});

test("a finished task cannot follow the project down to an older version", () => {
  const root = project({ open: at("done", "0.15.1") });
  record(root);
  assert.match(close(root).stderr, /HEAD holds this closure under harness 0\.15\.1/);
});

test("a nested repository git cannot read is a failure; one without a commit is not", () => {
  const root = project();
  const nested = nestedRepo(root);
  commit(root, "nested");
  rmSync(join(nested, ".git"), { recursive: true });
  git(nested, "init", "-q");
  assert.ok(fingerprint(root));
  rmSync(join(nested, ".git"), { recursive: true });
  writeFileSync(join(nested, ".git"), "gitdir: /nowhere\n");
  assert.throws(() => fingerprint(root), /git could not/);
});

test("an entry that is not a file does not hide the finished tasks after it", () => {
  const root = project({ open: at("done", "0.14.0") });
  git(root, "update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},docs/tasks/00-vendor.md`);
  git(root, "commit", "-qm", "link");
  assert.deepEqual([...closedAtHead(root)], [["T-001", "0.14.0"]]);
});

test("a docs directory configured in another case than git tracks is named as the problem", (t) => {
  const root = project();
  if (!existsSync(join(root, "DOCS"))) return t.skip("this disk tells the two apart");
  configure(root, (cfg) => { cfg.paths = { docs: "Docs" }; });
  const run = evidence(root, "baseline");
  assert.equal(run.status, 2);
  assert.match(run.stderr, /`docs`.*`Docs`/);
});

test("a repository whose name ends in a carriage return is found", { skip: process.platform === "win32" && "Windows does not allow this name" }, () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "harness-cr-")));
  extra.push(base);
  const root = join(base, "repo\r");
  cpSync(project(), root, { recursive: true });
  ok(evidence(root, "baseline"));
});

test("two recorders at once both keep their result", async () => {
  const root = project();
  const run = (ms, code) => new Promise((done) => {
    spawn(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", "task-specific", "--",
      ...js(`setTimeout(() => process.exit(${code}), ${ms})`)], { cwd: root, stdio: "ignore" }).on("close", done);
  });
  await Promise.all([run(300, 1), run(900, 0), run(900, 0), run(900, 0)]);
  const codes = JSON.parse(readFileSync(join(root, "docs/evidence/T-001.json"), "utf8")).map((item) => item.exitCode);
  assert.deepEqual(codes.sort(), [0, 0, 0, 1]);
  assert.deepEqual(readdirSync(join(root, "docs/evidence")), ["T-001.json"], "nothing left behind");
});

test("a fence closes only on a bare marker, and a heading inside one ends no section", () => {
  const criteria = (body) => makeRepo({ tasks: { "T-001-a.md": at("done").replace("- [x] Done.", body) } });
  assert.match(lint(criteria("```md\n```literal\n- [x] Example.\n```")).stderr, /no checked criterion/);
  assert.match(lint(criteria("- [x] Done.\n\n```md\n## Example\n```\n\n- [ ] Not done.")).stderr, /1 acceptance criteria are still unchecked/);
});

test("lean adoption says to declare the checks before the first baseline", () => {
  const init = fileURLToPath(new URL("../scripts/harness-init.mjs", import.meta.url));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "harness-adopt-")));
  extra.push(dir);
  ok(spawnSync(process.execPath, [init, dir, "--project=x", "--adopt", "--workflow=lean"], { encoding: "utf8" }));
  assert.match(readFileSync(join(dir, "AGENTS.md"), "utf8"), /declares no `checks`/);
  assert.match(readFileSync(join(dir, "docs/tasks/T-001-record-the-foundation.md"), "utf8"), /Declare `checks` first/);
});

test("the push hook checks a harness installed below the top of the repository", () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "harness-hook-")));
  extra.push(base);
  const root = join(base, "packages/app");
  cpSync(project(), root, { recursive: true });
  rmSync(join(root, ".git"), { recursive: true });
  cpSync(fileURLToPath(new URL("../templates/githooks", import.meta.url)), join(root, ".githooks"), { recursive: true });
  git(base, "init", "-q");
  git(base, "init", "-q", "--bare", "remote.git");
  git(base, "config", "core.hooksPath", "packages/app/.githooks");
  writeFileSync(join(base, ".gitignore"), "remote.git\n");
  commit(base, "start");
  const push = () => spawnSync("git", ["push", "-q", "./remote.git", "HEAD:refs/heads/main"], { cwd: base, encoding: "utf8" });
  writeFileSync(join(root, "STATUS.md"), "stale\n");
  assert.match(push().stderr, /records are not valid/);
  status(root);
  assert.equal(push().status, 0);
});

test("the documents say that `node --run` skips pre and post scripts", () => {
  for (const path of ["README.md", "CHANGELOG.md"]) {
    assert.match(readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8"), /`pretest`/, path);
  }
});
