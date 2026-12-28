import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeRepo, cleanup, lint, status, task } from "./helpers/fixture.mjs";
import { closedAtHead, fingerprint } from "../scripts/lib/harness.mjs";

const extra = [];
after(() => { cleanup(); for (const dir of extra) rmSync(dir, { recursive: true, force: true }); });

const PASS = [process.execPath, "-e", "process.exit(0)"];
const git = (root, ...args) => {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args],
    { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
};
const evidence = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8" });
const setTask = (root, state) => {
  writeFileSync(join(root, "docs/tasks/T-001-a.md"), task({ harness: "0.15.0", status: state }));
  status(root);
};
const commit = (root, message) => { git(root, "add", "-A"); git(root, "commit", "-qm", message); };

function project({ final = [PASS], commits = true, repo = true } = {}) {
  const root = makeRepo({
    config: { harness: "0.15.0", checks: { baseline: [PASS], final } },
    tasks: { "T-001-a.md": task({ harness: "0.15.0", status: "doing" }) },
    journal: "2026-12-28 | T-001 | done | fixture | 1 file | ok | -",
  });
  writeFileSync(join(root, "app.js"), "one\n");
  writeFileSync(join(root, ".gitignore"), "ignored/\n");
  if (repo) git(root, "init", "-q");
  if (repo && commits) commit(root, "start");
  return root;
}
const record = (root) => {
  for (const args of [["baseline"], ["task-specific", "--", ...PASS], ["final"]]) {
    const result = evidence(root, ...args);
    assert.equal(result.status, 0, result.stderr);
  }
};

test("code that changes after the final check voids the evidence, until the checks run again", () => {
  for (const change of [
    (root) => writeFileSync(join(root, "app.js"), "two\n"),
    (root) => writeFileSync(join(root, "new.js"), "untracked\n"),
    (root) => rmSync(join(root, "app.js")),
    (root) => renameSync(join(root, "app.js"), join(root, "main.js")),
  ]) {
    const root = project();
    record(root);
    setTask(root, "done");
    assert.equal(lint(root).code, 0, lint(root).stderr);
    change(root);
    assert.match(lint(root).stderr, /code changed after the recorded final check — set the task back to `doing`/);
    record(root);
    assert.equal(lint(root).code, 0, lint(root).stderr);
  }
});

