import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync, rmSync, realpathSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, not URL.pathname: the latter keeps percent-encoding, which is the bug D-011 fixed.
const INIT = fileURLToPath(new URL("../scripts/harness-init.mjs", import.meta.url));
const HARNESS = JSON.parse(readFileSync(new URL("../harness.json", import.meta.url), "utf8"));
const targets = [];

function target() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "harness-init-")));
  targets.push(dir);
  return join(dir, "app");
}

/** Runs a CLI and returns its exit code and streams instead of throwing. */
function run(script, args, cwd) {
  try {
    return { code: 0, stdout: execFileSync(process.execPath, [script, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], cwd }) };
  } catch (error) {
    return { code: error.status, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

const init = (dir, ...args) => run(INIT, [dir, ...args]);
const inside = (dir, script) => run(join(dir, "scripts", script), [], dir);

after(() => { for (const dir of targets.splice(0)) rmSync(dir, { recursive: true, force: true }); });

test("an installed harness passes its own status and lint gates", () => {
  const dir = target();
  assert.equal(init(dir, "--project=my-app").code, 0);

  const status = inside(dir, "harness-status.mjs");
  assert.equal(status.code, 0);
  assert.match(status.stdout, /up to date/, "init must leave STATUS.md already generated");

  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, `installed harness must lint clean\n${lint.stderr}`);
  assert.match(lint.stdout, /harness-lint: clean \(0 tasks, 0 decisions/);
});

test("lean install records real checks and lets routine technical work close without human review", () => {
  const dir = target();
  assert.equal(init(dir, "--project=pilot-app", "--workflow=lean", "--adopt").code, 0);
  assert.equal(JSON.parse(readFileSync(join(dir, "harness.json"), "utf8")).workflow, "lean");
  assert.equal(existsSync(join(dir, "JOURNAL.md")), false);
  assert.ok(readFileSync(join(dir, "AGENTS.md"), "utf8").length
    < readFileSync(new URL("../templates/AGENTS.md", import.meta.url), "utf8").length * 0.7);
  assert.ok(readFileSync(join(dir, "CHANGELOG.md"), "utf8").split("\n").length < 10);
  assert.ok(existsSync(join(dir, "pilot/contract.md")) && existsSync(join(dir, "scripts/harness-evidence.mjs")));
  const lock = JSON.parse(readFileSync(join(dir, "harness.lock"), "utf8"));
  assert.ok(lock.files["pilot/contract.md"] && lock.files["scripts/harness-evidence.mjs"]);
  assert.ok(existsSync(join(dir, "pilot/usage.mjs")) && lock.files["pilot/usage.mjs"]);
  const task = readFileSync(join(dir, "pilot/contract.md"), "utf8")
    .replace("T-###", "T-002").replace("status: ready", "status: review")
    .replace("validation: pending", "validation: routine")
    .replaceAll("- [ ]", "- [x]")
    .replace("exact/path", "docs/project/brief.md")
    .replace("Resource impact: pending", "Resource impact: none — no runtime path")
    .replace(/^(- Behavior evidence:) .*$/m, "$1 docs/evidence/T-002.json and observed output")
    .replace(/^(- Residual risk:) .*$/m, "$1 none");
  writeFileSync(join(dir, "docs/tasks/T-002-pilot.md"), task);
  const evidence = (...args) => run(join(dir, "scripts/harness-evidence.mjs"), args, dir);
  const ok = [process.execPath, "-e", "process.stdout.write('ok')"];
  assert.equal(evidence("T-002", "baseline", "--", ...ok).code, 0);
  assert.equal(evidence("T-002", "task-specific", "--", process.execPath, "-e",
    "process.stdout.write('x'.repeat(1500)); process.exit(3)").code, 3);
  assert.equal(evidence("T-002", "task-specific", "--", ...ok).code, 0);
  assert.equal(evidence("T-002", "final", "--", ...ok).code, 0);
  const records = JSON.parse(readFileSync(join(dir, "docs/evidence/T-002.json"), "utf8"));
  assert.deepEqual(records.map((r) => r.exitCode), [0, 3, 0, 0]);
  assert.equal(records[0].outputTail, "", "successful checks should not add output to agent context");
  assert.equal(records[1].outputTail.length, 1000, "failed output should be bounded");
  assert.equal(inside(dir, "harness-status.mjs").code, 0);
  assert.equal(inside(dir, "harness-lint.mjs").code, 0, "review is allowed while technical checks finish");
  writeFileSync(join(dir, "docs/tasks/T-002-pilot.md"), task.replace("status: review", "status: done"));
  assert.equal(inside(dir, "harness-status.mjs").code, 0);
  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, lint.stderr);
  assert.doesNotMatch(readFileSync(join(dir, "STATUS.md"), "utf8"), /T-002/, "closed work leaves lean startup context");
});

test("lean team install closes without a separate trace or journal", () => {
  const dir = target();
  assert.equal(init(dir, "--project=pilot-team", "--profile=team", "--workflow=lean", "--adopt").code, 0);
  assert.equal(existsSync(join(dir, "JOURNAL.md")), false);
  assert.equal(existsSync(join(dir, "docs/traces")), false);
  const task = readFileSync(join(dir, "pilot/contract-team.md"), "utf8")
    .replace("T-###", "T-002").replace("status: ready", "status: done")
    .replace("validation: pending", "validation: routine")
    .replaceAll("- [ ]", "- [x]").replace("exact/path", "docs/project/brief.md")
    .replace("Resource impact: pending", "Resource impact: none — no runtime path")
    .replace(/^(- Behavior evidence:) .*$/m, "$1 docs/evidence/T-002.json")
    .replace(/^(- Residual risk:) .*$/m, "$1 none");
  writeFileSync(join(dir, "docs/tasks/T-002-pilot.md"), task);
  for (const phase of ["baseline", "task-specific", "final"]) {
    const check = run(join(dir, "scripts/harness-evidence.mjs"),
      ["T-002", phase, "--", process.execPath, "-e", "process.exit(0)"], dir);
    assert.equal(check.code, 0, check.stderr);
  }
  assert.equal(inside(dir, "harness-status.mjs").code, 0);
  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, lint.stderr);
});

