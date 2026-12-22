# API Architecture

The traps in `apps/api` that the code and its checks don't show you.
The old text is in Git history at `89bcc2a`.

How to add an endpoint, a repository, a module or a guard chain is in the [`api-development`](../../.claude/skills/api-development/SKILL.md) skill. The one way each concern is done is in [`spec/engineering.md` § How Frapp is built](../../spec/engineering.md#how-frapp-is-built-one-way-per-concern). Read those first.

## 1. Layered architecture

The layers and what each holds: [`api-development` § Architecture](../../.claude/skills/api-development/SKILL.md#architecture). Every Nest module lives under `src/modules/`, and nothing but a module file and its spec does.

### Never trust the client

- A property with no decorator is safe, because the pipe refuses it. The dangerous one has only `@IsOptional()`, `@ValidateIf()` or `@Allow()`: it passes, and nothing checks its value. `dto-constraint-coverage.spec.ts` finds these, and any `@IsInt()` with no ceiling.
- Nothing finds the next two, so check them yourself: an amount of money or points needs a bound on both sides, and an id that reaches a `uuid` column needs `@IsUUID()`, or a bad value becomes a 500. Add a row to the table in that spec for each.
- When a controller spreads a DTO into a write, the server's own keys go last: `{ ...dto, chapter_id: chapterId }`. The pipe already refuses a sent `chapter_id`, so this order only matters the day a DTO gains that property, and then it is the only thing stopping a write into another chapter. An HTTP test can't see the order, so `write-payload-ordering.spec.ts` calls the controller method directly. Add a new write there.
- A boolean in a body takes `@IsStrictBoolean()`, never `@IsBoolean()`, because the pipe turns the string `"false"` into `true`.
- A boolean in a query takes `@IsBooleanQueryString()` and is read with `parseBooleanQueryParam`. Reading it with `=== 'true'` treats an accepted `1` as false.
- A list's `limit` takes `@IsInt()`, and the service clamps it with `clampListLimit`. Don't add `@Max(200)`: a slightly high limit should give a full page, not a 400. The coverage spec's `UNBOUNDED_INTS` takes its reason.

## 2. Guards and interceptors

The order of the chain, what each guard sets and which decorators exist: [`api-development` § Auth and guard chain](../../.claude/skills/api-development/SKILL.md#auth-and-guard-chain). What each guard proves, and what requests share: [`authorization-model.md` § 1](../security/authorization-model.md#1-the-model-in-short).

### Subscription enforcement (ChapterGuard)

Reads always pass. For a write:

| `subscription_status` | `@FreeTier()` route | Any other route |
| --- | --- | --- |
| `active` | allowed | allowed |
| `incomplete` | allowed | refused |
| `past_due`, first 3 days | allowed, unless also `@GraceBlocked()` | refused |
| `past_due`, after that | refused | refused |
| `canceled` | refused | refused |

- `@SubscriptionExempt()` passes in every row. It is for two kinds of route only: billing recovery, so a chapter can pay its way back, and member safety, such as reporting, blocking, and cutting off a calendar link or a Google connection. App Store Guideline 1.2 has no billing exception, and `@FreeTier()` is not enough because it stops when the grace period ends. A read sent as a `POST` may take it too, because the lock would count it as a write.
- `subscription.decorator.spec.ts` is the roster of all three marks. Add every new one there.
- A route with no `ChapterGuard` is not locked. A member's own settings and analytics events are meant to be that way. `POST /v1/invites/redeem` is not: it has no guard because the chapter that matters is the invite's, so `InviteService` applies the lock itself with `isSubscriptionHardLocked`. A new unguarded write that changes a chapter must do the same.

### Rate limiting

- `read` (100 a minute) and `write` (30 a minute) count per handler per caller. They are not a total for the app.
- `unverified` (200 a minute) is a total for the app: one counter per address, for requests whose token did not verify. Past it an invalid token gets a 401, not a 429, because a client recovers a dead session only on a 401.
- For another limit, put a profile from `throttle-profiles.decorator.ts` on the handler, and add a case to the table in `custom-throttler.guard.spec.ts`. Match it to the method: a `read` profile on a `POST` does nothing, with no error.
- `@ThrottlePublicTokenRead()` changes the `write` bucket despite its name, so it belongs on a `POST`.
- Don't register a new named throttler. It would run on every route in the app.
- To opt a route out, name every bucket: `@SkipThrottle({ read: true, write: true, [UNVERIFIED_BEARER_THROTTLER]: true })`. A bare `@SkipThrottle()` skips nothing. Do it only where something else limits abuse, such as Stripe's signature check.

## 6. Performance patterns for services

### Independent reads in loops

- Never read one row per item. Read the batch in one query and group it in one pass into a `Map` keyed by the parent's id.
- A list of ids is not a tenant boundary, because the API's key bypasses RLS. A batched read also filters by its parent: `.eq('channel_id', channelId)` and then `.in('id', messageIds)`. `SupabaseChatMessageRepository.findAuthorAvatarPaths` is the one to copy.
- When the answer is a total, call an RPC that groups in Postgres and don't transfer the rows.
- An RPC's result is cut at the project's `max_rows` like a table's, with no error. When it can pass that, page it with `fetchAllPages`, ordered by something unique.
- Look a result up by the id the database returned, never the id in the request. Postgres accepts a `uuid` in any case and answers in lower case, so an upper-case id finds its rows in the query and then misses every key in the `Map`. A miss reads as zero.
- In a list, a failed extra read may be left out and logged. On a detail view it must fail the request, because a zero there looks real.

### List queries: filter before `limit`

Put the filter in the query. A filter applied in code after the row cap returns short pages while more rows match. Don't check a time again in the service either: its clock is later than the query's, so a row can drop out between the two.

## 7. Calling a model

Every call goes through `AiGatewayService`. Import `AiModule` and inject the gateway, never a provider SDK or an adapter ([ADR-28](../../spec/architecture/adr/adr-28.md)). Consent, spend caps and the usage ledger happen inside it.

- Name a task, not a model. Tasks and their models are in `domain/constants/ai-model-catalog.ts`. Before changing a task's model, run [the bake-off](../../apps/api/test/ai-evals/README.md#the-bake-off-4311).
- `unavailable`, `refused` and `invalid_output` are ordinary results: show the member something for each. Only a provider failure throws, as `LanguageModelError`. Answer `reason: 'consent'` with `aiConsentRefusal(detail)`.
- The gateway checks citations in a tool loop. It does not check a quote inside a structured result: do that with `isQuoteGrounded`.
- `AiEnabledGuard` goes first on an AI route, before `SupabaseAuthGuard`, so a server with no provider answers 404.
- A feature that reads chat asks `chatAuthorsWhoSaidYes` first and reads nobody else's messages.
- No prompt, source or answer goes in a log line, an error, a span or an analytics property.
- In a test, use `new ScriptedLanguageModel({ 'your.task': (request) => ({ ... }) })`. Locally, `AI_PROVIDER=scripted` runs the whole flow with no network, on the replies in `infrastructure/ai/scripted-replies.ts`.
