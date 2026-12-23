# Performance budgets (web dashboard)

The first-paint budgets for chat on web, and how to measure what they depend on.
How many requests each move may make is held in CI by `scripts/request-budgets.json`.
The old text, with its measurements, is in Git history at `d12b766`.

## First paint

| Milestone                       | Budget        |
| ------------------------------- | ------------- |
| Shell visible                   | 200ms or less |
| Cached channel readable         | 400ms or less |
| Composer focusable              | 400ms or less |
| Layout shift above the composer | 0             |

- No test or script holds these. The marks that timed the channel and the composer went with the old chat, so those two are not measured today.
- They are for real members' devices. A time from a sandbox or a CI runner shows only which of two builds is faster, never that a budget is met.
- Kept messages are drawn as real rows, not a skeleton, and with no network. That is what the kept viewer id and block floor are for ([caching](caching.md#cache-layers)).

## Bundle size

- `node scripts/measure-web-route-bundles.mjs`, after `npm run build -w apps/web`, prints each page's JavaScript. It is a measurement, not a gate, because nobody has decided which pages to hold at what size.
- Run it before and after a change to an import that every page loads, or that chat loads. Compare two builds of one tree, because the bundler moves modules between files from one build to the next. `npx next experimental-analyze`, run in `apps/web`, shows what fills a page.
- It doesn't count `instrumentation-client.ts`, which every page loads before it is usable. Measure that chunk by hand.
- Every shared package says in its `package.json` that importing it does nothing by itself (`sideEffects`), so a page leaves out what it doesn't use. A module there that must run just by being imported would be dropped: export something the caller uses instead.
- `Sentry` is never handed whole to a function, because the bundler then keeps all of it. `apps/web/lib/sentry/whole-sdk.spec.ts` holds that.

On 2026-12-22 (#8692), uncompressed: chat 3,847 KB, sign-in 1,818 KB, and 3,433 KB of every page inside the app is the same.