test("lean brownfield foundation task can close without a journal", () => {
  const dir = target();
  assert.equal(init(dir, "--project=existing-app", "--workflow=lean", "--adopt").code, 0);
  let seed = readFileSync(join(dir, "docs/tasks/T-001-record-the-foundation.md"), "utf8");
  assert.match(seed, /workflow: lean/);
  seed = seed.replace("status: ready", "status: done").replaceAll("- [ ]", "- [x]")
    .replace(/^(- Behavior evidence:) .*$/m, "$1 docs/decisions/D-001-tests.md")
    .replace(/^(- Verifier:) .*$/m, "$1 independent reviewer")
    .replace(/^(- Review evidence:) .*$/m, "$1 independent review of cited tests")
    .replace(/^(- Residual risk:) .*$/m, "$1 none")
    .replace(/^(- Human decision:) .*$/m, "$1 accepted by owner");
  writeFileSync(join(dir, "docs/tasks/T-001-record-the-foundation.md"), seed);
  writeFileSync(join(dir, "docs/decisions/D-001-tests.md"),
    "# D-001 — Existing tests\n\n- Status: accepted\n- Date: 2026-09-26\n- Supersedes: none\n- Tasks: T-001\n- Foundation: tests\n\n## Decision\n\nUse the existing Node tests.\n");
  const cfg = JSON.parse(readFileSync(join(dir, "harness.json"), "utf8"));
  cfg.foundation = ["tests"];
  writeFileSync(join(dir, "harness.json"), `${JSON.stringify(cfg, null, 2)}\n`);
  for (const phase of ["baseline", "task-specific", "final"]) {
    assert.equal(run(join(dir, "scripts/harness-evidence.mjs"),
      ["T-001", phase, "--", process.execPath, "-e", "process.exit(0)"], dir).code, 0);
  }
  assert.equal(inside(dir, "harness-status.mjs").code, 0);
  assert.match(inside(dir, "harness-lint.mjs").stderr, /Human choice: accepted by <person>/);
  writeFileSync(join(dir, "docs/decisions/D-001-tests.md"),
    readFileSync(join(dir, "docs/decisions/D-001-tests.md"), "utf8")
      .replace("- Foundation: tests", "- Foundation: tests\n- Human choice: accepted by owner; evidence: pilot approval"));
  assert.equal(inside(dir, "harness-status.mjs").code, 0);
  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, lint.stderr);
});

