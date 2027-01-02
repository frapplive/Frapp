# Store listing — App Store and Google Play

The text and answers the two store consoles ask for, kept next to the app so
they are reviewed like code. Nothing here is read by a build; it is what a human
pastes into App Store Connect and the Play Console when creating the listing
(build and EAS environment procedure:
`frapp-internal/releases/phone-build-setup.mdx`
§ 6 — it covers `eas` setup and the screenshot capture, and says nothing about listing
fields or submission).

**Screenshots: produced by a script, uploaded by the owner.** App Store Connect does not
accept a submission without them ([#2454](https://github.com/pdcarlson/Frapp/issues/2454)).
The owner approved renders of the real app on Expo web as the screens (2026-09-22), so they
no longer wait on a device build or on `preview` (#2415), and picked a framed design for both
stores (2026-11-05): `node scripts/demo/capture-mobile.mjs --store` signs in to the local demo
chapter, captures seven screens once, and frames them with a caption in the feature graphic's
charcoal and gold, into `screenshots/app-store/` (1206 × 2622, the size the console takes, see § 6.4) and
`screenshots/google-play/` (1242 × 2208). No Ask screen, because production has none (#2259; the server's AI is off),
and no Dues screen: dues and invoices were removed from the app on 2026-12-14
([#7928](https://github.com/frapplive/Frapp/issues/7928)). The procedure, the captions, and where the sizes come from are in
`frapp-internal/releases/store-screenshots.mdx`.
They are generated rather than committed (`screenshots/` is gitignored). Whether they
have been uploaded is recorded on #2454 (App Store) and #2720 (Play), not here: until those
issues close, assume not.

**Graphics: rendered by a script, committed, uploaded by the owner.** Google Play's listing
needs a 512 × 512 icon and a 1024 × 500 feature graphic, and Play Console won't publish the
listing without the feature graphic. `npm run rasterize:brand-assets` renders both from the
emblem B vector, with every other brand raster, into [`graphics/`](graphics/):
`play-icon-512.png` and `play-feature-graphic-1024x500.png`. Unlike the screenshots they are
committed, because they render without the app or its data, and `check:brand-assets` fails
CI when they stop matching the mark, the renderer, or the shape Play takes. What the feature
graphic shows, and why, is in [`store-graphics.mjs`](../../../scripts/lib/store-graphics.mjs).
Upload them in Play Console under **Grow users → Store presence → Main store listing →
Graphics** *(path from Play Console Help search snippets; support.google.com is blocked from
the sandbox)*. Whether they have been uploaded is recorded on
[#2122](https://github.com/pdcarlson/Frapp/issues/2122), not here. App Store Connect has no
icon field: the iOS icon ships in the binary from `apps/mobile/app.json` and changes only
with a new build
([App Store Connect Help, "Add an app icon"](https://developer.apple.com/help/app-store-connect/manage-app-information/add-an-app-icon);
dark and tinted variants: [`spec/ui/assets.md` § 7](../../../spec/ui/assets.md#7-mobile-expo-rasters)).

**App Store product page images: made by hand, committed, uploaded by the owner.** App Store
Connect's version page has a *Header and Search Results* panel with one optional asset per
tab. Both are in [`graphics/app-store/`](graphics/app-store/):
`app-store-header-5244x2950.png` (Header tab; it also takes 3840 × 1646) and
`app-store-search-results-3840x2560.png` (Search Results tab; it also takes 5244 × 2950 and
1920 × 1280). Sizes were read from the console on 2026-11-05. Without a search results asset,
App Store Connect uses the screenshots instead. Both images were composed on 2026-11-05 from
the charcoal screenshot set (`scripts/demo/store-frames.mjs`). Nothing renders them, so
`check:brand-assets` doesn't check them, and they go stale when the screenshots change. The
header is centered: on an iPhone the product page shows only its middle (about 62% of the
width, and the top three quarters above the app card), so the first, left-aligned version
lost its headline there and was replaced the same day.

**App Store screenshot size.** 1206 × 2622, the size the console took on 2026-11-05; the
pipeline renders it directly since 2026-11-12: `frapp-internal/releases/store-screenshots.mdx`.

**The product is Frapp** (Paul, 2026-09-23; it was Signet). The App Store **listing** name is **`Frapp: Chapter Hub`**. The
owner claimed it in App Store Connect on 2026-09-23, replacing `Signet: Chapter
Hub`. The listing needs a suffix because listing names are globally unique, and
plain `Frapp` is already taken (app id `1540087188`), as plain `Signet` was (app
id `1483581287`).

**The home screen says Frapp.** Chrome (home screen, iOS Settings) comes from
`expo.name` in [`apps/mobile/app.json`](../app.json). The rename
([#2577](https://github.com/pdcarlson/Frapp/issues/2577)) moved that string, the
iOS permission prompts and the in-app copy from Signet to **Frapp**, and the
listing text below (description, review notes) with them. A build made before
that merged still says Signet. Before submitting, check that `expo.name` is
`Frapp` in `app.json` at the build's commit, or that the installed TestFlight
build's home-screen name reads Frapp.
[`frapp-naming.test.mjs`](../../../scripts/ci/__tests__/frapp-naming.test.mjs)
fails CI when a line of `apps/mobile`'s source says Signet outside the comment
the line starts with. It can't see Signet on a line that itself starts like a
comment (a template or JSX text line beginning `*` or `//`), it reads the
source rather than the built binary, so look at the build itself too. Text the
server sends (API messages, the system actor's name) moved
separately, and the same test's API walk keeps it there. The bundle id and Android package (`live.frapp.mobile`), slug,
scheme, and every public URL are **frapp** permanently; the full list is
[`brand-identity.md` § 1](../../../spec/ui/brand-identity.md#1-identity). The
trademark record is on #1901; this file is the listing paste.

## Identity

| Field | Value |
| --- | --- |
| Name (App Store listing, 30 chars) | Frapp: Chapter Hub (claimed 2026-09-23; was Signet: Chapter Hub) |
| Name (Google Play listing, 30 chars) | Frapp: Chapter Hub, entered 2026-11-05 to match the App Store ([#2720](https://github.com/pdcarlson/Frapp/issues/2720)). Play names aren't unique, so plain Frapp should have been allowed *(rule unverified)*; the owner chose to match |
| Display name (home screen, from `expo.name`) | Frapp (Signet until [#2577](https://github.com/pdcarlson/Frapp/issues/2577)) |
| Subtitle (iOS, 30 chars) / Short description (Android, 80 chars) | Your chapter, in one place |
| Bundle id / package | `live.frapp.mobile` |
| Category | Productivity (primary); Social Networking (secondary, iOS) |
| Age rating | **13+** (iOS) / Everyone (Android: issued by the IARC questionnaire in Play Console on 2026-11-05, ESRB **Everyone** with the interactive element *Users Interact* and no content descriptors; North America is the only distribution region, [#2720](https://github.com/pdcarlson/Frapp/issues/2720)). See § Age rating below — 13+ is a deliberate override of the 4+ the questionnaire calculated. |
| Price | Free (chapters subscribe on the web dashboard. The app has no in-app purchases, and no payment can be taken in the app at all. **Basis: a build from `main` after [#7928](https://github.com/frapplive/Frapp/issues/7928) (2026-12-14) has no dues, invoice or payment screen.** From 0.21.0 the Stripe module is out of the app too ([#7929](https://github.com/frapplive/Frapp/issues/7929)). A build that adds a payment screen back must revisit this row, § Review notes and the privacy rows together. Builds before #7928 (the live 0.9.x) relied instead on no Stripe key in the EAS `production` environment, per #2415's `env:list` of 2026-09-18.) |
| Privacy policy URL | https://frapp.live/privacy |
| Terms URL | https://frapp.live/terms |
| Support URL | https://frapp.live/support |
| Marketing URL | https://frapp.live |
| Support email | team@frapp.live |

> **Production legal URLs (checked 2026-09-07 20:40Z):** `https://frapp.live/privacy`, `/terms`,
> and `/support` each return **200** after the apex 307 to `www.frapp.live/…`
> (`curl -sSI -L`; `x-matched-path` is the matching route). The 2026-09-06 23:55Z **404**
> reading was the March 2026-03-04 landing alias; Deploy production run 34155737950
> (`f2938a01`) replaced it. Both stores still fetch the privacy URL when the listing is
> saved and reviewers still open the support URL — those fetches now succeed. The app
> talks to `api.frapp.live`, whose `/health` and `/health/ready` also return 200 on the
> same check.
>
> **Re-checked 2026-09-21. The superseded 2026-09-14 reading is kept below rather than
> deleted, because it is the record of how the gap was found.** The production API is
> live on commit `7e47ec5` (2026-09-16, deploy `dep-dalvt9ou01pc73av5tq0`, status
> `live`) — **29** commits behind `main`, not 160
> (`git rev-list --count 7e47ec5..origin/main`). Of those, **five** touch `apps/api`
> and **six** touch `apps/api packages/api-sdk packages/validation`; run the command with
> the packages included, because the store binary compiles them too and an `apps/api`-only
> filter cannot see the client half of a contract.
>
> **No contract break, and here is the check rather than the characterization:**
> `git diff 7e47ec5 origin/main -- apps/api/src/interface/controllers apps/api/src/interface/dto apps/api/openapi.json packages/api-sdk`
> returns only `*.controller.spec.ts` changes — no route-decorator diff, no `openapi.json`
> change, no SDK change — and `apps/api/src/interface/guards/chapter.guard.ts` is
> byte-identical. Do not describe the window as only bumps and refactors: `a3a042d`
> (#2417) touches no `apps/api` file but adds `subscriptionRefusalFromServerMessage` to
> `packages/validation/src/subscription.ts`, which matches the API's 403 **prose** because
> `AllExceptionsFilter` dropped `code` until #1020 (2026-09-30). That is the one prose-coupled contract in
> the window: it holds only while those refusal strings are byte-identical, which today
> they are. Reword a `chapter.guard.ts` message and deploy the API alone and the store
> binary stops recognizing a subscription refusal.
>
> `frapp-prod` migrations are **current** — its applied list ends at the same
> `20260915210100` the repo does (83 files; the old "81" was stale) — and it already
> carries `chat_reports_and_blocks`, so the Guideline 1.2 **write** path is deployed.
> (`mcp__Render__list_deploys` on `srv-d6lqu41aae7s73f62df0`;
> `mcp__Supabase__list_migrations` on `unttyvyfezddlyafcydh`.) **Re-check again before
> submitting**; a 200 on `/health` says the service is up, not that it matches the app.
>
> That narrows #2257 to client work but does not close it. Both client halves were built
> later than the deploy verified above, so check that each shipped before relying on it.
> The member half (report a message, block and unblock a member, the tombstone and
> Settings → Blocked members) ships only in a binary built from `main` after the #2257
> member-side change merged; confirm the merge and the build. The officer half, which 1.2
> also requires (acting on a report, not only accepting it), is on the web dashboard only:
> Chat Admin reads `/v1/chat/reports` and can remove the one message an open report names
> (#2311). Both per `spec/behavior/chat/README.md` § Report and block.
>
> **Superseded, kept as the provenance of the Resend gap (2026-09-14):** production then
> served `0ca478e` (2026-09-08), ~160 commits behind `main`, with 76 of the repo's 81
> migrations, and had no Resend key — the deployed commit was titled *"fix: do not claim
> invite email was sent when production has no Resend key"*. The Resend gap was **not**
> re-verified on 2026-09-21; it is owned by
> [`ENV_REFERENCE.md`](../../../docs/internal/environment/ENV_REFERENCE.md). It does not
> affect a reviewer, who signs in with the seeded account's email and password and is
> never emailed anything.
>
> **What `frapp-prod` held on 2026-09-21:** 2 chapters, 7 member rows but only 2 auth
> users, 2 invites, 3 invoices of which 2 are OPEN, 5 events, 11 chat messages, 0 DM
> channels and 0 study zones. Produced with `mcp__Supabase__execute_sql` on
> `unttyvyfezddlyafcydh` — `select count(*)` over `chapters`, `members`, `auth.users`,
> `invites`, `financial_invoices` (total and `where status = 'OPEN'`), `events`,
> `chat_messages`, `chat_channels where type in ('DM','GROUP_DM')` and `study_geofences`.
> **These invert as soon as § Seed the reviewer's chapter is acted on — re-run the query
> rather than trusting the figures.** Four review notes below describe things a reviewer
> cannot currently reach; that section is the fix.

## As submitted — App Store Connect (recorded 2026-09-14)

What was actually entered in the console, so a later problem can be traced to the
answer that caused it rather than re-derived.

| Field | Value |
| --- | --- |
| Apple ID | `6812025642` |
| SKU (permanent, internal) | `signet-ios-001` |
| Bundle ID | `live.frapp.mobile` |
| Platforms | iOS only |
| Primary language | English (U.S.) |
| Content Rights | **Yes** — third-party content present |

**EU Digital Services Act — declared non-trader / no EU distribution.** The
dialog's second option reads "I'm not a trader under the DSA **or I don't plan to
distribute in the EU**"; the declaration was made on the *second* limb, which is
true — Frapp targets US Greek life. It was **not** a claim of non-trader status:
Frapp charges chapters a paid subscription ([`spec/product/positioning.md` § Paid tier (Frapp Pro)](../../../spec/product/positioning.md#paid-tier-frapp-pro)),
which is trading under Apple's test. The consequence is that Apple withholds the
app from the 27 EU storefronts; availability follows the viewer's Apple Account
country, not their physical location, so a member travelling in Europe on a US
account is unaffected. **If EU distribution is ever wanted, the route is to
declare trader** (address, phone and email published on the EU listing, plus
documentation and Apple verification) — not to re-pick this option.

**Content Rights = Yes because of Backwork.**
[`spec/behavior/backwork.md`](../../../spec/behavior/backwork.md) indexes uploads
by department, course number and professor name, with an assignment-type enum
including `Exam`/`Final Exam` and a document-variant enum including `Answer Key`.
Those are third-party copyrighted works. The rights attestation rests on
[`spec/behavior/legal.md`](../../../spec/behavior/legal.md), which places the
obligation on the uploader.

> **That basis is gone (2026-09-23).** The owner decided Backwork stays off mobile for
> the beta, while the web dashboard keeps it ([#2258](https://github.com/pdcarlson/Frapp/issues/2258),
> option 1). The app had no Backwork screen, and its one mention, a sentence on the
> create-chapter checkbox, was removed with #2302. Whether the answer should stay Yes now
> turns on what members share in chat, photos included. Re-check it at submission
> ([#2478](https://github.com/pdcarlson/Frapp/issues/2478) § C) rather than flipping it
> from here. Either way, the review notes need no Backwork paragraph.

### Age rating

The questionnaire **calculated 4+**; it was **overridden to 13+**. Answers given:

| Question | Answer |
| --- | --- |
| Parental Controls / Age Assurance | No |
| Unrestricted Web Access | No — no embedded browser |
| User-Generated Content | **Yes** |
| Social Media | **No** |
| Social Media Disabled for Users Under 13 | No (not applicable) |
| Messaging and Chat | **Yes** |
| Advertising | No |
| Every content category (violence, sexual content, profanity, horror, drugs, gambling, contests, medical) | None |

**Social Media = No** is defensible on Apple's own wording — "redistribution,
amplification, or interaction with user-generated content through a social feed or
similar discovery method that visibly spreads content to many users." Frapp has
no followers, no feed and no resharing, and no chapter activity feed (the
API had one that no client rendered; it was deleted on 2026-11-24, #5951). People at one
school will be able to look each other up to send a message (#3740). That spreads no
content, so the answer stays No (Paul, 2026-12-29).

**Contests = None** despite points and leaderboards: Apple's descriptor means
prize competitions and sweepstakes. [`spec/behavior/points.md`](../../../spec/behavior/points.md)
has only `MANUAL` (reward) and `FINE` (penalty) adjustments plus task point
rewards — no prizes, entries or winners.

**Why 13+ rather than the calculated 4+:** the app ships chapter channels and
direct messages, at the time of the override (2026-09-14) with no member-level report
or block, and its real audience is college students. Report and block exist only in a
binary built from `main` after the #2257 member-side change merged (§ Review notes). The
owner revisited the override on 2026-09-23 and kept 13+ (the correction below). 18+ was
rejected on 2026-09-14 because Apple reads it as mature content and
[`apps/landing/app/terms/page.tsx`](../../landing/app/terms/page.tsx) then carried no
minimum-age clause to back it.

> **Corrected 2026-09-23.** The Terms now set a minimum age of 18, and every user
> confirms it when they accept ([#2261](https://github.com/pdcarlson/Frapp/issues/2261),
> [#2302](https://github.com/pdcarlson/Frapp/issues/2302)). The rating stays 13+ by
> owner decision: it rates the app's content, not who may sign up, and the first reason
> above still holds. Only the second reason is gone.
>
> *Corrected 2026-12-18:* the Terms' minimum age has been 17 since 2026-11-19
> ([#5627](https://github.com/frapplive/Frapp/issues/5627), `MINIMUM_AGE` in
> `packages/validation/src/legal.ts`; Frapp Intelligence asks for 18). The rating's reasoning
> is unchanged.

### Open before submitting

Found while completing the console on 2026-09-14. None blocked creating the
record; each is a review-time or launch risk.

| # | Risk |
| --- | --- |
| [#2257](https://github.com/pdcarlson/Frapp/issues/2257) | Guideline 1.2 — member-level report and block ship on mobile only in a binary built from `main` after the #2257 member-side change merged; the officer queue that reads reports is on the web dashboard only (#2311). Filtering before posting: [`spec/behavior/chat/README.md` § No pre-post content filter](../../../spec/behavior/chat/README.md#no-pre-post-content-filter) |
| ~~[#2258](https://github.com/pdcarlson/Frapp/issues/2258)~~ | Decided 2026-09-23 (owner): Backwork stays off mobile for the beta; the web dashboard keeps it. See § Content Rights for what that changes in the console |
| ~~[#2259](https://github.com/pdcarlson/Frapp/issues/2259)~~ | Fixed in the repo 2026-09-22 (owner decision): with Ask off, Chat home and Events draw no ✦ pill, the sheet renders nothing, and `frapp://ask` redirects to Chat home, so **a reviewer is shown no Ask surface at all**. That is also why § Review notes says nothing about Ask: there is nothing on screen to explain. Live only in the next build. It needs `EXPO_PUBLIC_ASK_ENABLED` off in the EAS `production` environment, which the repo cannot see, and since 2026-09-22 an EAS `production` build refuses to evaluate its config when the flag is on (`apps/mobile/app.config.js`), so a set value fails the build instead of shipping Ask (§ Description's note) **Changed 2026-11-12 (#4415):** the build flag and its production fence are gone. Whether the app draws Ask is now the API's answer, so a reviewer sees no Ask while the production API has no AI provider configured. Configuring one in production puts Ask, the AI sheet and minutes drafting in front of a reviewer in the binary already on the stores, so the listing, the review notes and the privacy answers must be updated first ([#3297](https://github.com/pdcarlson/Frapp/issues/3297)) |
| ~~[#2260](https://github.com/pdcarlson/Frapp/issues/2260)~~ | Closed 2026-09-18 — answered ("it is not set"), superseded by #2415 |
| ~~[#2261](https://github.com/pdcarlson/Frapp/issues/2261)~~ | Fixed in the repo 2026-09-23 with #2302: the Terms say 18 or older and carry the zero-tolerance clause Guideline 1.2 expects. The server refuses to add anyone to a chapter until they accept (join, onboarding). A member from before #2302 is asked by the app's Terms prompt, which is a client gate, not a server one: [`spec/behavior/legal.md`](../../../spec/behavior/legal.md#acceptance-record) § Acceptance record says what it can't block. Live only after the next Deploy production (landing, API and web) and in a binary built after it merged |
| ~~[#2262](https://github.com/pdcarlson/Frapp/issues/2262)~~ | Fixed in the repo 2026-09-22: the FERPA notice no longer points at a redaction tool. Live only after the next Deploy production |

The rows above are what completing the console surfaced. These came from reading the
binary and the live providers on 2026-09-21, and the rows marked **hard gate** are gates rather than risks —
App Store Connect will not take the submission at all. Each links the issue that owns
the work; the detail lives there, not here.

| # | Risk | Kind |
| --- | --- | --- |
| ~~[#2454](https://github.com/pdcarlson/Frapp/issues/2454)~~ | **Screenshots uploaded to both stores on 2026-11-05.** Filed 2026-09-21 because the gate's only tracker was #2196 §4, and #2196 was closed as completed with every box unticked. Since 2026-11-05 both stores' framed sets come from `capture-mobile.mjs --store` (see the note at the top of this file); the owner uploaded both on 2026-11-05, and the App Store slot took 1206 × 2622, not 1320 × 2868 (`mobile.md` § 6.4), which the pipeline renders itself since 2026-11-12 | done |
| [#2415](https://github.com/pdcarlson/Frapp/issues/2415) | EAS `preview` holds only `SENTRY_AUTH_TOKEN`. It no longer owns the screenshot route (#2454 shoots from Expo web), but a `preview` build still cannot sign in. Its other half, no Stripe key in `production`, stopped gating submission on 2026-09-21: this listing no longer claims card payments, so that key is a product decision rather than a blocker. Neither half now gates submission, which ships the `production` build | no longer a gate (2026-09-22) |
| [#2195](https://github.com/pdcarlson/Frapp/issues/2195) | Apple Developer trader status (EU DSA) — **probably already done, and only needs confirming.** #2195 was filed 2026-09-13 off a banner reading "Developers must provide their trader status to submit new apps", which gates submission itself rather than only EU availability. The dialog it sends you to *is* the trader-status dialog, and § As submitted records answering it the next day, 2026-09-14, on the "I don't plan to distribute in the EU" limb. So the action has very likely been taken and the issue is stale. Confirm the banner is gone from the Apps page and close #2195; do not re-answer the dialog, because re-picking is how you end up declaring trader and publishing a home address on an EU listing | confirm, then close |
| [#2308](https://github.com/pdcarlson/Frapp/issues/2308) / [#2309](https://github.com/pdcarlson/Frapp/issues/2309) | The App Review login exists in `frapp-prod` (created 2026-09-17 and marked for the seed on 2026-09-24, #2309), but its chapter is seeded only on the day of submission, because the check-in event goes stale 43 to 67 hours after a seed (#2478 § D). Until that seed runs, the reviewer signs in to no chapter. The seed is ready: `scripts/demo/seed-demo.mjs --reviewer` targets a hosted project, and its `auth` → `sql` → `storage` → `verify` path passed end to end on staging on 2026-09-23 at `69e0021` (output in [#2537](https://github.com/pdcarlson/Frapp/pull/2537); staging was cleaned afterwards). Changes made after that run, which reached `main` in the follow-up PR that links back to #2537 rather than in #2537 itself, were verified against the local stack, unit tests and the `pglite-migrations` check only: `sql` (a guard that runs between its deletes, and a refusal to adopt a login that other rows reference), `storage` (`--remove` clears the chapter's folder in every bucket, and refuses while the chapter exists) and `verify` (a stricter staleness check). Applying it to production is the owner's step, [`demo-data.md` § Production (App Review)](../../../docs/guides/demo-data.md#production-app-review) | hard gate |
| [#2257](https://github.com/pdcarlson/Frapp/issues/2257) | Guideline 1.2 (restated as a blocker, not a risk): API and production DB ship report/block. The mobile client consumes both, but only in a binary built from `main` after the #2257 member-side change merged; the web dashboard's officer queue reads filed reports and acts on them (#2311), once that is deployed. Web members get the same block list and can unblock (#2313), and can report a message or block its sender from its More menu (#2687). The filtering half of 1.2: [spec § No pre-post content filter](../../../spec/behavior/chat/README.md#no-pre-post-content-filter). Stays a blocker until the submitted build and the deploy are confirmed; § Review notes' 1.2 bullet says what the deploy has to carry | blocker |
| [#2305](https://github.com/pdcarlson/Frapp/issues/2305) / [#2895](https://github.com/pdcarlson/Frapp/issues/2895) | **Fixed in the repo 2026-09-30; live only after the next Deploy production and in a binary built after it.** #2305 (2026-09-22) narrowed the policy's photo-library clause to chat photos, because iOS had no profile-photo picker then, and added Resend (sign-in and invite email) and the two hosts, Render and Vercel, to § Service Providers. #2897 (2026-09-29) then added one: s15 sets a profile photo from the library through the same picker chat uses. So #2895 names both uses again, in the iOS purpose string (`app.json` `photosPermission`) and in the policy, and bumped `LEGAL_POLICY_VERSION` to `2026-09.2`. The owner re-enters the console privacy answers (§ Privacy questionnaire answers). Both stores fetch the live URL, so deploy the landing before submitting | 5.1.1(i), 5.1.2 |
| ~~[#2298](https://github.com/pdcarlson/Frapp/issues/2298)~~ / ~~[#2301](https://github.com/pdcarlson/Frapp/issues/2301)~~ | **Fixed in the repo; live only in the next build.** The `sheet-demo` dev route, reachable via `frapp://sheet-demo`, was deleted on 2026-09-27. The sign-in tagline no longer advertises Ask (fixed 2026-09-22), and the two permanently inert controls, [#2300](https://github.com/pdcarlson/Frapp/issues/2300), were removed the same day. | 2.1 |
| [#2334](https://github.com/pdcarlson/Frapp/issues/2334) | **Smoke-test Sign in with Apple on the TestFlight build before submitting.** At the pinned `expo-apple-authentication ~57.0.2` a nil `keyWindow` reaches an uncatchable Swift `fatalError`, i.e. a SIGTRAP abort on the sign-in screen with the browser-OAuth fallback unreachable — and no live Apple sign-in has ever been observed against `frapp-prod`. The unit suite gives **zero** signal because it never loads the native module. A crash on the first screen a reviewer touches outranks the 4.8 question it also raises | 4.8 + crash |

## Description

> Deliberately omits Ask. [`spec/ui/brand-identity.md`](../../../spec/ui/brand-identity.md)
> gives the tagline as "Ask your chapter anything." and positions Frapp as the
> AI-first operating system for Greek life, but Ask was off in production when this was written: the app
> draws it only when the API says the server has AI on (an AI provider configured;
> until 2026-11-12 a build flag, `EXPO_PUBLIC_ASK_ENABLED`, over a hand-written table,
> both since deleted). Store metadata that
> advertised it would be inaccurate under Guideline 2.3. **Use the tagline as the
> subtitle once Ask genuinely ships** — the subtitle is editable on any new version.
>
> **The binary now agrees (2026-09-22).** The sign-in screen used to open on the brand
> tagline, making in the app the claim this listing avoids
> ([#2298](https://github.com/pdcarlson/Frapp/issues/2298)). Since the house (2026-12-23)
> it has no line of its own, only the ways in, and the app draws no Ask entry for a member without Ask ([#2259](https://github.com/pdcarlson/Frapp/issues/2259)).
> The screen's words are `START_WORDS` in `packages/validation/src/start-words.ts`.

**Paste this** (App Store Connect and Play Console; written 2026-12-18 for the new look,
[#8191](https://github.com/frapplive/Frapp/issues/8191), not yet entered in either console):

```text
Frapp is where your chapter runs day to day.

Announcements, channels, direct messages, the calendar, minutes, documents, study hours, points and the member directory all live in one app, so nobody has to dig through six group chats to find out what's going on.

For members:
- Chat in chapter channels and direct messages
- See what's coming up on the chapter calendar
- Log study hours at chapter study sessions or on your own timer
- Log service hours and track your points
- Look up anyone in the member directory
- Find chapter documents, meeting minutes and photo albums

For officers:
- Take attendance right from the event
- Assign a task to any member
- Post announcements that reach every member
- Write meeting minutes
- Invite new members and give out roles

Members join by invite. Your officers send you a link, you open it on your phone, and you're in.

Notifications are yours to control, with quiet hours built in.
```

> **Rewritten 2026-12-18 for the new look ([#8191](https://github.com/frapplive/Frapp/issues/8191)).**
> Every claim checked against the phone app's new tree (`apps/mobile/frapp/`), which every
> build from `main` after the flip (#6460, 2026-12-17) runs. Three claims of the 2026-11-05
> text no longer held and are gone: QR check-in at events (the new look has no Scan code and
> no member check-in, Paul 2026-12-06, #7005), QR attendance at the door (officers mark
> attendance on the event's People tab, `frapp/events/take-attendance.tsx`), and "roles,
> service hour approvals, channels and points are handled on the web dashboard" (all are on
> the phone now: `frapp/directory/member-roles-sheet.tsx`, Settings' Points and hours with
> its Waiting for review, `app/(app)/channel-create.tsx`). New claims, each
> with its home: the calendar (Calendar tab), minutes (Resources' Minutes folder and an
> event's Minutes; New minutes, `frapp/minutes/new-minutes-screen.tsx`), documents
> (Resources), photo albums (Photos, on the Chapter tab), inviting (the Directory's
> Invite, `frapp/directory/invite-sheet.tsx`) and giving out roles. **Recording** a meeting is
> deliberately not claimed: whether it shows depends on the server's AI setting. The audio
> it uploads is declared (§ Privacy questionnaire answers, owner's answer 2026-12-18).
>
> *2026-12-22 ([#8758](https://github.com/frapplive/Frapp/issues/8758)), wording pending Paul:*
> study zones are gone, so the bullet "Log study hours inside your chapter's study zones" now
> names the two ways an hour is earned. The timer is only in a build from `main` after #8758.
> Don't enter this text with an older build: once the new API is live, an older build has no way
> to start studying.
>
> **From 2026-11-05 to 2026-12-18 the listing read** (entered by the owner in both consoles on
> 2026-11-05; the dues lines came out 2026-12-14):
>
> ```text
> Frapp is where your chapter runs day to day.
>
> Announcements, channels, events, study hours, points and the member directory all live in one app, so nobody has to dig through six group chats to find out what's going on.
>
> For members:
> - Chat in chapter channels and direct messages
> - See what's coming up and check in at events with a QR code
> - Log study hours inside your chapter's study zones
> - Log service hours and track your points and house rank
> - Look up anyone in the member directory
>
> For officers:
> - Take attendance at the door with a QR code
> - Assign a task to any member
> - Post announcements that reach every member
>
> Bigger setup jobs like roles, service hour approvals, channels and points are handled on the web dashboard.
>
> Members join by invite. Your officers send you a link, you open it on your phone, and you're in.
>
> Notifications are yours to control, with quiet hours built in.
> ```

> **Rewritten 2026-11-05 at the owner's request** so it reads like a person wrote it, with no
> em dashes. It makes the same claims as the earlier text below, plus one: "Log service
> hours", which the member's Service hours log sheet does
> (`components/service-hours/log-hours-sheet.tsx`). The earlier text and its notes stay
> because the notes are the evidence that each claim holds in the binary (Guideline 2.3).
> Check a new claim against them before you add it.
>
> **Dues removed 2026-12-14** ([#7928](https://github.com/frapplive/Frapp/issues/7928),
> [#7936](https://github.com/frapplive/Frapp/issues/7936)): the intro sentence, the member
> bullet "See your dues and payment history" and the web-dashboard sentence no longer name
> dues, because neither app has dues any more. Not yet entered in either console: paste it
> at the next submission, whose binary is the first without the Dues screen.

**Before 2026-11-05** the listing read:

Frapp is the app your chapter actually runs on.

Members get one place for the things that used to live in six group chats: chapter announcements and channels, upcoming events with a check-in code at the door, study hours tracked inside your chapter's study zones, points and your house rank, dues and payment history, and the member directory.

> **Narrowed 2026-09-22 ([#2304](https://github.com/pdcarlson/Frapp/issues/2304)).** This
> sentence read "study hours that count toward chapter goals". No study goal or requirement
> exists anywhere in the schema (`components/study/week-summary.tsx` says so in its header),
> so the clause now says what the Study tab does, in its own subtitle's words. Study time
> does earn points, per zone (`minutes_per_point`), and the next item already covers points.
> *2026-11-04 ([#3023](https://github.com/pdcarlson/Frapp/issues/3023)):* that subtitle
> ("Tracked sessions inside your chapter's study zones.") is gone. The clause still holds on
> what the tab does: a session starts only inside one of the chapter's study zones, picked
> from the tab's zone sheet (`app/(app)/study.tsx`, `components/study/zone-picker-sheet.tsx`).

Officers get what they need on their feet: take attendance at the door with a QR code, assign a task to any member, and post an announcement every member gets. Setting the chapter up — roles and permissions, dues and who has paid, service-hour approvals, channels and points — is on the web dashboard.

> **Rewritten 2026-09-21; every verb re-verified against the binary (Guideline 2.3), and four of the six did not survive.** The sentence also gained one the old list never claimed: an officer holding `tasks:manage` gets a "New task" header action on the Tasks tab (`tasks.tsx`) opening `components/tasks/new-task-sheet.tsx`, which assigns to any roster member. `tasks:manage` is not in the seeded Member role, so it is genuinely officer-only — and a sentence that said "the two things" was wrong by one.
> The old sentence read "invite members with a link, assign roles and permissions, post to the right channel, take attendance by QR code, track service and study hours, and see who has paid". Verdicts, each confirmed by an independent adversarial pass:
>
> | Old claim | Verdict | Evidence |
> | --- | --- | --- |
> | take attendance by QR code | **ships on iOS** | `app/(app)/host-check-in.tsx`, reached from the "Host check-in" row in `you.tsx` (`more.tsx` until #3839) and gated `events:update` |
> | post to the right channel | **partly ships — kept, reworded** | An officer holding `announcements:post` gets a live composer in the read-only `#announcements` channel, and that send fans an URGENT push chapter-wide: `chat-thread.tsx` `canSend={canSend && channelCanPost}` off the server's `can_post`. But **creating or organising channels is web-only** (`useCreateChannel`'s only consumer is `apps/web/components/chat-admin/`), so "the right channel" overclaimed. Now "post an announcement every member gets" |
> | invite members with a link | **partial — dropped** | `useCreateInvite` has exactly one consumer in `apps/mobile`, the one-time founding wizard (`app/(auth)/create-chapter.tsx`), reachable only while the account belongs to **zero** chapters. An officer of an existing chapter has no invite affordance, the role is hardcoded `Member`, and the link points at the web app. Invites are already covered honestly by the invite-only paragraph below |
> | assign roles and permissions | **web only** | `components/directory/member-detail-sheet.tsx` renders a read-only `Role` value row; no mutation is imported. The editor is `apps/web/components/roles/` |
> | track service and study hours | **web only** | *Corrected 2026-11-11 (#3897): the next binary has an approve control. An officer holding `service:approve` approves or rejects a pending entry from the Activity sheet (`components/activity/activity-sheet.tsx`, `useReviewServiceEntry`). The listing text is unchanged, pending Paul; what follows is the 2026-09-21 record.* No approve control on iOS — Service hours' log sheet (`components/service-hours/log-hours-sheet.tsx`) holds its only two mutations, `useCreateServiceEntry` and the proof photo's `useRequestServiceProofUploadUrl`, neither of which approves anything, and `approve_service_entry`'s single non-test caller is reached from the web page. Officer-wide *study* tracking exists nowhere: `study.controller.ts`'s list has no admin branch at all |
> | see who has paid | **web only** | Both mobile `useInvoices` call sites pass the viewer's id, and `selectInvoiceRows` filters to it. The chapter ledger is `apps/web/components/billing/invoice-list.tsx`. *2026-12-14: dues and invoices were removed from both apps ([#7928](https://github.com/frapplive/Frapp/issues/7928)); the files cited are deleted.* |
>
> Two in-app strings were fixed in the same pass for the same reason, and a bug behind one of them: the Service hours tile promised review and approval, the invite-failure message sent officers to a directory with no invite affordance, and `GET /v1/service-entries` was read unscoped — which handed a `service:approve` holder the whole chapter's entries under a screen that says "you've logged". `lib/more/service-hours-screen.spec.tsx` and `packages/hooks/src/profile-stats.hook.spec.tsx` (the Profile cards, moved there from `lib/more/profile-screen.spec.tsx` in #4137) pin the fix.

Frapp is invite-only. Your chapter's officers create the chapter on the web and send you an invite link; open it on your phone and you are in.

> **Changed 2026-11-05, in both consoles** (Play first, then App Store Connect the same day). This read "Frapp is invite-only. Your chapter's officers create the chapter on the web
> and send you an invite link". Neither half holds: the app has its own create-chapter flow
> (`app/(auth)/create-chapter.tsx`, the founding wizard, reached from the join screen's "I'm starting
> our chapter" and from You), and `POST /v1/chapters/onboard` needs only a signed-in account, so a
> founder needs no invite. What is invite-only is joining an existing chapter.

Features
- Chapter channels and direct messages your chapter has started
- Events with QR check-in and attendance
- Study hours with chapter study zones
- Points, house rank and service hours
- Member directory with roles
- Push notifications you control, with quiet hours

> *2026-12-14 (#7936):* the line "Dues, invoices and payment history" was removed from this
> list, because neither app has dues since #7928.

> **Two bullets were narrowed 2026-09-21, because the wider version was not true of the
> iOS binary (Guideline 2.3).** "direct messages" → "direct messages your chapter has
> started": a member can read and reply in an existing DM, but **nothing in the iOS app
> can start one** — the DIRECT section is hidden entirely when the list is empty
> (`app/(app)/(tabs)/index.tsx`), and the one mobile call of `useGetOrCreateDm` (before #2773,
> below) reopens a DM the member hid, from the Hidden conversations group: it passes the other member of a
> DM row the list already returned, so `findDm` matches the existing pair rather than
> creating one. *(Corrected 2026-09-25, #2303: this used to say the hook's only consumer
> was the web dashboard.)* `frapp-prod` has **0** DM channels, so a reviewer would have
> found neither the feature nor a way to produce it. "leaderboards" → "house rank": the
> leaderboard *routes* were deleted and what survived was the viewer's own rank tile
> ("#N of M in the house" from #5570; since #5579, 2026-11-30, the rank is on You's Points
> gauge and the Points screen, through `standingPlace` in `@repo/hooks`); the leaderboard
> list is the Directory's Most points sort on both apps since #5950.
> The officer paragraph is reconciled as of 2026-09-21 — see the verdict table under it.
> (This note used to say the opposite and to hold the paste pending #2304; it was written
> before that work was done and quoted two verbs the paragraph no longer contains.)
>
> **Added 2026-09-28: #2773 changes the first bullet's premise.** Its directory Message
> action, a second mobile call of `useGetOrCreateDm`, starts a DM
> (`POST /v1/channels/dm`, get-or-create), so a binary built from `main` after #2773
> merged *can* start one; the "nothing in the iOS app can start one" above describes
> builds before it. The narrowed bullet stays true either way but undersells such a
> build: widen it back to "direct messages" only for a submitted build that contains
> #2773.
>
> **Widened 2026-11-05.** The 0.9.1 store builds (EAS iOS build 8 and Android build 3, both from
> `cca52dec` per their EAS build records) contain #2773, as does Android build 2 (`ea9bc12`): the directory's
> Message action (`components/directory/member-detail-sheet.tsx`) starts a DM. So the bullet now
> reads "Chapter channels and direct messages", on Play and in App Store Connect, both
> entered by the owner on 2026-11-05.

## Keywords (iOS, 100 chars)

fraternity,sorority,greek life,attendance,study hours,service hours,events,points,officers,members

> **Changed 2026-12-14** (98 characters, [#7936](https://github.com/frapplive/Frapp/issues/7936)):
> "dues" came out because the app no longer has dues (#7928), and "members" went back into
> the slot. Not yet entered in App Store Connect: enter it with the next submission. Before:
> `fraternity,sorority,greek life,dues,attendance,study hours,service hours,events,points,officers`.
>
> **Changed 2026-11-05** (95 characters). "chapter" was dropped because it's already in the
> listing name, and Apple indexes name words for search on its own, so repeating it in the
> keywords wastes characters. "members" made room for "service hours" and "points". Before:
> `fraternity,sorority,chapter,greek life,dues,attendance,study hours,events,members,officers`.

## What's new (first release)

First release.

## Seed the reviewer's chapter

The review notes below promise a reviewer four things a fresh demo account cannot see.
A reviewer who follows the notes and finds nothing files it as the app not working, so
this is a prerequisite list, not a polish list. **All four are
what `scripts/demo/seed-demo.mjs --reviewer` seeds** ([`demo-data.md` § Seed a hosted
project](../../../docs/guides/demo-data.md#seed-a-hosted-project)), **and each one inverts
a count in § Identity's production reading**. Re-run that query afterwards rather than
trusting either place. The last row is the inverse: production data to
leave alone.
The work itself is tracked on the issues named; this table exists because nothing else
states what a reviewer will actually be shown.

| The notes say | Do before submitting |
| --- | --- |
| A reviewer account that can sign in | The App Review login already exists in `frapp-prod`, carries the seed's namespace marker, and has the password entered in App Store Connect (#2309, done 2026-09-24). The **App Review seed** workflow, and Deploy production on an iPhone store build, set its password to the `production` environment's `APP_REVIEW_PASSWORD` on every run, so that secret must match App Store Connect ([`demo-data.md` § Production (App Review)](../../../docs/guides/demo-data.md#production-app-review), #8243). On the day of submission, seed: the seed makes that login, and only a login `auth` created or marked, the president of the demo chapter (namespace `a9900000`), and `verify` proves the sign-in lands there. Give App Review its email and password. Do not plan on an invite: 24h hardcoded, single-use, no override. The seed sets `subscription_status` `active`, without which paid-ops **writes** are refused (#2297) — reads are exempt (`chapter.guard.ts` returns early for `GET`/`HEAD`/`OPTIONS`), so every screen still loads |
| *(nothing since 2026-12-22, #8758: study hours need no location)* | Seeded: the reviewer owes study hours and has some of their own, hosted and on their own timer (the required `pglite-migrations` CI check asserts it), so the Hours page isn't empty |
| "direct messages" (was "direct messages your chapter has started" until 2026-11-05) | Seeded by `--reviewer`: one DM from the chapter's treasurer into the reviewer's account, which the new look lists in **Messages**, over Chat's channels (2026-12-25; before the flip it was the Chat list's DIRECT section, hidden when empty). Starting a new DM from the directory's Message action needs another real member in the roster, which the seeded chapter has |
| "Long-press any message from another member to report it or block them" | Seeded: #general and the chapter's other public channels carry ordinary text messages from other members, and `--reviewer` adds the treasurer's in the reviewer's DM, so a press and hold in #general offers **Report or block**, which opens **Report** and **Block <name>** (the new look's message menu, `frapp/chat/message-menu.tsx`, 2026-12-26). The required `pglite-migrations` CI check goes red, blocking the merge, if #general has no such message left. A reseed or a hand edit must keep at least one such message, **from another real member of the seeded chapter**, in a channel the reviewer can read. The system actor's posts — the welcome post, the audit bridge — offer Report only, never Block (it is unblockable by design), and the reviewer's own messages offer nothing, so a chapter whose only chat is system posts cannot show Guideline 1.2's block control at all. Any real member's message offers Block, including one from a member who joined after the app loaded its roster; the only other member it is withheld for is one a block attempt already proved has left the chapter. It inverts the `chat_messages` count in § Identity |
| *(nothing — dues are not in the app)* | **Leave the reviewer with no invoices**, which `--reviewer` does and `verify` checks. A build from `main` after [#7928](https://github.com/frapplive/Frapp/issues/7928) (2026-12-14) has no dues, invoice or payment screen, and since 2026-12-18 (#8258) no invoice can be opened. A payment begun before then can still send its member a notice that it was received or declined, so an invoice-free reviewer never sees one. **Do not void or delete the 2 OPEN invoices in § Identity's production reading** — they belong to the two pre-existing auth users, and the old rows stay ([`billing.md` § Member Invoices](../../../spec/behavior/billing.md#member-invoices-dues)) |

## Review notes (App Store Connect → App Review Information)

**Paste this** into the **Notes** field (written 2026-12-18 for the new look,
[#8191](https://github.com/frapplive/Frapp/issues/8191); its first line changed 2026-12-22 with
sign-in's steps, [#8311](https://github.com/frapplive/Frapp/issues/8311)). The email and password go in the
**Sign-In Information** fields above it, never in the notes. The bullets after the paste are
the reasons behind each sentence and the checks to make before submitting.

```text
Sign in with the account above. Tap "Continue with email", then "Have a password?". Don't use Apple or Google sign-in, a new account isn't in a chapter.

Demo account is the chapter president.

Report or block: press and hold a message. Blocked members are in Settings > Chat. Terms have zero tolerance for objectionable content, and officers can remove reported messages.

No in-app purchases.
```

> **Trimmed 2026-12-18 by the owner** ("Why tell them more than needed?", then "rewrite the whole thing in my wording"): the owner's own short style. What stays is what
> heads off a known rejection: the sign-in route (reviewers failed to sign in on every visit
> from 2026-11-06 to 2026-12-10) and Guideline 1.2's report and block. (A third line, saying the
> demo study zone is in Ohio, came out on 2026-12-22 with the zones, #8758.) The feature tour and the permissions
> paragraph are gone: the purpose strings in `app.json` carry the permissions. The longer
> paste that preceded it is in this file's history.

> **The first line changed again (2026-12-22, #8311).** "Have a password?" moved off the
> first screen: Continue with email opens the address on a screen of its own, and "Have a
> password?" is under it (`frapp/start/sign-in-steps.tsx`). A build from `main`
> after that change needs this paste in App Store Connect before it is submitted: with the
> older line a reviewer looks for a button the first screen no longer has.

> **Why the paste changed (2026-12-18).** The bullets below were written for the app before
> the new look and walked screens it no longer has: a More screen, Events and Tasks tabs, a
> "Continue with email" button, Scan code, and a web-only list that is now on the phone.
> What is true now, each checked in the new tree: the tabs are Chapter, Chat, Calendar,
> Notifications and Profile (`frapp/shell/places.ts` `TAB_KEYS`); the Directory and Resources are on the
> Chapter tab; points and hours are Profile's
> tabs; the sign-in screen offered Continue with Apple, Continue with Google, Email me a code
> and "Have a password?" (`frapp/start/sign-in-steps.tsx`, `START_WORDS`; changed
> 2026-12-22, above); the +
> shows a president with no saved arrangement its first six actions (`QUICK_ACTION_START`:
> New minutes, Search, New event, New task, Invite, New message), so the paste names no
> Upload; a
> message's press-and-hold menu offers Report and Block <name> behind Report or block
> (`frapp/chat/message-menu.tsx`), Report opens "Report message" with Send report, and Blocked
> members is a row of Settings' Chat page (`frapp/settings/chat-screen.tsx`). The Terms age is
> 17 (`MINIMUM_AGE`, `packages/validation/src/legal.ts`), so the paste names no age.
> The permission sentence matches `app.json`'s purpose strings as of #8191, which reach the
> app with the next store build only. Plan and billing in Chapter settings shows the plan and
> says plan changes are made on the web; it has no purchase control, so "takes no payment"
> holds, but the old "subscriptions are not mentioned in the app" does not, and is dropped.
> **Before submitting:** sign in on the build under review with the seeded login by exactly
> the route above, and walk the paste once.

The notes below are the earlier answers, kept for the reasons they record. Where one
disagrees with the paste above, the paste wins.

- Members join a chapter by invite. **Give App Review an email and password for a seeded account that is already a member of a chapter — never an invite token.** Put them in the Sign-In Required fields, not prose. Invites cannot work here: `prepareInviteData` hardcodes `expiresAt.setHours(+24)` and `redeem` throws `GoneException` on `used_at` or on a past `expires_at`, with no override parameter anywhere — so a token is dead before a first review answers and certainly dead on a re-review. (Corrected 2026-09-21; this bullet used to hand over a token, and every earlier note about "minting one whose expiry outlasts review" was describing something the API cannot do.)
- The account signs in as the president of a fictional demo chapter. On first sign-in the app asks the account to agree to the Terms of Service and Privacy Policy, which forbid objectionable content and abusive users; tap Agree and continue. Worth trying: Chat (the chapter's channels, the officer composer in #announcements, and a direct message from the chapter's treasurer), Events, Tasks (including New task), and under More: Documents (open one), Directory, Service hours, Study hours, and Profile for points. Study hours lists past sessions; a new one starts only inside one of the chapter's study zones, and the demo chapter's zones are on its campus in Ohio, so elsewhere the app will say the device is outside a zone. These parts of running a chapter are on the web dashboard, not in this app: roles and permissions, service-hour approvals, channels, points, and study zones.
  > **Submitter note, not for the paste (2026-09-23, #2308).** Every screen named above
  > was checked against the binary (tabs in `app/(app)/(tabs)/_layout.tsx`, More in
  > `more.tsx`, the announcements composer and New task per § Description's verdicts)
  > and against the `--reviewer` seed: each one has the reviewer's own rows, since
  > Service hours and Study hours show the viewer's history only. *2026-12-14: dues
  > were removed from both apps (#7928), so the web-only list no longer names them.* The
  > web-only list is § Description's own sentence plus study zones. **Host check-in is deliberately left out too.** Its QR code needs `EVENT_CHECK_IN_TOKEN_SECRET` on the
  > production API; unset, the screen says the feature is not configured
  > ([`ENV_REFERENCE.md`](../../../docs/internal/environment/ENV_REFERENCE.md)). Staging
  > has it, and production was not readable from the session that wrote this. Confirm it
  > in Infisical `prod` before adding Host check-in to the list.
- From 0.11.0 an `https://app.frapp.live/join?token=…` invite link opens this app (universal links, #4002), but only once the web serves the app-link files in production, and the reviewer is handed credentials, not an invite, so the review notes describe no link opening the app. If a reviewer ever does need to redeem by hand, the join screen accepts a bare token or a full `https://app.frapp.live/join?token=…` pasted link and extracts the token from either; that is a fallback, not the route to describe.
- **Report and block (Guideline 1.2).** Tell App Review where they are: "Long-press any message from another member and choose Report message; the report form and the Report sent screen offer Block <name>. Settings → Blocked members lists and removes blocks." A member's profile in the directory also has Block / Unblock. Then state how objectionable content is handled, because 1.2 also asks about filtering: "Members must agree to Terms of Service with zero tolerance for objectionable content and abusive users; the app asks before they reach anything else. Members can report any message and block any member. Chapter officers review reports from the web dashboard and can remove the reported message, including in a direct message." Once [messages between chapters](../../../spec/behavior/chat/between-chapters.md) are in the build under review, add "Frapp's team reviews reports from conversations between chapters." (wording Paul approved, 2026-12-29). Do not claim a pre-post content filter: there is none ([`spec/behavior/chat/README.md` § No pre-post content filter](../../../spec/behavior/chat/README.md#no-pre-post-content-filter)).
  *Not for the note itself:*
  - Report and block are true only of a binary built from `main` after the #2257 member-side change merged.
  - Block needs the message § Seed the reviewer's chapter asks for, because a system post offers Report only.
  - **Run Deploy production (landing, API and web) before submitting; there is no version of this answer to paste without it.** Two of its three sentences describe code that production didn't carry when this was written (2026-09-28: the API and landing both ran `7e47ec55`, built 2026-09-17). The zero-tolerance clause and the acceptance prompt are #2302 (§ Open before submitting, #2261). The officer queue is Chat Admin's Reported messages section and its remove route (#2311, #2492). After the deploy, check that https://frapp.live/terms carries the zero-tolerance clause and that the section renders on `app.frapp.live`. The same applies to the reviewer-account bullet above, whose Terms sentence describes the same clause.
  - The reviewer's account is the demo chapter's president, so it can open that queue, but only on web; the app itself has no report-review screen, so do not describe one.
- Camera is used only to take a photo the member chooses to send in chapter chat, add to an album, or use as their profile photo, after they tap Camera in the library the + of chat's message box opens, or Take photo in an album (#6464, 2026-12-01; #9544). Photos and videos are picked in the phone's own picker, which hands the app only what the member picked, so the app asks for no access to the photo library; it asks only to add to it, when a member saves a photo. The app doesn't use location. These match the permission texts from 0.21.0 (`app.json`). Builds up to 0.20.0 asked for the photo library, and declared a location permission that study hours stopped using on 2026-12-22 (#8758). *2026-12-18:* this bullet used to describe a Scan code check-in scanner, which the new look has no route to.
- Sign in with Apple and Sign in with Google are offered on the sign-in screen (Guideline 4.8: Apple is required once Google is offered). Password and an emailed 6-digit code remain (the code since #6134; an emailed link before). **Tell App Review to sign in with the email and password supplied above (on the sign-in screen, tap Continue with email, then Have a password?) — and smoke-test that exact route on the TestFlight build first.** No sign-in from a store build has been exercised against `frapp-prod` yet, and its demo chapter is seeded only on the day of submission (#2309 readied the login on 2026-09-24), and [#2334](https://github.com/pdcarlson/Frapp/issues/2334) records that the Apple button can abort the app outright on the sign-in screen. An OAuth identity joins the seeded account **only when its email matches the seeded address** (GoTrue Automatic linking, `frapp-internal/services/google-apple-sign-in.mdx`); a reviewer who signs in with their own Apple or Google account — or with Hide My Email, whose relay address can never match — becomes a *new* user in no chapter. That is not a blank app: `resolveAuthGate` routes a member-less account to the **join** screen, which offers Paste for an invite (they were never given one) and a Create a chapter line, and a chapter founded there is free to start and can write everything ([`billing.md` § What a chapter pays](../../../spec/behavior/billing.md#what-a-chapter-pays)). Do not plan to rescue that with an invite — the first bullet's arithmetic holds here too: a token minted mid-review is usually dead before the reply lands. (Corrected 2026-09-22; this clause used to end "a reviewer still joins with the invite token after signing in". That is a real member's route — `redeem` binds whoever is signed in rather than matching the invite email, which is why the sign-in screen's Hide My Email promise is correct — and it is simply not the reviewer's, who is handed credentials rather than an invite. This note never asked for the hint to go; Paul took it off the sign-in screen on 2026-12-18 for the first impression, and the reviewer's route above doesn't use it.)
- No in-app purchases and no digital goods. **The app takes no payment of any kind.** It has no dues, invoice or payment screen: dues and invoices were removed from both apps on 2026-12-14 ([#7928](https://github.com/frapplive/Frapp/issues/7928)), so nothing in a build from `main` after that opens a payment flow. Do not tell App Review the app takes dues, and do not argue guideline 3.1.5 from it. If a later build adds a payment screen back, this bullet and § Identity's Price row become false statements to App Review: change both in the same sitting as the privacy rows below. Chapter *subscriptions* to Frapp itself are bought on the web dashboard. The app shows a plan's status and dates, and never a price or a way to pay ([`settings/README.md` § Plan and billing](../../../spec/behavior/settings/README.md#plan-and-billing-tabbilling)).
  > *Removed 2026-12-14 (#7936):* a long submitter note here explained the disabled "Pay now"
  > control, the Stripe footer and the EAS Stripe key behind the old Dues tab. That code is
  > deleted (#7928), so the note described nothing in the app; it is in this file's history.

## Privacy questionnaire answers

Same facts as https://frapp.live/privacy, which since December 2026 says them in fewer words, so a
row here can be more exact than the page. The photo-library row was the one place the
two agreed *and were both wrong* — the policy described collection the binary could not
perform after #2296 removed the picker. #2464 rebuilt that capability for real (chat
photo upload), so the table's row is correct again and its strike is gone. The policy
then named a profile-photo picker iOS did not have, so #2305 narrowed it to chat photos
on 2026-09-22. #2897 built that picker on 2026-09-29, and #2895 named both uses again
on 2026-09-30 (live after the next Deploy production). The row's footnote has the
detail. The table below is **what was declared
in App Store Connect on 2026-09-14**, in Apple's own data-type names — the console
offers a fixed list, so this is the paste, not a paraphrase. A struck row is an
answer since withdrawn: the recorded values stay as entered, and the footnote says
what still has to change where.

| Apple data type | Purpose(s) | Linked | Tracking |
| --- | --- | --- | --- |
| Contact Info → Name | App Functionality | Yes | No |
| Contact Info → Email Address | App Functionality | Yes | No |
| Contact Info → Phone Number | App Functionality | Yes | No |
| Location → Precise Location | App Functionality | Yes | No |
| User Content → Photos or Videos † | App Functionality | Yes | No |
| User Content → Other User Content ¶ | App Functionality, **Product Personalization** | Yes | No |
| Identifiers → User ID | App Functionality, **Analytics** | Yes | No |
| Identifiers → Device ID | App Functionality | Yes | No |
| Usage Data → Product Interaction ¶ | **Analytics**, App Functionality | Yes | No |
| User Content → Audio Data § | App Functionality | Yes | No |
| Search History ¶ | App Functionality | Yes | No |
| Other Data → Other Data Types ¶ | App Functionality | Yes | No |
| Diagnostics → Crash Data ‡ | App Functionality | No | No |
| Diagnostics → Performance Data ‡ | App Functionality | No | No |

Declared **not** collected: all Financial Info (including Payment Info),
Purchases, Sensitive Info, Contacts, Health & Fitness, Emails or Text Messages,
Advertising Data, Browsing History.

> **Precise Location: to take off once no phone runs a build before 0.21.0 (owner action,
> [#8773](https://github.com/frapplive/Frapp/issues/8773)).** 0.21.0 has no location permission and
> no code that reads one. Older builds still hold the permission, and one that never took an update
> sends a location with a check-in or a study session, so the row stays true of what is installed
> until production's minimum version is above 0.20.0. Then, in the same sitting, remove this row in
> App Store Connect and Location in Play Console's Data safety form, and delete both rows here.

> § **Audio Data: to add in App Store Connect before 0.20.0 is submitted (owner's answer,
> 2026-12-18, [#8191](https://github.com/frapplive/Frapp/issues/8191)).** Not part of the
> 2026-09-14 declaration. An officer who records a chapter meeting uploads the recording to be
> transcribed into its minutes (`packages/hooks/src/recorder-controller.ts`, `RecorderApi.start` then
> `confirm`; the phone's Record is `frapp/events/event-recorder.tsx`, offered to
> `meetings:record`). The privacy policy already names meeting recordings, AssemblyAI and the
> 30-day limit (https://frapp.live/privacy, Frapp Intelligence). Dictation (the mic in the
> message field and in Ask) uses the phone's own speech recogniser (`expo-speech-recognition`):
> on the device where the phone can, and through Apple or Google where it can't
> (`lib/dictation/speech.ts`). Frapp gets the text and never the audio, and this row covers it. Once the console carries it, drop "to add" from this note.

> ¶ **To add in App Store Connect with the December 2026 Privacy Policy (owner action,
> 2026-12-23).** Two new rows and two purposes, none in the 2026-09-14 declaration:
>
> - **Search History**: App Functionality, linked, no tracking. The words a member searches for
>   sit in our servers' request log, with their account, for about 30 days
>   ([#8911](https://github.com/frapplive/Frapp/issues/8911)).
> - **Other Data Types**: App Functionality, linked, no tracking. The profile's birthday, pronouns,
>   major and city.
> - **Product Interaction** gains **App Functionality** beside Analytics: officers who can invite
>   members or manage roles see the day a member last opened the app
>   ([#5622](https://github.com/frapplive/Frapp/issues/5622)).
> - **Other User Content** gains **Product Personalization** beside App Functionality: what a member
>   asked Frapp Intelligence, and how they changed its suggestions, shapes the ones made for them
>   later (`recentForAsk` in `ai-suggestion-change-log.service.ts`).
>
> Once the console carries them, drop "to add" from this note.

> † **Withdrawn, then reinstated — verify the console still carries it before
> submitting (owner action).** This row has been right, wrong, and right again, and
> the values were never edited in App Store Connect, so what to do now depends on
> what is actually in the console.
>
> The arc: entered 2026-09-14 on the strength of `expo-image-picker`'s declaration,
> which no source file ever imported. #2296 removed the package and its purpose
> string outright, at which point the console claimed a collection the binary could
> not perform, and this row was struck pending an owner correction (#2196 §4). #2464
> then built the surface the picker was always for — photo upload in chat
> (`lib/chat/attachment-upload.ts`) — so the app now genuinely does read the photo
> library and upload what the member picks. The declaration is accurate again and the
> strike is removed.
>
> **The notes below name the iOS purpose string and the policy's permissions clause for each photo
> use.** From 0.21.0 the app never asks to read the photo library (the phone's own picker hands over
> only what was picked), so the string names no use. The
> December 2026 policy doesn't list them any more: it says the app asks for photos only when
> the member uses something that needs them. The uses and this row's values are unchanged.
>
> **What this means in practice.** If nobody cleared the answer, the console is now
> correct by accident and no change is needed — confirm it reads as above and move on.
> If it *was* cleared in the window between #2296 and #2464, it must be re-added
> before the build that carries photo upload ships, or the label under-declares. Either
> way this is a console check nothing in CI can see, which is why the line stays.
>
> **#2305 left this row in place (2026-09-22).** Its acceptance criterion 3 asked for
> the row to be "removed, or set to not-collected", on the premise that the binary
> could not upload. #2464 falsified that premise. So the fix narrowed the privacy
> policy's clause to chat photos instead, and this answer stands.
>
> **Profile photos use this row too (#2895, 2026-09-30).** #2897 added a profile-photo
> picker to s15 (`lib/more/profile-photo.ts`, through the same `pickAndUploadImage`
> chat uses). A profile photo is a *Photos or Videos* item collected for *App
> Functionality* and linked to the member, so the row's values don't change and no
> new row is needed. What changed is the purpose string and the policy clause, both
> fixed in the repo. Per the owner's decision on #2895 (2026-09-29), the owner
> re-enters this row in App Store Connect before the build that carries #2897 is
> submitted, with the values above.
>
> **The chapter logo uses this row too (#3351, 2026-11-04).** Chapter setup's live
> step lets the officer who created the chapter pick a logo from the library
> (`lib/onboarding/chapter-wizard/chapter-logo.ts`, the same pipeline). It is the
> chapter's image rather than the member's, but the upload is still a *Photos or
> Videos* item collected for *App Functionality*, so the row's values don't change.
> The purpose string and the privacy policy's permissions clause both name it. The
> owner ruled the policy edit non-material on 2026-11-04 ([#3395](https://github.com/pdcarlson/Frapp/issues/3395)),
> so it moved only the page's pin and nobody is asked to accept again. Deploy the
> landing before submitting a binary that carries #3351.
>
> **Document photos use this row too (#3399, 2026-11-04).** s12's upload sheet (s21)
> lets a member holding `chapter_docs:upload` add a photo from the library to the
> chapter's documents (`lib/more/document-upload.ts`, the same pipeline). It is filed in
> the chapter's library rather than kept as the member's, but it is still a *Photos or
> Videos* item collected for *App Functionality*, so the row's values don't change. The
> privacy policy's permissions clause names it; the owner ruled that edit non-material
> on 2026-11-04, so it moved only the page's pin and nobody is asked to accept again.
> The iOS purpose string names it from the 0.9.1 store build on (widened 2026-11-05).
> Deploy the landing before submitting a binary that carries #3399.
>
> **Service-hour proof photos use this row too (2026-11-05).** s20's "Add photo proof"
> row lets a member attach a library photo to a service entry
> (`lib/more/service-proof.ts`, the same pipeline). It is a *Photos or Videos* item
> collected for *App Functionality* and linked to the member, so the row's values don't
> change. The privacy policy's permissions clause (`apps/landing/app/privacy/page.tsx`)
> names it, as #3399's did for documents, and on that precedent the edit moved only
> the page's pin. Whether that edit is material, and what each ruling does:
> [`legal.md` § Acceptance record](../../../spec/behavior/legal.md#acceptance-record).
> The iOS purpose string (`app.json`'s `photosPermission`) names it from the 0.9.1 store
> build on (widened 2026-11-05, split out of
> [#3401](https://github.com/pdcarlson/Frapp/issues/3401), which keeps the Files picker). Deploy the
> landing before submitting a binary that carries s20's photo row.
>
> **Task photos use this row too (#4565, #4611, 2026-11-16).** An officer's reference
> photo on a task and the assignee's proof photo when they mark it done pick from the
> library through the same pipeline (`lib/tasks/task-photos.ts`) and are kept in the
> private `tasks` bucket. They are *Photos or Videos* items collected for *App
> Functionality* and linked to the member, so the row's values don't change. The
> privacy policy's permissions clause names them and, on the precedents above, the
> edit moved only the page's pin. The iOS purpose string names them from the first
> store build after 2026-11-16.
>
> ‡ **`Linked: No` on Crash Data and Performance Data is wrong, and this table's own
> reasoning is what proves it (owner action — console change).** Found 2026-09-21. The
> argument for calling User ID *linked* is that `distinct_id` is a pseudonym whose salt
> we hold. That same pseudonym is handed to Sentry as the user id:
> `lib/observability-identity-provider.tsx` passes `Sentry.setUser`, the scrubber's
> `/^[0-9a-f]{64}$/` gate exists precisely to let that value through, and
> `lib/sentry/options.ts` documents it as "the one identifier that *does* survive".
> So crash and performance events carry the same identifier, and under Apple's rules
> both rows are **Linked: Yes**. The two answers cannot both be right, and an internal
> contradiction in the privacy answers is the kind of thing a 5.1.2 review picks up.
> Change both rows **in App Store Connect**. As with the † row, the `No` values stay as
> written in the table above, because this table is the record of what was entered on
> 2026-09-14 — the `‡` marks them as answers to correct in the console, not values to
> edit here. Nothing in CI can see the console, so this footnote is the only reminder.
>
> **Done: the console reads Linked: Yes on both (checked 2026-11-05).** The owner's
> screenshots of App Privacy that day show all eleven data types then in the table above, each
> linked to the user, and its product page preview has only a "Data Linked to You" section,
> so nothing is declared as tracking. Crash Data and Performance Data are both
> App Functionality, linked. Photos or Videos (†) is still declared.
>
> **Push-token device label (#5129, open in [#5159](https://github.com/pdcarlson/Frapp/issues/5159)).**
> Since #5097 the push token's row also stores the platform, OS version and model
> (`lib/notifications/push-device-name.ts`), linked to the member, and the privacy policy
> names them beside the push token from 2026-11-16. Apple defines Device ID as "the
> device's advertising identifier, or other device-level ID", which a model and OS
> version are not, so the Identifiers → Device ID row above stands. Whether to add
> *Diagnostics → Other Diagnostic Data* is the owner's console decision in #5159.

Where each answer comes from:

- **Phone Number** — chapters can define a member field of type `phone`
  (`CustomFieldTypeSchema` in `packages/validation/src/chapter-config.ts`). There is no
  address field type, which is why **Physical Address** is not declared.
- **Other User Content** — chat messages **and chat photo attachments**. Apple's
  "Emails or Text Messages" type is not used; in-app chat belongs here.
  The iOS binary now does upload: #2464 shipped the chat photo picker
  (`lib/chat/attachment-upload.ts`), so a member's photo goes from the library
  to the chat bucket from the phone. That is also what reinstated the
  Photos or Videos row above — read its footnote before touching either.
  Documents now upload from the phone too (#3399): s12's sheet sends a library
  photo to the documents bucket, declared under the Photos or Videos row
  above, and from 0.13.0 a PDF, Office or text file the member picks in Files
  (#3401), which is a file they chose to share with the chapter, under Other
  User Content here. Service-hour proof uploads from
  the phone too, photos only: the s20 sheet's "Add photo proof" row sends a
  library photo to the service bucket, declared under the same row. Backwork
  has no mobile screen, so it stays web-dashboard-only and is not claimed here
  as shipped.
- **User ID carries Analytics** because PostHog identifies members with
  `distinct_id = hmac_sha256(salt, user_id)`. The derivation lives in
  `hashUserIdForAnalytics` (`apps/api/src/domain/utils/analytics-keying.ts`), called from
  `apps/api/src/application/services/analytics.service.ts`; it is server-side because
  the salt is API-only. `packages/observability/src/correlation.ts` only *names* the
  shape and states that clients never compute it — this file used to cite it as the
  implementation, which it is not. Pseudonymous, but we hold the salt, so Apple counts
  it as linked.
- **Product Interaction is Analytics**, and App Functionality for one thing: the day a member
  last opened the app, which officers see (¶ above). Nothing else in the product depends on it. Be precise about what emits it, because "it is PostHog" was
  wrong on both halves: the client path is `POST /v1/analytics/events` via
  `lib/analytics-provider.tsx`. Since 2026-11-06 (#3164) the client sends named
  events through it from these places: chat's outbox lifecycle (`outbox-*`, attempt
  counts and timings), the push prompt's answer (`push-prompt-answered`), the meeting
  recorder (`recorder-*`) and, since 2026-12-19, Settings search
  (`settings-searched`: the search's length and counts and the fixed id of what was
  opened, never the typed words), all content-free ([`observability.md` § Outbox
  Telemetry](../../../spec/behavior/observability.md#outbox-telemetry), [§
  Recorder Telemetry](../../../spec/behavior/observability.md#recorder-telemetry), [§
  Settings Search
  Telemetry](../../../spec/behavior/observability.md#settings-search-telemetry)).
  The PostHog RN SDK (key present in
  `production` per #2415) sends `$identify`, `$groupidentify`,
  `$feature_flag_called` and, since #3382, one `$screen` per route visit (named by
  route template, never an id) plus the app lifecycle events
  (`captureAppLifecycleEvents` is on: Installed, Updated, Opened, Became Active,
  Backgrounded), all keyed to the same pseudonym and none while the chapter is opted
  out. Since #8313 it also records presses (by the control's coded name only),
  sheets opening and closing, toasts, copies and failed requests
  ([`observability.md` § Interaction
  events](../../../spec/behavior/observability.md#interaction-events)); still
  product interaction, still Analytics, so the labels don't change. So the row is justified by **server-side**
  feature events, those client named events, **and** the SDK's screen and lifecycle
  events, which are for Analytics only ([`observability.md` § Route
  views](../../../spec/behavior/observability.md#route-views)).
- **Crash and Performance Data** are Sentry. What switches Sentry on is
  `EXPO_PUBLIC_SENTRY_DSN`, **not** the `EXPO_PUBLIC_SENTRY_ENVIRONMENT` that `eas.json`
  sets: `app/_layout.tsx` calls `Sentry.init` only inside `if (sentryDsn)`, and the
  environment tag merely labels events that a DSN-less build never sends. Per #2415 the
  DSN **is** set in the EAS `production` environment, so both rows are real for a store
  build, and tracing is genuinely on (`tracesSampleRate` in `lib/sentry/options.ts`, `1` during
  the beta per [`observability.md` §
  Sampling](../../../spec/behavior/observability.md#sampling)), so Performance Data is not an over-declaration either.
  This bullet used to end "and are the only two rows that are **not** linked" — that was
  wrong; see the ‡ footnote.
- **Payment Info is declared not collected.** A build from `main` after
  [#7928](https://github.com/frapplive/Frapp/issues/7928) (2026-12-14) has no dues, invoice
  or payment screen, and nothing in it opens a payment flow (§ Identity's Price row). A build that adds a payment screen back makes this row false: declare Financial Info → Payment Info in the
  same sitting. *(Before #7928 this row rested on no Stripe key in EAS `production`, per
  #2415, while PaymentSheet was wired end to end.)*
- **Search History is collected** (corrected 2026-12-23). Every search on the phone sends the typed
  words to our own API in the address: the main search (`GET /v1/search`), the directory
  (`GET /v1/members/search`), GIFs (`GET /v1/gifs/search`), schools (`GET /v1/schools`) and the
  chapter finder (`GET /v1/chapter-directory/search`). Google Cloud's request log keeps the address
  for about 30 days
  ([#8911](https://github.com/frapplive/Frapp/issues/8911)). They reach neither PostHog nor Sentry:
  query strings are cut from request breadcrumbs as they are recorded
  ([`observability.md` § Error Tracking](../../../spec/behavior/observability.md#error-tracking),
  #3104). This row and Play's change back together, and only once no search leaves its words in that log.
- **Purchases is declared not collected.** Since #7928 the app has no invoice ledger or
  payment history screen. Since #8258 no invoice can be opened. The only invoice data
  left on the phone is a notice that a payment begun before then was received or declined: a
  real-world chapter dues notice, not purchase-history data about a purchase made in the app. **This row and
  Payment Info above change together:** if a payment screen comes back, revisit both in the
  same sitting.
- **Tracking is No on every row.** Apple's definition is linking app data with
  third-party data for targeted advertising or measurement, or sharing with a data
  broker. There are no ad SDKs, and PostHog and Sentry are first-party processors,
  not brokers. A single Yes would require an ATT prompt, which the app does not
  implement.

## Google Play answers

What Play Console asks under **Policy and programs → App content** before any release, including
the Data safety form. These are the answers to enter. The developer account exists, and the app
`live.frapp.mobile` was created in it on 2026-10-09
([#2556](https://github.com/pdcarlson/Frapp/issues/2556)). **The owner entered every App content
answer below, Data safety included, on 2026-11-05**; what was entered, and where it differs from
this file, is on [#2720](https://github.com/pdcarlson/Frapp/issues/2720). Written
2026-09-27 for [#2557](https://github.com/pdcarlson/Frapp/issues/2557). Where an answer rests on a
Play rule, the rule comes from search-result snippets of Play Console Help, because
support.google.com is blocked from the cloud sandbox. Those answers carry *(rule unverified)*: check
the console's own help text as you enter them, and fix this file where it disagrees.

The facts are the same ones the App Store table above rests on, read against Play's definitions.
Two of Play's definitions differ from Apple's, and they change answers:

- **Anything sent off the device counts as collected**, even if it's never stored. Play then asks
  whether it's *processed ephemerally* (held in memory only for the request) *(rule unverified)*.
  Search queries are collected under both stores' rules, because our request log keeps them.
- **Transfers to a service provider are not *sharing*** *(rule unverified)*. The companies
  that handle data for us are the ones section 3 of https://frapp.live/privacy names. KLIPY is the
  exception, because it works under its own terms: it gets the words a member types into the GIF
  search, which the member starts in a field that says "Search KLIPY", and Play doesn't count a
  transfer the member starts and expects *(rule unverified)*. What a
  member posts reaching other members of their chapter is a transfer the member starts, which Play
  also doesn't count as sharing. So every row reads **Shared: No**, and no data goes to advertisers
  or brokers.

### Data safety: data types

| Play category → type | Collected | Ephemeral | Required or optional | Purposes | On account deletion | Basis |
| --- | --- | --- | --- | --- | --- | --- |
| Location → Precise location | Yes | **Yes** | Optional | App functionality | Nothing stored to delete | Builds up to 0.20.0 send lat/lng with each check-in and each call of a study session. The API tests a check-in's against the event's zone, reads none of a study session's since #8758 (2026-12-22), and stores no coordinates: `event_attendance` and `study_sessions` have no location columns. 0.21.0 and later have no location permission: see the note on Precise Location above. Optional because it sits behind the location permission, and the rest of the app works without it. No member ever sees another member's location |
| Personal info → Name | Yes | No | Required | App functionality, Account management | Scrubbed | The member profile |
| Personal info → Email address | Yes | No | Required | App functionality, Account management | Scrubbed | Sign-in |
| Personal info → Phone number | Yes | No | Optional | App functionality | Deleted | A chapter's `phone` member field, as in the App Store row |
| Personal info → Other info | Yes | No | Optional | App functionality | Deleted | The profile's birthday, pronouns, major and city. **To add in Play Console (owner action, 2026-12-23)** |
| Personal info → User IDs | Yes | No | Required | App functionality, Analytics | Kept as an anonymous tombstone; the analytics id is forgotten | Member and account ids; the pseudonymous analytics `distinct_id` (see *User ID carries Analytics* above) |
| Messages → Other in-app messages | Yes | No | Optional | App functionality | **Kept, anonymised** | Chat channels and DMs |
| Photos and videos → Photos | Yes | No | Optional | App functionality | **Mixed**: chat photos and service-hour proof photos are kept, anonymised, with their messages and entries; the profile photo is deleted; a chapter logo and document photos stay with the chapter | Chat photo attachments (`lib/chat/attachment-upload.ts`), kept with their messages; a photo a member attaches as proof to a service-hour entry (s20, `lib/more/service-proof.ts`), kept in the private service bucket with its entry: deleting a pending entry deletes its photo, but account deletion keeps the entry, anonymised, and its photo with it, since the deletion purge reaches only profile photos and generated reports ([`data-retention.md`](../../../spec/behavior/data-retention.md#individual-account-deletion); whether it should reach proof is [#3425](https://github.com/pdcarlson/Frapp/issues/3425)) (a photo uploaded for an entry that never saved stays unclaimed until [#2197](https://github.com/pdcarlson/Frapp/issues/2197)'s sweep); the chapter logo an officer adds in chapter setup (`lib/onboarding/chapter-wizard/chapter-logo.ts`, #3351), which belongs to the chapter and stays until an officer replaces or removes it; a photo a member holding `chapter_docs:upload` adds to the chapter's documents (`lib/more/document-upload.ts`, #3399), which is filed in the chapter's library and stays, attributed to "Deleted User" after its uploader's account is deleted, until an officer deletes the document; a photo an officer adds to a task, or an assignee adds as proof they finished it (`lib/tasks/task-photos.ts`, #4565), kept in the private tasks bucket with the task (#4611 named it in the privacy policy, 2026-11-16); and the member's profile photo (`lib/more/profile-photo.ts`, #2897), deleted when it is replaced or removed (best effort: a failed delete there is logged, not retried), when the member leaves the chapter, and on account deletion ([`data-retention.md`](../../../spec/behavior/data-retention.md#individual-account-deletion)). The owner entered this row in Play's Data safety form as written here, profile photo included, on 2026-11-05 (#2720, #2895). The camera takes a photo the member chooses to send in chat, add to an album or use as their profile photo (#6464, 2026-12-01), which then is a chat, album or profile photo like any other, so the answer to enter is unchanged. *2026-12-18:* the new look has no route to the in-app Scan code check-in scanner, so this row no longer names it (the 0.20.0 camera permission text dropped it, #8227); the answer to enter never changed |
| App activity → App interactions | Yes | No | Required | Analytics, App functionality (**to add in Play Console, owner action, 2026-12-23**: officers see the day a member last opened the app) | Forgotten (the analytics forget) | The server-side product events behind the App Store *Product Interaction* row, the client's named `outbox-*` and `push-prompt-answered` events (#3164), plus the SDK's `$screen` route views and app lifecycle events (#3382), and presses, sheets, toasts, copies and failed requests (#8313). Required because the only opt-out is a chapter setting, not the member's choice |
| App activity → In-app search history | Yes | No | Optional | App functionality | Not deleted with the account; gone when the request log ages out, about 30 days | Every search on the phone: the routes are listed under *Search History is collected* above. Answered as ephemeral until 2026-12-23, which was wrong: Google Cloud's request log keeps the words ([#8911](https://github.com/frapplive/Frapp/issues/8911)). **To change in Play Console (owner action)** |
| App activity → Other user-generated content | Yes | No | Optional | App functionality, Personalization (**to add in Play Console, owner action, 2026-12-23**: what a member asked Frapp Intelligence shapes its later suggestions for them) | **Kept, anonymised** | Free text a member writes outside chat: service-hour entries, tasks they create, the details of a report they file (kept whole, as moderation history), and a chapter they create |
| App activity → Other actions | Yes | No | Optional | App functionality | **Mixed**: event check-ins, task completions, poll votes and reactions are kept, anonymised; the Terms acceptance stays on the anonymised account record; study sessions, settings, notification preferences, read markers and the member's own blocks are deleted | Event check-ins (`event_attendance`), study sessions (`study_sessions`), task completions, poll votes, reactions, blocks, settings and notification preferences, read markers, and the Terms acceptance |
| Audio → Voice or sound recordings | Yes | No | Optional | App functionality | Deleted when the minutes are posted, and never kept longer than 30 days | A meeting recording an officer with `meetings:record` makes for its minutes (`packages/hooks/src/recorder-controller.ts`), sent to AssemblyAI to transcribe; the transcript is kept with the posted minutes as *Other user-generated content*. Added 2026-12-18 to match the App Store's Audio Data row (owner's answer that day); **not yet entered in Play Console**, whose 2026-11-05 answers declared Audio not collected. Dictation is recognised on the device where the phone can, and by Apple's or Google's speech service where it can't; this row covers it, and Frapp gets only the text |
| App info and performance → Crash logs | Yes | No | Required | App functionality | Not deleted with the account; aged out by Sentry's retention | Sentry, when the build has `EXPO_PUBLIC_SENTRY_DSN` (EAS `production` does, per #2415) |
| App info and performance → Diagnostics | Yes | No | Required | App functionality | As Crash logs | Sentry tracing (`tracesSampleRate` in `lib/sentry/options.ts`; the rate is in [`observability.md` § Sampling](../../../spec/behavior/observability.md#sampling)) |
| Device or other IDs | Yes | No | Optional | App functionality | Deleted | The Expo push token (`lib/notifications/push.ts`). Optional because it sits behind the notification permission. Since #4563 its row also stores the platform, OS version and model (`lib/notifications/push-device-name.ts`), never the name the member gave the device; that is diagnostics-type data rather than an ID, and whether it changes any answer is Paul's call. *2026-11-16 (#5129):* the privacy policy now names the platform, OS version and model beside the push token. Apple's definition of Device ID is "the device's advertising identifier, or other device-level ID", which a model and OS version are not, so the App Store Device ID row stands; whether Apple's *Other Diagnostic Data* ("any other data collected for the purposes of measuring technical diagnostics") should be declared, and whether this Play answer changes, is the console decision in [#5159](https://github.com/pdcarlson/Frapp/issues/5159) |

**On account deletion** is what `DELETE /v1/users/me` does to each type, and
[`data-retention.md` § Individual Account Deletion](../../../spec/behavior/data-retention.md#individual-account-deletion)
owns the rules. *Kept, anonymised* means the record stays for the chapter's history under "Deleted
User": the account's name, email and profile are scrubbed, and the record no longer points at a
person. What members wrote isn't rewritten, though. A message that mentions the member by name
keeps it, a report filed about them keeps a snapshot of their words, and a kept chat photo can
still show them. That's why the deletion answer below is "request deletion", not "all data is
deleted".

**Not collected:** Approximate location (the location permission grants coarse and fine together,
but only precise fixes are sent, so declare only Precise *(rule unverified)*), Financial info (every
type), Health and fitness, Emails, SMS or MMS, Music files and other audio files, Calendar,
Contacts, Installed apps, Web browsing, and the remaining Personal info types.

- **Files and docs is declared** (2026-12-20): Collected, not shared, not ephemeral, Optional, App
  functionality. The phone's Documents upload picks PDFs and Office files
  (`lib/more/document-upload.ts`), and minutes can take a transcript file
  (`frapp/minutes/transcript-file.ts`).
- **Videos is declared too**, with the same answers as Photos. From 0.21.0 the phone sends videos in
  chat ([#3478](https://github.com/frapplive/Frapp/issues/3478)): each is made smaller and has where
  it was filmed removed on the phone before it goes, and it is kept with its message.
- **Financial info is not collected, as on iOS.** Since #7928 the app has no dues, invoice or
  payment screen. If one comes back, re-answer Payment info and Purchase history in the same
  sitting as the App Store *Payment Info* and *Purchases* rows.

### Data safety: security practices

| Question | Answer |
| --- | --- |
| Is all user data encrypted in transit? | **Yes.** Every endpoint the binary calls is HTTPS: `api.frapp.live`, Supabase, Sentry, PostHog and Expo |
| Do you provide a way for users to request that their data is deleted? | **Yes.** In the app: Settings → Account → Delete account, on the phone and on the web, or Delete account on the phone's join screen and on the Terms prompt. Anyone who can't sign in can email team@frapp.live. What deletion keeps, anonymised, is in the table's *On account deletion* column |
| Delete account URL | `https://frapp.live/support`; § 4 of that page gives the steps in the app, the email address, and what stays. Play wants this page to name the app as the listing does *(rule unverified)*. It says Frapp on `main` since the landing site was renamed ([#2580](https://github.com/pdcarlson/Frapp/issues/2580)); enter this URL only after that's live on production |
| Independent security review | No |
| Families policy | Not applicable. The app isn't in the Families program, and its target audience is adults (§ Android-specific) |

### App content declarations

| Declaration | Answer |
| --- | --- |
| Privacy policy | `https://frapp.live/privacy` |
| App access | **All or some functionality is restricted.** Give the same login App Review gets, with the same caveats: § Seed the reviewer's chapter and § Review notes. The login exists in `frapp-prod` (#2309); seed its chapter before this submission too, since the seed goes stale |
| Ads | **No ads.** There is no ad SDK |
| Advertising ID | **No, the app doesn't use the advertising ID.** Nothing in `apps/mobile` reads it, and PostHog and Sentry identify members by the pseudonymous id instead. **Before entering this, confirm the first AAB's merged manifest has no `com.google.android.gms.permission.AD_ID`** ([#2720](https://github.com/pdcarlson/Frapp/issues/2720) tracks it): `bundletool dump manifest --bundle <the .aab>`, then search the output for `AD_ID`. Play checks the declaration against the manifest *(rule unverified)*. A static walk on 2026-09-27 found it in none of the Maven Central artifacts the native modules pull in (Stripe, Sentry, the image cropper, ShortcutBadger) or in any module's own manifest. It could not open the Google-hosted ones (`firebase-messaging`, `play-services-location` (gone since 0.21.0), `installreferrer`, and ML Kit and code-scanner from `expo-camera`), because the sandbox can't reach Google's Maven. If the AAB has it, don't answer Yes: add it to `expo.android.blockedPermissions` in `app.json` and rebuild. The same walk found no `READ_MEDIA_*` permission, so the photo-and-video permissions declaration shouldn't apply. Builds up to 0.20.0 carried `expo-location`'s `LocationTaskService` (`foregroundServiceType="location"`) without asking for the permission it needs; 0.21.0 has neither. **Checked 2026-11-05 and declared No:** Play Console's App bundle explorer lists 36 permissions for bundle 2 (0.9.0), with no `AD_ID` and no `FOREGROUND_SERVICE*`; `BIND_GET_INSTALL_REFERRER_SERVICE` is the install referrer, not the advertising ID. Bundle 3 (0.9.1, EAS Android build 3 from `cca52dec`, still building when this was written) changes the native layer in two ways: it adds `expo-haptics`, which declares only `VIBRATE`, and it moves `@sentry/react-native` from 8.28 to 8.33. Neither is known to add `AD_ID`, but that is derived from the dependency diff, not read from the bundle: recheck the same view for bundle 3 and every bundle after it |
| Content rating | Answer the IARC questionnaire with these inputs. **Users interact or communicate: yes** (channel chat, DMs and photo sharing, with member-level report and block, #2257). **Shares the user's location with other users: no** (location reaches our API only, as above). **Digital purchases: no. Unrestricted internet access: no.** Violence, sexual content, profanity, drugs and gambling: **none in the app's own content.** Whatever members post is user-generated, which the interaction answer covers. The rating is whatever the questionnaire issues; record it in § Identity ([#2720](https://github.com/pdcarlson/Frapp/issues/2720)) |
| Target audience and content | The target audience § Android-specific declares, which owns the answer and the reasons not to change it |
| News app | No |
| Government app | No |
| Financial features | **The app provides no financial features.** It has no dues, invoice or payment screen since #7928. The same conditional as the Financial info row: revisit if one comes back |
| Health apps | No health features. Study hours are an academic record |

## Android-specific

- Track for the first upload: **internal** (`eas.json` `submit.production.android.track`), then closed testing → production. Production stays locked until a closed test has run; the rule, the steps and the install links are in `frapp-internal/releases/store-testers.mdx` (#7335).
- Target audience: 18 and over (college students); not designed for children.

> **Read this next to § Identity, which declares iOS 13+ and an Android content rating
> of Everyone.** These are three separate declarations answering three separate
> questions, so "Everyone" beside an 18-and-over target audience is not self-evidently a
> contradiction, and this file asserts no cross-store consistency rule it can cite.
> **Do not "simplify" them to one number, and in particular do not lower the Android
> target audience on the strength of anything here.** This file cites no Play policy for
> what a lower target audience would require, and the 18-and-over declaration has not
> been re-examined since member-level report and block were added. What is verified is
> only what the app does: those controls exist in a binary built from `main` after the
> #2257 member-side change merged (long-press Report, with Block on the report form; Settings → Blocked
> members), and officers act on a filed report from the web dashboard's queue (#2311).
> Re-examining the audience is a decision with its own research, not a side
> effect of editing this note.
>
> The reasoning actually on record is in § Age rating: 13+ was chosen over the calculated
> 4+ **because** of the DMs-without-report-or-block situation and a college audience, and
> 18+ was rejected for two reasons, one of them Apple-specific. #2261 was settled on
> 2026-09-23: the Terms say 18 or older, which agrees with this target audience, and the
> owner kept the iOS rating at 13+ (§ Age rating). Leave the three declarations as they
> are.
>
> 2026-11-19 (#5627, owner's pick): the Terms now say 17 or older, with Frapp AI for 18
> and older, so they no longer agree with this 18-and-over target audience. Whether to add
> the 16–17 band is the owner's Play Console decision, filed as
> [#5707](https://github.com/pdcarlson/Frapp/issues/5707); the declaration above is unchanged until then.

## Shipped builds and the API contract

Every install keeps the API calls its binary was built with until its owner updates from the store,
so CI holds each pull request to the contract of every build that has shipped (#2619).
[`shipped-builds.json`](shipped-builds.json) lists those builds, and the required
`lint-and-typecheck` job fails any PR whose `apps/api/openapi.json` breaks the contract at a listed
commit (`npm run check:api-breaking:shipped`). While the list is empty the check passes and says it
compared against nothing. Why it blocks, and how it fails:
[`quality-gates.md` § Two comparisons, two postures](../../../docs/ci-cd/quality-gates.md#two-comparisons-two-postures).

**Record a build when it is first uploaded to TestFlight or a Play track**, before any tester can
install it, in a PR that adds one entry per build. When **Deploy production** submits the build
(its `mobile_build` input), its `record` job opens that PR for you as soon as EAS accepts the
submission, while Expo may still be uploading it
(`frapp-internal/releases/phone-build-to-store.mdx`). If that PR's
contract check fails, `main` already breaks the build just uploaded: fix it on `main` before
the next production ship, or waive the route as below. A build uploaded by hand is recorded by
hand:

```json
{ "platform": "ios", "version": "0.9.0", "build": "12", "sha": "<40-character commit SHA>", "recorded": "2026-10-01" }
```

- `platform` is `ios` or `android`. `version` is the store version and `build` the native build
  number, as a string: the `<version>+<build>` the binary sends in `X-Client-Version`
  ([`spec/ui/mobile/patterns.md` § Minimum version](../../../spec/ui/mobile/patterns.md#minimum-version)).
- `sha` is the full commit the build was made from. Build store binaries from the latest `v*`
  tag, the commit production serves, never from `main`'s tip: a binary newer than production
  calls routes production doesn't serve yet. That commit is on `main`, which the check needs: CI
  reads the contract with `git show <sha>:apps/api/openapi.json`, and a SHA it can't read fails
  the check rather than being skipped.
- An iOS and an Android build from the same commit are two entries, and are compared once.

The newest entry per platform is also what each deploy's client check asks the API about
(`frapp-internal/releases/deploy-checks.mdx`): a
production minimum above it fails the deploy, so record a build before raising the minimum to it.

**Drop an entry only once production's minimum for its platform is above it**, that is,
`MOBILE_MIN_VERSION_IOS` or `MOBILE_MIN_VERSION_ANDROID` on `frapp-api-prod` names a later build
([`ENV_REFERENCE.md`](../../../docs/internal/environment/ENV_REFERENCE.md) § API-Only Settings), so
every install of it is held at the update gate until its owner updates. Until then the build is
still calling the API, whatever the stores show. The one exception is an entry for a build that
never reached a store: Deploy production records a build once EAS accepts its submission, and its
`confirm` job goes red when the upload then fails (#3483). No install of that build exists, and
keeping its entry would make each deploy's client check ask about a build nobody runs, so drop it
at once.

**To drop an entry, move it from `builds` to a top-level `dropped` list**, unchanged, adding the
date and the reason: the minimum and the date it went live, or the run whose upload failed. No
contract is compared against a dropped build, and no deploy probes it; the list is the record of
every drop, so it only grows too: CI fails a PR that removes a `dropped` entry or changes its
`dropped` date (its `reason` may be reworded). Its version's `mobile-vX.Y.Z` tag never
moves, but the Mobile release tags workflow rewrites that version's GitHub Release to list only the
builds still in `builds`, as it did when an entry was deleted.

```json
"dropped": [
  { "platform": "ios", "version": "0.9.1", "build": "8", "sha": "<40-character commit SHA>", "recorded": "2026-11-05", "dropped": "2026-12-01", "reason": "MOBILE_MIN_VERSION_IOS 0.10.0 live since 2026-11-30" }
]
```

**The registry only grows, and CI holds it to that (#3783).** On a pull request,
it also fails when an entry the base branch has in `builds` is missing, or has a
different `platform`, `version`, `build`, `sha` or `recorded`, unless it moved to `dropped`. A
`note` may change. It also fails a key repeated inside one entry, which `JSON.parse` would resolve
by silently keeping one value: that is how a bad conflict resolution splices two builds into one
(`5df56abc`). Two record PRs always conflict, because each appends to the same array, so the
[PR base sync](../../../docs/ci-cd/pr-babysitting.md#base-branch-sync-scriptscipr-base-syncmjs) sweep
merges `main` into a conflicted PR itself when the registry is the only file it changes and it only
adds entries. Any other conflict still gets the usual wake comment, as does one whose merge GitHub
refuses, and is resolved by hand the same way: `main`'s registry plus the branch's new entries, and
nothing else.

**What stable runs is checked the same way (#7341).** The API moves at every merge, and stable's web
app and phone update only at Promote, so the check also compares with the release stable runs and
the one Roll back would put it on (`stable/v*` tags). To remove something they call: ship the apps
without the call, promote twice, then remove it. If neither the web app nor the phone app of those
releases calls it, waive it on a line that starts with `[stable]`.

**A break the shipped binaries don't depend on** (a route only the web dashboard calls) is waived
in [`api-breaking-ignore.txt`](api-breaking-ignore.txt), which the check hands to oasdiff's
`--err-ignore`. Each entry is one line holding `METHOD /path` and oasdiff's change text as the
failing run printed it, for example `POST /v1/chapters api path removed without deprecation`. Lines
starting with `#` are comments: the check removes them before oasdiff reads the file, because oasdiff
itself has no comment syntax and would still honour a commented-out entry. Put the evidence on a
comment line above the entry: that no listed SHA's `apps/mobile`, or a package it bundles, calls the
route (`git grep '<path>' <sha> -- apps/mobile packages`). Delete an entry once the check passes
without it.

**Lower-severity changes don't block.** The check fails on oasdiff's error level: a removed route, a
removed required response field, a parameter made required. A removed *optional* response field is
a warning: the generated SDK already types it as possibly absent, so the binary compiles against its
absence, but it may still lose whatever the field fed. The run prints each one as a `::warning::`;
read them before merging.
