import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { lint } from "./helpers/fixture.mjs";
import { project, at, evidence, ok, commit, configure, git, setTask, PASS } from "./helpers/closure.mjs";

// An independent review by another vendor's model (D-047). The reviewers here are stubs: no network,
// no quota, and each answers exactly what a test needs it to.
const V = "0.17.0";
const CLEAN = "Nothing wrong found.\n\nVerdict: 0 findings\n";
const HIGH = "### R1-1 · high · app.js:1 · loses data\nWhy.\n\n### R1-2 · low · app.js:2 · typo\n\nVerdict: 2 findings\n";
const SECOND = "Both fixes hold.\n\nVerdict: 0 findings\n";

const stub = (code) => [process.execPath, "-e",
  `let p="";process.stdin.on("data",d=>p+=d).on("end",()=>{${code}})`];
/** A reviewer that says `text`, after leaving its prompt where the test can read it. */
const says = (root, text) => stub(`require("fs").writeFileSync(${JSON.stringify(join(root, ".git/prompt"))},p);process.stdout.write(${JSON.stringify(text)})`);
const reviewer = (root, command, name = "codex") => configure(root, (cfg) => { cfg.review = { reviewers: { [name]: command } }; });
const review = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-review.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8", timeout: 30_000 });
const byClaude = (root, ...args) => review(root, "--author=claude", ...args);
const records = (root) => JSON.parse(readFileSync(join(root, "docs/evidence/T-001.json"), "utf8"));
const asks = (state, answers = "") => at(state, V).replace("goal:", "review: independent\ngoal:")
  .replace("## Trace", `## Outcome\n\n- Done.\n\n## Review\n\n${answers}\n\n## Trace`);
const PROTOCOL = "# Protocols\n\n## Review\n\nMARKER-PROTOCOL\n\n## Next\n";

/** A project with one task under way, its baseline recorded, and one uncommitted change. */
function started(text = CLEAN, open = asks("doing")) {
  const root = project({ config: { harness: V }, open, sdd: { "PROTOCOLS.md": PROTOCOL } });
  if (text !== null) { reviewer(root, says(root, text)); commit(root, "reviewers"); }
  ok(evidence(root, "baseline"));
  appendFileSync(join(root, "app.js"), "two\n");
  return root;
}
const close = (root, answers) => {
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  setTask(root, asks("done", answers));
  return lint(root);
};
const refused = (result, why) => { assert.equal(result.code, 1); assert.match(result.stderr, why); };

test("a project that declares no reviewers closes tasks as before, and has nothing to run", () => {
  const root = started(null, at("doing", V));
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  setTask(root, at("done", V));
  assert.equal(lint(root).code, 0, lint(root).stderr);
  const result = byClaude(root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /declares no reviewers/);
});

test("a clean review lets the task close, and is sent what it needs", () => {
  const root = started();
  writeFileSync(join(root, "new file.js"), "three\n");
  const result = byClaude(root);
  assert.equal(result.status, 0, result.stderr);
  const prompt = readFileSync(join(root, ".git/prompt"), "utf8");
  for (const part of [/MARKER-PROTOCOL/, /Do the thing\./, /^\+two$/m, /new file\.js/, /R1-1/, /Verdict:/]) assert.match(prompt, part);
  assert.match(readFileSync(join(root, "docs/reviews/T-001-1.md"), "utf8"), /Nothing wrong found/);
  const entry = records(root).at(-1);
  assert.deepEqual([entry.phase, entry.reviewer, entry.author, entry.round, entry.exitCode], ["review", "codex", "claude", 1, 0]);
  assert.equal(close(root).code, 0, lint(root).stderr);
});

test("the reviewer is never the author", () => {
  const root = started();
  const only = review(root, "--author=codex");
  assert.equal(only.status, 2);
  assert.match(only.stderr, /no reviewer other than codex/);
  assert.equal(review(root, "--author=claude", "--reviewer=claude").status, 2);
  assert.equal(review(root).status, 2, "the author has to be named");
  configure(root, (cfg) => { cfg.review.reviewers = { codex: stub("process.exit(9)"), claude: says(root, CLEAN) }; });
  commit(root, "two reviewers");
  appendFileSync(join(root, "app.js"), "three\n");
  const other = review(root, "--author=codex");
  assert.equal(other.status, 0, other.stderr);
  assert.equal(records(root).at(-1).reviewer, "claude");

  // Nor in a record written by hand.
  const path = join(root, "docs/evidence/T-001.json");
  writeFileSync(path, JSON.stringify(records(root).map((item) => (item.phase === "review" ? { ...item, reviewer: item.author } : item))));
  refused(close(root), /reviewed by its author/);
});