test("optional Claude instructions follow the installed lean workflow", () => {
  const dir = target();
  assert.equal(init(dir, "--project=pilot-claude", "--workflow=lean", "--claude").code, 0);
  const close = readFileSync(join(dir, ".claude/skills/close-task/SKILL.md"), "utf8");
  const plan = readFileSync(join(dir, ".claude/skills/plan-task/SKILL.md"), "utf8");
  assert.match(close, /No JOURNAL or trace is required in lean/);
  assert.match(close, /human gate only for product or consequential tasks/);
  assert.match(plan, /workflow: lean.*pilot\/contract\.md/);
  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, lint.stderr);
});

test("the installed manifest carries the current version, project, and profile", () => {
  const dir = target();
  init(dir, "--project=my-app", "--profile=team");
  const cfg = JSON.parse(readFileSync(join(dir, "harness.json"), "utf8"));
  assert.deepEqual(
    { harness: cfg.harness, project: cfg.project, profile: cfg.profile },
    { harness: HARNESS.harness, project: "my-app", profile: "team" },
  );
  assert.deepEqual(cfg.budgets, HARNESS.budgets);
});

test("the install ships a lock over what it wrote, and the copy verifies on arrival", () => {
  const bare = target();
  init(bare, "--project=my-app");
  const lock = JSON.parse(readFileSync(join(bare, "harness.lock"), "utf8"));
  assert.equal(lock.source, HARNESS.project, "the lock must name the repository a change belongs in");
  assert.ok(Object.keys(lock.files).some((p) => p.startsWith("docs/sdd/")));
  assert.ok(!Object.keys(lock.files).some((p) => p.startsWith(".claude/")),
    "an install without --claude must not be pinned to a vendor layer it never received");
  assert.equal(inside(bare, "harness-lint.mjs").code, 0, "a fresh install verifies its own lock");

  const full = target();
  init(full, "--project=my-app", "--claude", "--hooks");
  const both = JSON.parse(readFileSync(join(full, "harness.lock"), "utf8")).files;
  assert.ok(Object.keys(both).some((p) => p.startsWith(".claude/")) && both[".githooks/pre-push"]);
  assert.equal(inside(full, "harness-lint.mjs").code, 0, "the optional layers verify too");

  appendFileSync(join(full, "docs/sdd/PROTOCOLS.md"), "\n- a local rule\n");
  const drifted = inside(full, "harness-lint.mjs");
  assert.equal(drifted.code, 1);
  assert.match(drifted.stderr, /propose the change in sdd-harness, then reinstall/);
});

test("the changelog installs with the rules that point at it", () => {
  const dir = target();
  init(dir, "--project=my-app");
  const changelog = readFileSync(join(dir, "CHANGELOG.md"), "utf8");
  assert.match(changelog, new RegExp(`^### ${HARNESS.harness.replace(/\./g, "\\.")} `, "m"),
    "an adopter must be able to read why its version is what it is");
  assert.doesNotMatch(readFileSync(join(dir, "docs/sdd/VERSION.md"), "utf8"), /^### \d+\.\d+\.\d+/m,
    "the rules document must not carry the history it points at");
});

test("the agent entry point and the specification templates arrive, unfilled", () => {
  const dir = target();
  init(dir, "--project=my-app");
  assert.match(readFileSync(join(dir, "AGENTS.md"), "utf8"), /STATUS\.md/);

  const brief = readFileSync(join(dir, "docs/project/brief.md"), "utf8");
  assert.doesNotMatch(brief, /sdd-harness|SDD harness/, "an adopter must not inherit this repo's brief");
  assert.match(brief, /<!--/, "the brief arrives as a template to fill in");
});

