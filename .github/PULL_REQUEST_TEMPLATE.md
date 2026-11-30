<!-- Thanks for contributing to Knowstone. Please fill this in so a reviewer can move fast. -->

## What does this change?

<!-- A short description of the problem this solves and how. -->

## Related issue

<!-- e.g. Closes #123. If there is no issue, say why the change is needed. -->

## How did you verify it?

<!-- Commands you ran, tests you added, manual checks. New behaviour needs a test. A change to
freshness or invalidation needs a test that proves a stale fact is withheld. -->

## Checklist

- [ ] `npm run typecheck && npm run lint && npm run format:check && npm test` all pass
- [ ] `claude plugin validate .` passes
- [ ] If I changed anything under `src/`, I ran `npm run build` and committed the updated `dist/`
- [ ] No new network calls, telemetry, or source leaving the machine on the core path
- [ ] No unmeasured savings claims (any such figure must trace to `benchmarks/`)
- [ ] No secrets, credentials, or private data in the diff
