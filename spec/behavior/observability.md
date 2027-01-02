# Observability rules

What someone adding a screen, a route, an event or an error report has to know and can't get from the code or its tests: what may never leave the process, which provider owns which signal, and why some settings look wrong on purpose. The code and its tests are the record of the rest, and `frapp-internal/alerts/where-alerts-go.mdx` holds the alerts. The old text is in Git history at `c731e38`.

Opt-out and account deletion are in [`data-retention.md`](data-retention.md#analytics-events-pseudonymous).

## Provider ownership

- Exceptions are counted only in Sentry, and presses, route views and replay live only in PostHog. A named event goes to PostHog and is a row of our own ([§ Records](#records)). PostHog exception capture and Sentry Replay both stay off, because running both would count every error and every session twice.
- A provider's dashboard setting counts as behaviour. One that disagrees with this page is a bug to fix, not a reason to rewrite the page.
- Feature flags and analytics never decide what someone may do. Guards and permissions do.
- One PostHog project holds everything, because the free plan allows one (Paul, 2026-12-02). Filter every insight by `environment`: events up to the end of 2026 include staging's, which hashed with its own salt, so a person has a different id there.
- PostHog's `reset()` clears `environment`, so a client registers it again after every reset.
- The analytics salt and a PostHog personal API key never go in a client bundle, because the salt would turn pseudonyms back into ids. A `phc_` project token may ship, because it can only write.
- Named product events go through the API, which keys them and checks the chapter's opt-out. The client SDKs send only presses, route views, UI events, app lifecycle events and the `sentry-error-correlated` marker.
- The landing site stays anonymous. It never asks for an identity, joins a chapter group or links a visitor to an account, and it reports errors to its own Sentry project.
- Only the API's AI gateway reports on model calls. Clients never do.

### Route views

- A route view carries the route's template, never an id from the address.
- `capture_pageview` stays false, because the SDK's own page view reads the real address and fires before the opt-out is known.
- On the phone, the same screen with new params is a new visit. On web, a changed query string is not.
- The first launch events of a cold start usually go unrecorded, because an app's own SDK sends nothing before the chapter's opt-out is known. That loss is accepted.

### Interaction events

- Every interaction is recorded with its context (Paul, 2026-12-19: "every event should be collected"), so a report like "Copy link did nothing" can be read from the data.
- Build a new screen from the kit's controls, sheets and toasts, and copy through the app's `writeClipboard`. They record the press, the sheet, the toast and the copy. A hand-made control records nothing useful.
- A control's recorded name is its `track` prop or its fixed label. It is never built from data, because the name would carry a member's or a chapter's words out.
- Any other UI event is one of `UI_EVENTS`, sent with `captureUiEvent`. Its name says what happened in kebab-case, and it carries only the keys listed for it there. Add a new event to that list first.
- `request-failed` counts failures somebody could have seen. Reads that got no answer, and what the app sends by itself (`SENT_BY_ITSELF`: read marks, a push token), are one event until something is answered again, because a dropped connection fails everything a screen asked for at once, and none when the app was away for any of it. Any other write that got no answer always counts. Every call the recorder keeps still has its own row ([§ Records](#records)).
- A flow that can fail, stall or be abandoned says so in an event. One that can fail without a trace is a defect.
- Never sent: what a member types, message, document or photo content, member names, and the words a row shows. The Privacy Policy promises this in section 1, so changing it changes that page too.
- Nothing is sent while the chapter is opted out.

## Correlation schema

- The request id, the Sentry trace id, the Sentry event id and the PostHog ids are four different things. Never copy one into another's field.
- `x-request-id` is a label, never a credential, because a caller can set it.
- `GET /v1/analytics/identity` is the only source of the user and chapter pseudonyms. Clients never hash an id themselves.
- Clients cache that answer by Supabase auth uid and chapter, ask only once the uid is known, and clear the old identity while the next one loads. A swap of accounts on one device can keep the same chapter, and a cache keyed on the chapter would keep the last member's id.
- The chapter pseudonym is null for someone who isn't a member, because the chapter can come from a header nobody has verified.
- Create spans through the Sentry SDK. A span made with `@opentelemetry/api` never reaches Sentry.

### What an event the API sends carries

- `app` and the app version are labels, not authority, because any caller can set those headers. The desktop app reads as `web`.
- A client payload that sets `app` or a `$` key is refused even where analytics isn't configured, so local runs fail the way production does.
- Activation events are keyed by the chapter and carry no person's id. Feature events are keyed by the member and carry the chapter as a group.

## Privacy and replay

- Never send to Sentry, PostHog or any other outside monitoring or analytics service: raw user or chapter ids, emails, IP addresses, tokens, query strings, request or response bodies, chat, document or upload content, or AI prompts and answers. The one exception is the keys of a database query, without their values.
- Session replay stays off in every environment until Paul approves the disclosure, the consent and how long recordings are kept, and until chat and documents are shown to be masked. Masking inputs is the floor, not proof.
- A chapter's opt-out takes effect at once, including for a recording already running.
- The `sentry-error-correlated` marker in PostHog carries ids, route, status class and release only. It never carries the exception's type, message or stack, because PostHog isn't where errors are read.
- PostHog ids may be put on Sentry events. Sentry's exception never goes the other way.

## Release naming

- A source map upload that fails doesn't fail a build. Failing to strip the maps or to restore `dist` does, because that would ship a wrong image.
- The mobile release is the app id, version and build. The Git SHA is a tag, because one store build receives many updates.

## Logging sinks

- The API's own logs may hold raw user and chapter ids. They never hold an email, an IP address, a token, a body or a query string.
- The API's own output goes to Google's log and nowhere else. Never pipe it to PostHog or Sentry.
- Google's request log keeps the full address and the caller's IP for every request. A new route that takes a credential in its query goes on the exclusion filter in `scripts/gcp/bootstrap.sh`, or the credential is logged _(untested)_.

## Records

- The API writes one row for each request that writes, for each read that failed, was refused, took over a second, was hung up on or had something to add, for each run of a scheduled job, for each try of an AI run, and for each named event. A row is a line in Google's log, in the shape of `Row` in `@repo/observability`.
- Web and the phone write rows too, and send them to `POST /v1/rows`. No screen does anything for these:
  - One for each call the app makes to the API, by the same rule as the API's own row of it and with the same request id. Reads the API answers in one batch count as one call.
  - One for each screen: which, from where, and how long until its content. The first after a start says `cold`: on web it is timed from when the page started, on the phone from when the app's own code began to run, so what Android and iOS do before that isn't in it. One that a notification brought to the front says `back`. The screen a notification opens is timed from the press on it, whatever else was touched before or meanwhile. A page the app goes on from by itself, before it has shown anything, leaves none. A mark a page takes off its own address once it has acted on it, such as the message a link goes to, opens no screen as it goes (`ONE_SHOT_ADDRESS_PARAMS`, and `ONE_SHOT_PARAMS` on the phone). Sign-in, the Terms and the other pages before the app are screens too. The time leaves out what nobody could see: what covered the phone's app, such as Control Center, and a screen that came up while the app was still behind another. What an emailed code opens is timed from its last digit, and what the keyboard's own button sends from that button.
  - One for each sheet opened, each sheet closed, each toast, copy, error card and file that went up or failed to, and on the phone each photo pick.
- One for each notification pressed (`notification-opened`): its category, how the app was, the screen that opened, and how long until its content. Another screen than `NOTIFICATION_PROMISES` says, or none within 10 seconds, is `failed` with `wrong-screen`. One the app can't show and says why, such as a message that is gone or an excuse that is answered, is `refused`. One met by a page before the app is `abandoned`. A row of the phone's list pressed while another's screen is on its way opens nothing, stays unread and leaves none. A call that marks one read names nobody, or it would say who pressed one about a quiet feature.
- An open conversation leaves a `check` row when it finds itself wrong: my message isn't in view a second after I sent it, messages are out of order, there twice or empty, or a stand-in name is drawn over a message, in a reply's quote or in the typing row for somebody the app can name: it holds their name, or they wrote after it last read the roster. It looks again a second later before it says so, and says neither whose name nor which message or conversation. Threads and Ask don't check yet.
- The checks miss a newest message under Android's keyboard, or under the composer as the chat opens, a photo that is drawn as nothing, a name that was saved after the roster was read, and a stand-in name anywhere else: in an `@` chip, on a card, in an audit line, or beside the faces of who reacted or answered in a thread.
- A call, an upload or a screen still going after 10 seconds, 3 for a chat message, or as the app leaves the front (a read, once it has gone on for a second), leaves a `waiting` row. A later row with the same request id says how it ended. With none, it never finished there. `away` says the app was in the background meanwhile, and `offline` that it had no connection. A file that failed (`upload-failed`) says them too, also when it never got its link, and a notification says `offline` when the connection was gone at any time since the press. A call can fail a moment before the device tells of it, so for a second after a failure its row can still be put right, unless it was sent. A quiet row can't say either, so a quiet feature's call or notification that heard nothing meanwhile ends `abandoned`.
- A chat message sent with no connection starts no call until it is back, so it leaves `message-held`. `outbox-confirmed` later says how long it waited.
- One sent before its files were up leaves `outbox-waiting` with how many there were and how many were still to go, and `outbox-failed-upload` each time some of them didn't go up. `outbox-confirmed` or `outbox-discarded` says how it ended.
- A chat message the device can't save leaves `message-unsaved`: `new` when the device has no copy of it, `update` when it has an older one, and `removal` when it can't remove its copy.
- A recording that the phone's own uploader sends leaves a row only when it fails: that goes on after Frapp has closed, so a missing ending would say nothing.
- `visit` is one launch of the phone app or one load of the web app, for one account: signing in as someone else starts another. `seq` is a row's place in it.
- `target` says whether a save was to the first, the second or a later thing written to in that visit, never which. Each chat message sent is a thing of its own. What is shared into a chat goes by its route's ids, because its message is a new one at each press.
- Preflights, paths no route matched, health checks, `POST /v1/rows` itself and `POST /v1/analytics/events`, whose events are rows of their own, leave none. Neither does the waitlist, because the Privacy Policy says it never goes to our analytics.
- A row never holds anything typed, message, document or photo content, a name, an email, an address or a record's id, save a chapter's public name on its nightly row. People and chapters are the codes PostHog and Sentry get.
- A request turned away before the API knew who sent it (over the rate limit, not signed in) leaves a row that names nobody. When its body couldn't be read, the row names no route either.
- A job that a deploy cut off leaves no row, so a missing run is a gap, not a failure row.
- A job that threw or lost work it caught itself ends `failed`. One that recovered ends `ok`, and its code still says where. An AI run that will be tried again counts as recovered.
- `record('name', { … })` adds what only a feature knows, in one line, from anywhere in the API or an app. A fact is a number, yes or no, or a word from a closed set, because a list of refused names can't know which text a member wrote. The compiler refuses a plain `string`; `trustedWord` is for one our own code picks. The writer drops anything longer than one short word, but it can't tell a typed word from ours.
- Every night, `LakeStateService` writes a `forget` row with the code of each account deleted since records began on December 24, 2026, then a `state` row for each chapter with how it stands and one for each of its last nine weeks with how many people did what. A chapter with recording off has one row, with only that and whether it holds a free place.
- A `forget` row says nothing else, and is written for anyone who deleted their account, not only the team: a deleted account has no email left to know the team by.
- The night's last row says how many `state` rows it has, and is missing when one couldn't be written. A night that isn't whole is never counted. The job runs three times, and a later run only makes good what an earlier one didn't write.
- Whom any other row may name is decided in one function, `allowedRow` in `rows.ts`:
  - The quiet features (bid votes, reports, blocks and declined requests, event excuses, and recruits, rush and interest forms): only the chapter, what happened, how it ended and the day the API heard of it. An exact time, a request id, the app or a fact would line the row up with the person's others, and so would the day it happened, when it came late. `quiet-features.ts` lists their routes, events, screens, sheets and toasts, and what in a request's body makes it one of them on a route that does other things too, such as marking attendance. A new route, body, event or screen nobody decided about fails its test. A new sheet or toast does when its words sound like one of these. The apps ask it too, so that such a row takes no number in the visit's order, because a gap would point at someone, and so that what is shown over one of its sheets, a picker or a toast, is as quiet. A call from a quiet screen is quiet on the API's side too: the app sends `quiet` where its visit goes.
  - An app sends quiet rows by themselves, at a random time some minutes later, because Google's log says when each line came: beside the member's other rows they would say who. They never go as the member signs out, and are only wiped then.
  - The team's own accounts (`TEAM_ACCOUNT_EMAILS`): everything, with the person's code and `team`.
  - Everyone else: the chapter and the exact time, and nothing that leads to the person, until a deleted account's rows have been seen to leave the lake (`MEMBERS_CARRY_A_PERSON`, #8969).
- The API believes little of a row an app sent: the person is the session's, the app is the request's, a chapter counts only when they are in it, and a clock that is over a minute off is put right. A row it can't read is dropped alone. A member with a client of their own making can still put short words in a row, and nothing tells those from ours.
- An app sends 50 rows at a time, at most once a minute, and less often while the API is away.
- Recording never fails or slows what a member does. Only signing out waits for it, a second at most.
- A quiet event told by a request that isn't quiet leaves no row, because beside that request's own row it would say who.
- When a quiet request is refused or fails, its `security_event` or error line and its report in Sentry and PostHog name the chapter and the route's template, never the person or the address.
- Google's log stamps each line as it arrives. Whatever copies rows out of it keeps a quiet row's day and drops that time and the order.
- How long rows are kept, and the chapter's opt-out: [`data-retention.md`](data-retention.md#our-own-rows).

## Sampling

- Errors are never sampled. A noisy source is limited where it reports.
- The API picks its own trace rate and ignores the caller's, because following the phone's rate of 1.0 kept every API trace.
- The phone traces everything while one chapter is on it. It goes back to the shared default before a second chapter joins.
- Keep accepted spans under 60,000 a day in all: about 10,000 each for the API and web and 15,000 for the phone, with the rest spare. Sentry stops accepting spans at about 150,000 a day. Check a change that adds spans against this first.

## Verification and definition of done

- Observability work is done when the provider's own setting has been read and matches, or the gap is an open issue. Never mark a dashboard setting done from what the repo says.

## Structured Logging

- Log an address without its query, always, through `pathOnly`. Don't add a list of safe parameters, because the next parameter added would be logged before anyone thought about it.
- Never log a handshake, session or CSRF value, not even one that is already used.
- Text from a caller goes through `logSafe` first, because a newline in it can forge a log line.
- Log an origin's hash, never its IP address.
- A new proxy or load balancer means measuring the hop count again, by sending forged `X-Forwarded-For` entries. Never set `trust proxy: true`, which would believe the forged ones.

## Request Tracing

- The request id is set in middleware, not an interceptor, so a request a guard refuses still carries one.
- An id the caller sends is kept only when it is one short word, because it is written to the logs, Sentry and the row.
- The Sentry SDK's `traceLifecycle` stays `static`, because its streaming mode skips the hook that scrubs transactions.

## Health Check

- `GET /health` always answers 2xx while the process is up, because an error there reads as a dead instance to anything that would replace it. Whether a dependency is down is `/health/ready`'s answer.
- The probes behind both are untraced, so a slow one never counts as a member's slow database call (#8177).
- `GET /health/ready` keeps `commit` in its body, because every deploy check reads it.
- Its messages name a fixed kind of problem and nothing else, because the route is public.
- The chat worker's Realtime connection is left out on purpose, because a Supabase Realtime outage would then fail every deploy _(untested)_.

## Error Tracking

- A catch that drops work or serves less than was asked for calls `reportCaughtFailure`, because Sentry sees neither console output nor a swallowed error.
- Its level is `error` when work, or what the member asked for, is lost. It is `warning` when the request survives on a default, or one row of many failed. Decoration, such as a preview or a signed photo, is only logged.
- The site's own log message is never sent, because it can hold ids or a member's words.
- Never pass on Postgres's `details`, even to a log, because it quotes the row's values. Wrap a cause with `toReportableError`.
- Every mutation has a `mutationKey`, because failures without one are reported together as `unkeyed`.
- The phone's breadcrumbs are scrubbed as they are recorded, because a native crash report never passes through `beforeSend`.
- Never title a native route from data such as a member's or a channel's name. iOS puts the title in crash reports, and no option turns that off _(untested)_.
- Read the native SDKs' breadcrumb sources again on every `@sentry/react-native` bump, and before adding Sentry's Android Gradle plugin, because either can add a breadcrumb that no JavaScript hook sees. The iOS source for the current version is still to be read (#7893).
- On the phone, put a number in a breadcrumb's message or an event's tag. The hooks drop breadcrumb `data` and event `extra`.

### Signed-out auth failures

- Sign-in failures go to Sentry, not PostHog, because a signed-out visitor has no chapter whose opt-out could be read. A public telemetry route was rejected for the same reason.
- Never send the auth server's sentence, because it names the address. Send its code.
- A refusal a person can cause, such as a wrong code, is recorded as information. Anything unknown is an error.

### Test Lab devices

- Google's test robots report under their own environment and their own fingerprint. Both are needed: a Sentry issue spans environments, so a robot's event in a member's issue would reopen it without paging, and the member's next failure would then page no one.
- Don't widen the test for a robot. An x86 device under Google's own brand, and any ARM phone, may be a real member's.
- Apple's review iPhones are known only from each event, so they are sorted there and not at launch.
- The API's own events still count the robots (#7320).

## Metrics

### Speed budget

- Every change is held to these (Paul, 2026-11-11: "I need a higher standard for speed"). Measure on production over 7 days.

| Surface                                        | Budget                 |
| ---------------------------------------------- | ---------------------- |
| API reads                                      | 150 ms p50, 600 ms p95 |
| Phone, cold start                              | 1.5 s p50, 3 s p95     |
| Phone, open until chat home shows its channels | 2 s p50                |
| Phone, a channel shows its messages            | 500 ms p50             |
| Web, LCP and INP                               | 2.5 s and 200 ms p75   |

- The last state paints from the device at once and refreshes behind it. A wait on the server is one or two calls, not a dozen.

#### Click to content

- Every move between screens is timed until its content shows (Paul, 2026-12-10). A new screen uses the shared skeleton while it loads, because that is how the timer knows the content hasn't arrived.
- A file read straight from storage counts as one of the move's reads, because the stall alarm could otherwise not tell a slow download from a stuck screen.
- What a swipe back brings is timed from its arrival, because the screen follows the finger and nobody is waiting. The move says `move.swiped`.
- On web, a press that loaded the whole app again goes on being timed on the page that comes up, from the press. The move says `move.reloaded`.
- CI counts a move's requests, not its time, because a runner's timing says nothing about a member's phone.
- A chat or a thread opened from a notification is timed from the tap until the conversation has gone to its message (`ui.notification_open`), with how it ended: shown, unreachable, or left first.

### Push delivery

- An accepted push is not a delivered one. Only the receipt says whether Apple or Google took it.
- Never log a push token. Redact by matching the tokens in play, because a token can be a bare UUID that no pattern would catch.

### Security events

#### Auth-failure spikes

- The spike counter is in memory, one per API instance, and can be evaded by changing origins. It is a hint for a person, never an audit record.
- A request with no sign-in from none of our apps never counts, because a bot trying addresses is refused before anything is read and there is nothing to do about it. The same refusal from the phone app or the dashboard counts, because it means our app forgot to send the sign-in. A sign-in that was sent and refused counts from anyone.

## Which app members use

- `member_app_seen` is written once per member, app and day, so a new version shows the next day. It is a label the client sent, and it holds no IP address, user agent or content.

## Product Analytics — Activation Funnel

- The steps are recorded by the API, because a step lost with a closed browser tab would read as a chapter that gave up.

### Once per chapter, decided by the database

- A unique key decides what "first" means, because two requests can race. Never check first and then write.
- Recording a step never fails the action it follows.
- The steps aren't a sequence to enforce. A chapter can buy a module before anyone joins, and measuring that is the point.

### Identifiers

- The funnel is keyed by the chapter, because its steps are done by different people. Keyed by person, conversion would read as nearly zero.
- Messages Frapp itself posts don't count as a chapter's first message.

## Outbox Telemetry

- `ctx.track` reports under the chapter that is active when it is called. A message queued in one chapter and sent after a switch is counted, and opted out, under the new one.

## Search Telemetry

- Send only the shape of a search, such as its length and how many results it had. Never send the words under any property name, because `query` isn't on the refused list and nothing would stop it _(untested)_.

## Settings Search Telemetry

- The same rule holds for the search in Settings.

## Recorder Telemetry

- A recording's events go out only while its own chapter is active, because they would otherwise be sent under another chapter's opt-out. Sentry still hears about it.

## AI call telemetry

- A provider's error message is never kept or sent, because a refusal can quote the prompt. Keep its code.

## AI question events

- An AI event never carries a question, an answer, a source's name, or a tool's arguments or result. This holds for every new one.

## Connected AI app events

Sent by the API ([`ai.md` § Connected AI apps](ai.md#connected-ai-apps)). None carries a question, an answer or a tool's arguments. `client` is `claude`, `chatgpt`, or `unknown` for an app Frapp doesn't connect. Which connection asked is in the API's log line, beside the member and the chapter, because a property holds only values from a fixed list.

| Event                     | Recorded when                                                                                                                      | Properties                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `ai-app-connect-opened`   | The connect page opens. `status` is `ask`, `not_allowed` or `unknown_app`                                                          | `client`, `status`                        |
| `ai-app-connected`        | A member connects an app to a chapter                                                                                              | `client`                                  |
| `ai-app-connect-declined` | A member goes back to the app without connecting it                                                                                | `client`                                  |
| `ai-app-connect-released` | A member on the connect page lets the request go, to answer it from another account. `outcome` is `released` or `expired`          | `outcome`                                 |
| `ai-app-tool-called`      | A connected app asks something. `outcome` is `answered`, `failed` or `switched_off` (the member's roles no longer allow an AI app) | `client`, `tool`, `outcome`, `latency_ms` |
| `ai-app-disconnected`     | A member disconnects an app from a chapter in Settings                                                                             | `client`                                  |

## Away summary telemetry

- "While you were away" never tells the member why it shows last messages instead of a summary ([`ai.md` § Catch me up](ai.md#catch-me-up)), so `away-summary-settled` is the only place the reason shows. Watch `failed` and `not_found` against `summarized`.
- It never carries a line, a channel or a name.

## Find a time endings

- `find-time-ended` is sent by the API once per card, when its answers are in ([chat § Find a time cards](chat/integrations.md#find-a-time-cards)). It isn't in the feature event catalog, because no member's request ends most of them.
- `outcome` says what followed: `made` (Frapp made the event), `asked` (its poster got a push), `shown` (they closed it themselves, so the card asks) or `no_organizer`. Read it against `on_end`, what the poster picked: `make` that ends in `asked` is a card Frapp couldn't decide, and `verdict` says why.
- `ended_by` is `everyone`, `time` or `closed`. The rest are counts: times, people who answered, people there. It never carries the title, a time or a name.

## Member Onboarding Funnel

- It follows a member, and the activation funnel follows a chapter. Both are read from events recorded elsewhere, so renaming one of those events breaks a funnel.
- `sign_in_method` is a closed set the server works out. It never holds the email.

## Invite Card Funnel

- Its route takes no account, so it asks for a real invite token, applies that chapter's opt-out, and accepts only a closed set of steps. Keep all three, because without them it is the public telemetry route that was rejected.
- Steps are keyed by a random visit, not a person, and carry no chapter group, because either would make people out of visitors.
- `invite-link-copied` says the invite went on the clipboard as someone left for the store, or opened the app on Android. It can't be joined to the paste that follows, which is a person's (`start-choose-way-in` with `way` `paste-button`), and the visit that opens in the app is a new one.
- Joining sends nothing for analytics with it, because an API rolled back to an older version would refuse the unknown field and the join with it.

## Start Funnel

- It follows someone who is signed in until they have a chapter. Someone who came by an invite link is in the invite card funnel instead.
- Nothing is recorded before sign-in, for the same reason sign-in failures aren't ([§ Signed-out auth failures](#signed-out-auth-failures)).
- The events name no chapter, so the API applies the opt-out across every chapter the person is in ([`data-retention.md`](data-retention.md#analytics-events-pseudonymous)). They don't go through the apps' `track`, because it sends nothing until a chapter allows it and these people have none.
- They are keyed by the person, as `chapter-onboarded` is, so that event ends the funnel. Starting a council has no such event, so that branch ends at `start-open-council` with `outcome` `finished`.
- A step is named by what the person is doing, never by its screen, because a rebuilt screen would otherwise start its history over.
- Each step is one event with what happened in `outcome`, so a funnel over the names alone reads as who got to each step. Leave `start-describe-chapter` out of one, because someone who picks a listed chapter never gets there, and `start-join-council`, because only a chapter that a council invited does.
- It carries values from closed sets only. Never a chapter, a school, an address or a search, nor the length of one.
- A pasted link that isn't an invite counts as a failure (`wrong_link`) of the screen it was pasted on, though nothing was asked of the server, because the person is just as stuck.
- An event taken while offline is lost, so `offline` is counted too low.

## Feature Events

- Each main thing a member can do in a module is recorded by the API once it has succeeded.

### How one is recorded

- Properties are an allowlist per event, because a list of refused names can't know that `title` or `details` holds a member's words.
- The opt-out is read after the handler runs, so the request that opts a chapter out isn't recorded.

### Catalog

Properties are listed without `feature`, which every event carries. "Counts requests" means a retried or repeated request that succeeds again is counted again; the other events can't succeed twice for one action, or return a flag the describer uses to skip the repeat.

**Events (`events`)**

| Event                        | Recorded when                                                                                                                                                                                                                                                                              | Properties                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `event-created`              | An officer creates an event (a recurring series is one event). Read from the created row, with the server's defaults applied                                                                                                                                                               | `is_mandatory`, `is_recurring`, `has_check_in_zone`, `has_point_value`, `posted_to_chat` |
| `event-agenda-item-added`    | A member adds an item to a meeting's agenda as themselves (#7689). `from_chat` is whether it came from a chat message                                                                                                                                                                      | `from_chat`                                                                              |
| `attendance-checked-in`      | A member checks in. `method` is `qr` (a scanned token), `manual_code` (a typed code), `plain` (neither, as from the chat event card), or `qr_or_manual_code` when a request carries both, since either one admits it. A second check-in is a 409                                           | `method`, `has_location`                                                                 |
| `attendance-marked`          | An officer sets a member's attendance. `status` is the attendance enum; counts requests                                                                                                                                                                                                    | `status`, `has_excuse`                                                                   |
| `attendance-marked-by-hand`  | An officer marks several members at once after a meeting nobody checked in to ([`events.md` § Attendance Management](events.md#attendance-management)). `status` is the status given; `count` is how many were sent                                                                        | `status`, `count`                                                                        |
| `attendance-roll-call`       | An officer ticks a member off in an event's roll call, or unticks a tick ([`events.md` § Attendance Management](events.md#attendance-management)). `ticked` is true for a tick, false for an untick                                                                                        | `ticked`                                                                                 |
| `attendance-mark-set`        | An event's organizer sets or clears one person's mark on Take attendance ([`events.md` § Take attendance](events.md#take-attendance)). `status` is `PRESENT`, `LATE`, `EXCUSED`, or `CLEARED`; `study_minutes_set` is whether the organizer picked the study time by hand; counts requests | `status`, `study_minutes_set`                                                            |
| `attendance-marked-all-here` | An organizer presses Mark all here. `count` is how many it marked, not how many were sent: anyone already marked or not invited is left out                                                                                                                                                | `count`                                                                                  |
| `event-excuse-sent`          | A member sends an excuse for an event that requires them ([`events.md` § Excuses](events.md#excuses))                                                                                                                                                                                      | none                                                                                     |
| `event-excuse-edited`        | A member edits their own excuse's reason (a declined one is sent again)                                                                                                                                                                                                                    | none                                                                                     |
| `event-excuse-decided`       | The receiver approves or declines an excuse. `decision` is `APPROVED` or `DECLINED`                                                                                                                                                                                                        | `decision`                                                                               |

**Tasks (`tasks`)**

| Event                       | Recorded when                                                                                                                                                                                                                                                                                                                | Properties                                                                                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `task-created`              | An officer creates a task. `audience` is `person`, or the group it went to: `everyone`, `people`, `role` or `group` (2026-11-18), or `tier` (#5473); `followed` whether a tier, role or group follows it (#5473); `group_size` is how many copies it made (1 for one person)                                                 | `assigned_to_self`, `audience`, `followed`, `group_size`, `has_due_time`, `has_point_reward`, `has_reference_photo`, `has_subtasks`, `posted_to_chat`, `proof_kind`, `repeats` |
| `task-status-changed`       | The assignee or an officer moves a task to a new status. `has_proof_photo`, `has_proof_link` and `has_completion_note` are whether proof photos, a proof link or a reply came with it                                                                                                                                        | `status`, `has_proof_photo`, `has_proof_link`, `has_completion_note`                                                                                                           |
| `task-completion-confirmed` | The assigner confirms a completed task                                                                                                                                                                                                                                                                                       | —                                                                                                                                                                              |
| `task-completion-rejected`  | The assigner sends a completed task back. `asked_for_photo` is whether they raised its proof to Photo                                                                                                                                                                                                                        | `asked_for_photo`                                                                                                                                                              |
| `task-extension-requested`  | The assignee asks for more time on a task (#6096). `auto_approved` is whether a day with a valid reason moved the due at once; `needs_officer` why it waits on an officer (`over_a_day`, `second_request`, `back_to_back`, `reason_invalid`, `ai_unavailable`, or `none`); `now_blocked` whether it was their 3rd in 30 days | `auto_approved`, `needs_officer`, `now_blocked`                                                                                                                                |
| `task-extension-approved`   | An officer approves a request for more time (#6096)                                                                                                                                                                                                                                                                          | —                                                                                                                                                                              |
| `task-extension-declined`   | An officer declines a request for more time, with a reason (#6096)                                                                                                                                                                                                                                                           | —                                                                                                                                                                              |
| `open-task-created`         | An officer posts a task up for grabs (2026-11-18). `scope` is `chapter`, `role`, `group`, `tier` (#5473) or `people`; `eligible_count` how many members could claim it                                                                                                                                                       | `scope`, `eligible_count`, `has_due_time`, `has_point_reward`, `has_subtasks`, `proof_kind`                                                                                    |
| `open-task-claimed`         | A task up for grabs is taken: claimed by a member, or handed to one by an officer (`assigned_by_officer`)                                                                                                                                                                                                                    | `assigned_by_officer`                                                                                                                                                          |

**Meetings (`meetings`)**

| Event                           | Recorded when                                                                                                                                                                                                                              | Properties                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `meeting-started`               | An officer starts minutes ([`meetings.md`](meetings.md#writing-minutes-by-hand)). `meeting_type` is the type picked; `from_new_event` is `true` when the meeting wasn't on the calendar and got its event then                             | `meeting_type`, `from_new_event`                    |
| `meeting-posted`                | An officer posts minutes. Posting minutes that are already posted changes nothing, and still counts the request                                                                                                                            | `meeting_type`, `has_decisions`, `has_action_items` |
| `minutes-sent-to-channel`       | A member sends posted minutes to a channel or DM as a card ([meetings § Sending minutes to a channel](meetings.md#sending-minutes-to-a-channel)). A retry on the same `client_message_id` answers `deduplicated: true` and records nothing | `has_note`                                          |
| `meeting-deleted`               | Someone deletes minutes ([`meetings.md`](meetings.md#deleting-minutes))                                                                                                                                                                    | —                                                   |
| `meeting-restored`              | They bring them back with Undo                                                                                                                                                                                                             | —                                                   |
| `meeting-draft-requested`       | An officer asks for minutes drafted from their notes ([`meetings.md`](meetings.md#drafting-from-notes)). The model call itself is the gateway's `ai-call-finished`                                                                         | —                                                   |
| `meeting-recording-uploaded`    | An officer's recording finished uploading and its transcription was queued ([`meetings.md`](meetings.md#uploading-a-recording)). Nothing about the file is sent; the transcription itself is the gateway's `ai-call-finished`              | —                                                   |
| `meeting-minutes-file-uploaded` | An officer uploaded the chapter's own minutes file beside Frapp's minutes ([`meetings.md`](meetings.md#uploaded-minutes)). Nothing about the file is sent                                                                                  | —                                                   |

**Polls (`polls`)**

| Event          | Recorded when                                                                                                                                                                                                                                                                                                                                                                                              | Properties                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `poll-created` | A poll card (`kind: 'poll'`) is sent in chat: web's `/poll`, web's New poll dialog (#3865) or mobile's New poll sheet (#3701). `choice_mode` is `multi` when a form's **Allow more than one choice** is on (#3793), otherwise `single`; `has_expiry` is `false` for a poll either form posted with **Doesn't close** (#3896); `between` as on `message-sent`                                               | `choice_mode`, `option_count`, `has_expiry`, `between` |
| `poll-voted`   | A member votes, on the chat card (`surface: card`) or the REST vote route (`page`). No client calls that route since web's `/polls` page was retired (#3871), so `page` should read zero until #3887 removes it. On the card a second vote replaces the first and sets `is_revote`, even for the same option; the REST route can't tell, so it counts requests. Clearing a multi-choice vote is not a vote | `surface`, `selected_count`, `is_revote`               |

**Points (`points`)**

| Event             | Recorded when                                                                                                                                                                            | Properties                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `points-adjusted` | An officer awards or deducts points. `direction` is `award` or `deduct`; the amount is never sent. A retry with the same `client_message_id` returns the original grant and counts again | `category`, `direction`, `posted_to_chat` |

**Service and study hours (`hours`)**

| Event                    | Recorded when                                                                                                                                                             | Properties                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `service-hours-logged`   | A member logs service hours                                                                                                                                               | `duration_minutes`, `has_proof`, `posted_to_chat` |
| `service-hours-reviewed` | An officer approves or rejects an entry                                                                                                                                   | `status`, `has_comment`                           |
| `study-session-started`  | A member starts their study timer ([`study-hours.md`](study-hours.md#on-your-own)). A Start while one runs counts again                                                   | —                                                 |
| `study-session-stopped`  | A member stops it. `outcome` is the session's status, `completed`. A timer that ran its 3 hours and was never stopped records nothing                                     | `outcome`, `duration_minutes`                     |
| `study-session-removed`  | A timer session is taken off someone's hours, by them or by whoever manages study hours                                                                                   | —                                                 |
| `study-hours-set`        | Someone sets the study hours one or more members owe. `kind` is `weekly` or `once`; `minutes` the amount; `count` how many members it changed. Who they are is never sent | `kind`, `minutes`, `count`                        |
| `study-hours-cleared`    | A member is taken off the list of who owes study hours                                                                                                                    | —                                                 |

**Chat (`chat`) and announcements (`announcements`)**

| Event                     | Recorded when                                                                                                                                                                                                                                                                                       | Properties                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `message-sent`            | Any message is sent, a retry on the same `client_message_id` excepted. `kind` is the stored message kind. This is the count of sends; the web outbox events measure delivery. `between` is `true` in a [conversation between chapters](chat/between-chapters.md), and `direct` in one of two people | `kind`, `is_reply`, `attachment_count`, `between`, `direct` |
| `announcement-posted`     | An `/announce` message is sent (feature `announcements`)                                                                                                                                                                                                                                            | —                                                           |
| `message-forwarded`       | A member forwards a message to a channel or DM ([chat § Forward](chat/README.md)). Not counted in `message-sent`, which is the send route's. A retry on the same `client_message_id` answers `deduplicated: true` and records nothing                                                               | `has_comment`                                               |
| `message-reacted`         | A member adds a reaction. The emoji is never sent; a repeat is deduplicated, and removing one doesn't reach the API                                                                                                                                                                                 | —                                                           |
| `message-flagged`         | A member puts a flag on a message, or replaces one ([chat § Message flags](chat/README.md#message-flags)). Setting the flag a message already carries counts again; removing one sends nothing                                                                                                      | `flag` (which of the six flags)                             |
| `dm-opened`               | A member opens a 1-on-1 DM. Get-or-create, so reopening one counts again                                                                                                                                                                                                                            | —                                                           |
| `channel-created`         | An officer creates a channel                                                                                                                                                                                                                                                                        | `type`, `is_read_only`, `has_category`                      |
| `message-reported`        | A member reports a message. `reason` is the report-reason enum, never the details; a repeat while the report is open counts again. `to` is who reads it: the chapter's officers, or Frapp's team between chapters                                                                                   | `reason`, `to`                                              |
| `shared-person-blocked`   | A member blocks someone in a [conversation between chapters](chat/between-chapters.md). Who is never sent; a repeat counts again                                                                                                                                                                    | —                                                           |
| `shared-person-unblocked` | A member unblocks someone there, which ends every block they made on them. A repeat counts again                                                                                                                                                                                                    | —                                                           |
| `outside-people-searched` | A member searches for someone at another chapter to write to. `results` is how many were found, never what was typed. Counts requests                                                                                                                                                               | `results`                                                   |
| `chat-findable-changed`   | A member lets people at other chapters find them, or stops, in Settings. The school is never sent. Counts requests                                                                                                                                                                                  | `on`                                                        |
| `conversation-reported`   | A member reports the other person in a conversation between two chapters. `reason` is the report-reason enum; `again` is `true` while their earlier report there is still open                                                                                                                      | `reason`, `again`                                           |
| `shared-request-declined` | A member declines a request from someone at another chapter. `block` is `true` when they blocked them too. Whose it was is never sent                                                                                                                                                               | `block`                                                     |
| `shared-request-reported` | A member reports a request they were sent, which declines it. `reason` is the report-reason enum; `again` is `true` while their earlier report of it is still open                                                                                                                                  | `reason`, `again`                                           |
| `album-created`           | A member makes a photo album ([`photos.md`](photos.md)). The title is never sent                                                                                                                                                                                                                    | —                                                           |
| `album-photos-added`      | Photos are added to an album, counted from the request: uploads and photos pulled from a channel. `limited` when the member was told only a locked channel's readers see the album                                                                                                                  | `upload_count`, `chat_count`, `limited`                     |
| `channel-album-set`       | A channel's "Keep a photo album" is turned on or off ([`photos.md`](photos.md) § A channel's album)                                                                                                                                                                                                 | `following`                                                 |

Starting a conversation with another chapter is recorded by the service that decides it, with its refusals, because the catalog sees only what succeeded: `shared-conversation-started` (`created`, false when the two already had one), `shared-conversation-refused` (`reason`), and `message-refused-before-reply` (`reason`, `text_only` or `wait`). None says who it was to. A group is `shared-group-started` (`people` and `chapters`, both with whoever made it, and `from_all` when they pressed Message all), sent only for a new one, and its refusals are `shared-conversation-refused` with `group`. So are requests: `shared-request-sent` (`chapter_kind`), `shared-request-refused` (`reason`), and `shared-request-accepted` (`how`: `accept` for the button, `wrote` for writing to the sender).

**Documents (`documents`) and backwork (`backwork`)**

| Event                       | Recorded when                                                                                                                                                                            | Properties                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `document-uploaded`         | A document upload is confirmed. Its category and folder are free text, so only whether they were set. `to_event` is a file uploaded to an event (#7974)                                  | `has_document_type`, `has_folder`, `to_event` |
| `documents-imported`        | A folder import's batch call files documents (#2242), counted from the response, so a document the API refused isn't counted. Types and folders are chapter-chosen names, so only counts | `count`, `typed_count`, `filed_count`         |
| `document-viewed`           | A document is fetched, to view or download. Each fetch counts, a refetch included                                                                                                        | —                                             |
| `document-version-uploaded` | An uploaded file gets a new version in place (#6055); a retry of one already in place counts again                                                                                       | —                                             |
| `backwork-uploaded`         | Backwork is uploaded, as a draft or filed. `assignment_type` is the closed assignment list; title, course and professor are never sent                                                   | `assignment_type`, `is_redacted`, `tag_count` |
| `backwork-viewed`           | A backwork item is fetched. Each fetch counts                                                                                                                                            | —                                             |
| `backwork-drafts-published` | The drafts table publishes a selection (#5208), counted from the response, so a draft that stayed a draft isn't counted as filed                                                         | `count`, `failed_count`                       |

**Recruitment (`rush`)**

| Event                           | Recorded when                                                                                                                                                                                                                                           | Properties                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `rush-candidate-added`          | A member adds a candidate. No name is sent                                                                                                                                                                                                              | `is_existing_user`, `posted_to_chat`                            |
| `rush-candidate-bid`            | A member marks a bid given (`rush:bid`, [`rush.md` § Bids](rush.md#bids)). A repeat of this or any mark below succeeds again and is recorded again                                                                                                      | —                                                               |
| `rush-candidate-bid-undone`     | A member marks a bid not given                                                                                                                                                                                                                          | —                                                               |
| `rush-candidate-said-no`        | A member marks that a prospect said no to a bid                                                                                                                                                                                                         | —                                                               |
| `rush-candidate-said-no-undone` | A member marks that a prospect didn't say no                                                                                                                                                                                                            | —                                                               |
| `rush-candidate-joined`         | A prospect is marked joined: by a member, or by redeeming an invite sent from their prospect                                                                                                                                                            | `by_hand`                                                       |
| `rush-candidate-joined-undone`  | A member marks a prospect not joined                                                                                                                                                                                                                    | —                                                               |
| `rush-bid-vote-started`         | A member starts a vote on bids. `mode` is `room` or `until` here, and `outside` for entered results. No event about a vote carries a result, a name or an answer                                                                                        | `mode`, `name_count`                                            |
| `rush-bid-vote-results-entered` | A member enters the results of a vote held elsewhere                                                                                                                                                                                                    | `mode`, `name_count`                                            |
| `rush-bid-vote-ballot-cast`     | A member answers on a name, or changes their answer. Which answer is never sent                                                                                                                                                                         | `mode`                                                          |
| `rush-bid-vote-closed`          | A member closes voting on one name in the room, or on a whole day vote before its time. A day vote that closes at its time is not recorded, because nobody pressed anything. Both counts are what this one close did, so a repeated close sends 0 and 0 | `mode`, `settled_count`, `short_count`                          |
| `rush-bid-vote-extended`        | A member keeps a day vote's names that were short of quorum open another day                                                                                                                                                                            | `mode`, `name_count`                                            |
| `rush-bid-vote-ended`           | A member ends a vote                                                                                                                                                                                                                                    | `mode`, `name_count`, `settled_count`                           |
| `rush-bounty-posted`            | A member posts a bounty. Its shape and points only, never what it says                                                                                                                                                                                  | `points`, `has_seats`, `has_limit`, `needs_prospect`, `has_end` |
| `rush-bounty-changed`           | A member changes a bounty                                                                                                                                                                                                                               | —                                                               |
| `rush-bounty-ended`             | A member takes a bounty down                                                                                                                                                                                                                            | —                                                               |
| `rush-bounty-taken`             | A member takes a place on a bounty                                                                                                                                                                                                                      | —                                                               |
| `rush-bounty-turned-in`         | A member turns in a bounty. The proof is never sent                                                                                                                                                                                                     | `names_prospect`                                                |
| `rush-bounty-given-back`        | A member gives back their claim on a bounty                                                                                                                                                                                                             | —                                                               |
| `rush-bounty-confirmed`         | A member confirms a claim and its rush points are paid                                                                                                                                                                                                  | `points`                                                        |
| `rush-bounty-sent-back`         | A member sends a claim back. The reason is never sent                                                                                                                                                                                                   | —                                                               |

**Reports (`reports`)**

| Event              | Recorded when                                                                                                                                                                                       | Properties              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `report-generated` | A report is generated. The dashboard previews through `format: json` and builds its export (CSV, Excel or a clipboard copy) in the browser, so `json` includes previews and a web export isn't seen | `report_kind`, `format` |

**Members (`members`), chapter setup (`chapter-settings`) and billing (`billing`)**

| Event                         | Recorded when                                                                                                                                                                                                                                                            | Properties                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `invite-created`              | An officer creates invites. `invite_method` is `link`, `email` or `chapter-link`; `count` is the invites created, never the addresses                                                                                                                                    | `invite_method`, `count`                                                                              |
| `invite-redeemed`             | Someone joins by redeeming an invite. `sign_in_method` is how they signed in ([§ Member Onboarding Funnel](#member-onboarding-funnel))                                                                                                                                   | `sign_in_method`                                                                                      |
| `member-onboarding-completed` | A member finishes onboarding. Counts requests that set it, not first completions                                                                                                                                                                                         | —                                                                                                     |
| `profile-photo-updated`       | A member confirms a new profile photo upload (`POST /users/me/avatar`). Removing a photo records nothing, since that route has no chapter                                                                                                                                | —                                                                                                     |
| `role-updated`                | An officer saves a role. `section` is the field the save changed (`permissions`, `included_in_tasks`, and so on), or `multiple`; never a name or a permission. Each `included_in_*` is what that switch was set to, when the save sent it. An empty save records nothing | `section`, `included_in_events`, `included_in_tasks`, `included_in_study_hours`, `included_in_points` |
| `chapter-onboarded`           | The onboarding wizard creates a chapter (feature `chapter-settings`). `archetype` is the stored archetype key; `from_link` is whether another chapter's link brought it in; `sign_in_method` is how the founder signed in                                                | `archetype`, `from_directory`, `from_link`, `sign_in_method`                                          |
| `semester-rolled-over`        | An officer rolls the chapter into a new semester (`chapter-settings`)                                                                                                                                                                                                    | `promote_new_members`                                                                                 |
| `chapter-config-updated`      | An officer saves a chapter setting (`chapter-settings`). `section` is the field the save changed (`enabled_modules`, `branding`, `dues`, and so on), or `multiple`; never the values. An empty save records nothing                                                      | `section`                                                                                             |
| `checkout-started`            | Stripe issues a checkout session (`billing`). `interval` is `month` or `year`                                                                                                                                                                                            | `interval`                                                                                            |
| `billing-interval-set`        | An officer picks monthly or yearly before the first charge (`billing`). `interval` is `month` or `year`                                                                                                                                                                  | `interval`                                                                                            |
| `billing-portal-opened`       | Stripe issues a customer portal session (`billing`). `flow` is the task it opened on, or `home` for the portal's own page                                                                                                                                                | `flow`                                                                                                |
| `plan-canceled`               | An officer cancels the plan (`billing`). `reason` is the one picked, or `none`, never the text; `at_once` is a plan with nothing left paid for                                                                                                                           | `reason`, `at_once`                                                                                   |
| `plan-kept`                   | An officer takes a cancel back before the plan ends (`billing`)                                                                                                                                                                                                          | —                                                                                                     |
| `plan-offer-taken`            | An officer takes half off a month or the summer off (`billing`). `while_canceling` is whether the cancel screen offered it; `reason` as above                                                                                                                            | `offer`, `while_canceling`, `reason`                                                                  |
| `summer-off-ended`            | An officer gives a summer off up (`billing`). `paid` is whether it had begun and a month was charged                                                                                                                                                                     | `paid`                                                                                                |

### Modules with no event

Every module in `MODULE_CATALOG` has an event above or a row here.

| Module         | Why it has no event                                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audit-log`    | A read-only feed. How often officers open it is a page view ([#3382](https://github.com/pdcarlson/Frapp/issues/3382)), which a request count would overstate, since the dashboard refetches it |
| `onboarding`   | No API routes: the pathway, big/little and quiz have no server side yet                                                                                                                        |
| `academics`    | No API routes yet                                                                                                                                                                              |
| `philanthropy` | No API routes yet                                                                                                                                                                              |
| `risk`         | No API routes yet                                                                                                                                                                              |
| `lines`        | No API routes yet                                                                                                                                                                              |
| `networking`   | No API routes yet                                                                                                                                                                              |
| `standards`    | No API routes yet                                                                                                                                                                              |
| `serviceFirst` | No API routes yet; service hours are `hours`                                                                                                                                                   |
| `dues`         | Member dues and invoices were taken out (2026-12-18); the `/v1/invoices` routes left for the shipped phone builds do nothing                                                                   |

### Reading them

- Feature events count successes only. A tap that failed, or an action that never reaches the API, isn't there.
- An event with no `app` isn't an error. Expo Go and server-side calls carry none.

### PII exclusion

- A property is a count, a flag or a value from a closed set. It is never text a member wrote, whatever the property is called.

### Adding one

- A new main action gets `@FeatureEvent` on its handler, an entry in `FEATURE_EVENTS` and a row in the catalog above, in the same change.
- The describer reads the body before validation has run, so it can't trust a field's type.
