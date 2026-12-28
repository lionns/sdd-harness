import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, readlinkSync, existsSync, lstatSync, realpathSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, not URL.pathname: the latter leaves percent-encoding in place, so a repo under a
// path containing a space resolves to `.../has%20space/harness.json` and every read fails (T-002).
export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const TASK_STATES = ["ready", "doing", "review", "blocked", "done", "superseded"];
export const DECISION_STATES = ["proposed", "accepted", "superseded"];
export const OPEN_STATES = ["ready", "doing", "review", "blocked"];

// The one-way doors: choices a project pays dearly to reverse, so they are settled before task one
// and recorded as decisions rather than deduced per session (D-020). Everything else is decided per
// task, on evidence. A project trims this list in `harness.json`; a headless one drops `interface`.
export const FOUNDATION_TOPICS = ["runtime", "data", "boundaries", "identity", "deploy", "tests", "interface"];

/**
 * True when `moduleUrl` is the script Node was asked to run.
 *
 * Compares canonical paths. Node resolves symlinks when it loads a module, while `process.argv[1]`
 * keeps whatever spelling the caller used, so the two disagree through a symlinked path and a naive
 * equality check makes the script exit 0 having done nothing (T-002).
 */
export function isEntrypoint(moduleUrl) {
  if (!process.argv[1]) return false;
  try {
    return fileURLToPath(moduleUrl) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

/** Lines in a record, ignoring a trailing newline. The one definition every budget check uses. */
export function lineCount(text) {
  return text === "" ? 0 : text.replace(/\n$/, "").split(/\r?\n/).length;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const OUTCOME = /^## Outcome[ \t]*$/;

/**
 * Splits a task into its agreed plan and execution record at the first Outcome heading.
 *
 * Fenced regions are skipped: a task quoting `TEMPLATES.md` carries the whole template, heading
 * included, and splitting there would measure the quote as a record (D-030, T-019). A heading
 * inside an indented code block is not matched at all, since the pattern is anchored at column
 * zero, so such a file counts entirely as plan — the safe direction (T-022).
 */
export function taskBudgetSections(text) {
  let offset = 0;
  let fence = null;
  for (const line of text.split(/(?<=\n)/)) {
    const bare = line.replace(/\r?\n$/, "");
    const marker = FENCE.exec(bare)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    } else if (marker) {
      fence = marker;
    } else if (OUTCOME.test(bare)) {
      return { plan: text.slice(0, offset), record: text.slice(offset) };
    }
    offset += line.length;
  }
  return { plan: text, record: "" };
}

/** For each line, whether Markdown would render it as text rather than as part of a fenced example. */
function rendered(lines) {
  let fence = null;
  return lines.map((line) => {
    const marker = FENCE.exec(line)?.[1];
    if (fence) {
      // Only a bare marker closes: "```js" inside a fence is one more line of the example.
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null;
      return false;
    }
    if (marker) fence = marker;
    return !marker;
  });
}

/** The lines outside any fence: a fenced example states nothing about the task. */
export function outsideFences(lines) {
  const visible = rendered(lines);
  return lines.filter((_, i) => visible[i]);
}

const SCRIPT_EXTENSIONS = new Set([".cjs", ".js", ".mjs", ".ts", ".tsx"]);

/**
 * Finds every configured budget property read by source under the scripts directory, nested too.
 *
 * The match is textual, not parsed: writing `budgets.<name>` in a comment or string under
 * the scripts directory makes that key required in `harness.json`. Deliberate — it errs toward more
 * enforcement, never less — but it means prose here must not spell the pattern out (D-031).
 */
export function enforcedBudgetKeys(root = ROOT) {
  const keys = new Set();
  const scan = (directory) => {
    if (!existsSync(directory)) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        scan(path);
      } else if (entry.isFile() && SCRIPT_EXTENSIONS.has(extname(entry.name))) {
        const source = readFileSync(path, "utf8");
        for (const match of source.matchAll(/\bbudgets\.([A-Za-z_$][\w$]*)/g)) keys.add(match[1]);
      }
    }
  };
  scan(join(root, scriptsPath("", root)));
  return [...keys].sort();
}

/** Reports drift between configured budget keys and the checks harness-lint implements. */
export function budgetContractProblems(budgets, enforced = enforcedBudgetKeys()) {
  const declared = Object.keys(budgets);
  return [
    ...enforced.filter((key) => !declared.includes(key))
      .map((key) => `missing \`${key}\`, which harness-lint enforces`),
    ...declared.filter((key) => !enforced.includes(key))
      .map((key) => `declares \`${key}\`, which harness-lint does not enforce`),
  ];
}

