import { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { makeRepo, cleanup, lint, status, task } from "./fixture.mjs";

// A project in git with declared checks, and the steps that close its one task.
export const extra = [];
after(() => {
  cleanup();
  for (const dir of extra) rmSync(dir, { recursive: true, force: true });
});

export const js = (code) => [process.execPath, "-e", code];
export const PASS = js("process.exit(0)");
export const git = (root, ...args) => {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args],
    { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
};
export const evidence = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-evidence.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8" });
export const ok = (result) => assert.equal(result.status, 0, result.stderr);
export const lintWith = (root, env) => spawnSync(process.execPath, [join(root, "scripts/harness-lint.mjs")],
  { cwd: root, encoding: "utf8", env: { ...process.env, ...env } });
export const configure = (root, change) => {
  const path = join(root, "harness.json");
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  change(cfg);
  writeFileSync(path, JSON.stringify(cfg));
};
export const setTask = (root, contents, docs = "docs") => {
  writeFileSync(join(root, docs, "tasks/T-001-a.md"), contents);
  status(root);
};
export const commit = (root, message) => { git(root, "add", "-A"); git(root, "commit", "-qm", message); };
export const at = (state, harness = "0.15.0") => task({ harness, status: state });

export function project({ checks = { baseline: [PASS], final: [PASS] }, open = at("doing"), config = {}, sdd = {} } = {}) {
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
export const record = (root) => {
  ok(evidence(root, "baseline"));
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
};
