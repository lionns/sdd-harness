#!/usr/bin/env node
/**
 * Turn-end gate: runs `harness-lint` when an agent finishes a turn (D-017, D-042).
 *
 *   node .agents/hooks/harness-gate.mjs claude|codex|antigravity      hook payload on stdin
 *
 * A broken record is reported by the harness itself instead of depending on the agent having read
 * the rules this session. The verdict is the linter's and is reached once; the argument only names
 * the format to answer in. Zero dependencies, Node built-ins only (D-021).
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Vendors give a hook 30 seconds as configured, and one of them lets the turn end when it runs out.
const PAYLOAD_MS = 3000;
const LINT_MS = Number(process.env.HARNESS_GATE_TIMEOUT_MS) || 20_000;
const REPORT_CHARS = 8000;

const refuse = (report) => { process.stderr.write(`${report}\n`); process.exitCode = 2; };
const answer = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

/** One contract per vendor: when the turn must be let go, and how to say each answer. */
const VENDORS = {
  claude: { release: (input) => input.stop_hook_active, allow: () => {}, block: refuse },
  // On exit 0 Codex requires JSON, and an empty object decides nothing.
  codex: { release: (input) => input.stop_hook_active, allow: () => answer({}), block: refuse },
  // Antigravity logs and ignores a non-zero exit, so both answers are JSON. `decision` is required,
  // and any value but "continue" lets the turn end. A turn the user cancelled is not resumed.
  antigravity: {
    release: (input) => input.continuationActive || input.terminationReason === "USER_CANCELED",
    allow: () => answer({ decision: "stop" }),
    block: (reason) => answer({ decision: "continue", reason }),
  },
};

/** The payload, as soon as it is complete: a vendor may leave stdin open. Null when it was cut short. */
function payload() {
  return new Promise((done) => {
    let text = "";
    const finish = (value) => { clearTimeout(timer); process.stdin.destroy(); done(value === undefined && text.trim() ? null : value && typeof value === "object" ? value : {}); };
    const parsed = () => { try { return JSON.parse(text); } catch { return undefined; } };
    const timer = setTimeout(() => finish(parsed()), PAYLOAD_MS);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { text += chunk; const value = parsed(); if (value !== undefined) finish(value); });
    process.stdin.on("end", () => finish(parsed()));
    process.stdin.on("error", () => finish(undefined));
  });
}

/**
 * The harness installed at `root`: its linter, or what is broken about it; null when there is none.
 *
 * A damaged installation is not an absent one. Reading it as absent would end the turn in silence at
 * the moment nothing is being checked. `ours` says this gate is installed there, so a harness.json
 * that cannot be read is known to be the harness's and not some other tool's.
 */
function harnessAt(root, ours = false) {
  // A linter beside a gate, or under its default name in the gate's own project, is an installation too.
  const known = ours || existsSync(join(root, "harness.lock"));
  const left = existsSync(join(root, "harness.lock"))
    || (existsSync(join(root, "scripts/harness-lint.mjs")) && existsSync(join(root, ".agents/hooks/harness-gate.mjs")));
  let cfg;
  try {
    // Reading a named pipe would wait past the vendor's deadline.
    if (!statSync(join(root, "harness.json")).isFile()) return known ? { root, broken: "harness.json is not a regular file" } : null;
    cfg = JSON.parse(readFileSync(join(root, "harness.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return left ? { root, broken: "harness.json is missing" } : null;
    return known ? { root, broken: `harness.json cannot be read: ${error.message}` } : null;
  }
  if (!known && typeof cfg?.harness !== "string") return null;
  // The scripts directory is whatever harness.json names, `scripts` by default (D-038).
  const named = cfg?.paths?.scripts;
  const scripts = typeof named === "string" && /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/.test(named) ? named : "scripts";
  const lint = join(root, scripts, "harness-lint.mjs");
  return existsSync(lint) ? { root, lint } : { root, broken: `${scripts}/harness-lint.mjs is missing` };
}

/** Every project from `start` up to the top of its repository, nearest first. */
function projectsAbove(start) {
  const found = [];
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    const project = harnessAt(dir);
    if (project) found.push(project);
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir) return found;
  }
}

// `.native` because only it expands a Windows short name, such as RUNNER~1, which git writes in full.
/** The checkout around `start`, and the git directory it shares with its linked worktrees. */
function checkout(start) {
  try {
    for (let dir = realpathSync.native(start); ; dir = dirname(dir)) {
      const git = join(dir, ".git");
      if (existsSync(git)) {
        if (statSync(git).isDirectory()) return { top: dir, shared: git };
        if (!statSync(git).isFile()) return null;
        const own = resolve(dir, /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(git, "utf8"))[1]);
        // git writes `commondir` in a linked worktree's directory and nowhere else.
        const common = join(own, "commondir");
        const shared = existsSync(common) && statSync(common).isFile() ? resolve(own, readFileSync(common, "utf8").trim()) : own;
        return { top: dir, shared: realpathSync.native(shared) };
      }
      if (dirname(dir) === dir) return null;
    }
  } catch {
    return null; // Unreadable or gone: no reason to look anywhere but the installation.
  }
}

