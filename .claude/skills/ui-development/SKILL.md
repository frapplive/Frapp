---
name: ui-development
description: >
  Build or modify UI in the mobile app (apps/mobile), web dashboard (apps/web), landing site
  (apps/landing), or the shared theme/hooks/validation packages. Use when writing or
  editing frontend code — React Native screens and typed StyleSheet token factories, React
  components, ShadCN/Radix composites, Tailwind styling, theme tokens, TanStack Query data hooks,
  or draft-and-check form models and shared validation limits — anywhere under apps/mobile, apps/web, apps/landing, or
  packages/{theme,hooks,validation}. Also use before designing, proposing or reviewing any screen:
  it carries the owner's UI rulebook and the check every UI PR passes before it opens.
---

# UI Development

## Heuristics

Paul, 2026-12-14, after finding four kinds of picker on one phone form, a tap on Who that opened the
whole task editor, two task editors, and a past meeting whose main button was Edit attendance: "you
can't define rules around how a screen should look necessarily but you can define heuristics that
are reusable." Heuristics beat rigid rules. A rule pins today's look and goes stale when the look
moves; a heuristic still decides the next screen nobody has drawn yet. [`rulebook.md`](rulebook.md)
holds the defaults particular to Frapp; these are how to decide what it doesn't cover. Where the two
disagree, say so in the PR instead of quietly picking one.

1. **Follow what the person meant.** A tap edits the thing tapped, in place: tapping Who edits who,
   not the whole record, and the cursor goes nowhere the person did not put it.
2. **Keep people where they are.** A small choice opens next to what was tapped, not as a screen or
   a sheet over everything. Anything that does open a new place is a real navigation step, so Back
   returns to where the person was.
3. **One home for each thing.** One component per job, configured by props (mode, which fields,
   what is focused), never a second copy of a screen or form. Before building, look for the one that
   exists; when two exist, merge them, in the same change when it is in reach (`AGENTS.md` § Tech debt
   protocol says when to file it instead). Logic that both web and phone need lives once in
   `@repo/hooks` (or another shared package); screens stay thin.
4. **Same job, same behaviour.** Everything that picks one value from a few works one way; everything
   typed is typed in place. A form that mixes four ways of choosing is four things to learn.
5. **Decide what gives way.** When space runs out, choose on purpose what shrinks or moves. The name
   of a thing gives way last; a value that does not fit moves under it, or is written shorter by a
   rule (written-out dates stay written out).
6. **The old app is evidence, not a template.** Legacy screens show what a feature must still do,
   never how the new look should do it. Copying a legacy pattern into the new tree brings its bugs
   back with it.
7. **A fix fixes the cause.** Fix every place the cause lives, not only where it was seen, and leave a
   test of the behaviour Paul reported, so the fix stays fixed when the screen is rebuilt.
8. **Use it before calling it done.** Walk the change as a member and as an officer, on web and the
   phone, tapping every control it touched, before the PR opens. Where a platform can't be run (the
   phone, from a cloud session), the tests stand in for the walk, and the PR says the walk is owed.
9. **Build each screen around why people open it.** Not every screen needs a main button. Its main
   action is what most visits come to do, and that can change with state (a meeting being held wants
   Take attendance; one from yesterday is opened to read). Rare actions live in ⋯.

## The rulebook, and the check before a PR opens

[`rulebook.md`](rulebook.md) is one page: Paul's sentence on what a screen is for, the defaults
particular to Frapp, and the six steps of a UI change. Read it before designing.

