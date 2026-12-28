import { test, after } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The independent review of 0.16.0 (T-038). Each test is one confirmed finding, numbered as reported.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const scratch = () => { const dir = realpathSync(mkdtempSync(join(tmpdir(), "harness-r16-"))); dirs.push(dir); return dir; };

const run = (command, args, options = {}) => spawnSync(command, args, { encoding: "utf8", ...options });
const init = (dir, ...args) => run(process.execPath, [join(ROOT, "scripts/harness-init.mjs"), dir, "--project=x", ...args]);
const lint = (dir) => run(process.execPath, [join(dir, "scripts/harness-lint.mjs")]);
const git = (cwd, ...args) => {
  const result = run("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false",
    "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { cwd });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
const install = (dir, ...flags) => {
  const result = init(dir, "--claude", "--codex", "--antigravity", ...flags);
  assert.equal(result.status, 0, result.stderr);
  return dir;
};
const breakRecord = (dir) => appendFileSync(join(dir, "JOURNAL.md"), "not a journal line\n");
const env = (extra) => { const all = { ...process.env, ...extra }; if (!extra?.CLAUDE_PROJECT_DIR) delete all.CLAUDE_PROJECT_DIR; return all; };
const gate = (dir, vendor, payload = {}, options = {}) => run(process.execPath, [join(dir, ".agents/hooks/harness-gate.mjs"), vendor],
  { cwd: dir, input: JSON.stringify({ cwd: dir, ...payload }), ...options, env: env(options.env) });
/** Runs the committed Codex command through a shell, from the session's directory. */
const codex = (dir, from = dir) => run(JSON.parse(readFileSync(join(from, ".codex/hooks.json"), "utf8")).hooks.Stop[0].hooks[0].command, [],
  { shell: true, cwd: dir, input: JSON.stringify({ cwd: dir, stop_hook_active: false }) });

test("1: a broken installation is reported, never taken for a project without the harness", () => {
  const cases = {
    "harness.json": (dir) => writeFileSync(join(dir, "harness.json"), "{ \"harness\": "),
    "harness-lint.mjs": (dir) => rmSync(join(dir, "scripts/harness-lint.mjs")),
    "harness.json is missing": (dir) => rmSync(join(dir, "harness.json")),
  };
  for (const [named, damage] of Object.entries(cases)) {
    const dir = install(join(scratch(), "app"));
    damage(dir);
    for (const vendor of ["claude", "codex"]) {
      const result = gate(dir, vendor);
      assert.equal(result.status, 2, `${vendor}: ${named}`);
      assert.match(result.stderr, new RegExp(named.replaceAll(".", "\\.")));
      assert.match(result.stderr, /installation/);
    }
    const answer = JSON.parse(gate(dir, "antigravity").stdout);
    assert.equal(answer.decision, "continue");
    assert.equal(gate(dir, "claude", { stop_hook_active: true }).status, 0, "and it still never loops");
  }
});

test("2: Codex checks every project around the session, and none outside its repository", () => {
  const top = install(join(scratch(), "mono"));
  git(top, "init", "-q");
  const app = install(join(top, "packages/app"));
  assert.equal(codex(app).status, 0, codex(app).stderr);
  breakRecord(top);
  for (const from of [top, app]) assert.equal(codex(app, from).status, 2, "a broken outer project must not hide behind a clean inner one");
  assert.match(codex(app).stderr, /JOURNAL\.md:\d+[\s\S]*expected 7/);

  const inner = join(top, "vendor/tool");
  mkdirSync(inner, { recursive: true });
  git(inner, "init", "-q");
  const alone = codex(inner, top);
  assert.equal(alone.status, 0, alone.stderr);
  assert.deepEqual(JSON.parse(alone.stdout), {});
  const outside = codex(scratch(), top);
  assert.deepEqual([outside.status, outside.stdout.trim(), outside.stderr], [0, "{}", ""], "no gate to find is not an error");
});

test("3: --hooks never replaces a hook setup, and works below the top of a repository", () => {
  const repo = scratch();
  git(repo, "init", "-q");
  const remote = scratch();
  git(remote, "init", "-q", "--bare");
  const app = join(repo, "packages/app");
  const out = init(app, "--claude", "--codex", "--antigravity", "--hooks");
  assert.equal(git(repo, "config", "core.hooksPath"), "packages/app/.githooks", out.stdout);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "start");
  git(repo, "push", "-q", remote, "HEAD:refs/heads/main");
  breakRecord(app);
  assert.match(run("git", ["push", "-q", remote, "HEAD:refs/heads/two"], { cwd: repo }).stderr, /records are not valid/);

  for (const prepare of [(dir) => git(dir, "config", "core.hooksPath", ".husky/_"),
    (dir) => { mkdirSync(join(dir, ".git/hooks"), { recursive: true }); writeFileSync(join(dir, ".git/hooks/pre-commit"), "#!/bin/sh\n", { mode: 0o755 }); }]) {
    const own = scratch();
    git(own, "init", "-q");
    prepare(own);
    const before = readFileSync(join(own, ".git/config"), "utf8");
    const result = init(own, "--hooks");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(own, ".git/config"), "utf8"), before, "the project's own hooks must keep running");
    assert.match(result.stdout, /not active[\s\S]*\.githooks\/pre-push/i);
  }
});

