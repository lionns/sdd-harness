#!/usr/bin/env node
/**
 * Generates `harness.lock`, the hash manifest of the vendored governance surface (D-033).
 *
 * Run it in the repository that owns the harness, in the same commit that changes governance: the
 * linter reads the lock wherever it finds one, so a stale lock fails here and a drifted copy fails
 * in the repository that installed it. Never copied into a target, like `harness-init.mjs`.
 */
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ROOT, config, fileHash, isEntrypoint, DEFAULT_PATHS } from "./lib/harness.mjs";

/**
 * The governance surface an install vendors into a target, as `[source, installed]`. It mirrors the
 * trees and scripts `harness-init` copies, minus `templates/project`, which a project fills in and
 * owns afterwards. The install-and-verify test is what holds the two lists together.
 */
export const VENDORED = [
  ["docs/sdd", "docs/sdd"],
  ["scripts/lib", "scripts/lib"],
  ["scripts/harness-status.mjs", "scripts/harness-status.mjs"],
  ["scripts/harness-lint.mjs", "scripts/harness-lint.mjs"],
  ["scripts/harness-evidence.mjs", "scripts/harness-evidence.mjs"],
  ["scripts/harness-review.mjs", "scripts/harness-review.mjs"],
  ["pilot", "pilot"],
  ["templates/githooks", ".githooks"],
  ["templates/agents/hooks", ".agents/hooks"],
  ["templates/claude/settings.json", ".claude/settings.json"],
  ["templates/codex", ".codex"],
  ["templates/antigravity/hooks.json", ".agents/hooks.json"],
  // One source, two places: Claude Code reads only the first, the other agents the second (D-043).
  ["templates/skills", ".claude/skills"],
  ["templates/skills", ".agents/skills"],
];

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);

/** Where one vendored path lands in a target that names its docs and scripts directories (D-038). */
export function installedPath(to, target = DEFAULT_PATHS) {
  const [head, ...rest] = to.split("/");
  const renamed = head === "docs" ? target.docs : head === "scripts" ? target.scripts : head;
  return [renamed, ...rest].join("/");
}

/**
 * Every installed path, keyed as the target sees it rather than as this repository stores it.
 *
 * Keys are `/`-separated on every platform: the lock is committed and read wherever it lands, and
 * a manifest generated on Windows must verify on macOS (T-022). `target` names the target's docs
 * and scripts directories; the hashes do not change, because the files are copied verbatim.
 */
export function manifest(root = ROOT, target = DEFAULT_PATHS) {
  const files = {};
  for (const [from, vendored] of VENDORED) {
    const to = installedPath(vendored, target);
    const source = join(root, from);
    const paths = statSync(source).isFile() ? [source] : walk(source);
    for (const path of paths) {
      const inside = relative(source, path).split(sep).join("/");
      files[inside ? `${to}/${inside}` : to] = fileHash(path);
    }
  }
  return { harness: config(root).harness, source: config(root).project, algorithm: "sha256", files };
}

// isEntrypoint, not a URL comparison: percent-encoding and symlinked paths are the bug D-011 fixed.
if (isEntrypoint(import.meta.url)) {
  const lock = manifest();
  writeFileSync(join(ROOT, "harness.lock"), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`harness-manifest: ${Object.keys(lock.files).length} file(s) pinned at ${lock.harness}`);
}
