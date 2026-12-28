import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { lint } from "./helpers/fixture.mjs";
import { evidence, ok, commit, configure, setTask, project, PASS } from "./helpers/closure.mjs";
import { CLEAN, HIGH, PROTOCOL, SECOND, V, asks, byClaude, close, records, refused, reviewer, says, started, stub } from "./helpers/review.mjs";
import { readReview } from "../scripts/lib/review.mjs";

// What Codex found in harness-review with harness-review (T-040), and what live vendors did (T-041).
const MEDIUM = HIGH.replace("· high ·", "· medium ·");
const ANSWERS = "- R1-1 · fixed · keeps the data\n- R1-2 · rejected · intended";

test("R1-1: a standard project without `checks` is held to its review, and can meet it", () => {
  const root = project({ checks: null, config: { harness: V }, open: asks("doing"), sdd: { "PROTOCOLS.md": PROTOCOL } });
  reviewer(root, says(root, MEDIUM));
  commit(root, "reviewers");
  appendFileSync(join(root, "app.js"), "two\n");
  setTask(root, asks("done"));
  refused(lint(root), /needs a passing independent review/);
  setTask(root, asks("doing"));
  ok(byClaude(root));
  setTask(root, asks("done"));
  refused(lint(root), /R1-1 has no answer/);
  setTask(root, asks("done").replace("review: independent\n", ""));
  refused(lint(root), /R1-1 has no answer/);
  setTask(root, asks("done", ANSWERS));
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("R1-2: the second round reads the first one's range and answers, or does not start", () => {
  const root = started(HIGH);
  ok(byClaude(root));
  const none = byClaude(root);
  assert.equal(none.status, 2);
  assert.match(none.stderr, /R1-1 has no answer/);
  setTask(root, asks("doing", ANSWERS));
  const moved = byClaude(root, "--base=HEAD~1");
  assert.equal(moved.status, 2);
  assert.match(moved.stderr, /same range/);
  reviewer(root, says(root, SECOND));
  appendFileSync(join(root, "app.js"), "fixed\n");
  ok(byClaude(root, "--base=HEAD"));
  // Turning a fix into a rejection afterwards is an answer nobody reviewed.
  refused(close(root, ANSWERS.replace("R1-1 · fixed · keeps the data", "R1-1 · rejected · never mind")), /R1-1 was fixed when the second round read it/);
  setTask(root, asks("done", ANSWERS));
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("R1-3: a changed mode or ignored file is a change", () => {
  const cases = [
    [(root) => `require("fs").appendFileSync(${JSON.stringify(join(root, ".env"))},"x")`, false],
    [(root) => `require("fs").chmodSync(${JSON.stringify(join(root, "app.js"))},0o755)`, process.platform === "win32"],
  ];
  for (const [act, skip] of cases) {
    if (skip) continue;
    const root = started(null);
    chmodSync(join(root, "app.js"), 0o644);
    writeFileSync(join(root, ".gitignore"), ".env\n");
    writeFileSync(join(root, ".env"), "KEY=1\n");
    reviewer(root, stub(`${act(root)};process.stdout.write(${JSON.stringify(CLEAN)})`));
    const result = byClaude(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /changed/);
  }
});

test("R1-4: two reviews of one task do not run at once, and one that was interrupted is named", async () => {
  const root = started(null);
  reviewer(root, stub(`setTimeout(()=>process.stdout.write(${JSON.stringify(CLEAN)}),2500)`));
  const first = spawn(process.execPath, [join(root, "scripts/harness-review.mjs"), "T-001", "--author=claude"], { cwd: root });
  let out = "";
  first.stdout.on("data", (chunk) => { out += chunk; });
  first.stderr.on("data", (chunk) => { out += chunk; });
  let ended = false;
  const done = new Promise((resolve) => first.on("close", (code) => { ended = true; resolve(code); }));
  for (const limit = Date.now() + 20_000; !/sending/.test(out);) {
    assert.ok(!ended && Date.now() < limit, `the first review never started: ${out}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const second = byClaude(root);
  assert.equal(second.status, 2);
  assert.match(second.stderr, /already being reviewed/);
  assert.equal(await done, 0);
  assert.equal(records(root).filter((item) => item.phase === "review").length, 1);
  // A dead one is not cleared on its behalf: two retries could each clear the other's.
  const left = join(root, "docs/reviews/T-001.lock");
  assert.equal(existsSync(left), false);
  writeFileSync(left, "999999999");
  const blocked = byClaude(root);
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /interrupted[\s\S]*delete/);
  assert.equal(existsSync(left), true);
});

test("R1-5: the command offered for a large change leaves the records out too", () => {
  const root = started();
  writeFileSync(join(root, "app.js"), "y\n".repeat(400_000));
  ok(byClaude(root));
  const prompt = readFileSync(join(root, ".git/prompt"), "utf8");
  const command = /`(git diff [^`]+)`/.exec(prompt)[1];
  for (const path of ["docs/tasks", "docs/evidence", "STATUS.md"]) assert.ok(command.includes(path), path);
});

test("R1-6: a project's own files in docs/reviews are still code", () => {
  const root = started(null, asks("doing").replace("review: independent\n", ""));
  mkdirSync(join(root, "docs/reviews"));
  writeFileSync(join(root, "docs/reviews/customers.md"), "one\n");
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  appendFileSync(join(root, "docs/reviews/customers.md"), "two\n");
  setTask(root, asks("done").replace("review: independent\n", ""));
  refused(lint(root), /code changed after the recorded final check/);
});

test("R1-7: only a finished review in the whole form counts", () => {
  for (const [text, why] of [
    ["Verdict: 0 findings\n\nI could not read the files.\n", /end with/],
    ["### R1-1 · high\n\nVerdict: 1 finding\n", /R1-1/],
    ["I ran out of time.\n\nVerdict: incomplete\n", /incomplete/],
  ]) assert.match(readReview(text, 1).problem, why);
  for (const text of ["ok\n\n**Verdict: 0 findings**\n\n", "### R1-1 · High · `a.js:1` · 値が失われる\n\nVerdict: 1 finding."]) assert.equal(readReview(text, 1).problem, undefined);
});

test("R1-8: a file that changes before the prompt is sent stops the review", () => {
  const root = started();
  // The linter runs before anything is sent, so it stands in for whatever else is writing.
const linter = join(root, "scripts/harness-lint.mjs");
  writeFileSync(linter, readFileSync(linter, "utf8").replace("const problems = [];", `const problems = [];\n(await import("node:fs")).appendFileSync(${JSON.stringify(join(root, "app.js"))}, "late\\n");`));
  const result = byClaude(root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /changed while/);
  assert.equal(existsSync(join(root, ".git/prompt")), false);
});

test("live: an empty answer comes with what the vendor said instead", () => {
  const root = started(null);
  reviewer(root, stub("console.error('no output produced: a tool was auto-denied')"));
  const result = byClaude(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /auto-denied/);
  assert.match(records(root).at(-1).outputTail, /auto-denied/);
  configure(root, (cfg) => { delete cfg.review; });
});

// The second round, of the fixes above.
test("R2-1: the reason a finding was rejected for is the one the second round read", () => {
  const root = started(HIGH);
  ok(byClaude(root));
  const answers = "- R1-1 · fixed\n- R1-2 · rejected · intended,\n  as the API says";
  setTask(root, asks("doing", answers));
  reviewer(root, says(root, SECOND));
  appendFileSync(join(root, "app.js"), "fixed\n");
  ok(byClaude(root));
  refused(close(root, answers.replace("as the API says", "because I say so")), /R1-2 was rejected for another reason/);
  setTask(root, asks("done", answers.replace("fixed", "fixed · with more detail").replace(",\n  as", ", as")));
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("R2-2: what the command reads first is inside its snapshot too", () => {
  const root = started();
  const path = join(root, "scripts/harness-review.mjs");
  const source = readFileSync(path, "utf8");
  // Somebody edits the task right after it was read.
  const mark = "if (!task) stop(";
  assert.equal(source.split(mark).length, 2);
  writeFileSync(path, source.replace(mark, `(await import("node:fs")).appendFileSync(${JSON.stringify(join(root, "docs/tasks/T-001-a.md"))}, "\\nlate\\n");\n${mark}`));
  const result = byClaude(root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /changed while/);
  assert.equal(existsSync(join(root, ".git/prompt")), false);
});

test("R2-3: without `checks`, code written after a clean review is still not reviewed", () => {
  const root = project({ checks: null, config: { harness: V }, open: asks("doing"), sdd: { "PROTOCOLS.md": PROTOCOL } });
  reviewer(root, says(root, CLEAN));
  commit(root, "reviewers");
  appendFileSync(join(root, "app.js"), "two\n");
  ok(byClaude(root));
  setTask(root, asks("done"));
  assert.equal(lint(root).code, 0, lint(root).stderr);
  appendFileSync(join(root, "app.js"), "unseen\n");
  refused(lint(root), /changed after the last review/);
  // Once committed it is history, and later work may change the code.
  writeFileSync(join(root, "app.js"), "one\ntwo\n");
  commit(root, "closed");
  appendFileSync(join(root, "app.js"), "later\n");
  assert.equal(lint(root).code, 0, lint(root).stderr);
});

test("R2-4: the last round is not spent on code without the fix, whoever reviews it", () => {
  const root = started(HIGH);
  ok(byClaude(root));
  setTask(root, asks("doing", ANSWERS));
  reviewer(root, says(root, SECOND)); // Another command is not a fix.
  const early = byClaude(root);
  assert.equal(early.status, 2);
  assert.match(early.stderr, /R1-1 is marked fixed, but nothing changed/);
  commit(root, "nor is committing it");
  assert.equal(byClaude(root).status, 2);
  appendFileSync(join(root, "app.js"), "fixed\n");
  ok(byClaude(root));
});

test("R2-5: a reviewer that stages something changed something", () => {
  const root = started(null);
  reviewer(root, stub(`require("child_process").execFileSync("git",["add","app.js"]);process.stdout.write(${JSON.stringify(CLEAN)})`));
  const result = byClaude(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /changed/);
});

test("R2-7: the command for a large change shows exactly what an inline diff would", { skip: process.platform === "win32" && "needs sh" }, () => {
  const root = started();
  writeFileSync(join(root, "it's $HOME.js"), "y\n".repeat(200_000));
  spawnSync("git", ["add", "-N", "it's $HOME.js"], { cwd: root });
  spawnSync("git", ["config", "diff.external", "false"], { cwd: root });
  ok(byClaude(root));
  const command = /`(git diff [^`]+)`/.exec(readFileSync(join(root, ".git/prompt"), "utf8"))[1];
  const shown = spawnSync("sh", ["-c", command], { cwd: root, encoding: "utf8" });
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(shown.stdout, /^\+two$/m);
  assert.match(shown.stdout, /HOME\.js/);
  assert.doesNotMatch(shown.stdout, /docs\/(tasks|evidence)|STATUS/);
});

test("R2-8: a project's file that only looks like a review stays code, and is never written over", () => {
  const root = started();
  mkdirSync(join(root, "docs/reviews"));
  for (const name of ["T-001-1.md", "Architecture-2.md"]) writeFileSync(join(root, "docs/reviews", name), "ours\n");
  const result = byClaude(root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /T-001-1\.md is not a review this harness wrote/);
  assert.equal(readFileSync(join(root, "docs/reviews/T-001-1.md"), "utf8"), "ours\n");
  rmSync(join(root, "docs/reviews/T-001-1.md"));
  writeFileSync(join(root, "docs/reviews/T-009-1.md"), "ours\n");
  ok(byClaude(root));
  const prompt = readFileSync(join(root, ".git/prompt"), "utf8");
  for (const name of ["Architecture-2.md", "T-009-1.md"]) assert.ok(prompt.includes(`docs/reviews/${name}`), name);
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  appendFileSync(join(root, "docs/reviews/T-009-1.md"), "more\n");
  setTask(root, asks("done"));
  refused(lint(root), /code changed after the recorded final check/);
});

test("R2-9: nothing follows the verdict, not even in a fence, and a finding says where and what", () => {
  for (const text of ["Verdict: 0 findings\n\n```\nI could not read it.\n```\n", "### R1-1 · high · app.js:1\n\nVerdict: 1 finding\n", "### R1-1 · high · · broken\n\nVerdict: 1 finding\n"]) {
    assert.ok(readReview(text, 1).problem, text);
  }
});
