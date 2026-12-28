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
  const lines = outsideFences(text.split(/\r?\n/)).filter((line) => line.trim());
  const verdicts = lines.filter((line) => /^\W*Verdict:/i.test(line));
  if (verdicts.length !== 1) return { problem: "it has no single `Verdict: N findings` line" };
  if (/^\W*Verdict:\W*incomplete\b/i.test(verdicts[0])) return { problem: "the reviewer calls it incomplete" };
  const total = /^\W*Verdict:\W*(\d+) findings?\W*$/i.exec(verdicts[0])?.[1];
  if (total === undefined) return { problem: "its `Verdict:` line does not count the findings" };
  // What follows the verdict may take it back.
  if (text.trimEnd().split(/\r?\n/).at(-1) !== verdicts[0]) return { problem: "it does not end with its `Verdict:` line" };
  const findings = [];
  for (const line of lines) {
    const id = /^#{1,6}\W+(R\d+-\d+)\b/.exec(line)?.[1];
    if (!id) continue;
    const severity = /^#{1,6}\W+R\d+-\d+\W+(critical|high|medium|low)\b/i.exec(line)?.[1].toLowerCase();
    if (id !== `R${round}-${findings.length + 1}`) return { problem: `finding ${id} is out of order; R${round}-${findings.length + 1} was expected` };
    if (!severity) return { problem: `finding ${id} has no severity` };
    const rest = /^#{1,6}\W+R\d+-\d+\W+[a-z]+\W*?[·|:—–-]\s*(.*)$/i.exec(line)?.[1] ?? "";
    const [location, ...issue] = rest.split(/\s[·|—–-](?=\s)/);
    if (!/[\p{L}\p{N}]/u.test(location) || !/\p{L}/u.test(issue.join(" "))) return { problem: `finding ${id} does not say where and what is wrong` };
    findings.push({ id, severity });
  }
  if (findings.length !== Number(total)) return { problem: `its verdict counts ${total} findings and it lists ${findings.length}` };
  return { findings };
}

/** The reviews that count, oldest first. */
export const passingReviews = (records) => records.filter((item) => item?.phase === "review" && item.exitCode === 0);

/** The answers a task gives under `## Review`, by finding. */
function answersIn(text) {
  const answers = new Map();
  let open = null; // The answer an indented line goes on with.
  for (const line of outsideFences(section(text, "Review") ?? [])) {
    const [, finding, verdict, rest] = /^\s*-\s*\W*(R\d+-\d+)\W+(fixed|rejected)\b[\s·|:*—–-]*(.*)$/i.exec(line) ?? [];
    if (finding) {
      open = { verdict: verdict.toLowerCase(), why: rest.trim() };
      answers.set(finding, [...(answers.get(finding) ?? []), open]);
    } else if (open && /^\s+\S/.test(line)) open.why = `${open.why} ${line.trim().replace(/\s+/g, " ")}`.trim();
    else open = null;
  }
  return answers;
}

/** An answer as the second round is recorded to have read it. How a fix is described may change later. */
const asRead = ({ verdict, why }) => (verdict === "rejected" ? `rejected: ${why.replace(/\s+/g, " ")}` : verdict);

/** What is missing from the answers to `findings`, in sentences. */
function answerProblems(findings, answers) {
  const problems = [];
  for (const { id } of findings) {
    const given = answers.get(id) ?? [];
    if (!given.length) problems.push(`finding ${id} has no answer — add \`- ${id} · fixed\` or \`- ${id} · rejected · <reason>\` to \`## Review\``);
    else if (given.length > 1) problems.push(`finding ${id} is answered ${given.length} times`);
    else if (given[0].verdict === "rejected" && (!/\p{L}/u.test(given[0].why) || /^(pending|\.\.\.|<)/i.test(given[0].why))) problems.push(`finding ${id} is rejected without a reason`);
  }
  return problems;
}

/** The findings of a recorded round, or what is wrong with the file that should hold them. */
function recordedFindings(id, run, round) {
  const name = reviewName(id, round);
  const path = join(ROOT, name);
  if (!existsSync(path) || fileHash(path) !== run.hash) return { problem: `${name} is not the review that was recorded — restore it from version control` };
  const { findings, problem } = readReview(readFileSync(path, "utf8"), round);
  return problem ? { problem: `${name} cannot be read: ${problem}` } : { findings };
}

/**
 * What a second round is shown of the first: the verdict on each finding, or why it cannot start.
 * An answer given after the last round is one no reviewer has seen.
 */
export function firstAnswers(id, text, run) {
  const { findings, problem } = recordedFindings(id, run, 1);
  if (problem) return { problems: [problem] };
  const answers = answersIn(text);
  const problems = answerProblems(findings, answers);
  if (problems.length) return { problems };
  return {
    answers: Object.fromEntries(findings.map((one) => [one.id, asRead(answers.get(one.id)[0])])),
    /** The serious findings said to be fixed, for which the code has to have changed. */
    fixed: findings.filter((one) => severe(one) && answers.get(one.id)[0].verdict === "fixed").map((one) => one.id),
  };
}

/**
 * Every way a closed task falls short of the review it asked for, in sentences. `current` is the code
 * in the working tree while the closure is new, and undefined once it is history.
 */
export function closureProblems(id, text, records, current) {
  const runs = passingReviews(records);
  const again = `node ${scriptsPath("harness-review.mjs")} ${id} --author=<who wrote it>`;
  if (!runs.length) return [`closure needs a passing independent review — set the task back to \`doing\` and run \`${again}\``];
  const problems = [];
  if (runs.length > MAX_ROUNDS) problems.push(`records ${runs.length} reviews, and there are at most ${MAX_ROUNDS} rounds`);

  const answers = answersIn(text);
  const rounds = runs.map((run, i) => {
    if (!run.reviewer || run.reviewer === run.author) problems.push(`round ${i + 1} was reviewed by its author`);
    const { findings, problem } = recordedFindings(id, run, i + 1);
    if (problem) problems.push(problem);
    return { ...run, findings: findings ?? [] };
  });
  const intact = !problems.length;
  const all = rounds.flatMap((round) => round.findings);
  problems.push(...answerProblems(all, answers));
  if (intact) {
    for (const finding of answers.keys()) {
      if (!all.some((one) => one.id === finding)) problems.push(`\`## Review\` answers ${finding}, which no review reported`);
    }
  }

  const fixed = (finding) => answers.get(finding.id)?.[0].verdict === "fixed";
  const [first, second] = rounds;
  const owed = !second && first.findings.some(severe);
  if (owed) problems.push(`the review found something critical or high, so a second round has to read the fixes — run \`${again}\``);
  if (second) {
    for (const finding of first.findings) {
      const read = second.answers?.[finding.id];
      const given = answers.get(finding.id)?.[0];
      const was = read?.split(":")[0];
      if (read && given && was !== given.verdict) problems.push(`finding ${finding.id} was ${was} when the second round read it, and is ${given.verdict} now — nobody reviewed that`);
      else if (read && given && read !== asRead(given)) problems.push(`finding ${finding.id} was rejected for another reason when the second round read it — nobody reviewed this one`);
      else if (severe(finding) && fixed(finding) && (first.change && second.change ? first.change === second.change : first.code === second.code)) {
        problems.push(`finding ${finding.id} is marked fixed, but the second round read the same code as the first`);
      }
    }
  }
  const last = rounds.at(-1);
  const final = current ?? records.findLast((item) => item?.phase === "final")?.code;
  if (final && last.code !== final && !last.findings.some(fixed) && !owed) {
    problems.push("code changed after the last review, which asked for no change — review it again, or undo it");
  }
  return problems;
}
