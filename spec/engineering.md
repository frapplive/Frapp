# Engineering Principles

This document is the canonical statement of Frapp's engineering standard: first how each kind of code is built here, one way per concern, then the stance to take when changing existing code, then the correctness rules every part of the codebase must honor. The correctness rules exist because several recurring defect classes — hardcoded identities, unguarded lookups, shared mutable seeds, NaN-prone inputs, missing empty states, non-semantic interactives — are easy to introduce and expensive to find later. Each rule below names the failure mode and the required correction. Treat the rules as a checklist when writing or reviewing code, and this document as the source of truth when a feature spec is ambiguous about correctness or about how far a change should go.

## How Frapp is built: one way per concern

This part is the one place an agent looks up *how* a kind of code is written here: the rule, where it comes from, what checks it, and one file to copy. Skills and guides keep the how-to (commands, gotchas, worked steps) and link here for the rule. When a skill and this part disagree, this part wins, and the skill is the bug ([§ Spec vs code](../AGENTS.md#spec-vs-code)).

Each concern says what the code does today, counted by `npm run count:conventions` ([`scripts/conventions-count.mjs`](../scripts/conventions-count.mjs)). A count is a file that matches, specs excluded, in one of five scopes: **new** (`apps/web/frapp`, `apps/mobile/frapp`), **legacy** (the rest of `apps/web` and `apps/mobile`), **API** (`apps/api/src`), **packages** (`packages/*/src`) and **console** (`apps/console/src`). The numbers below were measured on 2026-12-12; re-run the script for today's. Legacy is never the standard: it is frozen and the cutover deletes it ([#6440](https://github.com/frapplive/Frapp/issues/6440)), so a pattern only legacy uses is not followed, and legacy code is not converged.

"Enforced by" names the check that fails when the rule is broken. "Not yet" names the step of [#7760](https://github.com/frapplive/Frapp/issues/7760) that adds it; until then the rule is held by review. A rule nothing can check is a weaker rule, so prefer adding a check to adding a sentence.

| # | Concern | The one way | Enforced by |
|---|---|---|---|
| 1 | [Client reads and caching](#1-client-reads-and-caching) | Shared hooks in `@repo/hooks`; keys from `createChapterQueryKeys` | Not yet (#7760 step 4) |
| 2 | [Server reads and repositories](#2-server-reads-and-repositories) | A repository per table; one database trip per read | dependency-cruiser layers; `.from` boundary not yet (step 5) |
| 3 | [Errors and result shapes](#3-errors-and-result-shapes) | Domain errors from services, mapped to HTTP in the one global filter | `domain-error-parity.spec.ts`, `frapp/no-bare-error-throw`, `frapp/no-nest-exception-in-core` (163 files grandfathered until the conversion), `api-error-codes.spec.ts` |
| 4 | [Access checks](#4-access-checks) | Every route in one written-down tier; chapter routes declare a permission | `route-access-ledger.spec.ts` |
| 5 | [Input validation and DTOs](#5-input-validation-and-dtos) | class-validator DTOs, limits from `@repo/validation` | `dto-constraint-coverage.spec.ts` and friends |
| 6 | [Realtime](#6-realtime) | Only through `@repo/chat-core` | `realtime-resilience` skill; `.channel(` boundary not yet (step 5) |
| 7 | [Forms](#7-forms) | A pure draft-and-check model, held in screen state; no form library | Not yet (step 6) |
| 8 | [Client state](#8-client-state) | Server state in Query, UI state local, navigable state in the URL | Not yet (step 6) |
| 9 | [File layout and naming](#9-file-layout-and-naming) | kebab-case, named exports, no barrels in apps | `package-barrels.test.mjs`; the rest not yet (step 2) |
| 10 | [Tests](#10-tests) | A spec beside its source (except `apps/mobile/app/`, where specs live under `lib/` or `components/`), mocked at the edge you own | CI's test jobs (`apps/mobile/lib/routes.spec.ts` bans tests under `apps/mobile/app/`); integration suite in CI not yet (step 7) |
| 11 | [Background jobs](#11-background-jobs) | `@ReportedCron` plus database row claims | `reported-cron.decorator.spec.ts` |
| 12 | [Logging and tracing](#12-logging-and-tracing) | Nest `Logger`; `reportCaughtFailure` for caught failures | Not yet (`no-console`, step 2) |

### 1. Client reads and caching

**Rule.** A screen reads and writes server data only through a hook in `@repo/hooks`, never `useQuery`, `useMutation`, `fetch` or `client.GET` in the app. Every query key comes from `createChapterQueryKeys` ([`packages/hooks/src/chapter-query-keys.ts:21`](../packages/hooks/src/chapter-query-keys.ts)), so a key cannot miss its chapter. After a write, update the cache with `setQueryData` when the response carries the new row, or invalidate by the key's prefix when it doesn't; never `refetch()` on mount. A shared read costs one database trip ([#7604](https://github.com/frapplive/Frapp/issues/7604)). Chat is the one place a client touches a table: `@repo/chat-core` reads chat over Realtime and the client, and `unreact` deletes the viewer's own reaction under RLS ([ADR-05](architecture/adr/adr-05.md); the policy is `supabase/migrations/20261112280000_chat_message_actions_client_writes.sql`). Every other write goes through the API.

**Today.** New-tree files that import `@repo/hooks`: 438; that call `useQuery` or `useMutation` themselves: 2 (`apps/web/frapp/settings/account-page.tsx:124`, `apps/mobile/frapp/settings/account-screen.tsx:189`). In `packages/hooks`, 26 files build keys with the factory and 50 still write `queryKey: [...]` by hand; one new-tree screen does too (`apps/mobile/frapp/chat/pinned-screen.tsx`), and so do 5 `@repo/chat-core` files, which step 4 has to account for.

**Source.** TanStack Query's docs on query keys and the key-factory pattern ("Effective React Query Keys"), and on updating from mutation responses.

**Enforced by.** Not yet: step 4 moves every hook onto the factory and adds a lint rule that bans `useQuery`/`useMutation` outside `packages/hooks` and a hand-written `queryKey:` array. How to write a hook: [`ui-development` § Data layer for UI](../.claude/skills/ui-development/SKILL.md#data-layer-for-ui).

### 2. Server reads and repositories

**Rule.** The API reads and writes the database only through a repository class in `apps/api/src/infrastructure/supabase/repositories/`, one per table or aggregate, injected by its token. Guards, health checks and services do not call `.from()` themselves. A shared read is one database trip; *how* it is one trip (an RPC, or the pooled `pg` reader) is decided on [#7606](https://github.com/frapplive/Frapp/issues/7606), not here. Reads that loop `await` over a repository go to [#7608](https://github.com/frapplive/Frapp/issues/7608). Batched reads carry the parent's scope, because the API's client bypasses RLS ([`api-architecture.md` § Independent reads in loops](../docs/guides/api-architecture.md#independent-reads-in-loops)).

**Today.** 119 repository classes; 57 of the repository files also call `.rpc`. `.from('table')` outside a repository: 5 files, the two guards (`chapter.guard.ts`, `school.guard.ts`), the health controller, and two backfill scripts. One raw `pg` reader, behind a flag (#7606).

**Source.** NestJS's providers and custom-provider docs; the owner's read rule (2026-12-10, #7606).

**Enforced by.** dependency-cruiser's `api-*` layer rules ([`scripts/dependency-cruiser.cjs`](../scripts/dependency-cruiser.cjs)), `no-as-never.spec.ts` and `tenant-scope-coverage.spec.ts`. Not yet: a boundary that allows `.from(`/`.rpc(` only in repositories (step 5). How to write one: [`api-development` § Repository conventions](../.claude/skills/api-development/SKILL.md#repository-conventions).

### 3. Errors and result shapes

**Rule.** Two layers, two jobs. A **repository** that gets a database error throws `new SupabaseQueryError(error)` ([`supabase-query-error.ts`](../apps/api/src/infrastructure/supabase/supabase-query-error.ts)), so it logs with a stack. A **service** (and a controller, a repository, domain code) that refuses a request throws a domain error from [`domain/errors/domain-error.ts`](../apps/api/src/domain/errors/domain-error.ts), one class per kind of refusal (`InvalidInputError` 400, `UnauthenticatedError` 401, `NotAllowedError` 403, `NotFoundError` 404, `ConflictError` 409, `GoneError` 410, `RateLimitedError` 429, `InternalFaultError` 500, `UpstreamError` 502, `UnavailableError` 503), each taking what the Nest exception it replaces took, with `{ code, message }` when a client must tell the refusal apart ([`spec/architecture/README.md` § Error responses](architecture/README.md#error-responses)); it never imports Nest's HTTP exceptions, because the domain knows no transport. The one global `AllExceptionsFilter` answers each domain error with the Nest exception its kind stands for ([`domain-error-status.ts`](../apps/api/src/interface/filters/domain-error-status.ts)), at the status that kind's one row of `DOMAIN_ERROR_STATUS` gives, writes the only error shape, and reports 5xx to Sentry. Nest's own extension points are the HTTP edge and keep Nest's exceptions: guards, pipes, middleware, param decorators, `interface/http/` helpers and the filter itself. Controllers are not the edge, and convert. Anything else bubbles to the filter as a 500. Services and controllers never throw a bare `Error`: it reaches a member as a 500 with no code. A failure with no words for a member (a broken assumption, a read that failed where no refusal explains it) throws `ServerError`, which reaches the member the same way but names it ours. A service that tells another service's refusal from a failure uses `isRefusal(error)`, never `instanceof HttpException`, which misses a domain error; a domain error keeps `getStatus()` and `getResponse()`, so code that reads them needs no change. A success returns the DTO itself, with no envelope. A client turns a failed call into words for a member only through `errorCopy` in `@repo/hooks`, never the server's own text ([`writing.md`](ui/design-system/writing.md)); it branches on a refusal with `codeOf` and `statusOf` from `@repo/api-sdk`, never `instanceof Error`.

**Today.** The domain error classes, their status table, the filter's mapping and the bans exist (#7760, the domain-errors series' first PR); most services have not moved yet. New code throws domain errors. A file on the baseline (`apps/api/nest-exception-baseline.json`: 163 files, 139 in `application/`, 23 controllers and 1 in `infrastructure/`) keeps its Nest exceptions until the conversion, which moves them all in one pass with `node scripts/codemods/domain-errors.mjs`, never one service at a time: a service that catches another's refusal by class (`instanceof NotFoundException`, about 20 of them) keeps working only while thrower and catcher move together, and the codemod cannot see across files. For the same reason, a new throw that an existing service catches by class needs that catch checked. The 8 services that told a refusal apart with `instanceof HttpException` use `isRefusal` already. The 23 bare `throw new Error(` in `application/` and `interface/` are now `ServerError`. A domain error reaches Sentry under its own name (`UnavailableError`, not `ServiceUnavailableException`; `ServerError`, not `Error`), so each converted 5xx site starts a new Sentry issue once; the member sees no change. 31 other API files declare their own `Error` subclass, several of which services catch and rethrow as Nest errors; the conversion gives them `DomainError` as their base where that removes the rethrow.

**Source.** Clean or hexagonal layering (the domain knows no transport), and NestJS's "Exception filters" docs (a global filter that maps custom exceptions). The owner chose this on card 316 of #7760 (2026-12-12), over keeping Nest's exceptions in services, and asked that the move finish: no Nest HTTP exception is left in services at the end, so two styles never stand side by side for good.

**Enforced by.** `domain-error-parity.spec.ts`: every class, with every body shape, gives the member the same status and body, and the filter the same logs, security events and number of Sentry reports, as the Nest exception it replaces; it also holds each class to the shape `LoggingInterceptor` and Sentry's Nest tracing read (`status`, `getStatus()`, `getResponse()`). `frapp/no-bare-error-throw` (no `throw new Error` in `application/` or `interface/`) and `frapp/no-nest-exception-in-core` (no exception imported from any `@nestjs/*` package in `application/`, `domain/`, `infrastructure/` or `interface/controllers/`) in `apps/api/eslint.config.mjs`, each proven to fire in every scope it covers by `eslint-bans.spec.ts`. The baseline the second exempts fails that spec when an entry no longer imports an exception or the list passes its ceiling, which only goes down; a file added under the ceiling is caught only in review. `rethrown-server-error-cause.spec.ts` holds the 5xx domain errors and `ServerError` to the same `cause` rule as Nest's; `api-error-codes.spec.ts` (every code classified, domain errors included) and `supabase-query-error-throws.spec.ts` (no raw Supabase error thrown).

### 4. Access checks

**Rule.** The guards are the API's access boundary. The API's database client uses the service-role key, so RLS does not protect an API read; a route is safe only if its guards say so. Every route sits in one tier: **chapter-scoped** (`SupabaseAuthGuard` → `ChapterGuard` → `PermissionsGuard`, with at least one permission declared, reads included) is the default; **membership-only**, **user-scoped**, **school-scoped** and **public** routes are each listed by name, with the reason, in the ledger below. A new route outside the default tier is a line in that ledger, which is where a reviewer sees the decision. Writes take the actor from the session ([§ Identity and ownership](#identity-and-ownership)).

**Today.** 98 of 108 controllers apply `@UseGuards`; `@RequirePermissions` appears 318 times. The ledger names every route outside the default tier with its reason (public, user-scoped, school-scoped and membership-only lists).

**Source.** NestJS's "Guards" and "Authorization" docs.

**Enforced by.** [`route-access-ledger.spec.ts`](../apps/api/src/interface/controllers/route-access-ledger.spec.ts): it reads every controller's decorators and fails a route that answers without a signed-in user unless `PUBLIC_ROUTES` lists it, a chapter route without `PermissionsGuard` unless `MEMBERSHIP_ONLY_ROUTES` lists it, a `PermissionsGuard` route that declares no permission, and guards out of order. The chain and the decorators: [`api-development` § Auth and guard chain](../.claude/skills/api-development/SKILL.md#auth-and-guard-chain).

### 5. Input validation and DTOs

**Rule.** Request input is validated by class-validator DTOs under the global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`; [`validation-pipe.options.ts`](../apps/api/src/interface/pipes/validation-pipe.options.ts)). The OpenAPI contract and the SDK are generated from those DTOs. `@repo/validation` owns shared limits, client gates, and non-form validation helpers (and any remaining shared Zod schemas live there, never as a substitute for server DTO enforcement: a curl request never runs them, so a rule that matters on the server must be on the DTO). Interactive client forms use pure draft-and-check models with zero Zod in app code ([§ 7](#7-forms)).

**Today.** 93 DTO files; 82 import class-validator, and the other 11 are response or shape DTOs (`chapter-response.dto.ts`, `health.dto.ts`, `api-error.dto.ts`, …) that carry `@ApiProperty` and validate nothing, because nothing is sent in them. 63 import from `@repo/validation`. Most Zod in the API describes model tool and output schemas (Ask, Act and the AI gateway). Four services also check a value against a shared `@repo/validation` Zod schema (`tenant.service.ts:55`, `meeting.service.ts:1729`, `meeting-draft.service.ts`, `custom-field-provisioning.ts:122`); under the owner's answer those checks move onto the DTO, keeping each refusal, in step 5.

**Source.** NestJS's "Validation" docs. The owner chose this on card 317 of #7760 (2026-12-12), over moving to shared Zod schemas: all DTOs stay, every limit comes from `@repo/validation`, and Zod on the API is kept for AI tool schemas.

**Enforced by.** `dto-constraint-coverage.spec.ts` (a real constraint behind every optional gate, an `@Max` on every int), `boolean-dto-fields.spec.ts` (`@IsStrictBoolean`), and `check:api-contract`. Not yet: a spec that fails a DTO hard-coding a limit `@repo/validation` owns, and the four service-side Zod checks moved onto their DTOs (step 5). Writing a DTO: [`api-architecture.md` § Never trust the client](../docs/guides/api-architecture.md#never-trust-the-client).

### 6. Realtime

**Rule.** Only `@repo/chat-core` opens a Supabase Realtime channel (`attachTopicChannel`, [`topic-attach.ts`](../packages/chat-core/src/topic-attach.ts)); an app subscribes through it or through one hook built on it. A new-tree screen never calls `.channel(` and never polls where a ping exists. The API's own subscribers (`application/workers/worker-subscription.ts`, `chat-push-worker.service.ts`, `chapter-presence-reader.service.ts`) are server-side and open their channels themselves. Teardown before reopen, one connection state, and the rest are the invariants in [`realtime-resilience`](../.claude/skills/realtime-resilience/SKILL.md).

**Today.** A Supabase `.channel(` in the new tree: 0; in legacy: 0; in packages: 2 files (`topic-attach.ts`, `realtime-manager.ts` in chat-core); in the API: 3 (the subscribers above). `refetchInterval` in the new tree: 1 (`apps/web/frapp/shell/restart-to-update.tsx`, which polls a file host with no ping).

**Source.** Supabase Realtime's docs (one channel per topic, removed on unmount).

**Enforced by.** The `realtime-resilience` invariants and their specs. Not yet: a boundary that allows a Supabase `.channel(` only in `packages/chat-core` and the three API subscribers named above (step 5).

### 7. Forms

**Rule.** A form's rules live in a pure draft-and-check model in a shared package (`packages/chat-core/src/event-form.ts`, `task-form.ts` and `poll-draft.ts` are the precedent), importing shared limits and non-form validation helpers from `@repo/validation` ([§ 5](#5-input-validation-and-dtos)), so web and phone check the same way and the rules are unit-tested without a renderer. The screen holds the draft in its own state and submits through a hook mutation. No form library (react-hook-form, Formik or the like), no Zod in app code, and no `validateX()` helper written in an app folder.

**Today.** react-hook-form: 0 files. Zod in app code: 0. Hand-written `validateX()` in the new tree: 0 (3 in legacy).

**Source.** This repo's own precedent; web and phone must behave the same. The owner chose this on card 318 of #7760 (2026-12-12), over react-hook-form with Zod, and asked for a lint rule that bans form libraries so it stays one way.

**Enforced by.** A spec per model. Not yet: a lint rule that bans importing a form library anywhere in the apps, and `validate*` helpers in app folders (step 6).

### 8. Client state

**Rule.** Server state lives in TanStack Query and nowhere else. UI state lives in the component, or in a context for a subtree. Navigable state (a tab, a filter, a selected row) lives in the URL or the route params, so it survives a reload and a share. Device-saved preferences use `localStorage` on web and AsyncStorage on the phone. SecureStore holds auth secrets (tokens, keys) and the owner-approved encrypted `/v1/users/me` first-paint profile cache (`frapp.firstpaint.me` in [`apps/mobile/lib/launch/first-paint-cache.ts`](../apps/mobile/lib/launch/first-paint-cache.ts), approved on 2026-11-20 in #5768; [`spec/ui/resilience/caching.md`](ui/resilience/caching.md#cache-layers)), never a UI preference.

**Today.** `createContext` in the new tree: 22 files; `useSyncExternalStore` module stores: 11 (a store module that outlives one screen, such as a draft or a dismissal, is UI state held outside React, and is allowed). zustand: legacy only, two web stores the new tree reaches through the fence's plumbing list (`apps/web/lib/stores/chapter-store.ts` and `role-preview-store.ts`). SecureStore in the new tree: 1, and it is a UI preference (`apps/mobile/frapp/shape.ts:26`), which this rule refuses. Outside the new tree, [`apps/mobile/lib/launch/first-paint-cache.ts`](../apps/mobile/lib/launch/first-paint-cache.ts) persists `frapp.firstpaint.me` through the session's SecureStore adapter as the approved encrypted profile cache.

**Source.** TanStack Query's "Does this replace client state?" (Query is the server-state store); Expo's SecureStore docs (for sensitive values, with a size limit); [`spec/ui/resilience/caching.md`](ui/resilience/caching.md#cache-layers) (owner approval for `frapp.firstpaint.me`, 2026-11-20, #5768).

**Enforced by.** Not yet: a lint rule that allows `expo-secure-store` (and the session's SecureStore adapter) only in the phone's auth modules and the approved `frapp.firstpaint.me` profile cache (`apps/mobile/lib/launch/first-paint-cache.ts`), and the move of `shape.ts` to AsyncStorage (step 6).

### 9. File layout and naming

**Rule.** File names are kebab-case. Exports are named; a default export only where a framework requires one (a Next.js route file, an Expo Router screen). No barrel `index.ts` in an app; a package's single root barrel stays sorted. The new tree is grouped by feature (`apps/web/frapp/events/`), the API by layer ([`api-development` § Architecture](../.claude/skills/api-development/SKILL.md#architecture)).

**Today.** Files not kebab-case: 0 in every scope. Default exports outside route folders in the new tree and the API: 0. Barrels in the new tree: 0.

**Source.** Already the house style everywhere; the rule only writes it down.

**Enforced by.** `scripts/ci/__tests__/package-barrels.test.mjs` (sorted package barrels) and dependency-cruiser's layer rules. Not yet: lint rules for file names, default exports and app barrels (step 2). Nothing breaks them today, so they are pure enforcement.

### 10. Tests

**Rule.** A unit test is a `.spec.ts(x)` file beside its source: vitest in every workspace except the API, which uses Jest. One exception: `apps/mobile/app/` must hold no `.spec` or `.test` files because Expo Router bundles everything under `app/` as a route module and [`apps/mobile/lib/routes.spec.ts`](../apps/mobile/lib/routes.spec.ts) fails CI when tests sit there; place mobile screen specs under `apps/mobile/lib/` or `apps/mobile/components/` instead ([`docs/mobile/testing.md` § Gotchas](../docs/mobile/testing.md#gotchas)). Test behaviour at the edge you own: a new-tree screen mocks `@repo/hooks` and uses the shared fixtures; a service mocks its repositories; a repository gets a tenant-scope spec. A test that needs the real database runs against local Supabase and must run in CI, or it proves nothing on a pull request. Never skip, disable or quarantine a test to get green.

**Today.** Spec files: 289 in the new tree, 701 in the API, 641 in packages. The API's live-database suite (`apps/api/test/integration`, `npm run test:integration -w apps/api`) runs in CI in the advisory `api-integration-tests` job.

**Source.** Vitest's and Testing Library's docs; NestJS's "Testing" docs.

**Enforced by.** CI's lint, type and test jobs ([`testing`](../.claude/skills/testing/SKILL.md) skill has the commands and the parity checklist); `tenant-scope-coverage.spec.ts`; [`apps/mobile/lib/routes.spec.ts`](../apps/mobile/lib/routes.spec.ts). Not yet: a CI job for the integration suite (step 7). Writing tests: [`docs/guides/testing.md`](../docs/guides/testing.md).

### 11. Background jobs

**Rule.** API work on a schedule is a `@ReportedCron` handler in `apps/api/src/application/workers/` ([`reported-cron.decorator.ts`](../apps/api/src/application/workers/reported-cron.decorator.ts)), which reports a failure instead of losing it, and claims its rows in the database so two instances never do the same work. pg_cron only wakes the API. A scheduled GitHub workflow is for repository jobs, not product work.

**Today.** 42 `@ReportedCron` handlers; bare `@Cron(`: 0. `setInterval` in the API: 2 files.

**Source.** NestJS's "Task scheduling" docs.

**Enforced by.** `reported-cron.decorator.spec.ts` fails a bare `@Cron`.

### 12. Logging and tracing

**Rule.** The API logs through Nest's `Logger`, which `RequestContextLogger` writes as JSON with the request id. A caught failure that is swallowed goes to `reportCaughtFailure`, so it still reaches Sentry. No `console.*` in API, app or console server code. Two exceptions: a CLI script may print, and `RequestContextLogger` itself writes its JSON line through `console` when `forceConsole` is set, because it is the sink. No member text goes in a log line ([`api-architecture.md` § Calling a model](../docs/guides/api-architecture.md#7-calling-a-model)). Where each signal goes: [`spec/behavior/observability.md`](behavior/observability.md).

**Today.** `new Logger(` in 170 API files; `reportCaughtFailure` in 102. `console.*`: new tree 0, API 5 (4 CLI scripts and `request-context-logger.ts`), legacy 7, console 5.

**Source.** NestJS's "Logger" docs; Sentry's docs on capturing handled errors.

**Enforced by.** Not yet: `no-console` as an error in `apps/api/src`, the new tree and `apps/console/src`, with the CLI scripts and the logger exempt by name (step 2).

### What the guide refuses

These habits exist in the code and are not the standard. Each is fixed in a convergence step or filed on its own:

- **SecureStore for a preference** ([§ 8](#8-client-state)).
- **A test suite no CI job runs** ([§ 10](#10-tests)).
- **A doc that points new code at a fenced legacy file**, such as web error helpers in `apps/web/lib/utils.ts`.

### Watching for drift

`npm run count:conventions -- --json` prints every count with a timestamp, each under a stable `id`. A console job may run it weekly, keep the numbers, and file an issue when a count that should fall rises (a new `useQuery` in the new tree, a new bare `Error` in a service). That job measures and reports only. It never chooses or changes a pattern, edits this guide, or opens a convergence pull request: the guide is the owner's.

## Changing existing code

> "The last thing I want to do is stick a band-aid on top of something that's been the standard for a while but just doesn't make any sense. I'm more in favor of just ripping it all up, building it all over again, doing everything right." — the owner, on how this repo treats code it has outgrown.

- **When the shape is wrong, replace the shape.** Age is not evidence of correctness: a convention that has been the standard for a long time and no longer makes sense has earned removal, not deference. Patching around it is the failure mode, not the cautious option — it preserves a design nobody would choose today and leaves two things to understand instead of one. Before extending something, decide whether it should exist at all; when the honest answer is no, the change is a rebuild.
- **A larger diff is an acceptable price for a more correct system.** Prefer the change that leaves the codebase more correct, more consistent, and easier to work with, even when it costs substantially more work and touches substantially more files than the minimal fix. Diff size is a cost to weigh, never the deciding argument — "it would be a big change" is not a reason to ship the worse design.
- **The gates exist so that this is safe.** Typecheck, lint, the unit and contract suites, the required CI checks, the migration gates, and PR review are what make a large refactor trustworthy rather than reckless — that is what they are _for_, and declining to lean on them for their purpose wastes them. The corollary binds equally: a rebuild whose correctness the gates cannot demonstrate is one to break into verifiable pieces, never one to ship on the strength of having read it carefully.
- **Delete what you replace, in the change that replaces it.** Each step lands with its call sites moved and the old path gone. `AGENTS.md` § Tech debt protocol states the same rule for cutovers, and carries the same narrow exception: both paths stay live only for an explicit, documented reason — a flag, a stated migration window, or a sequenced rebuild whose next step is already scoped. "We might need it later" is not such a reason. A rebuild that leaves the old path live by default has not reduced the debt; it has added a second copy plus a decision about which one to read.
- **"Out of scope" is not a verdict on a defect.** "Pre-existing", "not part of this issue", and "it has been like that for months" describe *when* a problem arrived, never *whether* it is one. What decides the response is **blast radius, not diff radius**. *Fix it* when the defect sits in a function, file, or contract the change already edits; when the change makes it reachable, wrong, or newly load-bearing; or when leaving it makes the change itself incoherent — two roots for one question, a comment that contradicts the body beside it. *File it* when it is real but genuinely elsewhere. What you may never do is the third thing: notice it, call it out of scope, and move on. Widening a PR costs a reviewer, so the fence is real — it just encloses the blast radius rather than the diff.
- **Prove the old path is gone, with a search that could actually fail.** A cutover is finished when a repo-wide search for the replaced pattern returns zero matches outside its new home — run it, and paste the command and its output into the PR. Match every form the thing is written in, not one: an alias import and a relative import of the same module are different strings, and a grep for only the alias returns a vacuously green proof while the relative imports survive. That failure has happened here. A proof that cannot fail is not evidence.
- **Write the rule, not the incident.** A comment or doc paragraph earns its place by changing what someone does on a case they have not seen. Narrating what went wrong once does not: it dates on contact, grows by one paragraph per incident, and leaves the reader to infer the rule the author already knew. When you learn something the hard way, write the transferable form — *decide on the command's tokens, never on a substring of the command string* — and let the story go; the rule is almost always shorter than the incident that taught it. An incident worth keeping is logged once as an ADR ([`AGENTS.md`](../AGENTS.md) § ADR discipline, which states the same split from the other side: incident narration stays in the ADR), never retold at every site the rule reaches. Keep at most one example, and only where the rule is not obvious without it. One exception, and it is not optional: a warning wearing narrative clothes is still a warning. A "do not do X" is a rule in whatever tense it is written, so convert it — never drop it for reading like a story. Two further things a story carries that a careless rule does not. **Scope:** the rule an incident teaches is narrower than it looks, and generalising past what was actually verified turns a true story into a false rule — "*this* gate cannot see hosted DDL" is not "no gate watches the database", and the second is worse than the narration it replaced. **Provenance:** a dated record that something was tested, naming the run or the command that tested it, is checkable evidence rather than reminiscence; compressing it away deletes the only proof the thing works. A shorter document that is wrong, or that can no longer show its working, is not the goal.
- **Sequence the work so each step is independently valuable and revertable.** A rebuild too large for one reviewable change becomes an ordered series of them, each shippable on its own and each revertable without unpicking the others. Declare that sequence before starting. This rule licenses the deliberate rebuild, not the patch that quietly grew into one mid-PR.

## Identity and ownership

- **Actor identity always comes from the authenticated session.** Reactions, message actions, RSVPs, votes, audit rows — every write attributes the actor via the authenticated viewer (`viewer.id` on the client, or the server-side `req.user.id` / `auth.uid()` from the RLS context), never a hardcoded literal. A hardcoded reaction owner such as `"u_05"` is the canonical anti-pattern.
- **Filters keyed on "me" / "mine" / "assigned-to-me" actually filter** by `viewer.id` against the right field (`hostId`, `assigneeId`, `participants`, etc.). They never short-circuit to `return true`.

## Catalog lookups and defaults

- **Every lookup against a shared catalog (`ARCHETYPES`, `MODULE_CATALOG`, etc.) guards for a missing key with a defined fallback** — typically the `ifc` archetype or the always-on module set. Direct subscript like `ARCHETYPES[org.archetype]` without a fallback is forbidden; every consumer goes through a helper (`getArchetype(key)`, `getModuleCatalogEntry(key)`) whose fallback is documented in its JSDoc.
- **Components that render derived columns or rows from a configurable source pull from that source at render time.** Permission matrices, kanban columns, dashboard tabs, etc. derive their column/row key list from the source itself (for a permission matrix, the chapter's `roles` rows) — never a hardcoded local array. Adding a custom role or column must extend the rendered set without a code change.

## Seeds and shared state

- **Materializing a chapter's config from seed data deep-clones.** `[...CUSTOM_FIELDS_SEED]` and similar shallow spreads share object references with the seed, so per-chapter edits leak globally. Use a deep clone (`structuredClone`, or `JSON.parse(JSON.stringify(...))` for plain data) whenever a seed's **object** graph is copied into a chapter record. Which seeds those are is not listed here — read `buildChapterConfigFromArchetype` in `packages/org-archetypes/src/index.ts`, which is the function that does it; a value copied by reference rather than cloned (the archetype key is a plain string) needs nothing. Seed exports are immutable references — freeze them at the leaf level (`Object.freeze`) or export `as const` — and any function that builds initial chapter config from a seed clones before mutating.
- **No `window.*` globals for application state.** Use ES module imports/exports. Shared packages must work without a DOM so they import cleanly into both Node.js (API) and Deno, and on both web and mobile.

## Input handling

- **Numeric input change handlers guard-parse.** Replace `+e.target.value` with a check that the parsed value is a finite number (`Number.isFinite(parsed)`) before calling the setter. On invalid intermediate state, preserve the previous value rather than storing `NaN`. This applies to every numeric form field — dues amounts (active / new-member / alumni), installment counts, grace days, late-fee cents, scholarship-pool cents, workflow thresholds, poll-option counts, and any slash-command argument that takes a number.
- **Validation rejects `NaN` and negative amounts** for any cents column (`active_amount_cents`, `late_fee_cents`, …). On the API that is the DTO's `@IsInt()` with `@Min(0)`, which is the enforcement ([§ 5](#5-input-validation-and-dtos)); on the client, the form's pure draft-and-check model ([§ 7](#7-forms)) enforces finite non-negative integer guards against shared limits from `@repo/validation` (`Number.isInteger(n) && n >= 0`) so invalid input is rejected before submission without client Zod form schemas, and any remaining shared Zod schema in `@repo/validation` (such as `ChapterDuesConfigSchema`) uses `z.number().int().nonnegative()` rather than `z.number()`.
- **Renderers that divide guard the denominator.** Progress bars, completion percentages, and similar widgets compute `denominator > 0 ? numerator / denominator : 0` before producing CSS or display values. A check-in progress bar of the form `checkedIds.size / attendees.length` with no zero guard is the canonical anti-pattern.
- **`find` / `first` lookups treat `undefined` as a real state.** Components reading `EVENTS_SEED.find(...)`, `messages.find(...)`, etc. render an explicit fallback UI (empty state, "no upcoming events", "no matching item") when the result is `undefined` rather than dereferencing properties on it. This covers jump-to-reply, mention previews, and pinned-message popovers where the target may have been deleted or not yet loaded.

## Empty states

- **Every list surface has an explicit empty state.** A channels list with no channels renders a "No channels yet" panel with the next-action CTA, not a blank pane. The same holds for the members directory, audit log, DM lists ("Start a conversation"), and search results. The implementation explicitly checks `length === 0` (or `!active`) and renders the empty component before attempting to render headers, lists, or composers. A message thread is the exception: it keeps its header and composer and draws its channel start where the first message will land, the same block that heads its history once people post ([`writing.md` § Chat (dashboard)](ui/design-system/writing.md#chat-dashboard)). **Amended 2026-11-06:** the web Points board, Events list and Tasks board are exceptions too. They keep their headers, counts and columns at zero and put one line where the rows would be (`InlineNote`), and a chapter with no events opens Events on its calendar ([`writing.md` § Events (dashboard)](ui/design-system/writing.md#events-dashboard), [§ Tasks (dashboard)](ui/design-system/writing.md#tasks-dashboard)). The rest move the same way as the empty-states work reaches them ([#3429](https://github.com/pdcarlson/Frapp/issues/3429)).

## Accessibility on interactive elements

- **Interactive controls use semantic elements.** `<button>` for actions, `<a>` (or the framework's `Link`) for navigation. Never `<div onClick>` for a clickable nav row, message action, settings tab, list item, or form control. Reaction chips are `<button>` with `aria-pressed` reflecting the viewer's vote state.
- **Soft-disabled items use `aria-disabled="true"` and `tabIndex={-1}`.** Hard-disabled items use the native `disabled` attribute on `<button>`. "Soon" / "coming-in-trial" items are soft-disabled.
- **Root document layout sets `<html lang="en">`** (or the appropriate locale once internationalization is in scope).

## Aggregations in dashboards

- **Stacked/segmented bars use the outstanding portion of each segment, never the raw amount,** to avoid double-counting against an already-collected total. For dues: `outstanding = invoice.amount - (invoice.collected ?? 0)`, with a `Math.max(0, ...)` guard to clamp negative values. The same rule applies to points ledgers, task burn-downs, and hours rollups.

## Privacy in fixtures and seeds

- **No real identifiers in fixtures or seed data.** Test emails use `@example.com` / `@local.test`. Test names are generic and synthetic. The Greek-life chapter directory seed is the only exception — those are publicly listed chapter identities, not personal data.

## How to use this document

Read § How Frapp is built when you start any code: it names the one way each concern is done here, the file to copy, and the check that will hold you to it. Read § Changing existing code when you are deciding *how far* a change should go — before you start, while the scope is still yours to set, rather than after the diff has grown into the question. It governs refactors, infrastructure and tooling work as much as feature code. Read the correctness rules below it when you start a feature, when you write a verification checklist for a PR, and whenever you find yourself porting prototype or mock-up code one-to-one. Visual prototypes and design mock-ups routinely contain hardcoded ids, missing fallbacks, non-semantic interactives, and NaN-prone inputs because they were static. Do not reproduce those defects in the real implementation; those rules are the canonical statement of the corrections.
