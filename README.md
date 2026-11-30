# custom-claude-plugins

A small marketplace of Claude Code plugins. First and current plugin: **Knowstone**.

> Note: the research in `research/` was written under the earlier working name
> "Keystone". The plugin ships as **Knowstone** (the ecosystem name "keystone" is already
> taken by KeystoneJS). Same product, final name.

## Knowstone

A local-first "verified memory" for Claude Code. It remembers your project's important
facts (bug root causes, architectural decisions, conventions, structure, DB schema) and
stamps each one with a hash of the code it came from. The moment that code changes,
Knowstone holds the fact for **re-verification** instead of letting Claude act on something
that is no longer true.

- Local-first. No external services, no embedding API, no source code leaves your machine.
- Never caches anything that looks like a secret.
- Built to work across languages and frameworks (PHP/Laravel, Node/TypeScript, Python,
  Go, and more), not tied to one stack.

## See it work

![Knowstone demo: record a verified finding, change the code it depends on, then watch Knowstone hold the now-stale fact back for re-verification instead of serving it](plugins/knowstone/assets/demo.svg)

A replay of the real Knowstone CLI. Record a finding, edit the code it was bound to,
and the finding is withheld as "needs re-verify" rather than served as fact.

### Does it change Claude's answer?

![Two real Claude Code sessions answering the same question. Without Knowstone, Claude reasons generically toward a retry path that is wrong for this API. With Knowstone's card in context, Claude cites the verified provider-specific finding and rules a retry out as futile.](plugins/knowstone/assets/demo-answer.svg)

Two real Claude Code sessions: same question, same model, same repo, with the code left
neutral so the answer cannot be read off the file. With the card in context, Claude cited
the verified provider-specific finding and ruled a retry out as futile; without it, it
reasoned generically toward a retry path that would be wrong for that API.

**Status: v0.1.0, installable now from this marketplace.** The freshness engine, storage,
indexer, skills, session card, hardening and benchmark are all built and tested across Linux,
macOS and Windows on Node 20 and 22. The trust guarantee is proven (0 stale serves; see
[`plugins/knowstone/benchmarks/RESULTS.md`](./plugins/knowstone/benchmarks/RESULTS.md)). The
build plan is in [`PLAN.md`](./PLAN.md); the research that led here is in
[`research/`](./research/).

## Repository layout

```
custom-claude-plugins/
├── .claude-plugin/marketplace.json   # marketplace listing
├── plugins/
│   └── knowstone/                     # the Knowstone plugin (ships its built dist/)
├── research/                         # market/competitor/caching research
├── PLAN.md                           # phased development plan
└── README.md
```

## Install

On Claude Code 2.1.275 or later, add the marketplace and install the plugin:

```
/plugin marketplace add usama-hafeez/knowstone
/plugin install knowstone@custom-claude-plugins
```

(`usama-hafeez/knowstone` is the GitHub repository you install from;
`custom-claude-plugins` is the marketplace name it registers under.)

## Licence

MIT © usama-hafeez. See [`LICENSE`](./LICENSE).