test("a run that fails, stalls, says nothing readable, or changes a file closes nothing", () => {
  const write = (file) => (root) => stub(`require("fs").appendFileSync(${JSON.stringify(join(root, file))},"x\\n");process.stdout.write(${JSON.stringify(CLEAN)})`);
  const cases = [
    [() => stub("console.error('no quota');process.exit(3)"), /no quota/],
    [() => stub("setInterval(()=>{},1000)"), /did not finish/, "--minutes=0.02"],
    [() => ["harness-no-such-command"], /harness-no-such-command/],
    [(root) => says(root, "Looks good to me!\n"), /Verdict/],
    [(root) => says(root, HIGH.replace("2 findings", "3 findings")), /3 .*2/],
    [(root) => says(root, HIGH.replace("· high ·", "· awful ·")), /R1-1/],
    [(root) => says(root, HIGH.replace("R1-2", "R1-1")), /R1-1/],
    [write("app.js"), /changed/],
    [write("new.js"), /changed/],
    [write("docs/tasks/T-001-a.md"), /changed/],
    [write("STATUS.md"), /changed/],
  ];
  for (const [command, why, ...args] of cases) {
    const root = started(null);
    reviewer(root, command(root));
    commit(root, "reviewer");
    appendFileSync(join(root, "app.js"), "three\n");
    const result = byClaude(root, ...args);
    assert.equal(result.status, 1, `${why}: ${result.stderr}`);
    assert.match(result.stderr, why);
    const entry = records(root).at(-1);
    assert.deepEqual([entry.phase, entry.exitCode], ["review", 1]);
    assert.equal(existsSync(join(root, "docs/reviews/T-001-1.md")), false);
    refused(close(root), /needs a passing independent review/);
  }
});

test("an answer that cannot be read is kept, since it was paid for", () => {
  const root = started("Looks good to me!\n");
  assert.equal(byClaude(root).status, 1);
  assert.match(readFileSync(join(root, "docs/reviews/T-001-unreadable.md"), "utf8"), /Looks good to me/);
});

test("a task that asks for a review does not close without one", () => {
  refused(close(started()), /T-001-a\.md[\s\S]*needs a passing independent review[\s\S]*harness-review/);
  const root = started();
  setTask(root, asks("doing").replace("review: independent", "review: maybe"));
  refused(lint(root), /review "maybe" is not independent/);
});

test("every finding has one answer, and a rejection has its reason", () => {
  const root = started(HIGH.replace("· high ·", "· medium ·"));
  assert.equal(byClaude(root).status, 0);
  refused(close(root, "- R1-1 · fixed · app.js"), /R1-2 has no answer/);
  for (const [answers, why] of [
    ["- R1-1 · fixed\n- R1-2 · rejected", /R1-2 is rejected without a reason/],
    ["- R1-1 · fixed\n- R1-2 · rejected · pending", /R1-2 is rejected without a reason/],
    ["- R1-1 · fixed\n- R1-1 · rejected · no\n- R1-2 · fixed", /R1-1 is answered 2 times/],
    ["- R1-1 · fixed\n- R1-2 · rejected · <reason>", /R1-2 is rejected without a reason/],
    ["```\n- R1-1 · fixed\n- R1-2 · fixed\n```", /R1-1 has no answer/],
    ["- R1-1 · fixed\n- R1-2 · fixed\n- R1-9 · fixed", /R1-9/],
  ]) {
    setTask(root, asks("done", answers));
    refused(lint(root), why);
  }
  setTask(root, asks("done", "- R1-1 · fixed · app.js\n- R1-2 · rejected · the spelling is the API's"));
  assert.equal(lint(root).code, 0, lint(root).stderr);
  for (const reason of ["意図した動作", "útil así"]) {
    setTask(root, asks("done", `- **R1-1** · Fixed\n- R1-2 — rejected: ${reason}`));
    assert.equal(lint(root).code, 0, lint(root).stderr);
  }
});

