# Changelog

All notable changes to Knowstone are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-11-30

### Changed

- **`knowstone:map` now honours `.gitignore`.** The indexer skips the directory entries in the
  repo root's `.gitignore` (and an optional `.knowstoneignore`), so vendored and dependency
  folders a repo lists by name, not just `node_modules`/`vendor`, stay out of the index. On a
  large legacy codebase this cut the indexed file count by about 88% (from ~6,000 to ~730),
  leaving the application's own source. The match is deliberately conservative (directory
  entries only, no nested `.gitignore`, no file-level patterns) so it never drops real source;
  pass `respectGitignore: false` to restore the old walk.

### Notes

- The internal engine version (`KNOWSTONE_VERSION`) stays at `0.1.0`. This release does not
  change how a finding's code is hashed or compared, so findings recorded under 0.1.0 stay
  valid and are not forced to re-verify after upgrading.

## [0.1.0] - 2026-11-30

First public release.

### Added

- **Freshness engine** — file hashing, a Merkle tree over the repo, import-graph extraction
  and cone hashing, with a fixed check order that withholds a fact once its code changes.
  Works on git and no-git repositories.
- **Storage + secret guard** — a versioned, file-based local store with corruption recovery,
  per-project isolation, and a secret scan that refuses to store anything resembling a
  credential.
- **Indexer + extractors** — structure, routes (PHP/Laravel, Express, NestJS), DB tables
  (SQL and Laravel migrations) and npm scripts; incremental re-extraction via the Merkle
  diff.
- **Skills** — `knowstone:map`, `knowstone:note`, `knowstone:recall`.
- **Session card** — a SessionStart hook that places the still-current findings into context
  and withholds (only counts) any whose code has changed. Static and prompt-cache-safe.
- **Hardening** — degradation paths, size caps, structured JSONL logging of every freshness
  decision, and cross-OS path handling.
- **Benchmark** — a free adversarial correctness harness (CI-gated) and an A/B harness over
  the real Claude Code CLI. Result: **0 stale serves**; see `benchmarks/RESULTS.md`.
- **Packaging** — the compiled `dist/` is shipped so a fresh install needs no build step; CI
  verifies it stays in sync with `src/`.
- **Listing icon and demos** — a marketplace icon, plus two demos built from real output: an
  animated CLI loop and a with/without "does it change the answer?" comparison.

### Claims

- **Proven:** the trust guarantee — Knowstone does not serve a finding once its code has
  changed.
- **Not claimed:** any token or cost saving. That remains unmeasured and no such figure is
  stated anywhere in this project.