test("writing the harness's own records, or ignored files, does not void the evidence", () => {
  const root = project();
  record(root);
  setTask(root, "done");
  writeFileSync(join(root, "JOURNAL.md"), "2026-12-28 | T-001 | done | reworded | 1 file | ok | -\n");
  writeFileSync(join(root, "docs/tasks/T-002-b.md"), task({ id: "T-002", harness: "0.15.0", status: "ready" }));
  mkdirSync(join(root, "ignored"));
  writeFileSync(join(root, "ignored/build.js"), "x\n");
  status(root);
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("staging or committing the same code does not change what the evidence saw", () => {
  const root = project();
  writeFileSync(join(root, "new.js"), "x\n");
  const before = fingerprint(root);
  git(root, "add", "-A");
  assert.equal(fingerprint(root), before);
  git(root, "commit", "-qm", "same code");
  assert.equal(fingerprint(root), before);
});

test("the task-specific and final checks must have seen the same code", () => {
  const root = project();
  record(root);
  writeFileSync(join(root, "app.js"), "two\n");
  assert.equal(evidence(root, "final").status, 0);
  setTask(root, "done");
  assert.match(lint(root).stderr, /task-specific and final checks saw different code/);
});

test("a committed closure stays green while later work changes the code", () => {
  const root = project();
  record(root);
  setTask(root, "done");
  commit(root, "close");
  writeFileSync(join(root, "app.js"), "later work\n");
  assert.equal(lint(root).code, 0, lint(root).stderr);
  commit(root, "later");
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("evidence recorded without a fingerprint does not support a new closure", () => {
  const root = project();
  record(root);
  const path = join(root, "docs/evidence/T-001.json");
  const entries = JSON.parse(readFileSync(path, "utf8")).map(({ code, ...rest }) => {
    assert.match(code, /^[0-9a-f]{64}$/);
    return rest;
  });
  writeFileSync(path, JSON.stringify(entries));
  setTask(root, "done");
  assert.match(lint(root).stderr, /does not name the code it checked/);
});

test("a check that changes code is recorded against what it left, and says so", () => {
  const writer = [process.execPath, "-e", "require('fs').writeFileSync('app.js', 'formatted\\n')"];
  const root = project({ final: [writer] });
  assert.equal(evidence(root, "baseline").status, 0);
  assert.equal(evidence(root, "task-specific", "--", ...PASS).status, 0);
  assert.match(evidence(root, "final").stderr, /changed files while running/);
  record(root);
  setTask(root, "done");
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("without git, or before the first commit, there is a notice and no crash", () => {
  for (const options of [{ repo: false }, { commits: false }]) {
    const root = project(options);
    record(root);
    setTask(root, "done");
    writeFileSync(join(root, "app.js"), "two\n");
    const { code, stdout, stderr } = lint(root);
    assert.equal(code, 0, stderr);
    assert.match(stdout, /no git commit to compare/);
  }
});

test("a space or a symlink in the path gives the same fingerprint, at the top of a repository or below it", () => {
  const root = project();
  const base = realpathSync(mkdtempSync(join(tmpdir(), "harness finger ")));
  extra.push(base);
  const spaced = join(base, "my app");
  cpSync(root, spaced, { recursive: true });
  const linked = join(base, "link");
  symlinkSync(root, linked, "dir");
  assert.equal(fingerprint(spaced), fingerprint(root));
  assert.equal(fingerprint(linked), fingerprint(root));

  const mono = join(base, "mono");
  cpSync(root, join(mono, "packages/app"), { recursive: true });
  rmSync(join(mono, "packages/app/.git"), { recursive: true });
  git(mono, "init", "-q");
  writeFileSync(join(mono, "sibling.js"), "x\n");
  commit(mono, "start");
  const below = join(base, "below");
  symlinkSync(join(mono, "packages/app"), below, "dir");
  assert.ok(fingerprint(below));
  assert.equal(fingerprint(below), fingerprint(join(mono, "packages/app")));
  assert.ok(closedAtHead(below), "a link outside the repository must not look like having none");
});

test("odd names, links, and nested repositories are read, not skipped or crashed on", { skip: process.platform === "win32" && "Windows does not allow these names" }, () => {
  const root = project();
  for (const name of ["ñandú.js", "with\nnewline.js", "\"quoted\".js", "back\\slash.js"]) {
    const before = fingerprint(root);
    writeFileSync(join(root, name), "x\n");
    const added = fingerprint(root);
    assert.notEqual(added, before, name);
    writeFileSync(join(root, name), "y\n");
    assert.notEqual(fingerprint(root), added, `contents of ${name}`);
  }
  symlinkSync("nowhere", join(root, "dangling"));
  const dangling = fingerprint(root);
  assert.ok(dangling);
  rmSync(join(root, "dangling"));
  symlinkSync("elsewhere", join(root, "dangling"));
  assert.notEqual(fingerprint(root), dangling);

  const nested = join(root, "nested");
  mkdirSync(nested);
  git(nested, "init", "-q");
  writeFileSync(join(nested, "a.js"), "x\n");
  commit(nested, "one");
  const one = fingerprint(root);
  writeFileSync(join(nested, "a.js"), "y\n");
  commit(nested, "two");
  assert.notEqual(fingerprint(root), one, "a nested repository counts by its commit");
});

test("configured directory names are excluded, and the default names are not", () => {
  const root = project();
  const cfg = JSON.parse(readFileSync(join(root, "harness.json"), "utf8"));
  writeFileSync(join(root, "harness.json"), JSON.stringify({ ...cfg, paths: { docs: "papeles", scripts: "scripts" } }));
  mkdirSync(join(root, "papeles/tasks"), { recursive: true });
  const before = fingerprint(root);
  writeFileSync(join(root, "papeles/tasks/T-009-x.md"), "x\n");
  assert.equal(fingerprint(root), before);
  writeFileSync(join(root, "docs/tasks/T-009-x.md"), "x\n");
  assert.notEqual(fingerprint(root), before);
});

test("inherited git variables do not point the fingerprint at another repository", () => {
  const root = project();
  const other = project();
  // Same path, other contents: read from the wrong repository, this is what changes the hash.
  writeFileSync(join(other, "app.js"), "somebody else's code\n");
  const saved = { ...process.env };
  const expected = fingerprint(root);
  Object.assign(process.env, { GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other });
  try {
    assert.equal(fingerprint(root), expected);
  } finally {
    for (const name of ["GIT_DIR", "GIT_WORK_TREE"]) {
      if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
    }
  }
});

test("a file that cannot be read is an error that names it, not a partial fingerprint",
  { skip: (process.platform === "win32" || process.getuid?.() === 0) && "this user can read any file" }, () => {
    const root = project();
    chmodSync(join(root, "app.js"), 0o000);
    try {
      assert.throws(() => fingerprint(root), /git could not.*app\.js/);
    } finally {
      chmodSync(join(root, "app.js"), 0o644);
    }
  });
