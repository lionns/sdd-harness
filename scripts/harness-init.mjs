#!/usr/bin/env node
/**
 * Installs the harness into a target repository (D-014).
 *
 *   node scripts/harness-init.mjs <target> --project=<name> [--profile=solo|team] [--force]
 *     [--docs-dir=<name>] [--scripts-dir=<name>]
 *
 * Copies the harness documents, the specification templates, and the scripts a project runs, then
 * generates STATUS.md so the result is lint-clean on arrival. Never overwrites without --force, and
 * never copies itself: this script is useless inside an installed project.
 */
import { copyFileSync, lstatSync, mkdirSync, realpathSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync, statSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ROOT, config, FOUNDATION_TOPICS, DEFAULT_PATHS, PATH_NAME, outsideFences } from "./lib/harness.mjs";
import { manifest } from "./harness-manifest.mjs";

const PROFILES = ["solo", "team"];
const SCRIPTS = ["harness-status.mjs", "harness-lint.mjs", "harness-evidence.mjs", "harness-review.mjs"];
const WORKFLOWS = ["standard", "lean"];
/** Each agent's own configuration, as `[source, installed]`, beside the shared gate (D-042). */
const AGENTS = {
  claude: ["templates/claude/settings.json", ".claude/settings.json"],
  codex: ["templates/codex/hooks.json", ".codex/hooks.json"],
  antigravity: ["templates/antigravity/hooks.json", ".agents/hooks.json"],
};
// The first line of every version of the hook this installer has shipped.
const HOOK_HEADING = "Refuses a push whose harness records are invalid";
const AGENT_DIRS = Object.values(AGENTS).map(([, to]) => to.split("/")[0]);

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (const arg of argv) {
    const match = arg.match(/^--([a-z][a-z-]*)(?:=(.*))?$/);
    if (match) flags[match[1]] = match[2] ?? true;
    else positional.push(arg);
  }
  return { target: positional[0], ...flags };
}

/**
 * Rewrites `docs/` and `scripts/` where they begin a path in generated prose, for a target that names
 * those directories differently (D-038). Only for files the lock does not pin: vendored files are
 * copied verbatim and resolve the names from `harness.json` at run time instead.
 */
