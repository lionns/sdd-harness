import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Git for Windows checks text out with CRLF unless told otherwise. `core.autocrlf` does the same on
// any platform, so these run everywhere (T-037).
const base = realpathSync(mkdtempSync(join(tmpdir(), "harness-crlf-")));
after(() => rmSync(base, { recursive: true, force: true }));

const run = (command, args, cwd) => spawnSync(command, args, { cwd, encoding: "utf8" });
const git = (cwd, ...args) => {
  const result = run("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], cwd);
  assert.equal(result.status, 0, result.stderr);
};

test("a clone with CRLF is clean, still detects a stale file, and can push through the hook", () => {
  const origin = join(base, "origin");
  const init = fileURLToPath(new URL("../scripts/harness-init.mjs", import.meta.url));
  assert.equal(run(process.execPath, [init, origin, "--project=x", "--hooks", "--claude"]).status, 0);
  git(origin, "init", "-q");
  git(origin, "add", "-A");
  git(origin, "commit", "-qm", "start");

  const clone = join(base, "clone");
  git(base, "-c", "core.autocrlf=true", "clone", "-q", origin, clone);
  git(clone, "config", "core.autocrlf", "true");
  git(clone, "config", "core.hooksPath", ".githooks");
  assert.match(readFileSync(join(clone, "STATUS.md"), "utf8"), /\r\n/, "the clone must be the case under test");

  const lint = () => run(process.execPath, [join(clone, "scripts/harness-lint.mjs")], clone);
  assert.equal(lint().status, 0, lint().stderr);
  git(clone, "push", "-q", "origin", "HEAD:refs/heads/from-windows");

  writeFileSync(join(clone, "STATUS.md"), "old\r\n");
  assert.match(lint().stderr, /STATUS\.md\n\s+stale/);
  assert.match(run("git", ["push", "-q", "origin", "HEAD:refs/heads/again"], clone).stderr, /records are not valid/);
});