/**
 * The hash a manifest records for one file. Newlines are normalised first: a CRLF checkout of the
 * same bytes is the same file, and hashing it as different would break Windows on arrival (D-033).
 */
export function fileHash(path) {
  return createHash("sha256").update(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).digest("hex");
}

export function config(root = ROOT) {
  return JSON.parse(readFileSync(join(root, "harness.json"), "utf8"));
}

/** The phases whose commands a project declares rather than the agent choosing them (D-040). */
export const CHECK_PHASES = ["baseline", "final"];

/** What is wrong with a `checks` declaration, in sentences. An empty list is valid shape: unfilled. */
export function checksProblems(checks) {
  if (!checks || typeof checks !== "object" || Array.isArray(checks)) {
    return ["checks must be an object like {\"baseline\": [[\"node\", \"--run\", \"test\"]], \"final\": [[\"node\", \"--run\", \"test\"]]}"];
  }
  const problems = Object.keys(checks).filter((key) => !CHECK_PHASES.includes(key))
    .map((key) => `checks.${key} is not a declared phase; use ${CHECK_PHASES.join(" or ")}`);
  for (const phase of CHECK_PHASES) {
    if (!Array.isArray(checks[phase])) {
      problems.push(`checks.${phase} must be a list of commands`);
      continue;
    }
    checks[phase].forEach((command, i) => {
      if (!Array.isArray(command) || !command.length || command.some((part) => typeof part !== "string" || part.includes("\0")) || !command[0]) {
        problems.push(`checks.${phase}[${i}] must be a command as a list of strings without NUL, like ["node", "--run", "test"]`);
      }
    });
  }
  return problems;
}

/** Git was there to ask and could not answer. Never read as "there is nothing to compare" (T-035). */
export class GitError extends Error {}

function spawnGit(cwd, args, input, extra = {}) {
  // A hook inherits variables naming the repository it fired in; with them set, git would stop
  // finding the one `cwd` belongs to.
  const env = { ...process.env };
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"]) delete env[name];
  return spawnSync("git", args, { cwd, env: { ...env, ...extra }, input, maxBuffer: 1024 ** 3 });
}

/**
 * Runs git and returns its output byte for byte, as a latin1 string.
 *
 * A path is bytes to git and need not be UTF-8. Decoding it as UTF-8 would lose the ones that are
 * not, so paths stay in this form and turn back into bytes only at the filesystem.
 */
function git(cwd, args, input, extra) {
  const result = spawnGit(cwd, args, input, extra);
  if (result.status !== 0) {
    const why = result.error?.message ?? result.stderr.toString("utf8").trim().split("\n")[0];
    throw new GitError(`git could not run \`${args.slice(0, 2).join(" ")}\` — ${why || `exit ${result.status}`}`);
  }
  return result.stdout.toString("latin1");
}
const bytes = (path) => Buffer.from(path, "latin1");
const text = (output) => bytes(output).toString("utf8");
const oneLine = (output) => output.replace(/\n$/, "");

/** True when `root` or a directory above it is a git checkout, asked of the disk rather than of git. */
export function inRepository(root = ROOT) {
  for (let dir = realpathSync(root); ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return true;
    if (dirname(dir) === dir) return false;
  }
}

/**
 * The version each task closed under, by id, for every task `HEAD` already holds as done. Null when
 * there is no repository or no commit yet; any other failure throws.
 *
 * Git decides what is finished work, not the task's own claim (D-044). Keyed by id, and read from
 * the docs directory `HEAD` itself declares, so renaming a file or that directory reopens nothing.
 */
