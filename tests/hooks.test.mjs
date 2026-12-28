import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, appendFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo, cleanup, task } from "./helpers/fixture.mjs";

after(cleanup);

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TEMPLATES = join(ROOT, "templates");

/** A project with the gate installed where `harness-init` puts it. */
function project({ broken = false, base } = {}) {
  let root = makeRepo({ tasks: { "T-001-a.md": task() } });
  if (base) {
    cpSync(root, join(base, "app"), { recursive: true });
    root = join(base, "app");
  }
  cpSync(join(TEMPLATES, "agents/hooks"), join(root, ".agents/hooks"), { recursive: true });
  cpSync(join(TEMPLATES, "claude/settings.json"), join(root, ".claude/settings.json"));
  cpSync(join(TEMPLATES, "codex/hooks.json"), join(root, ".codex/hooks.json"));
  cpSync(join(TEMPLATES, "antigravity/hooks.json"), join(root, ".agents/hooks.json"));
  if (broken) appendFileSync(join(root, "JOURNAL.md"), "not a journal line\n");
  return root;
}

const read = (path) => JSON.parse(readFileSync(path, "utf8"));

/**
 * How each vendor documents running a turn-end hook, read 2026-12-28: which command, from where, and
 * with which payload. These are recorded from documentation; T-034 checks them against real sessions.
 */
const VENDORS = {
  claude: {
    command: (root) => read(join(root, ".claude/settings.json")).hooks.Stop[0].hooks[0].command,
    // Claude Code substitutes the placeholder and also sets the variable.
    spawn: (root, dir) => ({ cwd: dir, env: { CLAUDE_PROJECT_DIR: root } }),
    payload: (dir, again) => ({ session_id: "s", transcript_path: "/t", cwd: dir, permission_mode: "default",
      hook_event_name: "Stop", stop_hook_active: again, last_assistant_message: "Done.", background_tasks: [], session_crons: [] }),
    blocked: ({ status, stderr }) => { assert.equal(status, 2); return stderr; },
    allowed: ({ status, stdout, stderr }) => assert.deepEqual([status, stdout, stderr], [0, "", ""]),
  },
  codex: {
    command: (root) => read(join(root, ".codex/hooks.json")).hooks.Stop[0].hooks[0].command,
    spawn: (root, dir) => ({ cwd: dir }),
    payload: (dir, again) => ({ session_id: "s", transcript_path: null, cwd: dir, hook_event_name: "Stop", model: "gpt",
      permission_mode: "default", turn_id: "t", stop_hook_active: again, last_assistant_message: "Done." }),
    blocked: ({ status, stderr }) => { assert.equal(status, 2); return stderr; },
    // "Plain text output is invalid for this event": on exit 0 it must be JSON, and must not block.
    allowed: ({ status, stdout, stderr }) => {
      assert.deepEqual([status, stderr], [0, ""]);
      assert.equal(JSON.parse(stdout).decision, undefined);
    },
  },
  antigravity: {
    command: (root) => read(join(root, ".agents/hooks.json"))["sdd-harness"].Stop[0].command,
    // Relative commands resolve from the directory holding hooks.json, wherever the session is.
    spawn: (root) => ({ cwd: join(root, ".agents") }),
    payload: (dir, again) => ({ conversationId: "c", workspacePaths: [dir], transcriptPath: "/t", modelName: "gemini",
      hookEventName: "Stop", cwd: dir, executionNum: 1, terminationReason: "NO_TOOL_CALL", fullyIdle: true, continuationActive: again }),
    // A non-zero exit is logged and ignored, so the verdict has to travel in the JSON.
    blocked: ({ status, stdout }) => {
      assert.equal(status, 0);
      const answer = JSON.parse(stdout);
      assert.equal(answer.decision, "continue");
      return answer.reason;
    },
    allowed: ({ status, stdout, stderr }) => {
      assert.deepEqual([status, stderr], [0, ""]);
      const { decision } = JSON.parse(stdout);
      assert.ok(typeof decision === "string" && decision !== "continue", "`decision` is required, and any other value stops");
    },
  },
};

/** Runs the configured command through the shell, exactly as the vendor would. */
function fire(vendor, root, { dir = root, again = false, input } = {}) {
  const { command, spawn, payload } = VENDORS[vendor];
  const { cwd, env = {} } = spawn(root, dir);
  const inherited = { ...process.env };
  delete inherited.CLAUDE_PROJECT_DIR;
  return spawnSync(command(root).replace("${CLAUDE_PROJECT_DIR}", env.CLAUDE_PROJECT_DIR), {
    shell: true, cwd, encoding: "utf8", env: { ...inherited, ...env }, input: input ?? JSON.stringify(payload(dir, again)),
  });
}

