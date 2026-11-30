import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadIgnoreMatcher, makeIgnoreMatcher, parseIgnoreRules } from "../src/gitignore.js";

describe("parseIgnoreRules", () => {
  it("skips blanks and comments, and strips a negation marker", () => {
    const rules = parseIgnoreRules("# a comment\n\nvendor/\n!vendor/keep\n");
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({ negated: false, anchored: false, segments: ["vendor"] });
    expect(rules[1]).toMatchObject({ negated: true, anchored: true });
  });

  it("marks leading-slash and internal-slash patterns as anchored", () => {
    const rules = parseIgnoreRules("/build\nimages/usedparts\nnode_modules\n");
    expect(rules[0]).toMatchObject({ anchored: true, segments: ["build"] });
    expect(rules[1]).toMatchObject({ anchored: true, segments: ["images", "usedparts"] });
    expect(rules[2]).toMatchObject({ anchored: false, segments: ["node_modules"] });
  });
});

describe("IgnoreMatcher.ignoresDir", () => {
  const matcher = makeIgnoreMatcher(
    parseIgnoreRules(
      ["node_modules", "libphonenumber/", "/build", "images/usedparts", "*cache", "!keepme"].join(
        "\n",
      ),
    ),
  );

  it("ignores a named directory at any depth", () => {
    expect(matcher.ignoresDir("node_modules")).toBe(true);
    expect(matcher.ignoresDir("src/node_modules")).toBe(true);
    expect(matcher.ignoresDir("libphonenumber")).toBe(true);
  });

  it("anchors a leading-slash pattern to the repo root", () => {
    expect(matcher.ignoresDir("build")).toBe(true);
    expect(matcher.ignoresDir("src/build")).toBe(false); // not at root
  });

  it("matches an internal-slash path from the root", () => {
    expect(matcher.ignoresDir("images/usedparts")).toBe(true);
    expect(matcher.ignoresDir("usedparts")).toBe(false);
  });

  it("supports a simple glob segment", () => {
    expect(matcher.ignoresDir("buildcache")).toBe(true); // matches *cache
    expect(matcher.ignoresDir("cacheable")).toBe(false); // does not end in "cache"
  });

  it("does not ignore an unmatched directory", () => {
    expect(matcher.ignoresDir("src")).toBe(false);
  });

  it("lets a later negation re-include a directory", () => {
    const m = makeIgnoreMatcher(parseIgnoreRules("libs\n!libs/keepme\n"));
    expect(m.ignoresDir("libs")).toBe(true);
    expect(m.ignoresDir("libs/keepme")).toBe(false);
  });
});

describe("loadIgnoreMatcher", () => {
  it("reads .gitignore and .knowstoneignore from the repo root", () => {
    const root = mkdtempSync(join(tmpdir(), "knowstone-ignore-"));
    try {
      writeFileSync(join(root, ".gitignore"), "vendor/\n", "utf8");
      writeFileSync(join(root, ".knowstoneignore"), "scratch/\n", "utf8");
      const m = loadIgnoreMatcher(root);
      expect(m.ignoresDir("vendor")).toBe(true);
      expect(m.ignoresDir("scratch")).toBe(true);
      expect(m.ignoresDir("src")).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("contributes no rules when the files are absent", () => {
    const root = mkdtempSync(join(tmpdir(), "knowstone-ignore-"));
    try {
      expect(loadIgnoreMatcher(root).ignoresDir("anything")).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