test("team gets docs/traces, solo does not", () => {
  const team = target();
  init(team, "--project=t", "--profile=team");
  assert.ok(existsSync(join(team, "docs/traces")));

  const solo = target();
  init(solo, "--project=s");
  assert.equal(existsSync(join(solo, "docs/traces")), false);
});

test("harness-init does not copy itself into the target", () => {
  const dir = target();
  init(dir, "--project=my-app");
  assert.equal(existsSync(join(dir, "scripts/harness-init.mjs")), false);
  for (const script of ["harness-status.mjs", "harness-lint.mjs", "harness-evidence.mjs", "harness-review.mjs", "lib/evidence.mjs", "lib/review.mjs", "lib/harness.mjs"]) {
    assert.ok(existsSync(join(dir, "scripts", script)), `${script} must be installed`);
  }
});

test("a second install refuses to overwrite, and writes nothing, unless forced", () => {
  const dir = target();
  init(dir, "--project=my-app");
  writeFileSync(join(dir, "CLAUDE.md"), "# Mine\n");

  const refused = init(dir, "--project=other");
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /already exist — pass --force/);
  assert.equal(readFileSync(join(dir, "CLAUDE.md"), "utf8"), "# Mine\n", "a refused install must not write");
  assert.equal(JSON.parse(readFileSync(join(dir, "harness.json"), "utf8")).project, "my-app");

  assert.equal(init(dir, "--project=other", "--force").code, 0);
  assert.equal(JSON.parse(readFileSync(join(dir, "harness.json"), "utf8")).project, "other");
});

test("bad arguments fail before anything is written", () => {
  const dir = target();
  const bad = init(dir, "--project=x", "--profile=duo");
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /profile must be one of solo \| team, got "duo"/);
  assert.equal(existsSync(join(dir, "harness.json")), false);

  const wrongWorkflow = init(dir, "--project=x", "--workflow=fast");
  assert.equal(wrongWorkflow.code, 1);
  assert.match(wrongWorkflow.stderr, /workflow must be one of standard \| lean/);
  assert.equal(existsSync(join(dir, "harness.json")), false);

  assert.equal(run(INIT, []).code, 1, "no target must fail");
  assert.equal(run(INIT, ["/tmp/whatever"]).code, 1, "no --project must fail");
});

test("harness-init installs into a target path containing a space", () => {
  const dir = join(target(), "with space");
  assert.equal(init(dir, "--project=my-app").code, 0, "pre-D-011 shape: ENOENT on a percent-encoded path");
  assert.equal(inside(dir, "harness-lint.mjs").code, 0);
});

// --- Inception modes (D-020) ---

test("a greenfield install declares the foundation, so the gate is armed before the first task", () => {
  const dir = target();
  assert.equal(init(dir, "--project=my-app").code, 0);

  const cfg = JSON.parse(readFileSync(join(dir, "harness.json"), "utf8"));
  assert.deepEqual(cfg.foundation, ["runtime", "data", "boundaries", "identity", "deploy", "tests", "interface"]);
  assert.equal(existsSync(join(dir, "docs/tasks/T-001-record-the-foundation.md")), false, "greenfield decides; it has nothing to record");
  assert.equal(inside(dir, "harness-lint.mjs").code, 0, "an install with no tasks yet is clean");
});

test("a brownfield install declares nothing and ships the task that records what exists", () => {
  const dir = target();
  const out = init(dir, "--project=legacy", "--adopt");
  assert.equal(out.code, 0);
  assert.match(out.stdout, /Next: work T-001/);

  assert.deepEqual(JSON.parse(readFileSync(join(dir, "harness.json"), "utf8")).foundation, [],
    "an existing repo with work in flight must not go red on arrival");

  const seed = readFileSync(join(dir, "docs/tasks/T-001-record-the-foundation.md"), "utf8");
  assert.match(seed, /^status: ready$/m);
  assert.match(seed, new RegExp(`^harness: ${HARNESS.harness}$`, "m"), "the seed must claim a version VERSION.md declares");
  assert.equal(inside(dir, "harness-lint.mjs").code, 0, `the seeded install must lint clean\n${inside(dir, "harness-lint.mjs").stderr}`);
});