function projectsFor(name, input) {
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : null;
  // Codex runs the hooks of every project around the session and does not say which one this is, so
  // each run answers for all of them that have a Codex hook, and for no other: running the linter of a
  // project that never asked for one would use an approval given to somebody else's hook.
  if (name === "codex") {
    const found = projectsAbove(cwd ?? process.cwd());
    const asked = found.filter(({ root }) => existsSync(join(root, ".codex/hooks.json")));
    // Installed for the user, the hook is the user's own and serves whatever project is open.
    return harnessAt(realpathSync.native(fileURLToPath(new URL("../../", import.meta.url))), true) ? asked : found.slice(0, 1);
  }
  // The others start the gate of the project they opened. The session may since have moved into a
  // linked worktree of it, whose records are the ones being worked on; any other directory is not
  // this project.
  const home = realpathSync.native(fileURLToPath(new URL("../../", import.meta.url)));
  const installed = harnessAt(home, true);
  if (installed) {
    const [own, active] = [checkout(home), cwd && checkout(cwd)];
    if (!own || !active || own.top === active.top || own.shared !== active.shared) return [installed];
    return [harnessAt(join(active.top, relative(own.top, home)))].filter(Boolean);
  }
  // Installed for the user, outside any project: wherever the session is.
  const opened = name === "claude" ? [process.env.CLAUDE_PROJECT_DIR] : Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
  for (const dir of [cwd, ...opened, process.cwd()]) {
    const [nearest] = typeof dir === "string" && dir ? projectsAbove(dir) : [];
    if (nearest) return [nearest];
  }
  return [];
}

/** What is wrong with a project, in words for the agent, or null when its records are valid. */
function verdict({ root, lint, broken }, deadline) {
  const damaged = (what) => `The harness installation in ${root} is not working, so its records were not checked: ${what}\n`
    + "Restore it from version control or tell the user. Do not work around it.";
  if (broken) return damaged(broken);
  const result = spawnSync(process.execPath, [lint],
    { cwd: root, encoding: "utf8", timeout: Math.max(1, deadline - Date.now()), killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024 });
  if (result.status === 0) return null;
  if (result.error?.code === "ETIMEDOUT") return damaged("harness-lint did not finish in time.");
  // Checked before the text: a linter killed half way may already have printed its heading.
  const ended = !result.error && !result.signal;
  const output = [result.stderr, result.stdout, result.error?.message].filter(Boolean).join("\n").trim();
  const report = output.length > REPORT_CHARS ? `${output.slice(0, REPORT_CHARS)}\n… run harness-lint for the rest.` : output;
  // A crash exits non-zero too, and telling the agent to fix its records would send it the wrong way.
  if (!ended || !/^harness-lint: \d+ problem/m.test(result.stderr ?? "")) return damaged(`harness-lint failed.\n${report || `It ended with ${result.signal ?? result.status}.`}`);
  return `${report}\n\nThe harness records in ${root} are not valid. Fix them before finishing, or move the task out of \`done\`.`;
}

const name = process.argv.at(-1);
if (!Object.hasOwn(VENDORS, name)) {
  console.error(`usage: harness-gate <${Object.keys(VENDORS).join(" | ")}>`);
  process.exit(1);
}
const vendor = VENDORS[name];
const input = await payload();

// Already continued once. Doing it again would loop the session on a record the agent may not be
// able to fix, so the second pass always lets it end.
if (!input) {
  // Without it there is no telling whether this turn was already continued, and blocking could loop.
  console.error("harness-gate: the hook payload was incomplete, so the records were not checked. Run harness-lint.");
  vendor.allow();
} else if (vendor.release(input)) {
  vendor.allow();
} else {
  const deadline = Date.now() + LINT_MS;
  const reports = projectsFor(name, input).map((project) => verdict(project, deadline)).filter(Boolean);
  if (reports.length) vendor.block(reports.join("\n\n"));
  else vendor.allow();
}
