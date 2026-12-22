# Engineering Principles

How code is built here: one way per concern, how to treat code that is already there, and the correctness rules that apply everywhere. Skills and guides hold the how-to and link here for the rule; when they disagree with this page, this page wins.

## How Frapp is built: one way per concern

"Held by" names the check that fails when the rule is broken. "Review" means nothing catches it yet; [#7760](https://github.com/frapplive/Frapp/issues/7760) tracks adding the missing checks. Prefer adding a check to adding a sentence. `npm run count:conventions` counts how closely the code follows each rule today.

### 1. Client reads and caching

- A screen reads and writes server data only through a hook in `@repo/hooks`, never `useQuery`, `useMutation`, `fetch` or `client.GET` in the app.
- Query keys come from `createChapterQueryKeys` ([`chapter-query-keys.ts`](../packages/hooks/src/chapter-query-keys.ts)), so a key can't miss its chapter.
- After a write, use `setQueryData` when the response carries the new row; otherwise invalidate by the key's prefix. Never `refetch()` on mount.
- Chat is the exception: `@repo/chat-core` reads chat tables directly, and `unreact` deletes the viewer's own reaction under RLS ([ADR-05](architecture/adr/adr-05.md)). Every other write goes through the API.

Held by: review. How to write a hook: [`ui-development` § Data layer for UI](../.claude/skills/ui-development/SKILL.md#data-layer-for-ui).

### 2. Server reads and repositories

- Only a repository class in `apps/api/src/infrastructure/supabase/repositories/` calls the database, one per table or aggregate, injected by its token. The existing exceptions are the chapter and school guards, the session check, the health check, two backfill scripts and the two trial readers from #7606; don't add more.
- A shared read is one database trip ([#7606](https://github.com/frapplive/Frapp/issues/7606)). Never read one row per item in a loop: batch it. Paging and chunking are fine.
- The API's client bypasses RLS, so a batched read carries its parent's scope ([`api-architecture.md` § Independent reads in loops](../docs/guides/api-architecture.md#independent-reads-in-loops)).

Held by: dependency-cruiser's `api-*` rules, `no-as-never.spec.ts`, `tenant-scope-coverage.spec.ts`; a `.from(` outside a repository, by review. How to write one: [`api-development` § Repository conventions](../.claude/skills/api-development/SKILL.md#repository-conventions).

### 3. Errors and result shapes

- A **repository** that gets a database error throws `new SupabaseQueryError(error)`.
- **Any other API code** that refuses a request (a service, a controller, domain code, or a repository refusing on its own) throws a class from [`domain-error.ts`](../apps/api/src/domain/errors/domain-error.ts), with `{ code, message }` when a client must tell the refusal apart ([§ Error responses](architecture/README.md#error-responses)). Never a Nest HTTP exception: those belong only to guards, pipes, middleware, param decorators, `interface/http/` helpers and the filter.
- In a service or controller, a failure with no words for a member throws `ServerError`, never a bare `Error`.
- To tell another service's refusal from a failure, use `isRefusal(error)`, never `instanceof HttpException`.
- A success returns the DTO itself, with no envelope.
- A client shows a failure through `errorCopy` in `@repo/hooks`, never the server's own text, and branches with `codeOf` and `statusOf` from `@repo/api-sdk`, never `instanceof Error`.
- Files in `apps/api/nest-exception-baseline.json` still throw Nest exceptions. They convert together, with `node scripts/codemods/domain-errors.mjs`, never one service at a time: services that catch each other's refusals by class break when only one side moves. Before a new throw, check whether another service catches it by class.

Held by: `domain-error-parity.spec.ts`, `api-error-codes.spec.ts`, `supabase-query-error-throws.spec.ts`, `rethrown-server-error-cause.spec.ts`, and the lint rules `frapp/no-bare-error-throw` and `frapp/no-nest-exception-in-core`. A file added to the baseline while it is under its ceiling is caught only in review.

### 4. Access checks

- The guards are the API's access boundary. RLS does not protect an API read, because the API uses the service key.
- The default route is chapter-scoped: `SupabaseAuthGuard`, then `ChapterGuard`, then `PermissionsGuard`, with at least one permission declared, reads included.
- Any other route (membership-only, user-scoped, school-scoped, public) is listed by name with its reason in the ledger.

Held by: [`route-access-ledger.spec.ts`](../apps/api/src/interface/controllers/route-access-ledger.spec.ts). The decorators: [`api-development` § Auth and guard chain](../.claude/skills/api-development/SKILL.md#auth-and-guard-chain).

### 5. Input validation and DTOs

- Request input is validated by class-validator DTOs. The contract and the SDK are generated from them.
- Limits come from `@repo/validation`, shared with the clients. A rule that matters is on the DTO, because a direct request never runs client code.
- Zod in the API is for AI tool and output schemas. Four services still check a shared Zod schema (tenant, meeting, meeting draft, custom fields): add no more, and keep each refusal when it moves to its DTO.

Held by: `dto-constraint-coverage.spec.ts`, `boolean-dto-fields.spec.ts`, `check:api-contract`; a limit typed into a DTO by hand, by review. Writing a DTO: [`api-architecture.md` § Never trust the client](../docs/guides/api-architecture.md#never-trust-the-client).

### 6. Realtime

- Only `@repo/chat-core` opens a Supabase Realtime channel for a client. A screen never calls `.channel(`, and never polls where a ping exists.
- The API's own subscribers (`worker-subscription.ts`, `chat-push-worker.service.ts`, `chapter-presence-reader.service.ts`) open theirs.

Held by: the specs behind the [`realtime-resilience`](../.claude/skills/realtime-resilience/SKILL.md) invariants; a stray `.channel(`, by review.

### 7. Forms

- A form's rules live in a pure draft-and-check model in a shared package (copy `packages/chat-core/src/event-form.ts`), so web and phone check the same way and the rules are tested without a screen.
- The screen holds the draft in its own state and submits through a hook.
- No form library, no Zod in app code, no `validateX()` helper in an app folder.

Held by: a spec per model; the bans, by review.

### 8. Client state

- Server state lives in TanStack Query and nowhere else.
- UI state lives in the component, a context for a subtree, or a small store module when it must outlive one screen.
- Navigable state (a tab, a filter, a selected row) lives in the URL or route params, so it survives a reload and a share.
- Saved preferences use `localStorage` on web and AsyncStorage on the phone. SecureStore holds sign-in secrets and the one approved profile cache ([`caching.md`](ui/resilience/caching.md#cache-layers)), never a preference. `apps/mobile/frapp/shape.ts` breaks this today; don't copy it.

Held by: review.

### 9. File layout and naming

- File names are kebab-case. Exports are named, except where a framework needs a default (a Next.js route file, an Expo Router screen).
- No barrel `index.ts` in the web or phone app. A package has one root barrel, kept sorted.
- `apps/web/frapp` and `apps/mobile/frapp` are grouped by feature, the API by layer ([`api-development` § Architecture](../.claude/skills/api-development/SKILL.md#architecture)).

Held by: `package-barrels.test.mjs` (sort order, hooks and validation) and dependency-cruiser (layers); the rest, by review.

### 10. Tests

- A unit test is a `.spec.ts(x)` file beside its source: Jest in the API, vitest in every other workspace. `scripts/` uses `node --test` and `.test.mjs`. `apps/mobile/app/` holds none, because Expo Router would bundle it as a screen ([`docs/mobile/testing.md` § Gotchas](../docs/mobile/testing.md#gotchas)).
- Mock at the edge you own: a screen mocks `@repo/hooks`, a service mocks its repositories, a repository gets a tenant-scope spec.
- A test that needs a real database must run in CI, or it proves nothing on a pull request.
- Never skip, disable or quarantine a test to get green.

Held by: CI, `routes.spec.ts`, `tenant-scope-coverage.spec.ts`. Commands: the [`testing`](../.claude/skills/testing/SKILL.md) skill.

### 11. Background jobs

- Scheduled API work is a `@ReportedCron` handler in `apps/api/src/application/workers/`, which reports a failure instead of losing it. It claims its rows in the database, so two instances never do the same work.
- pg_cron only wakes the API. A scheduled GitHub workflow is for repository jobs, not product work.

Held by: `reported-cron.decorator.spec.ts`; the row claim, by review.

### 12. Logging and tracing

- The API logs through Nest's `Logger`. A caught failure that is swallowed goes to `reportCaughtFailure`, so it still reaches Sentry.
- No `console.*` in API, app or console server code, except command-line scripts and `RequestContextLogger`, which is the sink.
- No member text in a log line. Where each signal goes: [`observability.md`](behavior/observability.md).

Held by: `caught-failure-coverage.spec.ts` (error-level logs in the API); `console.*` and member text, by review.

## Changing existing code

> "The last thing I want to do is stick a band-aid on top of something that's been the standard for a while but just doesn't make any sense. I'm more in favor of just ripping it all up, building it all over again, doing everything right." (Paul)

- **When the shape is wrong, replace the shape.** Before extending something, decide whether it should exist at all. Age is not evidence that it is right.
- **A larger diff is an acceptable price for a more correct system.** Size is a cost to weigh, never the deciding argument. The gates are what make a large change safe; if they can't show a rebuild is correct, break it into pieces they can.
- **Delete what you replace, in the same change.** Both paths stay only for a documented window or a sequence whose next step is already scoped.
- **"Out of scope" is not a verdict on a defect.** Fix it when it sits in a function, file or contract you already edit, when your change makes it reachable or load-bearing, or when leaving it makes the change incoherent. File it when it is genuinely elsewhere. Never notice it and move on.
- **Prove the old path is gone with a search that could fail.** Match every form the thing is written in: a search for the alias import misses the relative one. Put the command and its output in the PR.
- **Write the rule, not the incident.** A comment or doc line earns its place by changing what someone does next time. Keep a "do not" as a "do not", don't widen it past what was checked, and keep the dated record that something was tested.
- **Sequence a big rebuild** so each step is useful and revertable by itself, and say the sequence before starting.

## Identity and ownership

The rules from here down are the ones a drawing or mock-up breaks: it is static, so it has hardcoded ids, missing fallbacks, clickable `<div>`s and unguarded numbers. Don't copy those into the app.

- Every write takes its actor from the signed-in session (`req.user.id`, `auth.uid()`, `viewer.id`), never from the request body or a literal.
- A "me" or "mine" filter really filters by the viewer's id, against the right field.

## Catalog lookups and defaults

- A lookup in a shared catalog goes through a helper with a fallback written on it (`getArchetype(key)`, `getModuleCatalogEntry(key)`), never a direct subscript.
- Columns, rows and tabs drawn from something a chapter can configure are read from that source when drawn, never from a hardcoded list. Adding a custom role needs no code change.

## Seeds and shared state

- Copying a seed's objects into a chapter deep-clones them (`structuredClone`), or one chapter's edit leaks into every other. The function that does it is `buildChapterConfigFromArchetype` in `packages/org-archetypes/src/index.ts`. Seed exports are frozen.
- No `window.*` globals for app state. Shared packages import cleanly without a DOM.

## Input handling

- A number field checks `Number.isFinite` before saving what was typed, and keeps the previous value while the text isn't a number.
- Money is whole cents, zero or more: `@IsInt()` with `@Min(0)` on the DTO, and the same check in the form's model and in any shared schema.
- Anything that divides guards a zero denominator.
- A `find` that comes back empty has something to show. A message being jumped to, previewed or pinned may have been deleted.

## Empty states

- Every list has an explicit empty state, never a blank pane. What each one shows and says: [`writing.md` § Empty state pattern](ui/design-system/writing.md#4-empty-state-pattern).

## Accessibility on interactive elements

- `<button>` for an action and `<a>` or `Link` for navigation, never a clickable `<div>`. A reaction chip is a button with `aria-pressed`.
- A control that is off but still explains itself uses `aria-disabled="true"` with `tabIndex={-1}`. One that is simply off uses `disabled`.
- The root layout sets `<html lang="en">`.

## Aggregations in dashboards

- A stacked bar shows what is still outstanding in each segment (`Math.max(0, amount - collected)`), never the raw amount, or collected money counts twice. The same goes for points, tasks and hours.

## Privacy in fixtures and seeds

- No real person in a fixture or seed: made-up names, `@example.com` or `@local.test` addresses. The directory of publicly listed chapters is the only exception.
