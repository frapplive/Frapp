# Architecture Specification: Frapp

The map of the system: its parts, how a request, a message and a job travel through them, and the rules and odd-looking choices that span several of them.
The old text is in Git history at `89bcc2a`.

How to write code here is [`spec/engineering.md`](../engineering.md). Why a big choice was made is in the [decision records](adr/README.md). For any other subject, see [Which page owns what](#which-page-owns-what).

## 1. High-Level Stack

One repo, npm workspaces with Turborepo.

| Part | Runs on | What it is |
| --- | --- | --- |
| API, `apps/api` | Google Cloud Run | NestJS. Every database write goes through it, bar one: a client removes its own reaction directly (ADR-05). Chat clients also read chat straight from Supabase. It also runs the scheduled jobs and the chat push worker |
| Web app, `apps/web` | Vercel | Next.js. The whole product for members and officers |
| Phone app, `apps/mobile` | EAS, the app stores | Expo and React Native |
| Desktop app, `apps/desktop` | The member's computer | Electron window around the hosted web app |
| Public site, `apps/landing` | Vercel | Next.js. Marketing pages, legal pages and the waitlist |
| Developer console, `apps/console` | Its own Google Cloud machine | The team's own tool. It has its own Supabase project and is no part of the member app: [`developer-console.md`](../../docs/guides/developer-console.md) |
| Supabase | Supabase, one project per environment | Postgres, Auth, Storage and Realtime |

Outside services: Stripe takes payments, Expo delivers pushes, Sentry gets errors and traces, PostHog gets product events, and Anthropic, Google and AssemblyAI serve the AI features. The app's secret keys for them are on the API alone.

## How a request travels

1. The client calls `/v1/...` through the generated client in `packages/api-sdk`, with the Supabase access token and an `x-chapter-id` header.
2. `configureApp` in `apps/api/src/bootstrap.ts` applies the global setup, in order. The end-to-end tests call the same function, so new global setup goes there and not in `main.ts`.
3. The rate limiter runs first. It checks the token's signature itself, because a limit counted per member must not trust an unchecked token: [`api-architecture.md` § Rate limiting](../../docs/guides/api-architecture.md#rate-limiting).
4. The guards run: who you are, which chapter you act in and whether you still belong to it, then what you may do. `ChapterGuard` also applies the subscription and module locks. A school route uses `SchoolGuard` in place of `ChapterGuard`, never both.
5. The controller calls a service. The service reads and writes through repositories.
6. The answer is the DTO itself. A refusal or a failure is written only by `AllExceptionsFilter` ([Error responses](#error-responses)).

What to know before changing this path:

- The API talks to Postgres with a key that skips row level security. The guards and each query's own chapter filter are the only protection on this path. The ways a query may prove its tenant are in [`authorization-model.md` § The four tenancy-proof idioms](../../docs/security/authorization-model.md#the-four-tenancy-proof-idioms).
- The header decides the chapter. The token's `active_chapter_id` claim is only the default when there is no header (ADR-27). With neither, a member of exactly one chapter gets that one.
- Reads that arrive together may share the guards' lookups. A request that may write always checks again: [`multi-tenancy.md`](../behavior/multi-tenancy.md).

## How a message travels

1. The client saves the message in its outbox on the device, with a new `client_message_id`, then sends it to `POST /v1/channels/:id/messages`.
2. `ChatSendService.sendMessage` checks the sender may post in that channel and inserts the row in `chat_messages`.
3. Supabase Realtime carries the new row to every client that has the channel open. A trigger on the same insert signals each member who may read the channel, on a topic of their own, so their app reads its unread counts again.
4. The push worker, in the API process, sees the same insert. It claims the message id, leaves out anyone who has the channel open, applies each member's settings, and sends through Expo.

The rules for each step are in [§ 12](#12-chat-hot-path-architecture).

## How a job travels

There is no queue and no separate worker service. Jobs run inside the API process, and there are three kinds.

- **Scheduled.** A handler marked `@ReportedCron`, in `apps/api/src/application/workers/`. A bare `@Cron` fails a test, because its failures would reach nobody.
- **Triggered by a row.** The push worker listens to `chat_messages` through Realtime.
- **Long AI work.** A row in `ai_runs`, claimed with a lease by `AiRunWorkerService`. The client reads the run through the page it belongs to, such as a meeting's recording or draft. A new kind of run is added by registering its handler in `AiRunRegistry`.

What to know before adding one:

- Assume every instance runs every tick. A job guards itself in the database, by claiming a row, by a compare-and-set update, or by a delete that is safe to repeat. Two instances do overlap during a deploy.
- Jobs that run every minute first ask one database function, `scheduled_work_due`, whether there is work. When you widen what such a job reads, widen its line in that function too, or the new rows are never picked up.
- Staging sleeps when nobody uses it. A database job wakes it only for the work named in `api_work_due` and `api_morning_work_due`, so a new time-critical job must be added there or it won't run on staging.
- A job runs across every chapter, because it has no caller. Whatever it writes is tied to the chapter of the row it found.
- A cron hour is UTC.
- On staging, a chapter that has moved to production is skipped, unless the job sets `keepWhenMoved: true`. That is only for deletion sweeps that must finish past a retention date.

The list of jobs and how to watch them: [`api-process.md` § In-process scheduled jobs](../../docs/ops/deployment/api-process.md#in-process-scheduled-jobs).

## 3. Applications

### 3.1 API (`apps/api`)

- Architecture pattern: interface, then application, then infrastructure, with the domain innermost and importing none of them. dependency-cruiser enforces it: [`api-development` § Architecture](../../.claude/skills/api-development/SKILL.md#architecture).
- Production runs one instance on purpose, and staging at most one. The rate limiter's counts and the push worker's cache live in that process's memory, so a second instance would double the limits and use stale channel data ([#2307](https://github.com/frapplive/Frapp/issues/2307), [#2917](https://github.com/frapplive/Frapp/issues/2917)). Settle both before raising it.
- Its CPU stays on between requests, because the jobs and the Realtime subscription run then: [`cloud-run.md` § Shape](../../docs/ops/deployment/cloud-run.md#shape).
- TypeScript's `strict` is off in `apps/api/tsconfig.json`, with null checks turned on by themselves. Nest sets DTO fields without a constructor, and full strict refuses that.
- A model provider's SDK is imported only in `infrastructure/ai/`.

### 3.2 Web App (`apps/web`)

- The app's screens are in `apps/web/frapp/`. Anything outside that folder may be old code waiting for removal: [`cutover.md`](../ui/cutover.md).
- Dark only, with no theme provider on purpose.
- Vercel doesn't deploy a push by itself. CI starts each deploy, so that the database migration goes first (ADR-21).

### 3.3 Mobile App (`apps/mobile`)

- The app's screens are in `apps/mobile/frapp/`. Dark only (`userInterfaceStyle` in `app.json`).
- It keeps no active chapter of its own. It reads the chapter from the token: [`multi-tenancy.md`](../behavior/multi-tenancy.md).
- One module owns the saved session, `lib/session-store.ts`. The app answers from memory, and the keychain holds the session in pieces, because one entry can't hold it whole. The pieces keep the layout older builds wrote: a phone can run older JavaScript again, and it has to find the session. On an iPhone the session can be saved and read while the phone is locked, once it has been unlocked since it was started (Paul, 2026-12-22, #8771): a long recording refreshes it while locked. The profile copy can't. A sign-in an older build saved moves over at the first opening.
- Building, updating over the air and testing: [`docs/mobile/`](../../docs/mobile/) and [`mobile.md`](../../docs/ops/deployment/mobile.md).

### 3.4 Landing (`apps/landing`)

- It never identifies a visitor. So it never imports `@repo/observability/identified-posthog`, and a test holds that.

### 3.4a Desktop (`apps/desktop`)

- It loads the hosted web app and bundles none of it. A web change reaches members with no desktop release. Only a change to the shell needs one: [`desktop-releases.md`](../../docs/ops/deployment/desktop-releases.md).
- There are two apps, Frapp and Frapp Staging. Which one it is gets fixed at build time in `src/shared/variant.ts`.
- To run the shell against your own web app: `npm start -w apps/desktop -- --app-url=http://localhost:3000`, or set `FRAPP_DESKTOP_APP_URL`. Both work only in an unpackaged run.
- Never point one app at the other's environment. Sign-in finishes in the browser and would come back to the other app.
- The script is named `start`, not `dev`, so that `npm run dev` at the root doesn't open a window.
- Google and Apple sign-in happen in the default browser. The link back is accepted only when it matches a sign-in started in this app within the last ten minutes, because any web page can open such a link.
- The web page reaches the computer only through `window.frappDesktop`, declared in `src/shared/bridge.ts`.
- The window buttons sit in a strip of their own above the web app, not in its top row (Paul, 2026-11-30).
- A ready update shows no system notification (Paul, 2026-12-03).

## 4. Shared Packages

| Package | Holds | Know this first |
| --- | --- | --- |
| `api-sdk` | The typed API client | Only `src/types.ts` is generated. The rest is written by hand and safe to edit |
| `brand-assets` | Logos and icons | |
| `chapter-theme` | A chapter's color turned into a palette | The API imports the root. Browser code imports `./accent-vars`, so that the palette engine isn't shipped to it |
| `chat-core` | Chat for web and phone: outbox, Realtime topics, message state | It has no root export. Import by subpath. It asks each app for storage and network adapters, and the outbox one has no default on purpose, because a default would lose messages quietly |
| `color` | Color math | |
| `eslint-config` | Lint rules, the UI rules included | |
| `formatting` | Dates, money, CSV | A date with no time is read as midnight UTC, which is the day before in America. Show one with the date-only helpers, and write one with `localIsoDate`, never `toISOString().slice(0, 10)`. Every CSV cell goes through `toCsvCell`, so that a name can't run as a formula |
| `hooks` | Every read and write a screen makes | [`engineering.md` § Client reads and caching](../engineering.md#1-client-reads-and-caching) |
| `observability` | Event names, error codes, PostHog setup | `./next` is anonymous. `./identified-posthog` is for web and phone only |
| `org-archetypes` | Module catalog, organization types and their vocabulary, and the config a new chapter starts from | |
| `theme` | Design tokens | The old theme is still in it until the sweep. New UI uses `tokens.ts` and `frapp.css` |
| `typescript-config` | Shared compiler settings | |
| `validation` | Limits, upload allowlists and form rules the API and clients share | |

A package never imports an app, and an app never imports another app.

## 5. Data Model (Supabase Postgres)

The tables and columns are in `supabase/migrations/` and `apps/api/src/infrastructure/supabase/database.types.ts`. How to add or change one: [`database.md`](../../docs/guides/database.md). Schools, councils and rush across a campus: [`school-layer.md`](school-layer.md).

What the schema doesn't tell you:

- `members.role_ids` is a plain list with no foreign key. Look roles up within the chapter, or another chapter's role could count.
- A missing row in `chapter_points_config`, `chapter_service_config` or `chapter_goals` means the defaults, or no goal. Never treat it as an error and never backfill it.
- A module is on unless the chapter's config says `false`, so one missing from the config is on. The exception is `BETA_OFF_MODULES`, which are off whatever the config says. Ask `isModuleEnabled`, never the column.
- `chapters.accent_color` is a copy. The real value is `branding.colors.accent`. Don't add a third place to read it from.
- `chapters.subscription_status` blocks writes, not reads: [`api-architecture.md` § Subscription enforcement](../../docs/guides/api-architecture.md#subscription-enforcement-chapterguard).
- An invite is claimed only after every other check has passed, and the claim is undone if adding the member fails. A chapter's reusable link is never claimed. Keep that order, or a refused person uses up the invite. Undo a claim only when no membership row was written and the invite hasn't been revoked since, because otherwise a second person could join on it.

### Points & Events

- A transaction's category is one of `ATTENDANCE`, `ACADEMIC`, `SERVICE`, `FINE`, `MANUAL`, `STUDY` or `PREDICTION`. Nothing writes `STUDY` since 2026-12-22 (#8758); old rows keep it.
- The points ledger is only ever added to. A correction is a new row, and a balance is the sum of the rows: [`points.md`](../behavior/points.md).

### Communications

- There are two poll systems. `poll_votes` belongs to the old one, and a poll card's votes are rows in `chat_message_actions`: [`polls.md`](../behavior/polls.md). Reactions are split the same way, between `message_reactions` (old) and `chat_message_actions`.
- `chat_messages.kind` has no database check. The allowed kinds are `CHAT_MESSAGE_KINDS`, kept in three places: `@repo/validation`, `chat.entity.ts` and `@repo/chat-core`. Change all three.
- `chat_message_attachments.external_url` is always null for messages imported from Discord. Discord's links are signed and expire, and serving one would go around our private bucket. `discord_import_files` lists the files that failed to copy.
- `client_message_id` and `external_message_id` stay separate columns. The first stops a retry from posting twice, and the second stops an import from doing so.

## 5.1 Repository Conventions

- Only a repository calls the database, one per table or aggregate. The few exceptions are named in [`engineering.md` § Server reads and repositories](../engineering.md#2-server-reads-and-repositories). Don't add one.
- Inject `FrappSupabaseClient`, never the bare `SupabaseClient`. The bare one has no table types, so a wrong column name compiles.
- Never cast an insert or update payload to make it compile. The cast hides the same mistake.
- There is no shared base repository on purpose. It would need casts that switch off the type checks above.
- The rest, with examples: [`api-development` § Repository conventions](../../.claude/skills/api-development/SKILL.md#repository-conventions).

## 6. Authentication and Authorization

- Members sign in with a password, a six-digit code sent by email, Google or Apple. The emails carry a code and never a link.
- The `users` row is made on the first signed-in request, by `AuthSyncInterceptor`. `supabase_auth_id` ties it to Supabase Auth.
- Apple may send no email. The row then gets `noreply+<auth-id>@users.invalid`. A later real address replaces only that placeholder or an Apple relay address, never a real one.
- When two sign-in methods share an email, Supabase Auth links them. We never merge `users` rows.
- Provider settings and email templates: [`supabase.md`](../../docs/ops/deployment/supabase.md). Roles and permissions: [`rbac.md`](../behavior/rbac.md). Which guard each route uses: [`authorization-model.md`](../../docs/security/authorization-model.md).

## 7. Storage (Supabase Storage)

An upload takes three steps. The client asks the API for a signed link, sends the file straight to Storage, then names the path in a normal write, which claims it. A read is a signed link too.

- Every bucket is private and declared in a migration. Never make or change one in the dashboard only, because a new environment wouldn't have it.
- No bucket has a row level security policy, on purpose. Clients never reach one directly, so a policy would only add a way in.
- `IStorageProvider` has no public-link method on purpose.
- Never make an upload link for the `reports` bucket, because a member's own file could then pass as a report.
- A bucket's `allowed_mime_types` is the only type check on the upload itself, because a signed link can't fix a type. It checks the type the client claims, never the bytes.
- Most buckets allow 25 MB (`MAX_UPLOAD_BYTES`). `backwork`, `chat` and `chat-archive` allow 100 MB, `meeting-audio` 200 MB and `ask-photos` 5 MB.
- Only videos may use chat's 100 MB. The API holds other files to 25 MB by reading the stored size when a message claims them.
- `[storage] file_size_limit` in `supabase/config.toml` is 200 MB because it must be at least as large as the biggest bucket's. Don't lower it to 25 MB. A hosted project's own limit is a dashboard setting, recorded as 100 MB, so a longer recording fails there until it is raised ([#712](https://github.com/frapplive/Frapp/issues/712)).
- Build a path with the functions in `apps/api/src/domain/constants/storage.ts`, never by hand. The deletion jobs use the same functions and count an empty folder as success, so a path written another way is never deleted.
- `chat-archive` paths use the import's id, because files are uploaded before their channel or message exists.

What may be uploaded and how it is checked: [`content-validation.md`](../../docs/security/content-validation.md).

### Photo metadata

- A stored photo keeps its orientation and the time it was taken: `DateTimeOriginal`, `OffsetTimeOriginal` and `SubSecTimeOriginal`. Location and device details are removed. Keeping the time is Paul's pick (2026-12-10, [#7567](https://github.com/frapplive/Frapp/issues/7567)).
- The API strips a photo when a write claims it. A new kind of member upload must call `stripUploadedPhotoMetadata` itself, and a file copied in from elsewhere goes through `withoutPhotoMetadata`.
- A photo attached to an Ask question is stripped on its way to the model, and refused if it can't be (#8652). Its stored copy isn't stripped.
- A file copied in from Discord isn't stripped on the server.
- Photos stored before this existed still carry their metadata ([#6494](https://github.com/frapplive/Frapp/issues/6494)).

## 8. Realtime (Supabase Realtime)

Realtime is used five ways.

- **Table changes, for the open thread.** A client sees the open channel's `chat_messages` rows that row level security lets it read. Realtime runs that check once per listener for every row, so never listen to a busy table without a filter.
- **The chat inbox, for every other chat signal.** Database triggers work out who may read the channel as the row is written, and send each of them one private broadcast on `inbox:<user id>`: ids and times for a message, the row for a reaction or vote (#5754).
- **Presence**, for who has a channel open. Typing is a broadcast.
- **Change pings, for everything else.** Database triggers send a private broadcast on a topic such as `events:<chapter id>`, and the client reads again through the API. These tables have no client read policy, so table changes would deliver nothing.
- **The vote on bids** (#7674). The vote's own database functions send a bare `change` to read again on `bid-vote:<chapter id>`, which anyone in the chapter may listen to, and a `count` of how many have voted on a name on `bid-vote-count:<vote id>`, which only that vote's voters and whoever may run votes can join. Neither ever carries an answer or a person. An open vote page also reads again every 15 seconds.

Traps:

- A table that isn't in the `supabase_realtime` publication joins fine and stays silent. So does a ping topic that doesn't match its trigger.
- Ping, inbox and vote topics are spelled in `packages/chat-core/src/change-topics.ts`, in what sends them (the `realtime_notify_*` triggers and `rush_bid_vote_signal`), and in the `realtime_messages_scoped_select` policy. Change them together, in a new migration.
- Realtime sends a table's deletes to everyone who listens to it, whatever row level security says. The open thread is the only listener, and gets bare ids. A reaction taken back travels through the inbox. App builds from before 2026-12-23 listen for those deletes too.
- A private topic is checked when it is joined, not per message. So a trigger that sends to one member's topic must decide each time whether they may still have it.
- Supabase counts every broadcast once per member it goes to, against a limit for the whole project. Over the limit it drops them or disconnects listeners, and the writer is not told. A dropped inbox signal leaves a badge or a reaction stale until the app next reads.

Opening, closing and rejoining topics: [`realtime-connection.md`](../ui/resilience/realtime-connection.md) and the [`realtime-resilience`](../../.claude/skills/realtime-resilience/SKILL.md) skill.

## 10. API Contract Strategy

- The contract is generated from the controllers and DTOs, and both results are committed: `apps/api/openapi.json` and `packages/api-sdk/src/types.ts`. After changing a controller or DTO, run `npm run openapi:export -w apps/api`, then `npm run generate -w packages/api-sdk`. `npm run check:api-contract` fails when they are behind.
- Phones keep old builds for months. `npm run check:api-breaking:shipped` blocks a change that would break one.

### Error responses

- Every error has `statusCode`, `error`, `message` and `requestId`. `message` is a string or a list of strings.
- `code` is there only when the refusal has one. It is left out, never null.
- A code is public and permanent, because installed apps check for it. Never rename or reuse one. It is lowercase with dots and starts with the area that refuses. `DEGRADED`, from `/health/ready`, is the one exception.
- Add every new code to `packages/observability/src/api-error-codes.ts` and say there whether it means a bug in a client or something a member can cause. A test fails otherwise.
- Clients branch on `code`, read with `codeOf` from `@repo/api-sdk`. Some installed builds still match on the message text ([#2995](https://github.com/frapplive/Frapp/issues/2995)), so check for that before rewording one.
- A failure that becomes a 500 never shows its own code or text.

How the API throws a refusal: [`engineering.md` § Errors and result shapes](../engineering.md#3-errors-and-result-shapes).

## 11. Quality Standards

The standards are [`engineering.md`](../engineering.md). Which checks block a merge, and why test coverage is measured but blocks nothing: [`quality-gates.md`](../../docs/ci-cd/quality-gates.md).

## 12. Chat Hot-Path Architecture

- A retry sends the same `client_message_id`. A unique index turns the second insert into the first one's answer (ADR-03).
- `canAccessChannel` in `apps/api/src/domain/utils/channel-access.ts` decides who may read, post, vote and the rest. The database function `chat_channel_readable_by` is its twin, for reads that come straight from a client (through `can_read_chat_channel`) and for who gets a chat signal. Change both together.
- A row that arrives by Realtime doesn't know who is looking. `chat-core` hides blocked senders on live rows, and the API hides them on reads. A new way to show messages must do one of the two.
- A push is sent at most once. The worker claims the message id in `chat_push_dispatches` before it sends, so a crash in between loses that push instead of sending it twice.
- After every reconnect the worker looks back 15 minutes for messages nobody claimed.
- The presence topic and payload are a contract between the clients and the worker, held by `packages/chat-core/src/presence-contract.spec.ts`. When they drift, members get pushes for the channel they are looking at.
- Imported messages send no push and never count as unread.
- There is no Edge Function. Sending went through one once (ADR-11), and the Discord import's file copy did until the import was removed (ADR-26).

What a member is owed when sending fails: [`message-delivery.md`](../ui/resilience/message-delivery.md). Chat's rules: [`chat/`](../behavior/chat/README.md). Who gets a push: [`notifications.md`](../behavior/notifications.md#chat-notification-preferences).

### Hot path vs cold path

- The hot path is what a member waits on inside a conversation: sending, reacting, voting, reading a channel. It must feel instant. The numbers for reads are in [`observability.md` § Speed budget](../behavior/observability.md#speed-budget).
- The cold path is the rest of the writes: settings, webhooks, exports, imports. Its budget is about 2 seconds, so don't hold it to the read budget.

## 13. AI Corpus Architecture (v1)

What the AI may read, do and say is [`ai.md`](../behavior/ai.md). How to call a model is [`api-architecture.md` § Calling a model](../../docs/guides/api-architecture.md#7-calling-a-model). Attacks and defenses are in [`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md). This section is how a chapter's own writing is indexed and searched.

### Sources

- Documents, meeting minutes and chat. Database triggers mark a source for indexing again when it changes, and drop its old passages in the same transaction. A service that writes one doesn't have to tell the index.
- Files it reads: PDFs with a text layer, `.docx`, `.xlsx`, `.pptx` with speaker notes, plain text and CSV. Files it doesn't: `.doc`, `.xls`, `.ppt`, images and scanned pages ([#4373](https://github.com/frapplive/Frapp/issues/4373)).
- Office files have a size cap, and Word files are read in a separate thread with its own memory limit. A large one can otherwise use up the API's memory and take the process down.
- A chat source is one channel's messages for one day, and the day turns at 09:00 UTC. A changed day waits about ten minutes before it is indexed again. Direct messages are never indexed.
- A new kind of source needs an adapter, its entry in `CORPUS_SOURCE_ADAPTERS`, and its type in both the code's list and the database check.
- When you change how a source is cut into passages, raise `CORPUS_PIPELINE_VERSION`. Everything is then indexed again in the background.

### Retrieval

- `CorpusRetrievalService.retrieve` runs a meaning search and a word search and merges the two by rank. If the provider that turns the question into a vector is down, it uses the word search alone.
- The chapter id comes from the guard or the run, never from the request body or the model. The database function also takes the member and returns nothing when they don't belong.
- Each result is checked again for whether this member may open its source. Never skip that, because the index is shared by the whole chapter.
- Old minutes and chat count for less, down to half. Documents don't, because bylaws don't expire.

### What is built (2026-11-12, #720)

- The tables, the background indexing and the search are built and in use.
- There is no approximate vector index on purpose, because one chapter is small. A search compares every passage of the chapter by a shortened vector, then ranks the nearest 200 by the full one. The first step must read only `corpus_search_rows`, one small row per passage that a trigger keeps in step: reading the full rows from disk made the first question after a quiet spell time out (#8551).
- That table is split by chapter, and a search reads its chapter's part once, from end to end, for the vectors and the words together. Don't add an index into it or mix chapters in one table: either way it is fetched a page at a time, which is several times slower when it isn't in memory.
- `scripts/pglite/tiers/ai-corpus.mjs` holds the search to its rules, one chapter never seeing another's passages included.

### Citation protocol

- Every claim points at a quote. The quote must be in the source word for word and be at least 10 characters, or be a whole line of it. A shorter fragment matches almost anywhere, so it proves nothing.
- We check quotes ourselves instead of using a provider's citation feature, so that any provider can be swapped in (Paul, 2026-11-11, [ADR-28](adr/adr-28.md)).
- One call can't return both citations and structured output. A feature that needs both makes two calls.

### Model access

- Every call goes through `AiGatewayService`. It checks the chapter's consent, sets the spend aside, picks the model from `ai-model-catalog.ts`, checks citations and records the cost. A call around it skips all five.
- Nothing is stored with a provider: no uploaded files, no provider-side indexes, no saved threads.
- A tool names the permission and module of the route it copies, and only reads or proposes. A person confirms every write.
- An answer streams over a `POST`, and a refusal over consent, a switch or a photo comes before the stream opens, as an ordinary error. A spending cap or a failure comes inside it. The events have a version, in `@repo/validation`, because old phone builds read them.
- Keep no prompt or answer text anywhere new. The few places that hold it are listed in [`ai.md` § Stored AI text](../behavior/ai.md#stored-ai-text).

### Evals

- `npm run test:ai-evals -w apps/api`. They use a scripted model, so they prove our rules and not a real model's judgment. How to add a case: [`apps/api/test/ai-evals/README.md`](../../apps/api/test/ai-evals/README.md). Real answers are judged in [`ask-answer-quality.md`](../../docs/ops/ask-answer-quality.md).

## 14. Vault Key Management

Not built, and parked (Paul, 2026-11-24, [#5951](https://github.com/frapplive/Frapp/issues/5951)). [`vault.md`](../behavior/vault.md) is the design. When it comes back, these parts belong here:

- Each chapter has its own key, held in a managed key service. The app can ask for it to be used and can never read it.
- Recovering a chapter's vault takes two people, and no single Frapp account can do it.
- Each recovery is written to a log in a separate database, so that whoever can change the main one can't change the record. The public transparency report is made from that log.

## 15. Theming Model

- A chapter picks one color. The API turns it into a palette in `apps/api/src/application/services/chapter-palette.ts`, the only code that does, and stores it in `chapters.theme_palette`.
- Clients read it with `readChapterAccent`, which returns one whole set or Frapp's own. Never mix a chapter's color with a default one, because the text contrast is worked out per set.
- Backgrounds, the sidebar and text never take the chapter's color. Measured on the sidebar, it broke the text contrast.
- When a color can't be used, that is logged and the save still goes through.
- After changing the palette engine, raise `CHAPTER_PALETTE_ENGINE_VERSION`. An hourly job then redoes stored palettes.

Owner: [`accent-engine.md`](../ui/design-system/accent-engine.md).

### Monospace decision

Fixed-width text uses the device's own font on purpose. Don't bundle a web font for it.

## 16. Mobile Chat Architecture

- The phone and web share `packages/chat-core`. Each supplies its own storage, network state and outbox. Web's outbox is in IndexedDB through Dexie, and the phone's is in AsyncStorage.
- Phones close sockets when the app goes to the background. Coming back must join the topics again and catch up, and must not trust what the old socket reported: [`connection-state.md`](../ui/resilience/connection-state.md).
- The phone keeps only each channel's first screen of messages. There is no local message database.

## Which page owns what

| Subject | Page |
| --- | --- |
| One way per concern in code | [`engineering.md`](../engineering.md) |
| Keeping chapters apart | [`multi-tenancy.md`](../behavior/multi-tenancy.md) |
| Guards, row level security, tenancy proofs | [`authorization-model.md`](../../docs/security/authorization-model.md) |
| Roles and permissions | [`rbac.md`](../behavior/rbac.md) |
| API rules, rate limits, calling a model | [`api-architecture.md`](../../docs/guides/api-architecture.md) |
| Changing the database | [`database.md`](../../docs/guides/database.md) |
| Chapter config and modules | [`chapter-config.md`](../behavior/chapter-config.md) |
| Money | [`billing.md`](../behavior/billing.md) |
| What is deleted and when | [`data-retention.md`](../behavior/data-retention.md) |
| What a client does offline, on a slow line or after sleep | [`resilience/`](../ui/resilience/README.md) |
| Logs, errors, events, speed | [`observability.md`](../behavior/observability.md) |
| Alerts | [`alert-routing.md`](../../docs/ops/alert-routing.md) |
| Environments and secrets | [`spec/environments/`](../environments/README.md) |
| Deploys | [`docs/ops/deployment/`](../../docs/ops/deployment/README.md) |
| How each feature behaves | [`spec/behavior/`](../behavior/README.md) |