test("a critical or high finding needs a second round after the fixes, and there is never a third", () => {
  const root = started(HIGH);
  assert.equal(byClaude(root).status, 0);
  const answers = "- R1-1 · fixed · keeps the data\n- R1-2 · rejected · intended";
  refused(close(root, answers), /critical or high[\s\S]*second round/);

  setTask(root, asks("doing", answers));
  reviewer(root, says(root, SECOND));
  const early = byClaude(root);
  assert.equal(early.status, 0, early.stderr);
  const prompt = readFileSync(join(root, ".git/prompt"), "utf8");
  for (const part of [/loses data/, /keeps the data/, /R2-1/, /^\+two$/m]) assert.match(prompt, part);
  // The reviewer's own command is code too, so make the two rounds see the same code by hand.
  const path = join(root, "docs/evidence/T-001.json");
  const kept = readFileSync(path, "utf8");
  const [first] = records(root).filter((item) => item.phase === "review");
  writeFileSync(path, JSON.stringify(records(root).map((item) => (item.round === 2 ? { ...item, code: first.code } : item))));
  refused(close(root, answers), /R1-1 is marked fixed, but the second round read the same code/);
  writeFileSync(path, kept);
  setTask(root, asks("doing", answers));
  assert.equal(close(root, answers).code, 0, lint(root).stderr);

  setTask(root, asks("doing", answers));
  const third = byClaude(root);
  assert.equal(third.status, 2);
  assert.match(third.stderr, /two rounds/);
});

test("code written after a review that asked for no change was not reviewed", () => {
  const root = started();
  assert.equal(byClaude(root).status, 0);
  appendFileSync(join(root, "app.js"), "unseen\n");
  refused(close(root), /changed after the last review/);
});

test("a stored review cannot be edited or lost, nor the task stop asking", () => {
  const root = started(HIGH.replace("· high ·", "· medium ·"));
  assert.equal(byClaude(root).status, 0);
  const path = join(root, "docs/reviews/T-001-1.md");
  const text = readFileSync(path, "utf8");
  writeFileSync(path, text.replace(/### R1-2[\s\S]*?\n\n/, "").replace("2 findings", "1 findings"));
  refused(close(root, "- R1-1 · fixed"), /T-001-1\.md is not the review that was recorded/);
  writeFileSync(path, text.replaceAll("\n", "\r\n"));
  setTask(root, asks("done", "- R1-1 · fixed\n- R1-2 · fixed"));
  assert.equal(lint(root).code, 0, "a CRLF checkout is the same review");
  setTask(root, at("done", V));
  refused(lint(root), /R1-1 has no answer/);
});

test("the range reviewed covers committed work, and an empty one is refused", () => {
  const root = started();
  commit(root, "work");
  const nothing = byClaude(root);
  assert.equal(nothing.status, 2);
  assert.match(nothing.stderr, /--base/);
  assert.equal(byClaude(root, "--base=nowhere").status, 2);
  assert.equal(byClaude(root, "--base=--output=x").status, 2);
  assert.equal(existsSync(join(root, "x")), false);
  assert.equal(byClaude(root, "--base=HEAD~1").status, 0);
  assert.match(readFileSync(join(root, ".git/prompt"), "utf8"), /^\+two$/m);
});

test("records do not go to the reviewer as code, and a large change goes as a list", () => {
  const root = started();
  writeFileSync(join(root, "docs/evidence/T-009.json"), "[\"SECRET-RECORD\"]\n");
  writeFileSync(join(root, "big.txt"), "y\n".repeat(400_000));
  git(root, "add", "big.txt");
  assert.equal(byClaude(root).status, 0);
  const prompt = readFileSync(join(root, ".git/prompt"), "utf8");
  assert.doesNotMatch(prompt, /T-009/);
  assert.match(prompt, /big\.txt/);
  assert.match(prompt, /too large/);
  assert.ok(prompt.length < 300_000);
});

test("invalid records stop the review before anything is sent", () => {
  const root = started();
  appendFileSync(join(root, "JOURNAL.md"), "not a journal line\n");
  const result = byClaude(root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /records are not valid/);
  assert.equal(existsSync(join(root, ".git/prompt")), false);
});

test("a wrong declaration is reported in words", () => {
  for (const [value, why] of [[[], /review must be an object/], [{ reviewers: {} }, /names no reviewer/], [{ reviewers: { codex: "codex exec" } }, /list of strings/],
    [{ reviewers: { "Co dex": ["x"] } }, /Co dex/], [{ reviewers: { codex: ["x"] }, always: true }, /review\.always/]]) {
    const root = project({ config: { harness: V, review: value } });
    refused(lint(root), why);
  }
});

test("tasks closed under earlier versions are left as they were", () => {
  const root = project({ config: { harness: V }, open: at("done", "0.16.0").replace("goal:", "review: maybe\ngoal:") });
  assert.equal(lint(root).code, 0, lint(root).stderr);
});
