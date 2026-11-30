# Knowstone

Local-first **verified memory** for Claude Code. Knowstone remembers your project's
hard-won facts, and refuses to repeat them once the code they came from has changed.

[![License: MIT](https://img.shields.io/badge/licence-MIT-green.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/usama-hafeez/knowstone?sort=semver)](https://github.com/usama-hafeez/knowstone/releases)
[![Node](https://img.shields.io/badge/node-20%2B-brightgreen.svg)](https://nodejs.org)
[![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-blue.svg)](#)

![Knowstone demo: record a verified finding, change the code it depends on, then watch Knowstone hold the now-stale fact back for re-verification instead of serving it](plugins/knowstone/assets/demo.svg)

> A replay of the real Knowstone CLI. Record a finding, edit the code it was bound to, and
> the finding is withheld as "needs re-verify" rather than served as fact.

## The problem

Claude Code is good at reading your codebase, but it does not remember what you and it
worked out last week. So every session re-derives the same things: why a function is written
the odd way it is, what a 429 from a particular API really means, which "obvious"
refactor was tried before and broke something.

You could write those conclusions down, and some memory plugins let you. But a plain note
has no idea whether it is still true. Code moves. The note stays. Weeks later Claude reads
"AcmePay 429 means rate limiting, retry with backoff", acts on it with full confidence, and
ships a bug, because the code that made that note true was rewritten and nobody told the note.

The dangerous failure is not forgetting. It is **remembering something that has quietly
become wrong.** A memory you cannot trust is worse than no memory, because you stop checking.

## What Knowstone does

Knowstone is a trust layer over project knowledge. You record a finding once. Knowstone binds
it to a hash of the exact code it depends on. On later sessions it places the **still-current**
findings straight into Claude's context, and the moment any of that code changes it
**withholds** the affected finding and asks for re-verification instead of serving it.

The guarantee is deliberately narrow and strong:

> Knowstone never hands Claude a finding whose code has moved. If the evidence changed, the
> finding is held for a human to re-confirm, not quietly reused.

That guarantee is tested: see [`plugins/knowstone/benchmarks/RESULTS.md`](./plugins/knowstone/benchmarks/RESULTS.md)
(**0 stale serves**).

### Does it change Claude's answer?

![Two real Claude Code sessions answering the same question. Without Knowstone, Claude reasons generically toward a retry path that is wrong for this API. With Knowstone's card in context, Claude cites the verified provider-specific finding and rules a retry out as futile.](plugins/knowstone/assets/demo-answer.svg)

Two real Claude Code sessions: same question, same model, same repo, with the code left
neutral so the answer cannot be read off the file. With the card in context, Claude cited the
verified provider-specific finding and ruled a retry out as futile. Without it, Claude
reasoned generically toward a retry path that would be wrong for that API.

## How it works

Knowstone has four moving parts, all of them small local scripts. None of the real work
happens in model tokens.

1. **`knowstone:map`** indexes the repo once into a small local cache: structure, routes
   (PHP/Laravel, Express, NestJS), DB tables (SQL and Laravel migrations) and npm scripts.
   It is read-only; it never writes to your project.

2. **`knowstone:note`** records a verified finding and binds it to the **dependency cone** of
   the files it came from: those files *and the files they import*. Knowstone hashes that whole
   cone. The finding is now tied to the precise slice of code it depends on, not just one file.

3. **The session card** runs at the start of every session (a `SessionStart` hook). It puts
   the still-current findings directly into Claude's context, and only counts the stale ones
   ("1 finding held for re-verify") instead of showing them. It is static and prompt-cache
   safe.

4. **`knowstone:recall`** returns findings on demand, each stamped with a freshness status:
   - **FRESH**, the bound code is unchanged, safe to rely on.
   - **NEEDS RE-VERIFY**, a file in the cone changed, so the finding is withheld. Re-check it
     against the current code and record a fresh note if it still holds; the old one stays in
     history.
   - **UNKNOWN**, Knowstone could not parse something (for example an unresolved import), so it
     says "go and look" rather than guess.

Change any file in a finding's cone and its hash no longer matches, so the finding flips from
FRESH to NEEDS RE-VERIFY automatically. Nothing to remember to invalidate.

## Install

On Claude Code 2.1.275 or later:

```
/plugin marketplace add usama-hafeez/knowstone
/plugin install knowstone@knowstone
```

Requires Node.js 20 or later on your PATH (the skills and the card run small Node scripts).
There are no other runtime dependencies, and nothing is compiled on your machine, the plugin
ships its built output.

## Using it

A typical loop:

```
# once per project, build the index
knowstone:map

# record something you just worked out, bound to the code that proves it
knowstone:note "AcmePay returns 429 for permanent quota exhaustion, not rate limiting.
                Do not retry; surface as a hard decline." --evidence src/acmepay.ts

# later, in any session, see what still holds
knowstone:recall
```

From then on, every new session starts with the still-current findings already in context, so
Claude has your verified knowledge without having to go looking for it. When you change the
code behind a finding, it drops out of the card and shows up under "needs re-verify" in
`recall`, waiting for you to confirm or replace it.

## Commands

| Command            | What it does                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `knowstone:map`    | Build or refresh the local index of structure, DB schema, routes and scripts         |
| `knowstone:note`   | Record a verified finding, bound to the code it depends on                           |
| `knowstone:recall` | Retrieve findings; stale ones are shown as "needs re-verify", never served as fact  |

## Your data and privacy

- **Local-first.** Knowstone makes no network calls and sends nothing to any external service.
  No embedding API, no cloud, no telemetry.
- **Read-only against your code.** It reads files to hash them and extract structure; it never
  writes to your project.
- **Secret-safe.** Before storing any finding it runs a secret scan (entropy plus known key
  patterns plus `.env`/key filenames) and refuses to store anything that looks like a credential.
- **Where it lives.** Findings are stored under your Claude config directory at `plugins/data/`
  (the value of `CLAUDE_PLUGIN_DATA`), keyed per project, as plain JSON you can inspect.

## Uninstall and forget

```
/plugin uninstall knowstone@knowstone
```

Uninstalling stops the plugin but leaves your recorded findings on disk. To **forget**
everything Knowstone stored, also delete its data folder (named `knowstone`) under your Claude
config directory's `plugins/data/`.

## What is proven, and what is not

- **Proven:** the trust guarantee. Knowstone does not serve a finding once its code has changed
  (0 stale serves; see the benchmark results).
- **Not claimed:** any token or cost saving. That figure is unmeasured, and no such number is
  stated anywhere in this project. If a saving is ever claimed here, it will trace to a run in
  [`plugins/knowstone/benchmarks/`](./plugins/knowstone/benchmarks/).

## Contributing

Contributions are very welcome, this is an open project.

- **Found a bug or something stale-serving?** Open an [issue](https://github.com/usama-hafeez/knowstone/issues).
- **Have an idea or a question?** Start a [discussion](https://github.com/usama-hafeez/knowstone/discussions).
- **Want to send a change?** Open a pull request. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for
  the dev setup, the checks to run, and the one rule that trips people up (rebuild and commit
  `dist/`). Please also read the [Code of Conduct](./CODE_OF_CONDUCT.md).

To work on it locally:

```bash
cd plugins/knowstone
npm install
npm run build
npm run typecheck && npm run lint && npm run format:check && npm test
```

## Security

Found a vulnerability? Please follow [`SECURITY.md`](./SECURITY.md) rather than opening a public
issue.

## Project layout

```
knowstone/
├── .claude-plugin/marketplace.json   # marketplace listing (name: knowstone)
├── plugins/knowstone/                # the plugin itself (ships its built dist/)
│   ├── src/  skills/  hooks/  dist/
│   ├── benchmarks/                   # correctness + A/B harnesses and results
│   └── assets/                       # icon and demos
├── research/                         # early market/architecture research
└── PLAN.md                           # phased development plan
```

> Historical note: the `research/` folder was written under the earlier working name
> "Keystone". The project ships as **Knowstone** (the name "keystone" was already taken in the
> ecosystem). Same project.

## Licence

MIT © usama-hafeez. See [`LICENSE`](./LICENSE).