- **The look** comes from the picked boards in `spec/ui/reference/` and the rulings in their
  `MANIFEST.md`. New UI goes only in the new tree (`apps/*/frapp/`), which never imports legacy
  ([`spec/ui/cutover.md` § The fence](../../../spec/ui/cutover.md#the-fence)).
- **When Paul gives a new UI ruling,** the PR that acts on it edits the rulebook's line, or the spec
  or component that owns the detail. A brief that contradicts a line by accident follows the line.
- **A rule a syntax tree can see becomes lint** in `packages/eslint-config/ui-rules.js`, with the
  remaining sites grandfathered by file in the app's eslint config (that list only shrinks).

Before the PR opens:

1. **Look at it running, beside its board,** as each of the four people, on web and the phone. The demo
   chapter signs in as the exec ([`demo-data.md`](../../../docs/guides/demo-data.md)); read the
   other layouts from the role gates where you can't sign in as them. Where the phone can't run, say
   what stood in for it.
2. **Try it at the extremes:** 150 members, 110 roles with names up to 28 characters, 60 channels,
   4,000 messages in one channel, and a web pane 375 px wide.
3. **Read it as someone else.** Once as a sorority member, and once as someone years in who is only
   signing back in. No word, sample or picture should take them for a brother, or for new.
   Then cut every line of copy they would have assumed.
4. **Sweep for the same problem.** Name it as a pattern, find every place on both apps, fix what this
   PR's screens own and file the rest, one issue per pattern.
5. **Loading uses the shared `Skeleton`** (or, for a shape of its own, `HoldContent` on web and
   `useHoldContent` on the phone), so the click to content time stays true, and a new read is in `scripts/request-budgets.json`
   ([`quality-gates.md` § Request budgets](../../../docs/ci-cd/quality-gates.md#request-budgets)).
6. **Say it in the PR body** under **UI self-review**, in a few lines: the board and what differs from
   it, who looked and on what, the apps you borrowed from, where else the problem was, and any
   rulebook line you broke and why.

### Shared components, by job

Reach for the kit before writing markup: web `apps/web/frapp/ui/`, phone `apps/mobile/frapp/ui/`. A
screen never hand-builds one of these jobs. Each component's job and rules are in
[`spec/ui/design-system/frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md); the code holds every
value. `apps/web/components/` and `apps/mobile/components/` are legacy: no page routes to them since the
flip, so never import, copy or cite them (the few root pieces still live are listed in
[`spec/ui/cutover.md` § The new tree's own root](../../../spec/ui/cutover.md#the-new-trees-own-root)).

| Job                                 | Web (`apps/web/frapp/ui/`)                                     | Phone (`apps/mobile/frapp/ui/`)                                              |
| ----------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| A page's header and actions         | `pane-header.tsx` `PaneHeader`, `NewButton`, `FilterButton`    | `header.tsx` `Header`, `filter-button.tsx` `FilterButton`                    |
| A record or a create form           | `form-pane.tsx` `FormPane` (a side pane), `pane.tsx` `Pane`    | a pushed screen (`screen.tsx` `Screen`); a short form in `sheet.tsx` `Sheet` |
| Row and action menu                 | `menu.tsx` `Menu`, `MoreMenu`, `ContextMenu`                   | `menu.tsx` `Menu`, `MoreMenu`, `MenuSheet`, `LongPress`                      |
| A pick from options                 | `picker.tsx` `Picker`                                          | `picker.tsx` `Picker`, `PickerList`                                          |
| Date and time                       | `date-field.tsx` `DateField`, `time-field.tsx` `TimeField`     | `date-field.tsx` `DateField`, `TimeField`                                    |
| Grouped list                        | `row.tsx` `Group`, `Row`; `section-header.tsx`                 | `row.tsx` `Group`, `Row`; `section-header.tsx`                               |
| Loading, error, a plain line        | `states.tsx` `Skeleton`, `ErrorCard`, `EmptyLine`              | `states.tsx` `Skeleton`, `ErrorCard`, `EmptyLine`                            |
| Nothing here yet, nothing found     | `empty-place.tsx` `EmptyPlace`, `NothingFound`                 | `empty-place.tsx` `EmptyPlace`, `NothingFound`                               |
| A failed action                     | `failure-toast.ts` `useFailureToast`, `toast.tsx` `errorToast` | `failure-toast.ts` `useFailureToast`, `toast.tsx` `errorToast`               |
| A question or a destructive confirm | `dialog.tsx` `Dialog`                                          | `dialog.tsx` `Dialog`                                                        |
| Unsaved work                        | `unsaved-guard.tsx` `useUnsavedGuard`                          | `unsaved-guard.tsx` `useUnsavedGuard`; `Sheet`'s `changed`                   |
| A page's views, a short pick        | `segments.tsx` `ViewSwitch`, `Choice`, `Tabs`                  | `segments.tsx` `ViewSwitch`, `Choice`, `Tabs`                                |
| Filtering a list                    | `FilterButton` + `active-filter-chips.tsx` `ActiveFilterChips` | `FilterButton` + `active-filter-chips.tsx` `ActiveFilterChips`               |

Where frontend code lives and the conventions that aren't obvious from reading it. For realtime subscriptions, connection
state, and topic teardown, see [`realtime-resilience`](../realtime-resilience/SKILL.md).

## Paired screens (web and phone)

A screen both apps draw is built as one shared model (what it shows in each state, in a package), one
anatomy (its sizes, colours and glyphs, in `@repo/theme/tokens`), two shells (the web and phone files
that draw it) and a state contract both shells' specs draw every state of. Then it is registered in
[`packages/eslint-config/ui-pairs.js`](../../../packages/eslint-config/ui-pairs.js) (#7629; Paul,
2026-12-10: drift between them is "absolutely unacceptable"). The chat composer is the first pair: its
model is `packages/chat-core/src/composer-model.ts`, its states `composer-states.ts`, its anatomy
`composerAnatomy`.

What blocks a merge, all in required jobs: each contract spec draws its shell in every shared state and
checks the parts, Send, the press, the glyph and the anatomy's sizes (`COMPOSER_SIZED_PARTS`: another
size token passes the token lint, so the size is measured); a glyph the anatomy names is read from it in
a registered shell (lint); and `scripts/ui-pairs.test.mjs` (in `npm run check:ui-rules`) holds the
register to the tree. A PR that changes one shell alone is not blocked (Paul, 2026-12-13): the
advisory **UI pairs** step in `lint-and-typecheck` names the twin, so check whether it should match.

**To register the next pair:**

1. Move what both shells decide into a shared model, and every size, colour and glyph they draw into an
   anatomy in `@repo/theme/tokens`. A shell keeps only what its platform needs to draw.
2. Write the states list beside the model: each state's input and what any shell must draw in it,
   written out, not computed by the model, with the parts whose size the anatomy sets.
3. In each app's spec for the screen, draw the shell in every state `statesFor("<side>")` gives and
   check the parts, their order, the sizes and the glyphs against the list.
4. Add the entry to `UI_PAIRS`: the shells, the contract specs, the model, the states, the anatomy's
   name, web's glyph-map file (and the name it exports) with its icon names, and the phone's glyph
   names. A shell another pair already names is fine: each file gets the rules of every pair that
   names it. Run `npm run check:ui-rules`.

## Architecture overview

| Layer         | Location                                                                                                    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@repo/theme` | `packages/theme/src/tokens.ts`                                                                              | The one source of every value for both apps and the desktop frame. Web reads it as `./frapp.css` (generated), the phone as `./tokens`. Some exports (`signet*`, `tailwind`, `glass`, `chat-backgrounds`) are read only by legacy code and go with the sweep (#6461); others are live (`symbols`, `role-tint`, and `crest` and `nav-glyphs` for the landing), so check an export's callers before using or removing it |
| Web           | `apps/web/frapp/` (screens, shell, kit in `frapp/ui/`), routes in `apps/web/app/(frapp)/`                   | Next.js App Router; Tailwind 4 with every class `fr:`-prefixed                                                                                                                                                                                                                                                                                                                                                        |
| Landing       | `apps/landing/app/`, `apps/landing/components/`                                                             | Separate Next.js app on `@repo/theme/frapp.css` and its own `app/site.css` and CSS modules; no Tailwind utilities                                                                                                                                                                                                                                                                                                     |
| Phone         | `apps/mobile/frapp/` (screens, shell, kit in `frapp/ui/`), routes in `apps/mobile/app/(app)/` and `(auth)/` | React Native `StyleSheet` on the tokens through `frapp/theme.ts`; no Tailwind classes                                                                                                                                                                                                                                                                                                                                 |

Where each page and tab goes, and the shell's tables, are in
[`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives).
`apps/web/components/` and `apps/mobile/components/` are legacy, and the new tree may not import them
([§ The fence](../../../spec/ui/cutover.md#the-fence)).

**Before writing a helper, hook, guard, constant or validation rule,** search for an existing one
and reuse or extend it. Grep for the concept, not only your name for it, in: `packages/hooks/src/`
(data hooks), `packages/validation/src/` (schemas, client gates, shared limits),
`packages/chat-core/src/` (chat state, realtime, outbox), `packages/formatting/src/` (dates, times,
display strings), the kits in `apps/web/frapp/ui/` and `apps/mobile/frapp/ui/`, and the live parts
of `apps/mobile/lib/` and `apps/web/lib/`. Many `lib/` modules are reached only from legacy screens and
are unrouted, but some are reached only through a live root (the phone's `AppRuntime` hosts push,
realtime and the recorder), so trace a module to a route or a root before calling it dead. A copy you find is consolidated in
this PR when small ([`AGENTS.md` § Tech debt protocol](../../../AGENTS.md#tech-debt-protocol)).

## Web (`apps/web`)

- The kit is `frapp/ui/`. It wraps Radix itself where a behaviour needs it (`dialog.tsx`, `menu.tsx`,
  `popover.tsx`); a feature uses the kit. Two windows still use Radix's dialog directly
  (`settings/settings-window.tsx`, `shell/find-dialog.tsx`), which is debt, not precedent. There is
  no ShadCN in the new tree.
- `cn` (`frapp/ui/cn.ts`) joins classes and never merges them. A caller's `className` is for where a
  thing sits (a margin, a flex share), never for how it looks: a second colour or height class lands
  beside the kit's, and which wins depends on stylesheet order.
- Every class is `fr:`-prefixed and names a token from `@repo/theme/frapp.css`, which is generated
  from `tokens.ts`. A raw colour, size or arbitrary value is caught by the fence's token lint
  ([`spec/ui/cutover.md` § Tokens](../../../spec/ui/cutover.md#tokens) and § CSS); a missing token
  goes into `tokens.ts`.
- A class that names an undefined key, step or variant compiles to nothing, with no warning. Until a
  class family shows up in a compiled stylesheet, it isn't verified.
- The web and landing apps are dark-only. Don't set `.dark`, add a toggle, or write a `dark:` variant.
- Landing has its own spec, so read [`spec/ui/landing/README.md`](../../../spec/ui/landing/README.md)
  before changing it rather than restyling ad hoc. Home, the nav and the page endings are one markup
  that reflows, styled in CSS modules; the other pages still carry a wide and a phone composition.

## Phone (`apps/mobile`)

These are the constraints web habits most often break:

- Style with typed `StyleSheet`s on the tokens from `frapp/theme.ts` (`color`, `space`, `size`,
  `radius`, and `text(role, weight)` for type). No raw hex, `fontSize` or `fontWeight` in screen code;
  the fence's token lint catches them ([`spec/ui/cutover.md` § Tokens](../../../spec/ui/cutover.md#tokens)).
  The theme is dark-only.
- Anything that floats over a screen (a sheet, a menu, a dialog) draws through `Layer`
  (`frapp/ui/layer.tsx`), which hands it to the `LayerHost` inside `FrappUi`
  (`frapp/ui/provider.tsx`, mounted by `app/(app)/_layout.tsx` and by `StartLayout` for `(auth)`).
  Never React Native's `Modal`: it is its own native window and draws over the update prompt (lint).
- The root, `app/_layout.tsx`, still mounts legacy pieces until they are moved or rebuilt;
  [`spec/ui/cutover.md` § The new tree's own root](../../../spec/ui/cutover.md#the-new-trees-own-root)
  lists them. Fix them where they are, but don't copy from them.
- Expo Go is the local run path (`npm run start -w apps/mobile`, then scan from a device or
  emulator). It can't be verified headless. Native modules that crash Go at launch or break
  `expo export --platform web` must be imported through their isolation modules, which check the
  runtime and degrade. The list, package by package, is
  [`spec/ui/mobile/README.md` § Run paths](../../../spec/ui/mobile/README.md#run-paths-expo-go-vs-eas);
  ESLint `no-restricted-imports` in `apps/mobile/eslint.config.mjs` rejects a direct import.
- Where a new screen or tab goes, and the shell's table it joins, is
  [`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives).
  A pushed screen goes back by the platform gesture.
- Route strings aren't compile-checked in CI, because typed-route output is gitignored and only
  `expo start` writes it. `apps/mobile/lib/routes.spec.ts` is the guard that runs.
- Everything under `app/` ships. expo-router bundles every file there as a route module, so a spec
  or fixture beside a screen pulls `vitest` into Metro and breaks `expo export`. `routes.spec.ts`
  fails on one. Put testable logic and whole-screen render specs beside the screen in `frapp/`. See
  `frapp-internal/phone/gotchas.mdx`.

## Data layer for UI

The rules for reads, forms and client state are in
[`spec/engineering.md` § 1, 7 and 8](../../../spec/engineering.md#how-frapp-is-built-one-way-per-concern);
this section is the how-to.

- **Fetching:** use TanStack Query through the shared hooks in `@repo/hooks`, never raw `fetch`.
  Import from the package root. `packages/hooks/src/` (one module per feature domain, re-exported
  by `index.ts`) is the inventory, so check it before writing a new hook. A new module goes in that
  barrel in its alphabetical place, never appended at the end; `packages/validation/src/index.ts`
  works the same way and holds re-exports only. Neither needs a `package.json` entry:
  `@repo/hooks`, `@repo/chat-core` and `@repo/validation` resolve `./<name>` to `src/<name>.ts`
  through one `"./*"` export rule (a `.tsx` module or a folder still needs its own entry, and a
  `null` entry keeps a module the barrel deliberately hides out of reach).
  `scripts/ci/__tests__/package-barrels.test.mjs` fails on an unsorted barrel.
  Reads are `useQuery` with `queryFn` calling `client.GET`. Writes are `useMutation` calling `client.POST/PATCH/DELETE`,
  with `onSuccess` invalidating queries. Hooks need both `QueryClientProvider` and
  `FrappClientProvider` above them.
- **API client:** `@repo/api-sdk` is the `openapi-fetch` client generated from
  `apps/api/openapi.json`. Regenerate it through the contract steps in
  [`api-development`](../api-development/SKILL.md) rather than editing `types.ts`.
- **Web provider chain:** `QueryProvider` > `FrappProvider` (API client with the Supabase token and
  chapter id) > `ObservabilityIdentityProvider` > `AnalyticsProvider` > `NetworkProvider`, from
  `apps/web/lib/providers/`. Since #6447 the root layout mounts none of them: today's app gets them
  from `AppProviders` (`apps/web/app/providers.tsx`) through `CurrentAppRoot`, which stands aside
  for the `(frapp)` group, and the new tree mounts its own in `frapp/root/frapp-root.tsx`. A page
  under either inherits its app's set, so don't re-wrap; a provider both apps need is added to
  both ([`spec/ui/cutover.md` § The new tree's own root](../../../spec/ui/cutover.md#the-new-trees-own-root)). There is no
  theme provider.
- **Forms:** a form's rules live in a pure draft-and-check model in a shared package
  (`packages/chat-core/src/event-form.ts` is the one to copy), reading shared limits from
  `@repo/validation`, held in screen state, and submitted through a hook mutation; no React Hook Form
  and no Zod in app code ([`spec/engineering.md` § 7](../../../spec/engineering.md#7-forms)).
- **Client gates:** `@repo/validation` (`packages/validation/src/index.ts`) owns the shared client
  gates (`can`/`canAll`/`canAny`, `isModuleEnabled`, `isAnalyticsOptedOut`), so import them from
  `@repo/validation` rather than re-deriving permission, module or analytics opt-out state. Whether
  the chapter is chat only comes from `useChatOnly` in `@repo/hooks`.
- **State:** server state lives in TanStack Query; UI state in the component or a subtree's context;
  navigable state in the URL ([`spec/engineering.md` § 8](../../../spec/engineering.md#8-client-state)).
  The web has two global stores, both legacy Zustand stores the new tree reaches through the
  fence's plumbing list: the active chapter (`apps/web/lib/stores/chapter-store.ts`, persisted to
  localStorage) and role preview (`role-preview-store.ts`). Don't add a third.

## Proposing a UI change

Propose only when the person asked to see options first, or a coordinator brief asks for a design
pass. Otherwise build the change, name in the PR the comparable apps it borrows from, and show the
before and after as [`AGENTS.md` § Operating mindset](../../../AGENTS.md#operating-mindset) says.
The rules below hold for that before/after too.

A screen a picked reference board draws needs no proposal: the board is its concept.

Owner rule, 2026-11-08, after a proposal page drew its screens from memory: placeholder phones and
an invented Profile left nothing to judge. A proposal is a mock, but a mock of the real app.

- **Audit the screen first.** Capture it as it is now. The running app on the seeded demo chapter
  is the best source ([`demo-data.md` § Capture screenshots](../../../docs/guides/demo-data.md#capture-screenshots)
  has the mobile setup). Where a capture isn't possible, read the screen's
  code. Then list the design-system values the change touches (the control step, spacing, glass,
  badge, type role, motion) from `spec/ui/design-system/` and `@repo/theme`, and put that list on
  the page so the reader can check the mock against it.
- **Draw only the change.** Everything that doesn't change is the real screen. The changed part is
  drawn in the audited values, and a direction that departs from one says which and why.
- **Real or labeled.** Every screen on the page is either the real one or plainly labeled as a stand-in
  ("Profile page"). Never invent a screen's contents.
- **A mock stays a mock.** Don't build the change in the app to show it. Code comes after the pick.
- **Show the states.** Empty and full, unread and none, and the motion between them when motion is
  part of the idea.
- **Say what's approximate.** A capture from the sandbox has no iPhone system font, and web glass
  isn't iOS 26's Liquid Glass. Name the stand-ins in one line.

## Verifying UI changes

Run `npm run dev -w apps/web` (http://localhost:3000) or `npm run dev -w apps/landing`
(http://localhost:3002) and check the change in a browser. Setup:
[`LOCAL_DEV.md`](../../../docs/internal/environment/LOCAL_DEV.md). Mobile is verified on a device
through Expo Go. For the unit and Playwright suites each surface runs in CI, see the
[`testing`](../testing/SKILL.md) skill.