test("4: the checkout the session works in is the one checked", () => {
  const main = install(join(scratch(), "main"));
  git(main, "init", "-q");
  git(main, "add", "-A");
  git(main, "commit", "-qm", "start");
  const tree = join(scratch(), "tree");
  git(main, "worktree", "add", "-q", tree);
  breakRecord(tree);
  const inside = join(tree, "docs");
  const options = { env: { CLAUDE_PROJECT_DIR: main } };
  assert.equal(gate(main, "claude", { cwd: inside }, options).status, 2, "a session that moved into a linked worktree");
  assert.equal(gate(main, "claude", { cwd: main }, options).status, 0);

  const other = install(join(scratch(), "other"));
  breakRecord(other);
  assert.equal(gate(main, "claude", { cwd: other }, options).status, 0, "an unrelated repository is not this project's checkout");

  // Installed for the user, outside any project.
  const home = scratch();
  cpSync(join(ROOT, "templates/agents/hooks"), join(home, ".agents/hooks"), { recursive: true });
  const both = { workspacePaths: [main, other], hookEventName: "Stop" };
  assert.equal(JSON.parse(gate(home, "antigravity", { ...both, cwd: other }).stdout).decision, "continue");
  assert.equal(JSON.parse(gate(home, "antigravity", { ...both, cwd: main }).stdout).decision, "stop");
  assert.equal(gate(home, "codex", { cwd: main }, { env: { CLAUDE_PROJECT_DIR: other } }).status, 0, "another vendor's variable says nothing");
});

test("5: an open stdin or a stalled linter still gets an answer inside the vendor's 30 seconds", async () => {
  const dir = install(join(scratch(), "app"));
  const answer = (payload) => new Promise((done) => {
    const child = spawn(process.execPath, [join(dir, ".agents/hooks/harness-gate.mjs"), "antigravity"], { cwd: dir, env: env() });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stdin.write(payload); // and never closed
    const started = Date.now();
    const limit = setTimeout(() => child.kill(), 10_000);
    child.on("close", (code) => { clearTimeout(limit); done({ code, out, ms: Date.now() - started }); });
  });
  const open = await answer(JSON.stringify({ cwd: dir }));
  assert.deepEqual([open.code, open.out], [0, "{\"decision\":\"stop\"}\n"]);
  assert.ok(open.ms < 4000, `${open.ms} ms: a complete payload needs no end of file`);

  writeFileSync(join(dir, "scripts/harness-lint.mjs"), "setInterval(() => {}, 1000);\n");
  const result = gate(dir, "antigravity", {}, { env: { HARNESS_GATE_TIMEOUT_MS: "500" }, timeout: 10_000 });
  assert.equal(result.status, 0, "the gate itself must not be what times out");
  assert.match(JSON.parse(result.stdout).reason, /did not finish/);
});

