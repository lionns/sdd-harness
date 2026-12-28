/** The one way a run is added to `docs/evidence/<task>.json`, whichever script made it (D-034). */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, docsPath } from "./harness.mjs";

export const evidenceName = (taskId) => docsPath(`evidence/${taskId}.json`);

/** What is recorded for a task so far. Throws when the file is there and is not a list. */
export function readEvidence(taskId) {
  const path = join(ROOT, evidenceName(taskId));
  try {
    const records = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
    if (!Array.isArray(records)) throw new Error("expected an array");
    return records;
  } catch (error) {
    throw new Error(`cannot append to ${path}: ${error.message}`);
  }
}

/**
 * Appends entries to a task's evidence, or throws saying why it could not.
 *
 * Two recorders may finish together, and the later write must not erase the other's failure. The lock
 * is held only to read, append, and replace, so one older than that was left by a killed process.
 */
export function appendEvidence(taskId, entries) {
  const record = evidenceName(taskId);
  const path = join(ROOT, record);
  mkdirSync(join(ROOT, docsPath("evidence")), { recursive: true });
  const lock = `${path}.lock`;
  const giveUp = Date.now() + 15_000;
  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (error) {
      if (error.code !== "EEXIST" && error.code !== "EPERM") throw new Error(`cannot write ${record}: ${error.message}`);
      if (Date.now() > giveUp) throw new Error(`${record}.lock is in the way; delete it if no other check is running`);
      const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 10_000) rmSync(lock, { force: true });
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    writeFileSync(`${path}.tmp`, `${JSON.stringify([...readEvidence(taskId), ...entries], null, 2)}\n`);
    renameSync(`${path}.tmp`, path);
  } finally {
    rmSync(lock, { force: true });
  }
}