export function closedAtHead(root = ROOT) {
  if (!inRepository(root)) return null;
  const head = spawnGit(root, ["rev-parse", "--verify", "-q", "HEAD"]);
  if (head.status === 1) return null;
  if (head.status !== 0) git(root, ["rev-parse", "--verify", "HEAD"]);
  let docs = DEFAULT_PATHS.docs;
  if (git(root, ["ls-tree", "HEAD", "--", "harness.json"])) {
    try {
      docs = pathsFrom(JSON.parse(text(git(root, ["show", "HEAD:./harness.json"])))).docs;
    } catch (error) {
      if (error instanceof GitError) throw error; // Otherwise it was not JSON: the default stands.
    }
  }
  const blobs = git(root, ["ls-tree", "-z", "HEAD", "--", `${docs}/tasks/`]).split("\0")
    .filter((entry) => entry.endsWith(".md")).map((entry) => entry.split("\t")[0].split(" "))
    .filter(([, type]) => type === "blob").map(([, , id]) => id);
  const closed = new Map();
  if (!blobs.length) return closed;
  const output = git(root, ["cat-file", "--batch"], `${blobs.join("\n")}\n`);
  // Each object is `<sha> <type> <size>\n<contents>\n`, the size in bytes: one per latin1 character.
  for (let start = 0; start < output.length;) {
    const end = output.indexOf("\n", start);
    const size = Number(output.slice(start, end).split(" ")[2]);
    if (!Number.isInteger(size)) throw new GitError(`git could not read a task HEAD holds — ${output.slice(start, end)}`);
    const meta = frontMatter(text(output.slice(end + 1, end + 1 + size)));
    if (meta?.status === "done" && meta.id) closed.set(String(meta.id), String(meta.harness ?? ""));
    start = end + size + 2;
  }
  return closed;
}

/** A path as `git hash-object --stdin-paths` reads one: C-quoted when a bare line would misread. */
const stdinPath = (path) => (/^"|[\r\n]/.test(path)
  ? `"${path.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"` : path);