export function renamePaths(text, target = DEFAULT_PATHS) {
  return text
    .replace(/(?<=[`\s(])docs\//g, `${target.docs}/`)
    .replace(/(?<=[`\s(])scripts\//g, `${target.scripts}/`);
}

/**
 * An existing entry that differs from `name` only in letter case, or null.
 *
 * `existsSync` cannot see this on a case-insensitive filesystem: it reports `docs` present when the
 * disk holds `Docs`, and the install then writes into a directory whose name a case-sensitive clone
 * will not find. Reading the directory listing sees the spelling that is actually there.
 */
export function caseCollision(target, name) {
  if (!existsSync(target)) return null;
  return readdirSync(target).find((entry) => entry !== name && entry.toLowerCase() === name.toLowerCase()) ?? null;
}

/**
 * The full install plan as `[relative path, contents]`, so collisions are known before any write.
 *
 * Greenfield declares the foundation topics, which turns the inception gate on from the first task
 * (D-020). Brownfield declares none — an existing repo with work in flight would go red on arrival —
 * and instead ships the task that records what the code already does and then declares them.
 */
export function plan({ project, profile, workflow = "standard", adopt = false, root = ROOT, paths = DEFAULT_PATHS }) {
  const version = config(root).harness;
  const harness = { ...JSON.parse(readFileSync(join(root, "templates/harness.json"), "utf8")), project, profile, workflow };
  harness.harness = version;
  harness.foundation = adopt ? [] : FOUNDATION_TOPICS;
  // Empty lists block closure until the project fills them. An adopted repository declares none, so
  // work already in flight does not go red on arrival (D-040).
  if (adopt) delete harness.checks;
  // Declared only when it differs, so a default install writes the same harness.json as before.
  if (paths.docs !== DEFAULT_PATHS.docs || paths.scripts !== DEFAULT_PATHS.scripts) harness.paths = { ...paths };
  const files = [
    ["harness.json", `${JSON.stringify(harness, null, 2)}\n`],
    ["AGENTS.md", renamePaths(readFileSync(join(root, workflow === "lean" ? "templates/AGENTS-lean.md" : "templates/AGENTS.md"), "utf8"), paths)],
    ...(workflow === "lean" ? [] : [["JOURNAL.md", readFileSync(join(root, "templates/JOURNAL.md"), "utf8")]]),
    ["CHANGELOG.md", workflow === "lean"
      ? `# Installed harness\n\n### ${version} — lean pilot\n\nRelease history: source repository.\n`
      : readFileSync(join(root, "CHANGELOG.md"), "utf8")],
  ];
  if (adopt) {
    const source = workflow === "lean" ? "pilot/foundation.md" : "templates/T-001-record-the-foundation.md";
    const seed = renamePaths(readFileSync(join(root, source), "utf8"), paths)
      .replace("__HARNESS__", version).replace("__PROFILE__", profile);
    files.push([`${paths.docs}/tasks/T-001-record-the-foundation.md`, seed]);
  }
  return files;
}

function install({ target, project, profile, workflow = "standard", adopt = false, hooks = false, agents = [], force = false, paths = DEFAULT_PATHS }) {
  // Before anything else, and even with --force: overwriting cannot fix a name the disk spells
  // differently, it only hides the problem until a case-sensitive clone (D-038).
  const clashes = Object.entries(paths)
    .map(([key, name]) => [key, name, caseCollision(target, name)])
    .filter(([, , existing]) => existing)
    .map(([key, name, existing]) => `"${existing}/" differs from "${name}/" only in letter case — pass --${key}-dir=${existing}`);
  if (clashes.length) throw new Error(`${clashes.length} directory name(s) collide:\n  ${clashes.join("\n  ")}`);
  const files = plan({ project, profile, workflow, adopt, paths });
  const docs = (sub) => `${paths.docs}/${sub}`;
  const bin = (sub) => `${paths.scripts}/${sub}`;
  const trees = [
    ["docs/sdd", docs("sdd")],
    ["templates/project", docs("project")],
    ["scripts/lib", bin("lib")],
    ...(workflow === "lean" ? [["pilot", "pilot"]] : []),
    // The neutral gate: git runs it for every agent, and for a human using none (D-027).
    ...(hooks ? [["templates/githooks", ".githooks"]] : []),
    // Checked into the adopting repo, so every teammate gets it with no install step (D-017). An
    // accelerator on top of the git hook, never a replacement: one gate, and one file per agent that
    // tells it when to run and how to answer (D-042).
    ...(agents.length ? [["templates/agents/hooks", ".agents/hooks"]] : []),
    ...agents.map((agent) => AGENTS[agent]),
    // Skills have one source, copied to where each agent looks for them (D-043).
    ...(agents.includes("claude") ? [["templates/skills", ".claude/skills"]] : []),
    ...(agents.some((agent) => agent !== "claude") ? [["templates/skills", ".agents/skills"]] : []),
  ];

  // Every file this install writes, so each can be checked before the first one is.
  const copies = [
    ...trees.flatMap(([from, to]) => {
      const source = join(ROOT, from);
      return statSync(source).isFile() ? [[source, to]]
        : readdirSync(source, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
          .map((entry) => join(entry.parentPath, entry.name))
          .map((file) => [file, `${to}/${relative(source, file).split(sep).join("/")}`]);
    }),
    ...SCRIPTS.map((s) => [join(ROOT, "scripts", s), bin(s)]),
  ];
  const vendored = copies.map(([, to]) => to);
  const empty = [docs("tasks"), docs("decisions"), ...(profile === "team" && workflow !== "lean" ? [docs("traces")] : [])];
  const outputs = [...files.map(([path]) => path), ...vendored, ...empty.map((dir) => `${dir}/.gitkeep`),
    "harness.lock", "STATUS.md", docs("decisions/README.md")];
  const at = (path) => statSync(join(target, path), { throwIfNoEntry: false });
  const blocked = obstacles(target, outputs);
  // An active hook is replaced only by a newer copy of itself.
  const hook = join(target, ".githooks/pre-push");
  if (hooks && !blocked.length && existsSync(hook) && !readFileSync(hook, "utf8").includes(HOOK_HEADING)) {
    blocked.push(".githooks/pre-push is this project's own hook. Install without --hooks, and run harness-lint.mjs from it");
  }
  if (blocked.length) throw new Error(`nothing was written, because this is in the way:\n  ${blocked.join("\n  ")}`);

  const collisions = force ? [] : [
    ...files.map(([path]) => path),
    // An agent's directory is refused whole, since what else is in it is the project's own; the files
    // that would be replaced are named when there are any.
    ...trees.flatMap(([, to]) => {
      const top = to.split("/")[0];
      if (!AGENT_DIRS.includes(top)) return [to];
      const replaced = vendored.filter((path) => path.startsWith(`${top}/`) && at(path));
      return replaced.length ? replaced : [top];
    }),
    ...SCRIPTS.map((s) => bin(s)),
    "harness.lock",
    "STATUS.md",
    docs("decisions/README.md"),
  ].filter((path, i, all) => at(path) && all.indexOf(path) === i);
  if (collisions.length) {
    throw new Error(`${collisions.length} path(s) already exist — pass --force to overwrite:\n  ${collisions.join("\n  ")}`);
  }
  let pinned = [];
  try { pinned = Object.keys(JSON.parse(readFileSync(join(target, "harness.lock"), "utf8")).files); } catch { /* A first install, or a lock nobody can read. */ }

  for (const [from, to] of copies) {
    mkdirSync(dirname(join(target, to)), { recursive: true });
    copyFileSync(from, join(target, to));
  }
  // Before the files: the brownfield seed task lands inside `docs/tasks/`, which does not exist yet.
  for (const dir of empty) {
    mkdirSync(join(target, dir), { recursive: true });
    if (!existsSync(join(target, dir, ".gitkeep"))) writeFileSync(join(target, dir, ".gitkeep"), "");
  }
  for (const [path, contents] of files) writeFileSync(join(target, path), contents);

  // A copy does not reliably carry the executable bit, and git silently ignores a hook it cannot run.
  if (hooks) chmodSync(join(target, ".githooks/pre-push"), 0o755);

  // The lock ships with the copy, filtered to what this install actually wrote: a target without
  // `--claude` must not be told it is missing a vendor layer it never asked for (D-033), nor held to
  // a template for a file of its own that has the same name.
  const lock = manifest(ROOT, paths);
  lock.files = Object.fromEntries(Object.entries(lock.files).filter(([path]) => vendored.includes(path)));
  writeFileSync(join(target, "harness.lock"), `${JSON.stringify(lock, null, 2)}\n`);

  execFileSync(process.execPath, [join(target, bin("harness-status.mjs"))], { stdio: "pipe" });
  const left = pinned.filter((path) => !(path in lock.files) && at(path));
  const written = [
    ...files.map(([p]) => p),
    ...trees.map(([, t]) => `${t}/`),
    ...SCRIPTS.map((s) => bin(s)),
    ...empty.map((d) => `${d}/`),
    "harness.lock",
    "STATUS.md",
  ];
  return { written, left };
}

/**
 * What would stop `outputs` from being written whole and inside `target`; --force settles none of it.
 *
 * A link is followed only while it stays in the project. One that leaves it, or leads nowhere, would
 * have the install create files somewhere nobody named.
 */
function obstacles(target, outputs) {
  const top = realpathSync.native(target);
  const found = new Set();
  const fold = (path) => path.toLowerCase(); // Two names that differ in case are one on macOS and Windows.
  const parents = (path) => path.split("/").slice(1).map((_, n) => path.split("/").slice(0, n + 1).join("/"));
  const planned = new Set(outputs.flatMap(parents).map(fold));
  for (const path of outputs) {
    if (planned.has(fold(path))) found.add(`${path} would be both a file and a directory`);
    for (const step of [...parents(path), path]) {
      const full = join(target, step);
      const entry = lstatSync(full, { throwIfNoEntry: false });
      if (!entry) break;
      let kind = entry;
      if (entry.isSymbolicLink()) {
        let inside;
        try { inside = relative(top, realpathSync.native(full)); } catch { inside = ".."; }
        if (inside.split(sep)[0] === ".." || isAbsolute(inside)) { found.add(`${step} is a link that leaves the project or leads nowhere`); break; }
        kind = statSync(full);
      }
      if (step !== path && !kind.isDirectory()) { found.add(`${step} is not a directory`); break; }
      if (step === path && !kind.isFile()) found.add(`${step} is not a file`);
    }
  }
  return [...found];
}

/**
 * Points git at `.githooks`, unless hooks of the project's own would stop running.
 *
 * git reads one hook directory, so replacing `core.hooksPath`, or setting it over hooks already in
 * `.git/hooks`, silently disables husky, Git LFS, or whatever was there. Per clone, not per repo: the
 * setting lives in .git/config, which is not checked in.
 */
function wireHooks(target) {
  const git = (...params) => {
    const result = spawnSync("git", ["-C", target, ...params], { encoding: "utf8" });
    return result.status === 0 ? result.stdout.replace(/\r?\n$/, "") : null;
  };
  const prefix = git("rev-parse", "--show-prefix");
  if (prefix === null) return "\n  Not a git repository yet. After `git init`, run:  git config core.hooksPath .githooks";
  // git resolves it from the top of the repository, which is above a harness installed in a package.
  const wanted = `${prefix}.githooks`;
  const current = git("config", "core.hooksPath");
  const folder = resolve(target, git("rev-parse", "--git-path", "hooks") ?? ".git/hooks");
  // Compared as git resolves them: `./.githooks` and an absolute path name the same directory.
  const real = (path) => { try { return realpathSync.native(path); } catch { return path; } };
  if (real(folder) === real(join(target, ".githooks"))) return `\n  git config core.hooksPath ${current}   (already set)`;
  const own = current === null && existsSync(folder) ? readdirSync(folder).filter((name) => !name.endsWith(".sample")) : [];
  if (current === null && !own.length && git("config", "core.hooksPath", wanted) !== null) {
    return `\n  git config core.hooksPath ${wanted}   (set)`;
  }
  return `\n  The push check is NOT active: this repository already runs hooks from ${current ?? ".git/hooks"}, and they were left alone.`
    + `\n  To add it, make your pre-push hook run:  sh "$(git rev-parse --show-toplevel)/${wanted}/pre-push"`;
}

/** True when a Claude Code memory file holds `line` where an import is followed: not in code. */
function imports(path, line) {
  try {
    // A fence may sit inside a quote or a list, behind their markers.
    const lines = readFileSync(path, "utf8").split(/\r?\n/).map((text) => text.replace(/^\s*(?:(?:>|[-*+]\s|\d+[.)]\s)\s*)*/, ""));
    const prose = outsideFences(lines).join("\n").replace(/(`+)[\s\S]*?\1/g, " ");
    return prose.split(/\s+/).some((word) => word === line || word === line.replace("@", "@./"));
  } catch {
    return true; // Not a file anyone can read, so it hides nothing.
  }
}

const args = parseArgs(process.argv.slice(2));
if (!args.target || !args.project) {
  console.error("usage: harness-init <target> --project=<name> [--profile=solo|team] [--workflow=standard|lean] [--adopt] [--hooks] [--claude] [--codex] [--antigravity] [--force] [--docs-dir=<name>] [--scripts-dir=<name>]");
  process.exit(1);
}
const paths = {};
for (const key of ["docs", "scripts"]) {
  const value = args[`${key}-dir`];
  if (value === undefined) { paths[key] = DEFAULT_PATHS[key]; continue; }
  if (value === true || !PATH_NAME.test(value)) {
    console.error(`harness-init: --${key}-dir must be a single directory name, got ${JSON.stringify(value)}`);
    process.exit(1);
  }
  paths[key] = value;
}
const profile = args.profile === true || args.profile === undefined ? "solo" : args.profile;
if (!PROFILES.includes(profile)) {
  console.error(`harness-init: profile must be one of ${PROFILES.join(" | ")}, got "${profile}"`);
  process.exit(1);
}
const workflow = args.workflow === true || args.workflow === undefined ? "standard" : args.workflow;
if (!WORKFLOWS.includes(workflow)) {
  console.error(`harness-init: workflow must be one of ${WORKFLOWS.join(" | ")}, got "${workflow}"`);
  process.exit(1);
}

const target = resolve(args.target);
try {
  mkdirSync(target, { recursive: true });
  const adopt = Boolean(args.adopt);
  const hooks = Boolean(args.hooks);
  const agents = Object.keys(AGENTS).filter((agent) => args[agent]);
  const { written, left } = install({ target, project: args.project, profile, workflow, adopt, hooks, agents, force: Boolean(args.force), paths });
  const flags = [profile, workflow, adopt && "adopt", hooks && "hooks", ...agents].filter(Boolean).join(", ");
  console.log(`harness-init: installed ${config().harness} (${flags}) into ${target}`);
  for (const path of written) console.log(`  ${path}`);

  if (left.length) {
    console.log(`\n  These came from an earlier install, are not part of this one, and are no longer pinned by harness.lock. Delete them if unused:\n${left.map((path) => `    ${path}`).join("\n")}`);
  }
  if (hooks) {
    console.log(wireHooks(target));
    // Windows has no executable bit, so git records the hook without one and ignores it elsewhere.
    if (process.platform === "win32") console.log("  So the hook also runs on macOS and Linux:  git add --chmod=+x .githooks/pre-push");
  }
  // Claude Code reads AGENTS.md by itself only while the project has none of these (D-046).
  for (const [path, line] of [["CLAUDE.md", "@AGENTS.md"], [".claude/CLAUDE.md", "@../AGENTS.md"], ["CLAUDE.local.md", "@AGENTS.md"]]) {
    const own = join(target, path);
    if (existsSync(own) && !imports(own, line)) {
      console.log(`\n  Your ${path} hides AGENTS.md from Claude Code. To load these rules too, add this line to it:  \`${line}\``);
    }
  }
  if (agents.includes("claude")) console.log("\n  Start Claude Code at the project root: from a subdirectory it does not read .claude/settings.json, so the turn-end check does not run.");
  // Codex ties its trust to the hook's contents, and only the user can give it.
  if (agents.includes("codex")) console.log("\n  Codex runs this project's hook only after you review it: open Codex here, run /hooks, and trust it. Again after it changes.");
  console.log(adopt
    ? "\nNext: work T-001. Record what this codebase already decides, one accepted decision per topic, then declare them and this project's `checks` in harness.json."
    : `\nNext: declare this project's \`checks\` in harness.json, fill docs/project/brief.md, then settle the foundation — one accepted decision per topic in ${FOUNDATION_TOPICS.join(", ")}. No task leaves \`ready\` until they exist.`);
  if (workflow === "lean") console.log("  Ask the human about operating constraints and consequential choices; read pilot/README.md, then copy pilot/contract.md for the next task.");
} catch (error) {
  console.error(`harness-init: ${error.message}`);
  process.exit(1);
}