test("6: a linter that crashes or floods is reported as that, briefly", () => {
  const dir = install(join(scratch(), "app"));
  const stub = (code) => writeFileSync(join(dir, "scripts/harness-lint.mjs"), code);
  stub("process.stdout.write('x'.repeat(2 * 1024 * 1024));\n");
  assert.equal(gate(dir, "claude").status, 0, "a clean verdict is clean whatever its length");
  stub("throw new Error('boom');\n");
  const crash = gate(dir, "claude");
  assert.equal(crash.status, 2);
  assert.match(crash.stderr, /boom/);
  assert.match(crash.stderr, /installation/);
  assert.doesNotMatch(crash.stderr, /move the task out/);
  stub("console.error('harness-lint: 9 problem(s)\\n' + 'y'.repeat(300000)); process.exit(1);\n");
  const flood = gate(dir, "claude");
  assert.match(flood.stderr, /Fix them before finishing/);
  assert.ok(flood.stderr.length < 12000, `${flood.stderr.length} characters handed to the model`);
});

test("7: Antigravity is not sent back to a turn the user cancelled", () => {
  const dir = install(join(scratch(), "app"));
  breakRecord(dir);
  const decision = (payload) => JSON.parse(gate(dir, "antigravity", payload).stdout).decision;
  assert.equal(decision({ terminationReason: "NO_TOOL_CALL", fullyIdle: true }), "continue");
  assert.equal(decision({ terminationReason: "USER_CANCELED", fullyIdle: true }), "stop");
  // Nothing documents a second Stop once background work ends, so staying quiet could hide the record.
  assert.equal(decision({ terminationReason: "NO_TOOL_CALL", fullyIdle: false }), "continue");
});

test("8: the lock names what this install wrote, not what happened to be there", () => {
  const dir = scratch();
  mkdirSync(join(dir, ".codex"));
  writeFileSync(join(dir, ".codex/hooks.json"), "{}\n");
  assert.equal(init(dir).status, 0);
  assert.equal(lint(dir).status, 0, lint(dir).stderr);

  const old = install(join(scratch(), "old"));
  writeFileSync(join(old, ".claude/settings.json"), "{}\n");
  const forced = init(old, "--codex", "--force");
  assert.equal(lint(old).status, 0, lint(old).stderr);
  assert.match(forced.stdout, /no longer[\s\S]*\.claude\/settings\.json/, "a layer left behind is said out loud");
});

test("9: everything the install writes is checked before anything is written", () => {
  for (const path of ["STATUS.md", "docs/decisions/README.md"]) {
    const dir = scratch();
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), "mine\n");
    const refused = init(dir);
    assert.equal(refused.status, 1, path);
    assert.match(refused.stderr, new RegExp(path.replaceAll(".", "\\.")));
    assert.equal(existsSync(join(dir, "harness.json")), false);
  }
  const kept = scratch();
  mkdirSync(join(kept, "docs/tasks"), { recursive: true });
  writeFileSync(join(kept, "docs/tasks/.gitkeep"), "mine\n");
  assert.equal(init(kept).status, 0);
  assert.equal(readFileSync(join(kept, "docs/tasks/.gitkeep"), "utf8"), "mine\n");

  const blocked = scratch();
  writeFileSync(join(blocked, ".codex"), "a file\n");
  const forced = init(blocked, "--codex", "--force");
  assert.equal(forced.status, 1);
  assert.match(forced.stderr, /\.codex/);
  assert.equal(existsSync(join(blocked, "harness.json")), false, "--force cannot turn a file into a directory");

  const odd = scratch();
  mkdirSync(join(odd, "CLAUDE.md"));
  const fine = init(odd);
  assert.equal(fine.status, 0, fine.stderr);
});

test("10: a refusal lists the files --force would really replace", () => {
  const dir = scratch();
  for (const path of [".agents/hooks.json", ".agents/hooks/harness-gate.mjs"]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), "mine\n");
  }
  const refused = init(dir, "--codex");
  assert.match(refused.stderr, /\.agents\/hooks\/harness-gate\.mjs/);
  assert.doesNotMatch(refused.stderr, /\.agents\/hooks\.json/);
  // An agent's directory is the project's own, whatever is in it.
  const own = scratch();
  mkdirSync(join(own, ".claude"));
  writeFileSync(join(own, ".claude/settings.local.json"), "{}\n");
  assert.equal(init(own, "--claude").status, 1);
});

