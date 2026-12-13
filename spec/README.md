# Specification suite

Red tests for work that is not built yet. Each file maps to requirement IDs in the requirements
document and fails until its module exists. That failure is the task list.

```bash
npm test                                                  # green suite: 125 tests under src/, must always pass
npx vitest run --config vitest.spec.config.ts             # red suite: this folder
npx vitest run --config vitest.spec.config.ts spec/offline # one requirement group
```

| File | Requirements | Module to build | Tests |
| --- | --- | --- | --- |
| `fixtures.spec.ts` | — | — (canary, passes today) | 3 |
| `offline/queue.spec.ts` | A1, A2, A3, A4 | `src/lib/offline/queue.ts` | 14 |
| `share/share.spec.ts` | A7 | `src/lib/share/share.ts` | 10 |
| `ledger/projection.spec.ts` | B1, B2 | `src/lib/ledger/projection.ts` | 13 |
| `ledger/career.spec.ts` | B3, B4 | `src/lib/ledger/career.ts` | 12 |
| `identity/merge.spec.ts` | B5 | `src/lib/identity/merge.ts` | 10 |
| `integrity/integrity.spec.ts` | B6 | `src/lib/integrity/integrity.ts` | 12 |

71 specification tests plus the 3-test canary.

## How to use these

Each file's header comment states the API the tests assume. Those signatures are a proposal, not a
constraint: if a better shape emerges while building, change the tests and keep the behaviour they
assert. The assertions are the specification; the function names are a convenience.

`fixtures.ts` builds matches through the real mutation functions in `src/lib/rally`, so no spec test is
asserting against a hand-written shape that has drifted from the app. `fixtures.spec.ts` is the canary:
if it ever fails, the fixtures no longer match the engine and every other file here is testing a
fiction. Fix that first.

Requirements A5, A6, A8, A9 and A10 have no file here. A5, A6 and A8 are user-journey work that needs
browser-level tests (Playwright) rather than unit tests; A9 is a configuration change; A10 is the
integration and RLS test layer, which needs a live test database and belongs in its own setup.
