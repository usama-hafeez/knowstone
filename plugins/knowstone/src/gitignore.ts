/**
 * Knowstone — minimal .gitignore / .knowstoneignore support for the indexer walk.
 *
 * This is deliberately NOT a full gitignore implementation. It exists to keep the
 * index clean by skipping dependency and vendor DIRECTORIES that a repo already
 * ignores (node_modules, vendor, and the many ad-hoc library folders a legacy repo
 * lists by name). It is applied only to directories during the walk, never to
 * individual files, and it errs toward UNDER-matching: a line it cannot parse is
 * dropped, so the worst case is a little extra noise in the index, never a real
 * source directory wrongly excluded.
 *
 * Supported per line: blank lines and comments (`#`), negation (`!`), root-anchoring
 * with a leading slash, a directory-only trailing slash, path patterns with internal
 * slashes (anchored to the repo root), and `*` / `?` / `[...]` globs within a path
 * segment. Only the repo root's ignore files are read; nested .gitignore files are
 * not honoured.
 */

import fs from "node:fs";
import path from "node:path";

/** One parsed ignore pattern. */
export interface IgnoreRule {
  /** A `!` pattern that re-includes a path an earlier rule ignored. */
  negated: boolean;
  /** Matched from the repo root (a leading or internal slash), not at any depth. */
  anchored: boolean;
  /** The pattern split on "/", each segment possibly a glob. */
  segments: string[];
}

const GLOB_CHARS = /[*?[]/;

/** Build an anchored regexp for one path segment's glob, caching by pattern. */
const segmentCache = new Map<string, RegExp>();
function segmentRegExp(pattern: string): RegExp {
  let re = segmentCache.get(pattern);
  if (re === undefined) {
    let body = "";
    for (const ch of pattern) {
      if (ch === "*") body += "[^/]*";
      else if (ch === "?") body += "[^/]";
      else if ("[]".includes(ch))
        body += ch; // keep character classes like [0-9]
      else body += ch.replace(/[.+^${}()|\\/-]/g, "\\$&");
    }
    try {
      re = new RegExp(`^${body}$`);
    } catch {
      re = /^\0$/; // an unparseable glob matches nothing (under-match, the safe bias)
    }
    segmentCache.set(pattern, re);
  }
  return re;
}

/** Does one glob segment match one literal path segment? */
function segmentMatches(pattern: string, name: string): boolean {
  if (!GLOB_CHARS.test(pattern)) return pattern === name;
  return segmentRegExp(pattern).test(name);
}

/** Parse the text of an ignore file into rules (exported for tests). */
export function parseIgnoreRules(text: string): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, ""); // drop trailing whitespace
    if (line === "" || line.startsWith("#")) continue;

    let p = line;
    const negated = p.startsWith("!");
    if (negated) p = p.slice(1);
    if (p.endsWith("/")) p = p.slice(0, -1); // directory-only marker; we match dirs anyway

    let anchored = false;
    if (p.startsWith("/")) {
      anchored = true;
      p = p.slice(1);
    }
    if (p.includes("/")) anchored = true;

    const segments = p.split("/").filter((s) => s.length > 0);
    if (segments.length === 0) continue;
    rules.push({ negated, anchored, segments });
  }
  return rules;
}

/** Does one rule match the directory at this repo-relative, forward-slash path? */
function ruleMatchesDir(rule: IgnoreRule, relPath: string): boolean {
  const parts = relPath.split("/");
  if (rule.anchored) {
    // Anchored patterns match from the repo root. A shorter directory than the
    // pattern cannot match; a matching ancestor is skipped before we descend.
    if (parts.length < rule.segments.length) return false;
    for (let i = 0; i < rule.segments.length; i++) {
      if (!segmentMatches(rule.segments[i] as string, parts[i] as string)) return false;
    }
    return true;
  }
  // A non-anchored pattern is a single segment that matches a directory of that
  // name at any depth, so compare it against the basename.
  return segmentMatches(rule.segments[0] as string, parts[parts.length - 1] as string);
}

/** Matches directories against a set of ignore rules (last match wins). */
export interface IgnoreMatcher {
  /** True when the directory at this repo-relative path should be skipped. */
  ignoresDir(relPath: string): boolean;
}

/** Build a matcher from already-parsed rules. */
export function makeIgnoreMatcher(rules: IgnoreRule[]): IgnoreMatcher {
  return {
    ignoresDir(relPath: string): boolean {
      let ignored = false;
      for (const rule of rules) {
        if (ruleMatchesDir(rule, relPath)) ignored = !rule.negated;
      }
      return ignored;
    },
  };
}

/**
 * Read the repo root's ignore files and build a directory matcher. Missing or
 * unreadable files contribute no rules, so a repo with no .gitignore matches nothing.
 * The default file list reads .gitignore first, then .knowstoneignore (so the latter
 * can refine the former, including with negations).
 */
export function loadIgnoreMatcher(
  root: string,
  fileNames: string[] = [".gitignore", ".knowstoneignore"],
): IgnoreMatcher {
  const rules: IgnoreRule[] = [];
  for (const name of fileNames) {
    let text: string;
    try {
      text = fs.readFileSync(path.join(root, name), "utf8");
    } catch {
      continue; // absent or unreadable: contributes nothing
    }
    rules.push(...parseIgnoreRules(text));
  }
  return makeIgnoreMatcher(rules);
}