test("the greenfield gate actually fires: a task moved to doing is refused until the topics are settled", () => {
  const dir = target();
  init(dir, "--project=my-app");

  writeFileSync(join(dir, "docs/tasks/T-001-first.md"), [
    "---", "id: T-001", "title: First", "status: doing", "profile: solo",
    `harness: ${HARNESS.harness}`, "goal: Build the thing.", "---",
    "", "## Acceptance Criteria", "", "- [ ] Built.", "", "## Trace", "", "- 2026-08-27 — started", "",
  ].join("\n"));
  run(join(dir, "scripts", "harness-status.mjs"), [], dir);

  const blocked = inside(dir, "harness-lint.mjs");
  assert.equal(blocked.code, 1, "the first task must not proceed on an unchosen architecture");
  assert.match(blocked.stderr, /unsettled: runtime, data, boundaries, identity, deploy, tests, interface/);

  for (const topic of ["runtime", "data", "boundaries", "identity", "deploy", "tests", "interface"]) {
    const n = String(["runtime", "data", "boundaries", "identity", "deploy", "tests", "interface"].indexOf(topic) + 1).padStart(3, "0");
    writeFileSync(join(dir, `docs/decisions/D-${n}-${topic}.md`),
      `# D-${n} — ${topic}\n\n- Status: accepted\n- Date: 2026-08-27\n- Supersedes: none\n- Tasks: -\n- Foundation: ${topic}\n\n## Decision\n\nChosen.\n`);
  }
  run(join(dir, "scripts", "harness-status.mjs"), [], dir);

  const cleared = inside(dir, "harness-lint.mjs");
  assert.equal(cleared.code, 0, `the gate must clear once the foundation exists\n${cleared.stderr}`);
});

test("--claude installs the Stop gate and the skills; without it nothing changes", () => {
  const plain = target();
  init(plain, "--project=my-app");
  assert.equal(existsSync(join(plain, ".claude")), false, "the default install must stay byte-identical to 0.4.0");

  const dir = target();
  assert.equal(init(dir, "--project=my-app", "--claude").code, 0);
  for (const path of [".claude/settings.json", ".agents/hooks/harness-gate.mjs",
    ".claude/skills/close-task/SKILL.md", ".claude/skills/plan-task/SKILL.md",
    ".claude/skills/propose-governance-change/SKILL.md"]) {
    assert.equal(existsSync(join(dir, path)), true, `missing ${path}`);
  }

  const settings = JSON.parse(readFileSync(join(dir, ".claude/settings.json"), "utf8"));
  assert.equal(settings.hooks.Stop.length, 1);
  const group = settings.hooks.Stop[0];
  assert.equal("matcher" in group, false, "Stop has no tool to match (T-008)");
  assert.ok(Array.isArray(group.hooks), "a Stop handler is a matcher group holding a hooks array, not a bare command");
  assert.equal(group.hooks.length, 1);
  assert.equal(group.hooks[0].type, "command");
  assert.match(group.hooks[0].command, /harness-gate\.mjs/);
  assert.equal(inside(dir, "harness-lint.mjs").code, 0, "a hooked install must still lint clean");
});

test("--claude refuses to clobber an existing .claude/", () => {
  const dir = target();
  init(dir, "--project=my-app", "--claude");
  const refused = init(dir, "--project=my-app", "--claude");
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /\.claude/, "an adopter's own hooks must never be silently overwritten");
});

test("AGENTS.md holds the rules, and no CLAUDE.md is installed to hide it", () => {
  const dir = target();
  assert.equal(init(dir, "--project=my-app", "--claude").code, 0);
  // Claude Code reads AGENTS.md itself, from any directory, only while no CLAUDE.md exists (D-046).
  assert.equal(existsSync(join(dir, "CLAUDE.md")), false);
  assert.equal(existsSync(new URL("../CLAUDE.md", import.meta.url)), false);

  const rules = readFileSync(join(dir, "AGENTS.md"), "utf8");
  assert.ok(rules.split("\n").length > 20, "the rules must live in AGENTS.md, not the pointer");
  for (const phrase of ["red baseline", "STATUS.md", "docs/project/"]) {
    assert.match(rules, new RegExp(phrase), `AGENTS.md lost "${phrase}" in the move`);
  }
  assert.equal(inside(dir, "harness-lint.mjs").code, 0);
});

