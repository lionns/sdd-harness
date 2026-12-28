import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { lint } from "./fixture.mjs";
import { project, at, evidence, ok, commit, configure, setTask, PASS } from "./closure.mjs";

// An independent review by another vendor's model (D-047). The reviewers here are stubs: no network,
// no quota, and each answers exactly what a test needs it to.
export const V = "0.17.0";
export const CLEAN = "Nothing wrong found.\n\nVerdict: 0 findings\n";
export const HIGH = "### R1-1 · high · app.js:1 · loses data\nWhy.\n\n### R1-2 · low · app.js:2 · typo\n\nVerdict: 2 findings\n";
export const SECOND = "Both fixes hold.\n\nVerdict: 0 findings\n";

export const stub = (code) => [process.execPath, "-e",
  `let p="";process.stdin.on("data",d=>p+=d).on("end",()=>{${code}})`];
/** A reviewer that says `text`, after leaving its prompt where the test can read it. */
export const says = (root, text) => stub(`require("fs").writeFileSync(${JSON.stringify(join(root, ".git/prompt"))},p);process.stdout.write(${JSON.stringify(text)})`);
export const reviewer = (root, command, name = "codex") => configure(root, (cfg) => { cfg.review = { reviewers: { [name]: command } }; });
export const review = (root, ...args) => spawnSync(process.execPath, [join(root, "scripts/harness-review.mjs"), "T-001", ...args],
  { cwd: root, encoding: "utf8", timeout: 30_000 });
export const byClaude = (root, ...args) => review(root, "--author=claude", ...args);
export const records = (root) => JSON.parse(readFileSync(join(root, "docs/evidence/T-001.json"), "utf8"));
export const asks = (state, answers = "") => at(state, V).replace("goal:", "review: independent\ngoal:")
  .replace("## Trace", `## Outcome\n\n- Done.\n\n## Review\n\n${answers}\n\n## Trace`);
export const PROTOCOL = "# Protocols\n\n## Review\n\nMARKER-PROTOCOL\n\n## Next\n";

/** A project with one task under way, its baseline recorded, and one uncommitted change. */
export function started(text = CLEAN, open = asks("doing")) {
  const root = project({ config: { harness: V }, open, sdd: { "PROTOCOLS.md": PROTOCOL } });
  if (text !== null) { reviewer(root, says(root, text)); commit(root, "reviewers"); }
  ok(evidence(root, "baseline"));
  appendFileSync(join(root, "app.js"), "two\n");
  return root;
}
export const close = (root, answers) => {
  ok(evidence(root, "task-specific", "--", ...PASS));
  ok(evidence(root, "final"));
  setTask(root, asks("done", answers));
  return lint(root);
};
export const refused = (result, why) => { assert.equal(result.code, 1); assert.match(result.stderr, why); };
