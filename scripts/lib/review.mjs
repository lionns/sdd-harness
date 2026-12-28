/** What an independent review looks like, and what closing on one requires (D-047). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, docsPath, scriptsPath, fileHash, outsideFences, section } from "./harness.mjs";

export const MAX_ROUNDS = 2;
export const REVIEWER_NAME = /^[a-z][a-z0-9-]*$/;
export const reviewName = (taskId, round) => docsPath(`reviews/${taskId}-${round}.md`);
export const severe = (finding) => ["critical", "high"].includes(finding.severity);

/** What is wrong with a `review` declaration, in sentences. */
export function declarationProblems(review) {
  const shape = "like {\"reviewers\": {\"codex\": [\"codex\", \"exec\", \"--sandbox\", \"read-only\", \"-\"]}}";
  if (!review || typeof review !== "object" || Array.isArray(review)) return [`review must be an object ${shape}`];
  const problems = Object.keys(review).filter((key) => key !== "reviewers").map((key) => `review.${key} is not a setting; use review.reviewers`);
  const { reviewers } = review;
  if (!reviewers || typeof reviewers !== "object" || Array.isArray(reviewers)) return [...problems, `review.reviewers must be an object ${shape}`];
  if (!Object.keys(reviewers).length) problems.push("review.reviewers names no reviewer — remove `review`, or declare one");
  for (const [name, command] of Object.entries(reviewers)) {
    if (!REVIEWER_NAME.test(name)) problems.push(`review.reviewers has ${JSON.stringify(name)} — name a model vendor in lowercase, like codex`);
    if (!Array.isArray(command) || !command[0] || command.some((part) => typeof part !== "string" || part.includes("\0"))) {
      problems.push(`review.reviewers.${name} must be a command as a list of strings without NUL`);
    }
  }
  return problems;
}

/**
 * The findings a review states, or `problem` when it is not in the form the prompt asked for.
 *
 * The count at the end is what tells a review with nothing to say from one cut short, or from a
 * refusal: silence is never read as approval.
 */
export function readReview(text, round) {
  const lines = outsideFences(text.split(/\r?\n/));
  const verdicts = lines.map((line) => /^\W*Verdict:\W*(\d+) findings?\b/i.exec(line)?.[1]).filter((n) => n !== undefined);
  if (verdicts.length !== 1) return { problem: "it has no single `Verdict: N findings` line" };
  const findings = [];
  for (const line of lines) {
    const id = /^#{1,6}\W+(R\d+-\d+)\b/.exec(line)?.[1];
    if (!id) continue;
    const severity = /^#{1,6}\W+R\d+-\d+\W+(critical|high|medium|low)\b/i.exec(line)?.[1].toLowerCase();
    if (id !== `R${round}-${findings.length + 1}`) return { problem: `finding ${id} is out of order; R${round}-${findings.length + 1} was expected` };
    if (!severity) return { problem: `finding ${id} has no severity` };
    findings.push({ id, severity });
  }
  if (findings.length !== Number(verdicts[0])) return { problem: `its verdict counts ${verdicts[0]} findings and it lists ${findings.length}` };
  return { findings };
}

/** The reviews that count, oldest first. */
export const passingReviews = (records) => records.filter((item) => item?.phase === "review" && item.exitCode === 0);

/** Every way a closed task falls short of the review it asked for, in sentences. */
export function closureProblems(id, text, records) {
  const runs = passingReviews(records);
  const again = `node ${scriptsPath("harness-review.mjs")} ${id} --author=<who wrote it>`;
  if (!runs.length) return [`closure needs a passing independent review — set the task back to \`doing\` and run \`${again}\``];
  const problems = [];
  if (runs.length > MAX_ROUNDS) problems.push(`records ${runs.length} reviews, and there are at most ${MAX_ROUNDS} rounds`);

  const answers = new Map();
  for (const line of outsideFences(section(text, "Review") ?? [])) {
    const [, finding, verdict, rest] = /^\s*-\s*\W*(R\d+-\d+)\W+(fixed|rejected)\b[\s·|:*—–-]*(.*)$/i.exec(line) ?? [];
    if (finding) answers.set(finding, [...(answers.get(finding) ?? []), { verdict: verdict.toLowerCase(), why: rest.trim() }]);
  }
  const rounds = runs.map((run, i) => {
    const name = reviewName(id, i + 1);
    const path = join(ROOT, name);
    if (!run.reviewer || run.reviewer === run.author) problems.push(`round ${i + 1} was reviewed by its author`);
    if (!existsSync(path) || fileHash(path) !== run.hash) {
      problems.push(`${name} is not the review that was recorded — restore it from version control`);
      return { ...run, findings: [] };
    }
    const { findings, problem } = readReview(readFileSync(path, "utf8"), i + 1);
    if (problem) problems.push(`${name} cannot be read: ${problem}`);
    return { ...run, findings: findings ?? [] };
  });
  const intact = !problems.length;
  const all = rounds.flatMap((round) => round.findings);
  for (const finding of all) {
    const given = answers.get(finding.id) ?? [];
    if (!given.length) problems.push(`finding ${finding.id} has no answer — add \`- ${finding.id} · fixed\` or \`- ${finding.id} · rejected · <reason>\` to \`## Review\``);
    else if (given.length > 1) problems.push(`finding ${finding.id} is answered ${given.length} times`);
    else if (given[0].verdict === "rejected" && (!/\p{L}/u.test(given[0].why) || /^(pending|\.\.\.|<)/i.test(given[0].why))) problems.push(`finding ${finding.id} is rejected without a reason`);
  }
  if (intact) {
    for (const finding of answers.keys()) {
      if (!all.some((one) => one.id === finding)) problems.push(`\`## Review\` answers ${finding}, which no review reported`);
    }
  }

  const fixed = (finding) => answers.get(finding.id)?.[0].verdict === "fixed";
  const [first, second] = rounds;
  if (!second && first.findings.some(severe)) {
    problems.push(`the review found something critical or high, so a second round has to read the fixes — run \`${again}\``);
  } else if (second && first.code === second.code) {
    for (const finding of first.findings.filter((one) => severe(one) && fixed(one))) {
      problems.push(`finding ${finding.id} is marked fixed, but the second round read the same code as the first`);
    }
  }
  const last = rounds.at(-1);
  const final = records.findLast((item) => item?.phase === "final")?.code;
  if (final && last.code !== final && !last.findings.some(fixed) && !(!second && first.findings.some(severe))) {
    problems.push("code changed after the last review, which asked for no change — review it again, or undo it");
  }
  return problems;
}