// --- Vendor-neutral enforcement (D-027) ---

test("--hooks installs the git gate and no vendor file at all", () => {
  const dir = target();
  const out = init(dir, "--project=my-app", "--hooks");
  assert.equal(out.code, 0);

  const hook = join(dir, ".githooks/pre-push");
  assert.equal(existsSync(hook), true);
  assert.equal(existsSync(join(dir, ".claude")), false, "the neutral gate must not drag one vendor in");
  // git silently ignores a hook it cannot execute, and Windows has no such bit to set.
  if (process.platform === "win32") assert.match(out.stdout, /git add --chmod=\+x \.githooks\/pre-push/);
  else assert.ok(statSync(hook).mode & 0o111);
});

test("the two layers are independent and compose", () => {
  const dir = target();
  assert.equal(init(dir, "--project=my-app", "--hooks", "--claude").code, 0);
  assert.equal(existsSync(join(dir, ".githooks/pre-push")), true);
  assert.equal(existsSync(join(dir, ".claude/settings.json")), true);
  assert.equal(inside(dir, "harness-lint.mjs").code, 0, "both gates installed must still lint clean");
});

test("core.hooksPath is set in a git repo, and explained when there is none", () => {
  const plain = target();
  const out = init(plain, "--project=my-app", "--hooks");
  assert.match(out.stdout, /After `git init`, run:\s+git config core\.hooksPath \.githooks/);

  const repo = target();
  mkdirSync(repo, { recursive: true });
  execFileSync("git", ["init", "-q", repo]);
  const wired = init(repo, "--project=my-app", "--hooks");
  assert.match(wired.stdout, /core\.hooksPath \.githooks\s+\(set\)/);
  assert.equal(
    execFileSync("git", ["-C", repo, "config", "core.hooksPath"], { encoding: "utf8" }).trim(),
    ".githooks",
  );
});