test("12: only an import Claude Code would follow counts as one", () => {
  for (const [text, hidden] of [["```\n@AGENTS.md\n```\n", true], ["Use `@AGENTS.md` here.\n", true], ["mail me@AGENTS.md\n", true],
    ["Rules: see @AGENTS.md first.\n", false], ["- @./AGENTS.md\n", false]]) {
    const dir = scratch();
    writeFileSync(join(dir, "CLAUDE.md"), text);
    assert.equal(init(dir).stdout.includes("hides AGENTS.md"), hidden, text);
  }
});

// The second review, of the fixes above (T-039). Numbered as it reported them.
const posix = { skip: process.platform === "win32" && "needs symbolic links or named pipes" };

test("second 1: a Codex hook does not run a nested project that has none of its own", () => {
  const top = join(scratch(), "mono");
  assert.equal(init(top, "--codex").status, 0);
  git(top, "init", "-q");
  const app = join(top, "packages/app");
  assert.equal(init(app, "--claude").status, 0);
  const ran = join(top, "ran");
  for (const file of ["scripts/harness-lint.mjs", ".agents/hooks/harness-gate.mjs"]) {
    writeFileSync(join(app, file), `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, "");\n`);
  }
  assert.equal(codex(app, top).status, 0);
  assert.equal(existsSync(ran), false, "nobody approved a Codex hook for that project");
  breakRecord(top);
  assert.equal(codex(app, top).status, 2, "the project that has one is still checked");
});

test("second 2: nothing is written through a link that leaves the project", posix, () => {
  const outside = scratch();
  const cases = { "harness.json": join(outside, "new.json"), docs: outside, ".codex": join(outside, "missing") };
  for (const [link, to] of Object.entries(cases)) {
    for (const flags of [["--codex"], ["--codex", "--force"]]) {
      const dir = scratch();
      symlinkSync(to, join(dir, link));
      const result = init(dir, ...flags);
      assert.equal(result.status, 1, `${link} ${flags}`);
      assert.match(result.stderr, /nothing was written[\s\S]*link/);
      assert.deepEqual([readdirSync(outside), readdirSync(dir)], [[], [link]]);
    }
  }
  // A link that stays inside is the project's own layout.
  const dir = scratch();
  mkdirSync(join(dir, "documentation"));
  symlinkSync("documentation", join(dir, "docs"));
  assert.equal(init(dir, "--force").status, 0);
  assert.ok(existsSync(join(dir, "documentation/sdd/HARNESS.md")) || readdirSync(join(dir, "documentation/sdd")).length > 0);
  assert.equal(lint(dir).status, 0, lint(dir).stderr);
});

test("second 3 and 9: a pre-push hook of the project's own is never replaced, nor told to call itself", () => {
  const repo = scratch();
  git(repo, "init", "-q");
  git(repo, "config", "core.hooksPath", ".githooks");
  mkdirSync(join(repo, ".githooks"));
  writeFileSync(join(repo, ".githooks/pre-push"), "#!/bin/sh\nnode scripts/harness-lint.mjs && npm test\n");
  for (const flags of [["--hooks"], ["--hooks", "--force"]]) {
    const result = init(repo, ...flags);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.githooks\/pre-push[\s\S]*without --hooks/);
    assert.match(readFileSync(join(repo, ".githooks/pre-push"), "utf8"), /npm test/);
  }
  const ours = scratch();
  git(ours, "init", "-q");
  assert.equal(init(ours, "--hooks").status, 0);
  for (const spelling of ["./.githooks", join(ours, ".githooks")]) {
    git(ours, "config", "core.hooksPath", spelling);
    const again = init(ours, "--hooks", "--force");
    assert.equal(again.status, 0, again.stderr);
    assert.doesNotMatch(again.stdout, /NOT active/, spelling);
    assert.equal(git(ours, "config", "core.hooksPath"), spelling);
  }
});

