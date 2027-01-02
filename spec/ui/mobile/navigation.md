# Phone navigation rules

What a person or an agent changing the phone app's routes, links, launch or native configuration has to know and cannot get from the code or the tests: route and deep-link contracts that outlive a build, rules that tie one path to another, choices that look like mistakes but were made on purpose, and risks that were accepted. What each screen draws and does is not here; the code and its tests are the record of that.

A line belongs here only if it is an invariant across more than one path, a deliberate choice that looks like a mistake, an accepted risk, or the reason a behaviour must not change.

This page replaced a 22,415-word spec of the old look in December 2026 (#8487). Section names are the old spec's, so links from other docs and code still land, except § The bar and its four tabs, which was "Tab bar — 4 tabs, locked". The old text is in Git history at `89a0421`.

## The bar and its four tabs
- Chapter, Chat, Calendar and Profile ([#9142](https://github.com/frapplive/Frapp/issues/9142); Paul, 2026-12-26, "so we only have 4 nav options"). Every place of the chapter is on the Chapter tab, by name, so none is only behind a title or a "...": the Directory, Resources with its Minutes, Photos, Recruitment and the chapter's settings. A new one is a tile there, never a fifth tab. What is the member's own is on Profile: their points and hours, their newest notifications with all of them one press behind, and every setting of theirs, listed there rather than behind a gear. Profile carries the count of what is unread.
- A council has the same four, its first named Council. Its Calendar is its own events, on the screen a chapter's is on ([#9148](https://github.com/frapplive/Frapp/issues/9148)), because a council runs events most weeks and a fourth place shouldn't move with the space someone is in.
- Messages is a page over Chat, not a tab: Chat's own title opens it, and the people in it stand over the channels.
- Every route outside the tabs is pushed on the stack and reached by navigation, never registered as a hidden tab, because a tab switch has no back gesture.
- The bar is drawn once, over the stack (`BarHost`), and the tab navigator draws none of its own, so the bar holds still while screens change under it. A tab press still goes through the tab navigator that is in front, never through the router, which would stack a second copy of the tabs.
- Frapp opens on Chat. The Chapter tab stands first because it is the way to everything, not because it is home.

## Quick actions
- An action is offered only when the server would let the member through: the module is on and the role holds the permission the endpoint behind it checks.
- What someone can start is the bar's Start, every action they have in the app's one order. Nobody arranges it (#9140).

## You (s09 and s15)
- A permission gate is `usePermissionList()` with `can` (or `canAny`) from `@repo/validation`, never a bare `permissions.includes(…)`, because an owner's grant is the wildcard `*` and a membership test would hide the gated thing from exactly the people it exists for.

## Chapter settings
- The rank rules are web's, from one copy (`@repo/hooks/role-tiers`); the API stays the authority.

## Global entries outside the tabs
- Whether a member has Ask is the server's answer, not the build's (`useAiSurfaces`), so web and the phone can't disagree. Without it there is no Ask surface anywhere, and the `ask` route goes to Chat home.
- Ask is a global entry, the bar's line on every tab (#9140), not a tab.
- A question asked in the bar is handed to its thread's screen once and asked as that screen opens, never put in its field or its address, because the words are the member's own.
- The `ask` route's `thread` is a key made on the device for this run of the app, never the thread's name, because a name is the member's own question. A key it doesn't know opens a blank thread.

## Going back
- Every pushed screen goes back by the platform's gesture. No route turns the gesture off (`lib/routes.spec.ts` fails if one does); a screen may only hold it for a moment with `useHoldSwipeBack`, where the swipe would lose something of its own.
- The one exception is steps inside one route before the app (sign-in's email and code, finding, starting or joining a chapter): the iOS swipe can't step back through them, while the drawn back and Android's back can. Each path is one route because the house behind it is one drawing that never reloads between steps.
- An opened page's way back is Back at its top left, in the same place on every one of them, chats and photos too (`WayBackPlace`; Paul, 2026-12-26: "living at the top left consistently"). Every `Screen` has it without asking (`lib/every-screen-has-a-way-back.spec.ts` fails a route without one). A form, or a page being changed, has Cancel in the bar beside Save instead, never both.
- Every drawn way back does what the gesture does, because a drawn control that went somewhere else would be two answers to one question.
- `/message-request` is one route for the list of requests between chapters and for one of them, told apart by its `request`: which screen an address opens is picked by which params it has, not by what they say.
- An accepted request's conversation takes the request's place in the stack, with no slide, because it is the same thing going on. When nothing else waits, the list under it goes too, so Back and the swipe reach Messages and not an empty list.
- A link always has the tabs under it (`unstable_settings.anchor`), so a screen opened cold by a push or a `frapp://` link has somewhere to go back to.
- Going to a tab pops the stack down to it (`dismissTo`, through `openHref` in `lib/href.ts`), because pushing, navigating to or replacing with a tab stacks a second copy of the tab navigator: expo-router's stack reuses a route only when it is already on top.
- A pushed screen unmounts when popped, so anything that must outlive a visit (a composer's typed text) is kept outside the screen.
- Android's predictive back animation is off (`predictiveBackGestureEnabled: false`, Expo's default): the back gesture works, but the preview of the screen underneath doesn't draw.

## Launch
- The screens before the app and the app take each other's place in a fade; neither slides in over the other.
- Every fresh open lands on chat home, and so do signing in, joining and starting a chapter. Frapp never opens a channel by itself, because one the member hasn't looked at in a while is in the way of what they came for, and opening it marks it read. The phone app did open the last channel until December 2026 (#9184).
- Only a notification or a link opens something else. A swipe left on chat home brings the last conversation back.
- Coming back to an app that is still running is not a fresh open, unless it reloads into an update: it stays on the screen it was left on.
- A push for a channel while a channel is open replaces it instead of stacking a second, so back still reaches chat home. Over a thread it is pushed, so back returns to the thread, then its channel.
- A push for the screen already in front opens no second copy of it. It goes back to its first tab or list and is read again, and what was typed on it stays.
- With a sheet, a menu or a photo open, a push opens its screen over the one in front and replaces nothing, even where it is that same screen. The member sees it, and back returns to the sheet as it was left. A tab is never opened twice, so a push for the tab in front reads it again under the sheet.

### The launch logo
- The native splash and the launch emblem are drawn at the same size, place and colour from one source (`lib/launch/launch-look.ts`, held to `app.json` by its spec), so the hand-off can't be seen.
- It is a loading indicator, not a signature moment, which is why it may loop.
- It lifts when the focused screen reports its content through the same flag that times its full display for Sentry (`ScreenReady`).
- It lifts after about 4 seconds whatever is still loading, so offline or on bad signal nobody waits on the logo.
- The chapter claim is decoded from the token on the phone, so nothing waits on Supabase Auth before the first screen mounts.
- On Android the over-the-air reload screen draws the emblem only where it resolves to a file the reload screen can load, since an APK-embedded asset makes it show a spinner instead.

## Deep links
- The scheme `frapp://` is permanent, because every installed binary carries it.
- `frapp://event-details?id=<event id>` is a contract: `.ics` files exported before the calendar export was withdrawn carry it and live on in members' device calendars indefinitely, so the URL and its `id` param must always resolve. Nothing writes it any more.
- A route of the app from before the flip keeps working through the flip map (`frapp/flip-map.ts`), which `+native-intent.tsx` applies to links from other apps.
- An invite accepts the same query keys as web's `/join`, in the same order: `token`, then `invite`, then `code`.
- `https://app.frapp.live/join` opens only a store or TestFlight build of the production app, and only while the web serves its two `.well-known` files for the path.
- An invite opened by an account that already has a chapter is taken once and marked handled, so `/join` never replays it.
- Each web dashboard address and its phone screen are one row of `@repo/validation`'s `web-addresses.ts`, which links tapped in a message, push targets and links from other apps all read, so a push opens where a web link to the same record does.
- A link tapped inside the app that would open its screen without what it points at stays in the browser.
- The app claims every dashboard page the address table gives a phone screen (`app-link-paths.ts`; the table is [the web spec's Addresses](../web-dashboard/README.md#addresses)), so a link in a text or an email opens the app. Settings stays in the browser, because sign-ins and payments started there come back to it.
- The browser never sees a claimed address, so on a build that has the page's screen every address on it opens something: the screen it names, else the nearest one that keeps the record it names (`lib/links/system-link.ts`).
- A link opened while signed out is kept for 15 minutes and opens after sign-in (`lib/links/pending-link.ts`). It is held in memory only, and a member who signs out leaves none behind.
- Safari hands the app a claimed address even when another site redirects to it. So where a sign-in started in the browser comes back, the address is unclaimed, excluded in the web's association file (Google Calendar's), or reached from a page of the web app's own (`/auth/callback`).
- iOS reads the claimed paths from the web app members use, about once a week, so a new claim reaches iPhones after the next Promote with no new build. That includes builds without the page's screen, and a fresh install before its first update: there the link opens the not-found screen. Android's claims are in the binary and wait on a native version: `app.config.spec.ts` lists the ones waiting and fails at the next version until they are claimed.
- `(auth)/found` is exempt from the signed-in bounce into the tabs, so a chapter being made does not pull whoever is making it off the steps that are left.
- Every Auth email carries a code and no link, so an email send passes no redirect.
- The OAuth redirect is resolved at runtime to whichever scheme owns the running app. Expo Go's form embeds a per-machine host, so it can't be allowlisted once and shared across developers.

## Before a chapter
- `lib/auth-gate.ts` is the single decision both layouts read.
- A missing `active_chapter_id` claim is not a destination, so the chapter picker is never forced on a member whose token lacks one.
- A chapters read that fails fails open, to the tabs.
- Terms come before `/welcome`, so a new member agrees before they can post. The server decides whether they have agreed, never a version compiled into the binary.
- While the gate reads terms, `/found` is still allowed, since its steps carry the same acceptance.
- Walking a member out of the tabs onto `/join`, `/welcome` or the Terms prompt is `AppRuntime`'s job, so the frozen `(app)/_layout.tsx` does not have to change.

## Typed routes
- Typed routes are checked only in local development: the generated types are gitignored and written by `expo start`, and without them `Href` widens to `string` in CI. Do not rely on the compiler to catch a bad route on a branch.
- `lib/routes.spec.ts` is the guard that runs. It resolves only double-quoted route literals in the patterns it knows, so navigate with a literal route, not one built from a template, a variable or a prop.
- It never checks that a route has an inbound link, so add a route's entry point in the same change.
- A rename or removal of a route lands in one PR, because a partial rename breaks links whether or not a compiler notices.
- `asRoute()` is the escape hatch for static paths typed routes miss, never for a route the type-checker rightly rejects. It takes a plain `string`, so only `routes.spec.ts` keeps its callers honest.

## Hotspot freeze
- Seven files are frozen: `app/_layout.tsx`, `app/(app)/_layout.tsx`, `app/(app)/(tabs)/_layout.tsx`, `lib/theme.tsx`, `lib/href.ts`, `package.json` and `app.json`. Screen work only adds files; a change that needs one of the seven goes through a small standalone PR, because a change to one of them in two branches at once is a merge conflict in the one place that breaks the whole app.
- A new route goes in `app/(app)/`, never in `app/(app)/(tabs)/`, where the tab navigator would draw it as an extra tab. A registration without a file throws at runtime, and a file without a registration becomes a visible tab, so the two are added or removed together.
- "A new dependency" includes internal `@repo/*` packages: hoisting resolves an undeclared one anyway, but it breaks under an isolated install or a hoisting change.
- Every new app-wide runtime hangs off `components/app-runtime.tsx` instead of adding to the root layout.
- `ClientPolicyGate` wraps the sheet provider in the root layout, or an open sheet draws over the update prompt.
- The phone builds its PDF viewer page from web's pinned `pdfjs-dist` at Metro start, so one pin keeps both apps in step. If web drops the package, PDFs go to the share sheet and nothing else breaks.
- The phone's `react-markdown` and `remark-breaks` stay at web's ranges, so chat renders markdown with web's parser rather than a second one that would disagree on edge cases.
- A plugin option that declines a permission is not inert: it overrides every other plugin, so decline only a permission nothing in the app requests.
- An omitted plugin option inherits its plugin's default purpose string, so `scripts/check-mobile-native-declarations.mjs` reads the resolved Info.plist and AndroidManifest rather than `app.json`.
- Every plugin that writes the microphone purpose string carries the same text, because a `false` on any one blocks the microphone for every plugin.
- On iOS, App Store Connect rejects a binary that links an API whose purpose key is missing, whether or not the app asks. A linked-only key gets a string saying Frapp never asks once Apple names it, and a decline stands until it does.
- A media picker is a dependency only while non-spec source imports one, because a purpose string for a feature that doesn't exist is an App Review rejection.
- Purpose strings and other native text reach members only with the next store build, never an over-the-air update.
- `ios.privacyManifests` is a static key because the app commits no `ios/` directory and `withPrivacyInfo` does nothing without it, so `app.config.js`'s `applyMobileConfig` must keep spreading `config` and override only `extra` and `android`.
- The privacy manifest leaves out `FileTimestamp`/`0A2A.1` on purpose: Apple reserves it for an SDK's own manifest.
- The `UserDefaults` row doesn't cover the app-group case (`1C8F.1`), so a share extension must declare it rather than assume the row covers it.
- A photo is transcoded only when its type isn't allowlisted, because the bucket checks the declared `Content-Type`, never the bytes, and re-encoding everything would flatten a transparent PNG and an animated GIF.
- Every JPEG is re-encoded, so a library photo never carries its EXIF location into a channel. PNG, GIF and WebP upload untouched, and the API strips their metadata.
- No screen asks to read the photo library. Every pick goes through the phone's own picker, which hands over only what was picked. Saving a photo asks to add to the library, and nothing more.
- An upload's PUT runs in a foreground session for speed, so iOS cuts it off seconds after the app is left. It starts over by itself when the member comes back, and only a failure with the app in front is reported to retry.