/** What is at a path, or null when nothing is: a parent that became a file counts as nothing. */
function statOrNull(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

/** The directories under docs that hold records of the work rather than the work. */
export const RECORD_DIRS = ["tasks", "decisions", "traces", "evidence", "reviews"];
const REVIEW_FILE = /^([A-Z]+-\d+)(-\d+\.md|-unreadable\.md|\.lock)$/;

/**
 * True when `harness-review` wrote this file: by its name and by how it starts. A project may have kept
 * documents of its own in that directory before the harness did, under any name (T-040).
 */
export function isReviewRecord(path) {
  const [, id, kind] = REVIEW_FILE.exec(path.toString("latin1").split("/").at(-1)) ?? [];
  if (!id || !statOrNull(path)?.isFile()) return false;
  const start = readFileSync(path, "latin1");
  return kind === ".lock" ? /^\d+$/.test(start) : start.startsWith(`<!-- ${id} \xc2\xb7 round `);
}

/** Where the repository around `root` starts, and which of its paths are this project's records. */
function layout(root) {
  const top = oneLine(git(root, ["rev-parse", "--show-toplevel"]));
  const prefix = oneLine(git(root, ["rev-parse", "--show-prefix"]));
  const docs = `${prefix}${docsPath("", root)}`;
  const records = RECORD_DIRS.filter((dir) => dir !== "reviews").map((dir) => `${docs}/${dir}/`);
  const ours = (path) => {
    // On a disk that ignores case, `Docs` opens the `docs` git tracks, and no record would match.
    const spelled = path.slice(0, docs.length);
    if (path[docs.length] === "/" && spelled !== docs && spelled.toLowerCase() === docs.toLowerCase()) {
      const [there, configured] = [spelled, docs].map((dir) => statOrNull(bytes(`${top}/${dir}`)));
      if (there && configured && there.ino === configured.ino && there.dev === configured.dev) {
        throw new GitError(`git tracks \`${text(spelled)}\`, but harness.json reads it as \`${text(docs)}\` — use the spelling git tracks`);
      }
    }
    return path === `${prefix}STATUS.md` || path === `${prefix}JOURNAL.md` || records.some((dir) => path.startsWith(dir))
      || (path.startsWith(`${docs}/reviews/`) && isReviewRecord(bytes(`${top}/${path}`)));
  };
  return { top, topDir: text(top), prefix, ours };
}

/**
 * The index a commit in progress is using, when a hook is asking and it belongs to this repository.
 * `git commit -a` prepares one of its own, and judging the ordinary one would refuse honest work.
 */
function commitIndex(root, topDir) {
  const given = process.env.GIT_INDEX_FILE;
  if (!given) return {};
  const gitDir = text(oneLine(git(root, ["rev-parse", "--absolute-git-dir"])));
  const file = resolve(topDir, given);
  try {
    return realpathSync(dirname(file)) === realpathSync(gitDir) ? { GIT_INDEX_FILE: file } : {};
  } catch {
    return {}; // Somewhere that does not exist is not this repository's index.
  }
}

/**
 * The code paths where a commit would hold something other than the working tree (D-045).
 *
 * Unstaged work is ordinary, so only a path staged with other contents counts, until `task`, a file
 * name under the tasks directory, is itself staged as done. From then on the commit being prepared
 * carries the closure, and every path has to match, new files included.
 */
export function stagedElsewhere(task, root = ROOT) {
  const { topDir, prefix, ours } = layout(root);
  const env = { ...commitIndex(root, topDir), GIT_OPTIONAL_LOCKS: "0" };
  const list = (...args) => git(topDir, args, undefined, env).split("\0").filter((path) => path && !ours(path));
  const diff = ["diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", "--no-relative", "--ignore-submodules=dirty"];
  const unstaged = list(...diff);

  const record = `${text(prefix)}${docsPath(`tasks/${task}`, root)}`;
  const [entry] = git(topDir, ["--literal-pathspecs", "ls-files", "-s", "-z", "--", record], undefined, env).split("\0");
  const meta = entry ? frontMatter(text(git(topDir, ["cat-file", "blob", entry.split(" ")[1]]))) : null;
  if (meta?.status === "done") {
    return [...unstaged, ...list("ls-files", "-o", "-z", "--exclude-standard")].map(text).sort();
  }
  const staged = new Set(unstaged.length ? list(...diff, "--cached") : []);
  return unstaged.filter((path) => staged.has(path)).map(text).sort();
}

/** An argument as a shell takes it literally. */
const quoted = (arg) => (/^[\w./:=@-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);

/**
 * What the working tree changed since `base`: the commit, the diff as text, and the paths, with files
 * git does not track yet apart. Records are left out, except decisions, which constrain the work.
 *
 * `id` names the changed contents, whether or not they are committed since. Who reviews is not part of
 * what is reviewed, so `review` in harness.json does not count.
 */
export function changesSince(base, root = ROOT) {
  const { top, topDir, prefix, ours } = layout(root);
  const commit = oneLine(git(root, ["rev-parse", "--verify", "-q", "--end-of-options", `${base}^{commit}`]));
  const plain = ["--no-color", "--no-ext-diff", "--no-textconv", "--no-relative"];
  const decisions = `${prefix}${docsPath("decisions", root)}/`;
  const record = (path) => ours(path) && !path.startsWith(decisions);
  const list = (...args) => git(topDir, args).split("\0").filter(Boolean);
  const touched = list("diff", "--name-only", "-z", "--no-renames", ...plain, commit);
  const untracked = list("ls-files", "-o", "-z", "--exclude-standard").filter((path) => !record(path));
  const dir = text(prefix);
  const skip = [`${dir}STATUS.md`, `${dir}JOURNAL.md`,
    ...RECORD_DIRS.filter((name) => !["decisions", "reviews"].includes(name)).map((name) => `${dir}${docsPath(name, root)}`),
    ...touched.filter((path) => path.startsWith(`${prefix}${docsPath("reviews", root)}/`) && record(path)).map(text)];
  const args = ["diff", ...plain, commit, "--", ":(top)", ...skip.map((path) => `:(top,exclude,literal)${path}`)];
  const changed = touched.filter((path) => !record(path));

  const sansReview = (json) => JSON.stringify({ ...JSON.parse(json), review: undefined });
  const id = createHash("sha256");
  for (const path of [...changed, ...untracked].sort()) {
    const full = bytes(`${top}/${path}`);
    const stat = statOrNull(full);
    let contents = stat?.isFile() ? readFileSync(full) : stat?.isSymbolicLink() ? readlinkSync(full) : "";
    if (path === `${prefix}harness.json` && stat?.isFile()) {
      try {
        contents = sansReview(contents.toString("utf8"));
        if (contents === sansReview(text(git(topDir, ["show", `${commit}:${text(path)}`])))) continue;
      } catch { /* Not JSON, or not there at the time: its contents are what changed. */ }
    }
    id.update(JSON.stringify([path, stat ? stat.mode & 0o111 : null])).update(createHash("sha256").update(contents).digest());
  }
  return {
    commit,
    id: id.digest("hex"),
    /** The same range, for somebody to run. */
    command: ["git", ...args].map(quoted).join(" "),
    head: oneLine(git(root, ["rev-parse", "HEAD"])),
    diff: text(git(topDir, args)),
    changed: changed.map(text),
    untracked: untracked.map(text),
  };
}

/**
 * A line for each path a read-only reviewer must leave alone that the fingerprint does not name: the
 * mode of every file, what is staged, and the size and time of the ignored ones. An ignored directory, such as
 * `node_modules`, counts as one entry, because looking into it could take longer than the review.
 * `except` is a path under `root` that may come and go.
 */
export function surroundings(root = ROOT, except = null) {
  const { top, topDir, prefix } = layout(root);
  const list = (...args) => git(topDir, ["ls-files", "-z", ...args]).split("\0")
    .filter((path) => path && path !== `${prefix}${except}`);
  const lines = [...new Set(list("-co", "--exclude-standard"))].map((path) => [path, statOrNull(bytes(`${top}/${path}`))?.mode]);
  for (const path of list("-o", "-i", "--exclude-standard", "--directory")) {
    const stat = /(^|\/)\.DS_Store$/.test(path) ? null : statOrNull(bytes(`${top}/${path}`));
    lines.push([path, stat?.mode, ...(stat?.isDirectory() ? [] : [stat?.size, stat?.mtimeMs])]);
  }
  return [...lines.map((line) => line.join("\0")), ...list("-s")].sort();
}

/**
 * One hash naming the code in the working tree, or null outside a repository (D-041).
 *
 * It covers the path and git blob id of every tracked or unignored file, so staging or committing
 * the same bytes does not change it. The whole repository counts, not only the directory the harness
 * is in: a package's checks may read its siblings. This project's own records are left out, since
 * writing the outcome of a task must not void the evidence for it. A nested repository or submodule
 * counts by the commit it is on, so uncommitted edits inside one are not seen.
 */
export function fingerprint(root = ROOT) {
  if (!inRepository(root)) return null;
  const { top, topDir, ours } = layout(root);

  const ids = new Map();
  const files = [];
  for (const path of new Set(git(topDir, ["ls-files", "-z", "-co", "--exclude-standard"]).split("\0"))) {
    if (!path || ours(path)) continue;
    const full = bytes(`${top}/${path}`);
    const stat = statOrNull(full);
    if (!stat) continue; // Tracked but gone: its absence is what the hash records.
    if (stat.isSymbolicLink()) ids.set(path, `link ${readlinkSync(full, "latin1")}`);
    else if (!stat.isDirectory()) files.push(path);
    // A directory listed by name is a nested repository, unless it merely replaced a tracked file.
    else if (statOrNull(bytes(`${top}/${path}/.git`))) {
      const dir = text(`${top}/${path}`);
      const nested = spawnGit(dir, ["rev-parse", "--verify", "-q", "HEAD"]);
      // Status 1 is git's answer for "no commit yet"; anything else is git failing to answer.
      if (nested.status > 1 || nested.status === null) git(dir, ["rev-parse", "--verify", "HEAD"]);
      ids.set(path, `repo ${nested.status === 0 ? nested.stdout.toString("latin1").trim() : "without a commit"}`);
    }
  }
  const blobs = git(topDir, ["hash-object", "--stdin-paths"], bytes(files.map((path) => `${stdinPath(path)}\n`).join(""))).split("\n");
  files.forEach((path, i) => ids.set(path, blobs[i]));

  const hash = createHash("sha256");
  for (const path of [...ids.keys()].sort()) hash.update(`${path}\0${ids.get(path)}\0`, "latin1");
  return hash.digest("hex");
}

/** Where a project keeps its records and scripts when `harness.json` does not say (D-038). */
export const DEFAULT_PATHS = { docs: "docs", scripts: "scripts" };

/** A single directory name: no separator, no traversal, nothing a join could escape through. */
export const PATH_NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/;

/**
 * The directory names this project uses for `docs` and `scripts`.
 *
 * Read at run time rather than baked in at install, so every vendored file stays byte-identical to
 * the source and the lock still verifies (D-038). A missing or unreadable `harness.json` yields the
 * defaults: the linter reports that problem itself, and a reader here must not crash first.
 */
export function paths(root = ROOT) {
  try {
    return pathsFrom(config(root));
  } catch {
    return { ...DEFAULT_PATHS };
  }
}

function pathsFrom(cfg) {
  const declared = cfg?.paths ?? {};
  const pick = (key) => (typeof declared[key] === "string" && PATH_NAME.test(declared[key]) ? declared[key] : DEFAULT_PATHS[key]);
  return { docs: pick("docs"), scripts: pick("scripts") };
}

/** A `/`-separated path under the docs directory, for messages, links, and joins alike. */
export function docsPath(sub = "", root = ROOT) {
  return sub ? `${paths(root).docs}/${sub}` : paths(root).docs;
}

/** A `/`-separated path under the scripts directory. */
export function scriptsPath(sub = "", root = ROOT) {
  return sub ? `${paths(root).scripts}/${sub}` : paths(root).scripts;
}

function listMarkdown(dir, filter = () => true) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && filter(f))
    .sort()
    .map((f) => ({ name: f, path: join(dir, f), text: readFileSync(join(dir, f), "utf8") }));
}