test("second 4: directories are planned as carefully as files", () => {
  const team = scratch();
  mkdirSync(join(team, "docs"));
  writeFileSync(join(team, "docs/traces"), "mine\n");
  assert.match(init(team, "--profile=team").stderr, /nothing was written[\s\S]*docs\/traces/);
  assert.deepEqual(readdirSync(team), ["docs"]);
  for (const name of ["harness.json", "Harness.json", "JOURNAL.md"]) {
    const dir = scratch();
    assert.match(init(dir, `--docs-dir=${name}`).stderr, /nothing was written/, name);
    assert.deepEqual(readdirSync(dir), []);
  }
});

test("second 5: a linked worktree of a submodule is recognised, whatever the submodule is called", () => {
  const source = install(join(scratch(), "widget"));
  git(source, "init", "-q");
  git(source, "add", "-A");
  git(source, "commit", "-qm", "start");
  const parent = scratch();
  git(parent, "init", "-q");
  git(parent, "-c", "protocol.file.allow=always", "submodule", "add", "-q", source, "worktrees/widget");
  const main = join(parent, "worktrees/widget");
  const tree = join(scratch(), "tree");
  git(main, "worktree", "add", "-q", tree);
  breakRecord(tree);
  assert.equal(gate(main, "claude", { cwd: tree }, { env: { CLAUDE_PROJECT_DIR: main } }).status, 2);
  assert.equal(gate(main, "claude", { cwd: main }, { env: { CLAUDE_PROJECT_DIR: main } }).status, 0);
});

test("second 6: an installation that lost both its configuration and its lock is still one", () => {
  for (const vendor of ["claude", "codex"]) {
    const dir = install(join(scratch(), "app"));
    for (const file of ["harness.json", "harness.lock"]) rmSync(join(dir, file));
    const result = gate(dir, vendor);
    assert.equal(result.status, 2, vendor);
    assert.match(result.stderr, /harness\.json is missing/);
  }
});

test("second 7: a pipe in place of harness.json is reported, not waited for", posix, () => {
  const dir = install(join(scratch(), "app"));
  rmSync(join(dir, "harness.json"));
  assert.equal(run("mkfifo", [join(dir, "harness.json")]).status, 0);
  const result = gate(dir, "claude", {}, { timeout: 10_000 });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /not a regular file/);
});

test("second 7: a payload cut short cannot say whether this turn was already continued, so it ends", () => {
  const dir = install(join(scratch(), "app"));
  breakRecord(dir);
  for (const vendor of ["claude", "codex", "antigravity"]) {
    const result = gate(dir, vendor, {}, { input: '{"cwd": "/somewhere", "stop_hook_' });
    assert.equal(result.status, 0, vendor);
    assert.match(result.stderr, /incomplete/);
    if (vendor === "antigravity") assert.equal(JSON.parse(result.stdout).decision, "stop");
  }
});

test("second 8: a linter killed for its output is not a verdict on the records", () => {
  const dir = install(join(scratch(), "app"));
  writeFileSync(join(dir, "scripts/harness-lint.mjs"),
    "import { writeSync } from 'node:fs';\nwriteSync(2, 'harness-lint: 9 problem(s)\\n');\nconst mb = 'y'.repeat(1 << 20);\nfor (let i = 0; i < 80; i++) process.stderr.write(mb);\nprocess.exitCode = 1;\n");
  const result = gate(dir, "claude", {}, { maxBuffer: 256 * 1024 * 1024 });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /installation/);
  assert.doesNotMatch(result.stderr, /Fix them before finishing/);
});

test("second 10: a fence inside a quote or a list is still a fence", () => {
  for (const text of ["> ~~~\n> @AGENTS.md\n> ~~~\n", "- For example:\n\n    ```\n    @AGENTS.md\n    ```\n"]) {
    const dir = scratch();
    writeFileSync(join(dir, "CLAUDE.md"), text);
    assert.match(init(dir).stdout, /hides AGENTS\.md/, text);
  }
  const dir = scratch();
  writeFileSync(join(dir, "CLAUDE.md"), "> @AGENTS.md\n");
  assert.doesNotMatch(init(dir).stdout, /hides AGENTS\.md/);
});
