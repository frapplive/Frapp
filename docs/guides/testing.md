# Testing

How to test the API: where a test goes, how to run it, and the mistakes that leave a test green while the code is broken.
The old text is in Git history at `89bcc2a`.

Phone app tests: [`docs/mobile/testing.md`](../mobile/testing.md). Web walks and floors: [`quality-gates.md`](../ci-cd/quality-gates.md). What a test should mock: [`spec/engineering.md` § 10](../../spec/engineering.md#10-tests).

## 1. Test types

| Kind | File name | Where | Command |
| --- | --- | --- | --- |
| Unit | `*.spec.ts` | beside the code in `apps/api/src/` | `npm run test -w apps/api` |
| E2E, mocked database | `*.e2e-spec.ts` | `apps/api/test/` | `npm run test:e2e -w apps/api` |
| Integration, real database | `*.integration-spec.ts` | `apps/api/test/integration/` | `npm run test:integration -w apps/api` |
| AI evals | `*.eval-spec.ts` | `apps/api/test/ai-evals/` | `npm run test:ai-evals -w apps/api` |

A file with the wrong ending, or in the wrong folder, runs in no suite and nothing says so.

To run some of the unit tests: `npm run test -w apps/api -- --testPathPatterns="event.service"`. The older `--testPathPattern`, without the `s`, no longer works.

## 2. Jest setup

- Jest only strips types here. A spec that no longer matches the code still runs, and `npm run check-types` is what catches it.
- The E2E, integration and AI eval configs share one CommonJS override. Change all three together. The unit config doesn't have it and shouldn't.

## 2a. ESM-only dependencies break the unit suite (and only the unit suite)

A package that ships only ES modules can fail in Jest with `Cannot use import statement outside a module` while the app runs fine. Every Jest script in `apps/api/package.json` passes `--experimental-vm-modules` for this, and it needs Node 24.9 or later. Don't remove it.

If a package still fails:

1. Read `type` and `exports` in the installed package's `package.json`.
2. Use a Node built-in instead, when one does the job.
3. Otherwise add the package to `transformIgnorePatterns`, so Jest compiles it.

The E2E suite replaces `expo-server-sdk` with `test/helpers/expo-server-sdk.stub.ts`. Keep the stub: it also keeps that suite from sending a real push.

## 3. Service tests

Mock the service's repositories, not Supabase.

Key a mock of `DEFAULT_SYSTEM_ROLES` by role name, never by its place in the list. The order changes.

## 4. Guards and interceptors

Build a controller spec with `createUnguardedTestingModule()` from `apps/api/test/helpers/guard-stubs.factory.ts`. Nest constructs a controller's guards even when no request runs them.

Don't provide a fake `SUPABASE_CLIENT` just so a real guard can be constructed: that leaves a live guard in a spec that never tests it. Provide one only when the code under test asks for it.

## 4a. Repository tenant-scope tests

The API reads the database with a key that skips row-level security, so a repository that forgets its chapter filter leaks one chapter's data to another. Every repository gets a tenant-scope spec, built on `apps/api/test/helpers/tenant-scope.harness.ts`. `tenant-scope-coverage.spec.ts` fails for a repository without one, and its `TENANT_SCOPE_BACKLOG` lists the exceptions.

- Make the two chapters' rows identical except for `id` and `chapter_id`. If they differ in anything else, another filter can hide a missing chapter filter.
- A chapter filter inside `.or()` doesn't count. A call that runs no query fails.
- Some methods take only a row id and trust their caller. Assert that they are unscoped, name the service that checks the chapter, and cover the route in `apps/api/test/cross-tenant-isolation.e2e-spec.ts`.
- When you teach the harness something new, add a case to `tenant-scope.harness.spec.ts`.
- The harness ignores column lists and only imitates text search. Prove those in the integration suite.

## 5. CI parity (lint and API test jobs)

`npm run ci:local-gate` runs what CI runs for most changes ([`CONTRIBUTING.md`](../../CONTRIBUTING.md#linting-types-and-tests)). It leaves out the E2E, integration and AI eval suites, so run those yourself when you touch them. The AI evals run with a scripted agent, locally and in CI.

An API lint warning about a missing response type is a known backlog ([`quality-gates.md`](../ci-cd/quality-gates.md#nestjs-typed--the-response-schema-rule)).

## 5a. Chat hot-path tests (ADR-11 / #416)

- `chat-realtime-carrier.spec.ts` fails if the API starts to broadcast chat messages. Clients get messages from database changes. Broadcasting them is a new design decision, not a fix.
- The "mint and send agree" tests in `chat.service.spec.ts` hold that the check that issues a send token and the check that accepts the message have the same rules. Change both sides together.

## 5b. Edge Function tests (ADR-26)

`npm run check:edge-functions` type-checks and tests the Edge Functions with a pinned Deno, which it downloads. The functions themselves don't run in the cloud sandbox, so a Discord import there fails at the step that copies files.

## 6. E2E scaffolding

- Boot the app with `configureApp()` from `apps/api/src/bootstrap.ts`. It sets the validation pipe, filters and middleware that `main.ts` uses. An app booted without it accepts bad input that the real one refuses.
- Use `createSupabaseMock()` from `test/helpers/supabase-mock.factory.ts` for the database and `createGuardStubs()` from `test/helpers/guard-stubs.factory.ts` for the guards.
- Ids in fixtures must be valid RFC 4122 UUIDs, or validation refuses the request before your code runs.
- `test/setup-e2e.ts` sets dummy environment values. Add a new required one there.

## 6a. Live-PostgREST integration suite (#749)

Use this suite for what only a real server can answer: joins, foreign key hints, filters, paging, row limits. Start a stack first, with `scripts/cloud-sandbox-up.sh` in a cloud session or `scripts/local-dev-setup.sh` on a laptop.

- Without a stack the suite skips, and a skip proves nothing. Set `INTEGRATION_REQUIRE_STACK=1` to make it fail instead, as CI does.
- Seed two chapters whose data overlaps, such as one shared member and roles with the same name. A query that lost its filter then returns wrong rows.
- Seed past any limit the code handles: more than 1,000 rows for paging (`max_rows`), more than 100 ids for a chunked lookup (`ID_CHUNK_SIZE`).
- Tag each run's rows and delete them at the end, even when seeding fails halfway.
- Break the code on purpose once, and see the new spec fail.

## 6b. Workers driven by a Realtime subscription (#987)

Test the worker through the callback it gives to `channel().on()`, as `chat-push-worker.realtime.spec.ts` does. Calling its method directly skips the subscription, which is the part that breaks.

- Let the queued work finish before you assert: `await new Promise((r) => setImmediate(r))`.
- Type the fake row as a `Pick<...>` of the entity, with no double cast, so `npm run check-types` catches a renamed field. It can't catch a column that only a migration renamed.
- Pair every "nothing was sent" test with one that sends. Alone, it also passes when the worker does nothing.
- Use a channel that notifies by default, such as `announcements`, or nothing is sent for a reason you aren't testing.
- Build a stubbed lookup from the ids it was asked for. A fixed `Map` returns the right people even when the worker asks for the wrong ones.
- Keep a test of who gets a push in the unit suite, because the integration job doesn't block a merge.

## 7. Coverage

`npm run test:cov -w apps/api`. It measures and blocks nothing ([`quality-gates.md` § Coverage](../ci-cd/quality-gates.md#coverage)).
