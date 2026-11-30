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

## Contents

- [The problem](#the-problem)
- [What Knowstone does](#what-knowstone-does)
- [How it works](#how-it-works)
- [A worked example](#a-worked-example)
- [What is worth recording](#what-is-worth-recording)
- [Install](#install)
- [Commands](#commands)
- [Your data and privacy](#your-data-and-privacy)
- [Scope and limitations](#scope-and-limitations)
- [FAQ](#faq)
- [Uninstall and forget](#uninstall-and-forget)
- [What is proven, and what is not](#what-is-proven-and-what-is-not)
- [Contributing](#contributing)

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
   It is read-only; it never writes to your project. It skips the folders your repo already
   ignores (directory entries in the root `.gitignore` and an optional `.knowstoneignore`), plus
   `node_modules`, `vendor` and the like, so vendored libraries stay out of the index.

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

### The dependency cone

When you record a finding you point it at the file or files that prove it (its *evidence*).
Knowstone does not just hash those files; it follows their imports and hashes that whole set,
the **dependency cone**. So a finding about a function that calls a helper is bound to both the
function's file and the helper's, and it goes stale if *either* changes. (For TypeScript and
JavaScript the import graph is followed; for other languages a finding currently binds to the
named evidence file itself, see [Scope and limitations](#scope-and-limitations).)

### The freshness check

On every `recall` and every session card, Knowstone re-hashes each finding's cone and compares
it to the hash stored when you recorded the finding. Same hash means **FRESH**. Any difference
means the code moved, so the finding is withheld as **NEEDS RE-VERIFY**. There is no clock, no
LLM, and nothing to invalidate by hand: freshness is purely "is the code this depends on
byte-for-byte what it was when a human verified it?" That determinism is the whole point, it is
why the guarantee can be tested and trusted.

## A worked example

```
# once per project, build the index
$ knowstone:map
Mapped ~/acme-payments
  3 source files (ts 3); 2 routes, 0 DB tables, 3 npm scripts

# record something you just worked out, bound to the code that proves it
$ knowstone:note "AcmePay returns 429 for permanent quota exhaustion, not rate limiting.
                  Do not retry; surface as a hard decline." --evidence src/acmepay.ts
Recorded finding [b6fe8fd] bound to 2 evidence file(s). Status: FRESH.

# later, in any session, see what still holds
$ knowstone:recall
FRESH, safe to use (1):
  [b6fe8fd] AcmePay returns 429 for permanent quota exhaustion, not rate limiting. ...

# a teammate edits the file the finding was bound to...
# now the same recall withholds it instead of serving it
$ knowstone:recall
FRESH, safe to use (0):
NEEDS RE-VERIFY (1):
  [b6fe8fd] AcmePay returns 429 for permanent quota exhaustion, not rate limiting. ...
      STALE: evidence changed: src/acmepay.ts
```

From then on, every new session starts with the still-current findings already in context, so
Claude has your verified knowledge without having to go looking for it. When you change the
code behind a finding, it drops out of the card and shows up under "needs re-verify",
waiting for you to confirm or replace it.

## What is worth recording

Knowstone earns its keep on knowledge that is expensive to re-derive, or impossible to read
off the code at all. In testing, that is exactly where it changes an answer or saves real work;
on facts a quick read already reveals, a capable agent finds them on its own.

**Good findings:**

- External facts the code cannot tell you: a provider's real behaviour, an API quirk, a
  business rule.
- Buried conclusions: a behaviour gated deep inside a large file, or a cross-file interaction
  that takes a lot of reading to piece together.
- "Looks wrong but is intentional" decisions, together with the reason.
- A bug's root cause, bound to the code that caused it.

**Less useful:**

- Facts a quick read already reveals (a one-line constant, a rule the code comments itself).
  Claude can derive those without help.

Rule of thumb: if you would have to *explain* it to a new teammate rather than point at an
obvious line, it is worth a note.

## Install

On Claude Code 2.1.275 or later:

```
/plugin marketplace add usama-hafeez/knowstone
/plugin install knowstone@knowstone
```

Requires Node.js 20 or later on your PATH (the skills and the card run small Node scripts).
There are no other runtime dependencies, and nothing is compiled on your machine, the plugin
ships its built output.

## Commands

| Command            | What it does                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `knowstone:map`    | Build or refresh the local index of structure, DB schema, routes and scripts         |
| `knowstone:note`   | Record a verified finding, bound to the code it depends on                           |
| `knowstone:recall` | Retrieve findings; stale ones are shown as "needs re-verify", never served as fact  |

## Your data and privacy

- **Local-first.** Knowstone makes no network calls and sends nothing to any external service.
  No embedding API, no cloud, no telemetry.
- **No LLM.** Indexing and the freshness check are plain deterministic code. No model is
  involved in deciding whether a finding is still valid.
- **Read-only against your code.** It reads files to hash them and extract structure; it never
  writes to your project.
- **Secret-safe.** Before storing any finding it runs a secret scan (entropy plus known key
  patterns plus `.env`/key filenames) and refuses to store anything that looks like a credential.
- **Where it lives.** Findings are stored under your Claude config directory at `plugins/data/`
  (the value of `CLAUDE_PLUGIN_DATA`), keyed per project, as plain JSON you can inspect.

## Scope and limitations

Knowstone is deliberately small, and it helps to know where its edges are.

- **It stores discrete findings, not a knowledge graph.** There are no embeddings, no vector
  store, and no graph database. It will not answer "how does X connect to Y across the repo";
  it answers "what have we verified, and is it still true?"
- **Structure extraction is framework-oriented.** Routes, DB tables and scripts are detected for
  a few stacks (PHP/Laravel, Express, NestJS, SQL and Laravel migrations). On plain procedural
  code the structural map is thin, and the *findings* feature is where the value is.
- **It honours the root `.gitignore`, but not everything git does.** The map skips directory
  entries from the root `.gitignore` and `.knowstoneignore` (which keeps vendored and
  dependency folders out), but it does not read nested `.gitignore` files or apply file-level
  patterns.
- **Findings are per project and per machine.** They do not sync across machines or teammates,
  and they do not travel with a fresh clone.
- **Cones are coarser outside TypeScript and JavaScript.** The import graph is followed for
  TS/JS; for other languages a finding binds to the named evidence file only.

## FAQ

**Does my code leave my machine?** No. Knowstone makes no network calls at all, and uses no LLM
or embedding API.

**Does it use AI to decide what is stale?** No. Freshness is a deterministic content-hash
comparison. The same inputs always give the same answer, which is what makes the guarantee
testable.

**Will it slow down my sessions?** `map` is a one-off (re-run it when the structure changes).
The session card is a small piece of static text added once at session start.

**What languages does it work with?** You can record a finding against any file. Automatic
structure, route and schema extraction is tuned for a few stacks (see
[Scope and limitations](#scope-and-limitations)), and import-graph cones are followed for
TypeScript and JavaScript today.

**What happens on a new machine or a fresh clone?** Findings are stored per machine, so you
start fresh. Nothing is hidden inside the repo.

**Does it ever update a finding automatically?** No, and that is deliberate. When the code
changes it withholds the finding for a human to re-confirm, rather than guessing a new version
that might be wrong.

**How is this different from a code knowledge-graph tool?** Those auto-extract a structural map
of your whole codebase so an agent can query it instead of grepping. Knowstone does a different
job: it keeps a small set of human-verified conclusions and guarantees it will not serve one
once its code has changed. A trust layer over what you have learned, not a map of the code.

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