test("WHEN the records are invalid THE SYSTEM SHALL make the git hook exit non-zero", () => {
  const dir = target();
  init(dir, "--project=my-app", "--hooks");
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "config", "core.hooksPath", ".githooks"]);

  // Through git, as a push does: Windows cannot start a shell script by itself.
  const fire = () => {
    try {
      return { code: 0, out: execFileSync("git", ["hook", "run", "pre-push"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    } catch (error) {
      return { code: error.status, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
    }
  };
  assert.equal(fire().code, 0, "a clean repo must push freely");

  writeFileSync(join(dir, "JOURNAL.md"), "# Journal\n\nnot a journal line\n");
  const blocked = fire();
  assert.equal(blocked.code, 1);
  assert.match(blocked.out, /expected 7 pipe-separated fields/);
});

test("a new install declares empty checks, and an adopted one declares none", () => {
  const fresh = target();
  init(fresh, "--project=my-app");
  assert.deepEqual(JSON.parse(readFileSync(join(fresh, "harness.json"), "utf8")).checks, { baseline: [], final: [] });
  const adopted = target();
  init(adopted, "--project=my-app", "--adopt");
  assert.equal("checks" in JSON.parse(readFileSync(join(adopted, "harness.json"), "utf8")), false);
});

test("a fresh install closes one task in each workflow and pushes, through the gates an adopter runs", () => {
  const dir = target();
  const remote = target();
  const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["init", "-q", "--bare", remote]);
  assert.equal(init(dir, "--project=my-app", "--workflow=lean", "--hooks").code, 0);

  const cfg = JSON.parse(readFileSync(join(dir, "harness.json"), "utf8"));
  const current = cfg.harness < "0.15.0" ? "0.15.0" : cfg.harness;
  const pass = [process.execPath, "-e", "process.exit(0)"];
  Object.assign(cfg, { harness: current, foundation: [], checks: { baseline: [pass], final: [pass, [process.execPath, "scripts/harness-lint.mjs"]] } });
  writeFileSync(join(dir, "harness.json"), JSON.stringify(cfg, null, 2));
  writeFileSync(join(dir, "CHANGELOG.md"), `# Changelog\n\n### ${current} — test\n`);
  const lean = (state) => readFileSync(join(dir, "pilot/contract.md"), "utf8")
    .replace("T-###", "T-001").replace("status: ready", `status: ${state}`).replace(/^harness: .*$/m, `harness: ${current}`)
    .replace("validation: pending", "validation: routine").replaceAll("- [ ]", "- [x]")
    .replace("Resource impact: pending", "Resource impact: none — no runtime path")
    .replace(/^(- Behavior evidence:) .*$/m, "$1 observed").replace(/^(- Residual risk:) .*$/m, "$1 none");
  const standard = (state) => `---\nid: T-002\ntitle: Standard\nstatus: ${state}\nprofile: solo\nharness: ${current}\nworkflow: standard\ngoal: Close.\n---\n\n## Sources\n\n- x\n\n## Acceptance Criteria\n\n- [x] Done.\n\n## Verification\n\n- Task-specific: x\n\n## Trace\n\n- x\n`;
  const write = (state) => {
    writeFileSync(join(dir, "docs/tasks/T-001-a.md"), lean(state));
    writeFileSync(join(dir, "docs/tasks/T-002-b.md"), standard(state));
    assert.equal(inside(dir, "harness-status.mjs").code, 0);
  };
  write("doing");
  git("add", "-A");
  git("commit", "-qm", "start");
  git("remote", "add", "origin", remote);

  write("done");
  writeFileSync(join(dir, "JOURNAL.md"), "2026-12-28 | T-002 | done | x | 1 file | ok | -\n");
  assert.equal(inside(dir, "harness-lint.mjs").code, 1, "neither may close before its checks ran");
  assert.throws(() => git("push", "-q", "origin", "HEAD:refs/heads/main"), /records are not valid/);

  write("doing");
  for (const id of ["T-001", "T-002"]) {
    for (const args of [["baseline"], ["task-specific", "--", ...pass], ["final"]]) {
      const check = run(join(dir, "scripts/harness-evidence.mjs"), [id, ...args], dir);
      assert.equal(check.code, 0, check.stderr);
    }
  }
  write("done");
  const lint = inside(dir, "harness-lint.mjs");
  assert.equal(lint.code, 0, lint.stderr);
  git("add", "-A");
  git("commit", "-qm", "close");
  git("push", "-q", "origin", "HEAD:refs/heads/main");
});

// --- One gate, one adapter per agent (T-032, D-042) ---

const AGENT_FILES = { claude: ".claude/settings.json", codex: ".codex/hooks.json", antigravity: ".agents/hooks.json" };

test("each agent flag installs the gate and only its own configuration", () => {
  for (const agent of Object.keys(AGENT_FILES)) {
    const dir = target();
    const out = init(dir, "--project=x", `--${agent}`);
    assert.equal(out.code, 0, out.stderr);
    assert.equal(existsSync(join(dir, ".agents/hooks/harness-gate.mjs")), true);
    const lock = JSON.parse(readFileSync(join(dir, "harness.lock"), "utf8")).files;
    for (const [other, path] of Object.entries(AGENT_FILES)) {
      assert.equal(existsSync(join(dir, path)), other === agent, `--${agent} and ${path}`);
      assert.equal(path in lock, other === agent, `the lock and ${path}`);
    }
    assert.equal(/\/hooks.*trust/s.test(out.stdout), agent === "codex", "only Codex needs the user to trust the hook");
    assert.equal(inside(dir, "harness-lint.mjs").code, 0);
  }
});

test("every agent and the git hook install together, and a push is still gated", () => {
  const dir = target();
  const remote = target();
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["init", "-q", "--bare", remote]);
  assert.equal(init(dir, "--project=x", "--claude", "--codex", "--antigravity", "--hooks").code, 0);
  assert.equal(inside(dir, "harness-lint.mjs").code, 0);
  const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { stdio: "pipe", encoding: "utf8" });
  git("add", "-A");
  git("commit", "-qm", "start");
  git("push", "-q", remote, "HEAD:refs/heads/main");
  appendFileSync(join(dir, ".agents/hooks/harness-gate.mjs"), "\n// local edit\n");
  assert.throws(() => git("push", "-q", remote, "HEAD:refs/heads/other"), /harness-gate\.mjs[\s\S]*records are not valid/);
});