for (const vendor of Object.keys(VENDORS)) {
  const { blocked, allowed } = VENDORS[vendor];

  test(`${vendor}: a clean project lets the turn end`, () => {
    allowed(fire(vendor, project()));
  });

  test(`${vendor}: an invalid record keeps the turn going and says why`, () => {
    const report = blocked(fire(vendor, project({ broken: true })));
    assert.match(report, /expected 7 pipe-separated fields/);
    assert.match(report, /Fix them before finishing/);
  });

  test(`${vendor}: a second pass never blocks, so an unfixable record does not loop the session`, () => {
    allowed(fire(vendor, project({ broken: true }), { again: true }));
  });

  test(`${vendor}: a session in a subdirectory is still checked`, () => {
    const root = project({ broken: true });
    const dir = join(root, "src/deep er");
    mkdirSync(dir, { recursive: true });
    assert.match(blocked(fire(vendor, root, { dir })), /expected 7/);
  });

  test(`${vendor}: a project below the top of its repository, in a path with spaces, is found`, () => {
    const base = join(makeRepo({}), "my packages");
    mkdirSync(base);
    spawnSync("git", ["init", "-q", dirname(base)]);
    const root = project({ broken: true, base });
    assert.match(blocked(fire(vendor, root)), /expected 7/);
  });

  test(`${vendor}: an empty or malformed payload is no reason to block or to crash`, () => {
    const root = project();
    for (const input of ["", "{ not json", "null", "[]"]) allowed(fire(vendor, root, { input }));
  });

  test(`${vendor}: a project that does not run the harness is left alone`, () => {
    const root = project({ broken: true });
    for (const path of ["scripts", "harness.json", "harness.lock"]) rmSync(join(root, path), { recursive: true, force: true });
    allowed(fire(vendor, root));
  });
}

test("a gate installed for the user checks the session's project, from below its root", () => {
  const root = project({ broken: true });
  const dir = join(root, "src");
  mkdirSync(dir);
  const run = (cwd, payload) => spawnSync(process.execPath, [join(TEMPLATES, "agents/hooks/harness-gate.mjs"), "codex"],
    { cwd, encoding: "utf8", input: JSON.stringify(payload) });
  assert.equal(run(tmpdir(), { cwd: dir }).status, 2);
  // A repository of its own inside the project is not the project's business.
  mkdirSync(join(root, "other/.git"), { recursive: true });
  assert.equal(run(tmpdir(), { cwd: join(root, "other") }).status, 0);
});

test("an unknown vendor is an error in words, never a silent pass", () => {
  const result = spawnSync(process.execPath, [join(TEMPLATES, "agents/hooks/harness-gate.mjs"), "nobody"], { encoding: "utf8", input: "{}" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /claude \| codex \| antigravity/);
});

test("each skill body stays inside its budget and adds no rule of its own", () => {
  const skills = join(TEMPLATES, "skills");
  for (const name of readdirSync(skills)) {
    const text = readFileSync(join(skills, name, "SKILL.md"), "utf8");
    const lines = text.split("\n").filter((l, i, a) => i < a.length - 1 || l !== "").length;
    assert.ok(lines <= 40, `${name} is ${lines} lines, budget is 40 — reference docs/sdd/, do not restate it`);
    assert.match(text, /^description:\s*\S/m, `${name} needs a description or no agent can decide to load it`);
    assert.doesNotMatch(text, /claude|codex|gemini|antigravity/i, `${name} is read by every agent and must name none`);
    assert.match(text, /docs\/sdd\//, `${name} must point at the normative source`);
  }
});

test("this repo's vendor and neutral layers are the templates, byte for byte", () => {
  const walk = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), base) : [relative(base, join(dir, e.name))]);

  for (const [from, to] of [["templates/githooks", ".githooks"], ["templates/agents/hooks", ".agents/hooks"], ["templates/codex", ".codex"],
    ["templates/skills", ".claude/skills"], ["templates/skills", ".agents/skills"]]) {
    const source = join(ROOT, from);
    const installed = join(ROOT, to);
    assert.deepEqual(walk(installed).sort(), walk(source).sort(), `${to} drifted from ${from}`);
    for (const file of walk(source)) {
      assert.equal(readFileSync(join(installed, file), "utf8"), readFileSync(join(source, file), "utf8"), `${to}/${file}`);
    }
  }
  for (const [from, to] of [["antigravity/hooks.json", ".agents/hooks.json"], ["claude/settings.json", ".claude/settings.json"]]) {
    assert.equal(readFileSync(join(ROOT, to), "utf8"), readFileSync(join(TEMPLATES, from), "utf8"), to);
  }
});