/** Parses the YAML subset we allow in task front-matter: scalars and flat [a, b] lists. */
export function frontMatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const out = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    const [, key, raw] = kv;
    const value = raw.trim().replace(/^["']|["']$/g, "");
    out[key] = value.startsWith("[")
      ? value.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)
      : value;
  }
  return out;
}

/** Returns the lines of a `## <name>` section, excluding its heading. */
export function section(text, name) {
  const lines = text.split(/\r?\n/);
  const visible = rendered(lines);
  const start = lines.findIndex((l, i) => visible[i] && l.trim().toLowerCase() === `## ${name.toLowerCase()}`);
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && visible[i] && /^## /.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

export function tasks(root = ROOT) {
  return listMarkdown(join(root, docsPath("tasks", root))).map((f) => ({ ...f, meta: frontMatter(f.text) }));
}

export function decisions(root = ROOT) {
  // Collect every non-index file so a malformed name is reported, not silently skipped.
  return listMarkdown(join(root, docsPath("decisions", root)), (f) => f !== "README.md").map((f) => {
    const title = f.text.match(/^#\s*(.+)$/m)?.[1]?.trim() ?? f.name;
    const status = f.text.match(/^-\s*Status:\s*(\S+)/m)?.[1]?.trim().toLowerCase() ?? "";
    const date = f.text.match(/^-\s*Date:\s*(\S+)/m)?.[1]?.trim() ?? "-";
    const supersedes = f.text.match(/^-\s*Supersedes:\s*(.+)$/m)?.[1]?.trim() ?? "none";
    const foundation = f.text.match(/^-\s*Foundation:\s*(\S+)/m)?.[1]?.trim().toLowerCase() ?? null;
    return { ...f, id: f.name.slice(0, 5), title, status, date, supersedes, foundation };
  });
}

export function journal(root = ROOT) {
  const path = join(root, "JOURNAL.md");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((line, i) => ({ line: line.trim(), number: i + 1 }))
    .filter((e) => e.line && !/^(#|>|<!--)/.test(e.line));
}

export function traces(root = ROOT) {
  return listMarkdown(join(root, docsPath("traces", root)));
}

/** Where the release history lives: the root changelog, or `VERSION.md` before 0.9.0 moved it. */
export function changelogPath(root = ROOT) {
  const moved = join(root, "CHANGELOG.md");
  return existsSync(moved) ? moved : join(root, docsPath("sdd/VERSION.md", root));
}

/** That file's path relative to the repository, so a failure can name the file it actually read. */
export function changelogName(root = ROOT) {
  return changelogPath(root) === join(root, "CHANGELOG.md") ? "CHANGELOG.md" : docsPath("sdd/VERSION.md", root);
}

/**
 * The versions the changelog declares, read from its `### x.y.z` headings. A repository that has
 * not moved its history yet keeps working: the fallback reads the old location (D-032).
 */
export function knownVersions(root = ROOT) {
  const path = changelogPath(root);
  if (!existsSync(path)) return [];
  return [...readFileSync(path, "utf8").matchAll(/^###\s+(\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
}

/**
 * Every `id` declared by the project's JSON specifications, so a task's `implements:` list can be
 * checked against something real (T-010). Walks arbitrary shapes because `requirements.json` nests
 * its ids under `functional`/`nonFunctional` while `user-stories.json` is a flat array. Empty when
 * a project has no JSON specs, which disables the check rather than failing every task.
 */
export function specIds(root = ROOT) {
  const ids = new Set();
  const dir = join(root, docsPath("project", root));
  if (!existsSync(dir)) return ids;
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch {
      continue; // A malformed spec is the project's problem to report, not this reader's to crash on.
    }
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === "object") {
        if (typeof node.id === "string") ids.add(node.id);
        Object.values(node).forEach(walk);
      }
    };
    walk(parsed);
  }
  return ids;
}

export function sddDocLines(root = ROOT) {
  return listMarkdown(join(root, docsPath("sdd", root))).reduce((total, f) => total + lineCount(f.text), 0);
}