test("an agent directory that already exists stops the install, naming the file at stake", () => {
  for (const [flag, path] of [["--codex", ".codex/hooks.json"], ["--antigravity", ".agents/hooks.json"], ["--codex", ".agents/skills/mine/SKILL.md"]]) {
    const dir = target();
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), "mine\n");
    const refused = init(dir, "--project=x", flag);
    assert.equal(refused.code, 1);
    assert.match(refused.stderr, path.endsWith("hooks.json") ? new RegExp(path.replaceAll(".", "\\.")) : /\.agents/);
    assert.deepEqual(readdirSync(dir), [path.split("/")[0]], "a refused install must not write");
    assert.equal(readFileSync(join(dir, path), "utf8"), "mine\n");
  }
});

// --- Skills from one source (T-033, D-043) ---

test("skills land where each agent looks for them, once, equal to their source", () => {
  const source = fileURLToPath(new URL("../templates/skills", import.meta.url));
  const names = readdirSync(source).sort();
  assert.deepEqual(names, ["close-task", "plan-task", "propose-governance-change"]);
  for (const [flags, expected] of [[["--claude"], [".claude"]], [["--codex"], [".agents"]], [["--antigravity"], [".agents"]],
    [["--codex", "--antigravity"], [".agents"]], [["--claude", "--codex", "--antigravity"], [".agents", ".claude"]], [[], []]]) {
    const dir = target();
    const out = init(dir, "--project=x", ...flags);
    assert.equal(out.code, 0, out.stderr);
    const found = [".agents", ".claude", ".codex"].filter((top) => existsSync(join(dir, top, "skills")));
    assert.deepEqual(found, expected, flags.join(" "));
    for (const top of found) {
      assert.deepEqual(readdirSync(join(dir, top, "skills")).sort(), names);
      for (const name of names) {
        assert.equal(readFileSync(join(dir, top, "skills", name, "SKILL.md"), "utf8"), readFileSync(join(source, name, "SKILL.md"), "utf8"));
      }
    }
    assert.equal(inside(dir, "harness-lint.mjs").code, 0);
  }
});

test("editing any installed skill fails lint, naming the copy", () => {
  const dir = target();
  init(dir, "--project=x", "--claude", "--codex");
  for (const top of [".claude", ".agents"]) appendFileSync(join(dir, top, "skills/plan-task/SKILL.md"), "\n- a local rule\n");
  const { stderr } = inside(dir, "harness-lint.mjs");
  assert.match(stderr, /\.claude\/skills\/plan-task\/SKILL\.md\n\s+does not match/);
  assert.match(stderr, /\.agents\/skills\/plan-task\/SKILL\.md\n\s+does not match/);
});

test("a project with its own CLAUDE.md keeps it, and is told when it hides the rules", () => {
  for (const [path, contents, told] of [["CLAUDE.md", "# Mine\n", true], [".claude/CLAUDE.md", "See `@AGENTS.md`.\n", true],
    ["CLAUDE.local.md", "# Mine\n", true], ["CLAUDE.md", "# Mine\r\n\r\n@AGENTS.md\r\n", false], [".claude/CLAUDE.md", "@../AGENTS.md\n", false]]) {
    const dir = target();
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), contents);
    const out = init(dir, "--project=x");
    assert.equal(out.code, 0, out.stderr);
    assert.equal(readFileSync(join(dir, path), "utf8"), contents);
    assert.equal(out.stdout.includes(`Your ${path} hides AGENTS.md`), told, path);
    if (told) assert.match(out.stdout, path.startsWith(".claude/") ? /`@\.\.\/AGENTS\.md`/ : /`@AGENTS\.md`/);
    assert.equal(inside(dir, "harness-lint.mjs").code, 0);
  }
  const plain = init(target(), "--project=x", "--claude").stdout;
  assert.doesNotMatch(plain, /hides AGENTS\.md/);
  assert.match(plain, /start Claude Code at the project root/i);
});
