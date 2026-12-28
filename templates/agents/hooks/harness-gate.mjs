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
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const quiet = () => {};
const refuse = (report) => { process.stderr.write(`${report}\n`); process.exitCode = 2; };
const answer = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

/** One contract per vendor: the field marking a turn this gate already continued, and both answers. */
const VENDORS = {
  claude: { continued: "stop_hook_active", allow: quiet, block: refuse },
  // On exit 0 Codex requires JSON, and an empty object decides nothing.
  codex: { continued: "stop_hook_active", allow: () => answer({}), block: refuse },
  // Antigravity logs and ignores a non-zero exit, so both answers are JSON. `decision` is required,
  // and any value but "continue" lets the turn end.
  antigravity: {
    continued: "continuationActive",
    allow: () => answer({ decision: "stop" }),
    block: (reason) => answer({ decision: "continue", reason }),
  },
};

/** The linter of the harness installed at `root`, or null. The scripts directory may be renamed (D-038). */
function linterAt(root) {
  let scripts = "scripts";
  try {
    const named = JSON.parse(readFileSync(join(root, "harness.json"), "utf8")).paths?.scripts;
    if (typeof named === "string" && /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/.test(named)) scripts = named;
  } catch {
    return null; // No readable harness.json: not a project this gate knows how to check.
  }
  const lint = join(root, scripts, "harness-lint.mjs");
  return existsSync(lint) ? { root, lint } : null;
}

/** The nearest project at or above `start`, without leaving the repository `start` is in. */
function projectAbove(start) {
  for (let dir = start; ; dir = dirname(dir)) {
    const found = linterAt(dir);
    if (found || existsSync(join(dir, ".git")) || dirname(dir) === dir) return found;
  }
}

const vendor = Object.hasOwn(VENDORS, process.argv.at(-1)) ? VENDORS[process.argv.at(-1)] : null;
if (!vendor) {
  console.error(`usage: harness-gate <${Object.keys(VENDORS).join(" | ")}>`);
  process.exit(1);
}

let input;
try { input = JSON.parse(readFileSync(0, "utf8")); } catch { /* Empty or malformed: decided below. */ }
input = input && typeof input === "object" ? input : {};

// The project this file is installed in, wherever the session happens to be. Only a gate installed
// for the user, outside any project, has to look from the session's directories instead.
const session = [process.env.CLAUDE_PROJECT_DIR, ...(Array.isArray(input.workspacePaths) ? input.workspacePaths : []), input.cwd, process.cwd()]
  .filter((dir) => typeof dir === "string" && dir);
const project = linterAt(fileURLToPath(new URL("../../", import.meta.url)))
  ?? session.reduce((found, dir) => found ?? projectAbove(dir), null);

// Already continued once. Doing it again would loop the session on a record the agent may not be
// able to fix, so the second pass always lets it end.
if (!project || input[vendor.continued]) {
  vendor.allow();
} else {
  const result = spawnSync(process.execPath, [project.lint], { cwd: project.root, encoding: "utf8" });
  if (result.status === 0) {
    vendor.allow();
  } else {
    const report = [result.stderr, result.stdout, result.error?.message].filter(Boolean).join("\n").trim();
    vendor.block(`${report}\n\nThe harness records are not valid. Fix them before finishing, or move the task out of \`done\`.`);
  }
}
