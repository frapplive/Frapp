---
name: ui-development
description: >
  Build or modify UI in the mobile app (apps/mobile), web dashboard (apps/web), landing site
  (apps/landing), or the shared theme/hooks/validation packages. Use when writing or
  editing frontend code — React Native screens and typed StyleSheet token factories, React
  components, ShadCN/Radix composites, Tailwind styling, theme tokens, TanStack Query data hooks,
  or draft-and-check form models and shared validation limits — anywhere under apps/mobile, apps/web, apps/landing, or
  packages/{theme,hooks,validation}. Also use before designing, proposing or reviewing any screen:
  it carries the owner's UI rulebook and the self-review every UI PR passes before it opens.
---

# UI Development

## Heuristics

Paul, 2026-12-14, after finding four kinds of picker on one phone form, a tap on Who that opened the
whole task editor, two task editors, and a past meeting whose main button was Edit attendance: "you
can't define rules around how a screen should look necessarily but you can define heuristics that
are reusable." Heuristics beat rigid rules. A rule pins today's look and goes stale when the look
moves; a heuristic still decides the next screen nobody has drawn yet. The rulebook below records
what Paul has ruled, and [`principles.md`](principles.md) the P-checks a screen is reviewed against;
these are how to decide what neither covers. Where one of these and an older written rule disagree,
say so in the PR instead of quietly picking one.

1. **Follow what the person meant.** A tap edits the thing tapped, in place: tapping Who edits who,
   not the whole record, and the cursor goes nowhere the person did not put it.
2. **Keep people where they are.** A small choice opens next to what was tapped, not as a screen or
   a sheet over everything. Anything that does open a new place is a real navigation step, so Back
   returns to where the person was.
3. **One home for each thing.** One component per job, configured by props (mode, which fields,
   what is focused), never a second copy of a screen or form. Before building, look for the one that
   exists; when two exist, merge them, in the same change when it is in reach (`AGENTS.md` § Tech debt
   protocol says when to file it instead).
4. **Same job, same behaviour.** Everything that picks one value from a few works one way; everything
   typed is typed in place. A form that mixes four ways of choosing is four things to learn.
5. **Decide what gives way.** When space runs out, choose on purpose what shrinks or moves. The name
   of a thing never shrinks; a value that does not fit moves under it, or is written shorter by a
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

## Read this first: the rulebook and the self-review

Paul, 2026-11-19: "I'M SO SO TIRED OF TELLING YOU THE SAME STUFF EVERY FUCKING TIME AND ITERATING ON
EVERY FUCKING UI CHANGE … it's like a never ending loop of fix one problem and find 4 more that you fix
to a mediocre level." Every thread builds its screen from its own brief, so a ruling he gave one thread
never reached the next. These files are where his rulings now live, and every UI change follows them
without being told:

1. **Before designing, read [`principles.md`](principles.md)** (what good UI means for Frapp, and the
   P1 to P8 checks) **and [`rulebook.md`](rulebook.md) in full** (every ruling Paul has given, by
   theme). During the cutover, also load [`ui-cutover`](../ui-cutover/SKILL.md): the look comes from the
   picked reference boards, new UI goes only in the new tree, and legacy UI gets bug fixes only. A
   brief that contradicts a ruling is built only when Paul asked for it, or when Shawn, Winston or Evan
   is deliberately trying something new as `AGENTS.md` § ADR discipline allows; either way the PR names
   the ruling it changes and edits its line. A coordinator's brief that contradicts one by accident
   follows the ruling.
2. **Build on both apps in one PR**, from the shared components below, never a hand-built copy of one.
3. **Before the PR opens, run [`review-checklist.md`](review-checklist.md)**: captures as member, chair,
   exec and empty on web and phone; the sibling sweep (fix the pattern everywhere, never only where Paul
   saw it); the rulebook walk; using it as a member would. Its evidence goes in the PR body.
4. **A rule a syntax tree can see becomes lint** in `packages/eslint-config/ui-rules.js`, with the
   remaining sites grandfathered by file in the app's eslint config (that list only shrinks).
5. **When Paul gives a new UI ruling,** the PR that acts on it changes the spec that owns the detail and
   adds its dated one-line entry to `rulebook.md`, so the next thread starts with it.

### Shared components, by job

Reach for these before writing markup. A screen that hand-builds one of these jobs fails P8. These are
the legacy UI's components, for legacy bug fixes. The new tree may not import them: it has its own for
each job, listed by job in
[`spec/ui/design-system/frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md).

| Job                            | Web (`apps/web/components/`)                                                                           | Phone (`apps/mobile/components/`)                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Page actions in the header     | `layout/page-actions.tsx` `PageActions` (portals into the page header since #5686)                     | `screen-shell.tsx` header, `header-button.tsx` `HeaderButton`                                                  |
| Create ("New …")               | `ui/new-button.tsx` `NewButton`; other main actions `<Button variant="action">` (both since #5686)     | `ScreenShell` `createAction` (`floating-create-button.tsx`)                                                    |
| A record or long form          | `shared/panel.tsx` `Panel` (docked)                                                                    | `sheet-scaffold.tsx`                                                                                           |
| Row and action menu            | `shared/row-menu.tsx` `RowMenu`, `ActionMenuButton` (never `ui/context-menu.tsx` directly)             | `item-actions-menu.tsx`: `useItemMenu` for a row's long-press, `openItemMenu` from any other press             |
| A pick from options            | `ui/select.tsx`, `ui/dropdown-menu.tsx`, `shared/searchable-picker.tsx`                                | `option-sheet.tsx`                                                                                             |
| Date and time                  | `ui/date-field.tsx`, `ui/time-field.tsx`                                                               | the platform picker (see `components/tasks/due-date-field.tsx`)                                                |
| Grouped list                   | `ui/table.tsx`, `shared/section-label.tsx`                                                             | `list-section.tsx`                                                                                             |
| Loading, empty, error          | `shared/page-skeletons.tsx`, `shared/async-states.tsx`, `shared/nested-states.tsx`                     | `state-block.tsx`, `place-empty-state.tsx` (a place with nothing yet), `card-list-skeleton.tsx` (each route's own skeleton, pinned by `screen-skeletons.spec.tsx`) |
| Destructive confirm            | `shared/confirm-dialog.tsx` `useConfirmDialog`                                                         | `confirmAlert` (`lib/minutes/meetings-on.ts`), the platform alert with Cancel and the verb                     |
| Kept form drafts               | `useKeptFormDraft` (`@repo/hooks`)                                                                     | `useKeptSheetDraft` (`lib/kept-sheet-draft.ts`)                                                                |
| A chat plus form's draft       | `useCreateDraft` (`@repo/hooks/create-drafts`), kept per conversation in the same store (#7092)        | `useCreateDraft` (`@repo/hooks/create-drafts`)                                                                 |
| A page's or a list's views     | `shared/view-labels.tsx` `ViewLabels`, in a page header inside `layout/page-actions.tsx` `PageViews`   | `view-labels.tsx` `ViewLabels`, in a screen header as `ScreenShell`'s `views`                                  |
| A short pick inside a form     | `ui/segmented.tsx` `SegmentedChoice` (2 to 4 answers, never a view)                                    | `segmented.tsx` `Segmented`                                                                                    |
| Filtering a list               | `shared/filter-menu.tsx` `FilterMenu` + `ActiveFilterChips` (`shared/filter-chip.tsx` is legacy, #5739) | `filter-sheet.tsx` `FilterSheet` + `ActiveFilterChips` (`filter-chips.tsx` is legacy, #6235)                   |

Where frontend code lives and the conventions that aren't obvious from reading it. For where
the new look comes from, what the cutover's fence allows and how a cutover deletes what it replaces,
see [`ui-cutover`](../ui-cutover/SKILL.md). For realtime subscriptions, connection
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

| Layer                | Location                                                            | Notes                                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@repo/theme`        | `packages/theme/src/`                                               | Exports `./tailwind` (shared preset), `./signet.css` (the legacy web app), `./signet` (typed tokens, what the legacy phone screens read). `src/motion.ts` is the motion scale, served through `./signet` and the preset |
| ShadCN primitives    | `apps/web/components/ui/`                                           | Dashboard primitives and Radix composites. There is no shared web-component package                                                                                                                   |
| Web features / pages | `apps/web/components/`, `apps/web/app/`                             | Next.js App Router                                                                                                                                                                                    |
| Landing              | `apps/landing/app/`, `apps/landing/components/`                     | Separate Next.js app on the new look's `@repo/theme/frapp.css` and its own `app/site.css`; no Tailwind utilities                                                                                    |
| Mobile               | `apps/mobile/app/` (Expo Router screens), `apps/mobile/components/` | React Native, no Tailwind classes                                                                                                                                                                     |

The table is the legacy UI and the landing. The new tree's screens, routes and tokens are in
[`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives),
and it may not import the legacy rows above ([§ The fence](../../../spec/ui/cutover.md#the-fence)).

**Before writing a helper, hook, guard, constant or validation rule,** search for an existing one
and reuse or extend it. Grep for the concept, not only your name for it, in: `packages/hooks/src/`
(data hooks), `packages/validation/src/` (schemas, client gates, shared limits),
`packages/chat-core/src/` (chat state, realtime, outbox), `packages/formatting/src/` (dates, times,
display strings), `apps/mobile/components/sheet-scaffold.tsx` (bottom-sheet shell and
`useGuardedSheetRef`), `apps/mobile/lib/` and `apps/web/lib/`. A copy you find is consolidated in
this PR when small ([`AGENTS.md` § Tech debt protocol](../../../AGENTS.md#tech-debt-protocol)).

## Web components (`apps/web`)

This section describes the legacy web UI (bug fixes only). The new tree's components live in
`apps/web/frapp/` and may not import these
([`spec/ui/cutover.md` § The fence](../../../spec/ui/cutover.md#the-fence)).

Primitives follow ShadCN conventions: CVA variants, `cn()` from `@/lib/utils`, and Radix for
behavior. To add one, copy it into `components/ui/` and install its Radix package with
`npm install @radix-ui/react-<primitive> -w apps/web`. Don't add a registry primitive for a single
call site. Several were deleted for having only one, and the replacements are
`components/shared/async-states.tsx` (skeletons), `components/ui/toast.tsx` + `lib/hooks/use-toast.ts`
(toasts), and `DropdownMenuSeparator`'s classes (a rule).

Conventions that are easy to get wrong:

- `Button` has no `outline` variant. Signet's Secondary is the outlined button.
- A status `Badge` takes `success`, `warning`, or `destructive`, never `default`. `default` is the
  chapter accent, so a red-accented chapter would render `PAID` as a danger badge. `outline` is for
  metadata that must not read as a status.
- `Table` row hover (`accent-3`) and selection (`accent-4` plus `accent-11` text) are a matched
  pair. Don't re-spell either at a call site or merge them. The reasoning is in the file header.
- A route's loading state mirrors its loaded layout: compose it from
  `components/shared/page-skeletons.tsx` in the feature folder (`<feature>-skeleton.tsx`), render
  it from both the route's `loading.tsx` and the page's first-load branch, and never wrap a flush
  page in `LoadingState`'s card. A new route without a `loading.tsx` fails `page-skeletons.spec.tsx`.
- A loading, empty, or error state inside a `<CardContent>` uses
  `components/shared/nested-states.tsx`, not `async-states.tsx`, which paints `--card` and would
  vanish inside a card.
- Take focus indicators from the recipes in `components/ui/focus.ts` (`FOCUS_RING`,
  `FOCUS_RING_OFFSET`, `FOCUS_RING_SHELL` and the rest) instead of writing focus classes at the call
  site, because a hand-copied string escapes a grep for the constant. One call site still writes
  its own and isn't precedent: the reload button in `app/global-error.tsx`. `typography.ts` (`EYEBROW`) and `duotone.tsx` are shared recipes too.

## Tailwind and theming

This section describes the legacy UI (bug fixes only) and the landing. The new tree has its own tokens
and its own Tailwind build, which are not a copy to fold back into the files below: where they are is
in [`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives),
and [§ The fence](../../../spec/ui/cutover.md#the-fence) says what the new tree may not import from here.

Signet (dark-only, Figtree) is the legacy design system, and every legacy surface and the landing is
on it. The design
contract (component ownership, state completeness, accessibility gates, token extension) is
[`spec/ui/design-system/README.md` § Legacy](../../../spec/ui/design-system/README.md#legacy-the-signet-design-system). For token values,
read the files that compile rather than any table:

- `packages/theme/src/signet.css` holds the CSS variables: surface and text ladders, hairlines,
  ShadCN-compat pairs, and the house accent slot the accent engine overrides at runtime.
- `packages/theme/src/tailwind.config.ts` is the shared preset that binds them as Tailwind keys.
  `signet.css.spec.ts` asserts that every key reads a defined token.
- `packages/theme/src/signet.ts` has the typed tokens for mobile.

Each surface's `globals.css` imports exactly one theme stylesheet, `@repo/theme/signet.css`. Each
app names its config with `@config`, which is how the v3-shaped JS config (`presets`, `content`,
`darkMode`) applies under Tailwind v4.

Rules:

- Extend the package, don't copy. A Signet product token (anything in `foundations.md`'s locked
  set) duplicated into an app-local file is a defect. A role only one surface may use belongs to
  that surface, which is why the app-local remainder is deliberate: `gold.*` lives in
  `apps/web/tailwind.config.ts` for Ask's source markers. (The landing's three marketing type roles
  went with its move to the new look, #6138; the site's sizes are in `apps/landing/app/site.css`.)
- `resolveChapterAccentColor` lives in `apps/web/components/settings/resolve-chapter-accent.ts`,
  beside its one caller, the Settings accent preview (#3227 moved it out of `@repo/theme`). Mobile
  has no equivalent: #2595 deleted mobile's pre-Signet-map fallback, and `useChapterBranding`
  paints only the served palette's roles, or house gold without them. Re-validating the stored seed
  on another surface is a change you have to argue for, since it brings the raw seed back as paint.
- Tokens hold complete color values, and the preset reads them as a plain `var(--token)`. Never
  write `hsl(var(--token))`, because it emits `hsl(hsl(...))`, which the browser drops, and
  `tailwind.config.spec.ts` fails on it. In an arbitrary value, use the type hint
  `text-[color:var(--foreground)]`.
- A class that names an undefined key, step, or variant compiles to nothing, with no warning. Until
  a class family shows up in a compiled stylesheet, it isn't verified.
- The web and landing apps are dark-only, with no theme provider and nothing setting `.dark`. Web
  keeps `darkMode: "class"` as a backstop so Tailwind's `media` default can't activate a stray
  variant (the landing has no Tailwind config and uses no utilities). Don't set the class, add a
  toggle, or write a `dark:` variant. A legacy class or a live `dark:` variant on either surface is
  a defect.
- Landing has its own spec, so read [`spec/ui/landing/README.md`](../../../spec/ui/landing/README.md)
  before changing it rather than restyling ad hoc. It has a wide composition at 1024 and up and a
  phone composition below, as separate markup, and every page carries both.
- The web dashboard is desktop-first (layouts assume `lg`+) and must still hold the 375px floor
  (`test:floor`). Breakpoints are stock Tailwind.

## Mobile app (`apps/mobile`)

The styling and route rules in this section (`lib/theme.tsx`, the token factories, the `spec/ui/mobile/`
docs, the frozen files) describe the legacy phone UI (bug fixes only). A screen in the new tree takes
its tokens from the new tree's own theme, in
[`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives).
What it may import, and what the gates catch, is
[`spec/ui/cutover.md` § The fence](../../../spec/ui/cutover.md#the-fence), stated there only.
The provider chain, the Expo Go run path and what ships under `app/` hold for both trees.

Read [`spec/ui/mobile/README.md`](../../../spec/ui/mobile/README.md) and its siblings (`screens.md`,
`navigation.md`, `patterns.md`) before writing a screen. They own the screen inventory, IA, and
patterns, and the design-system README owns tokens, components, icons, and copy. These are the
constraints web habits most often break:

- Style with typed `StyleSheet` token factories, not NativeWind (removed). A screen calls
  `useFrappTheme()` from `apps/mobile/lib/theme.tsx` and passes the tokens to a
  `createStyles(tokens: SignetTokens)` factory. Follow `apps/mobile/components/list-section.tsx`.
- The theme is dark-only. The context is `{ tokens: SignetTokens }`, with no light/dark preference,
  no `resolvedTheme`, and no `useColorScheme`.
- Don't put raw hex or hand-set type in screen code. Set type only through
  `typeRole(tokens.typography.role.X)`, which carries the per-weight Figtree family, and on a
  single-line `TextInput` through `fieldTypeRole(...)`, which leaves out the line height that
  draws iOS field text below center ([`components.md` § Text input](../../../spec/ui/design-system/components.md#text-input)).
  `fontSize`/`fontWeight` literals, or arithmetic on a role token, are defects. Use `tint(hue)` for
  semantic fills (0.13 default, 0.3 for borders), `MONO_FONT_FAMILY` for mono, and
  `avatarRadius(size)` for avatars. All of these live in `lib/theme.tsx`.
- Provider chain in `app/_layout.tsx`, outer to inner: `GestureHandlerRootView` >
  `SafeAreaProvider` > `FrappThemeProvider` > `AuthSessionProvider` > `FrappProvider` >
  `ObservabilityIdentityProvider` > `AnalyticsProvider` > `KeyboardProviderGuarded` >
  `ClientPolicyGate` > `OverlayLayer` > `BottomSheetModalProvider`. The gate is the minimum-version prompt and
  must stay outside the sheet provider, or an open sheet draws over it. `OverlayLayer`
  (`components/overlay-layer.tsx`, mounted by the gate inside what its prompt covers) draws
  whole-window overlays such as the legacy phone's glass item menu (the new tree's menu is solid, principle 24) over the app and every sheet; what it draws
  gets only the providers above it, not a screen's own context or the sheet provider's
  ([`patterns.md` § Overlays](../../../spec/ui/mobile/patterns.md#overlays)). Figtree loads there behind a splash hold.
- Expo Go is the local run path (`npm run start -w apps/mobile`, then scan from a device or
  emulator). It can't be verified headless. Native modules that crash Go at launch or break
  `expo export --platform web` must be imported through their isolation modules, which check the
  runtime and degrade. The list, package by package, is
  [`spec/ui/mobile/README.md` § Run paths](../../../spec/ui/mobile/README.md#run-paths-expo-go-vs-eas);
  ESLint `no-restricted-imports` in `apps/mobile/eslint.config.mjs` rejects a direct import.
- Eight files are frozen: `app/_layout.tsx`, `app/(app)/_layout.tsx`, `app/(app)/(tabs)/_layout.tsx`,
  `lib/theme.tsx`, `components/screen-shell.tsx`, `lib/href.ts`, `package.json`, `app.json`. Every
  planned route is already registered on the stack in `app/(app)/_layout.tsx` with a backing file,
  so building a screen means filling in the file. A new route goes in `app/(app)/`, never in
  `app/(app)/(tabs)/` (that would be a fifth tab), and must go back by the platform gesture
  ([`navigation.md`](../../../spec/ui/mobile/navigation.md) § Going back). A change that needs one of the eight (a dependency, including an internal `@repo/*`
  package, a config plugin, a shared prop) is a separate integrator PR. See
  [`navigation.md`](../../../spec/ui/mobile/navigation.md) § Hotspot freeze. The freeze and the "new
  route goes in `app/(app)/`" rule were written for the legacy routes: a new-tree route goes under
  `app/(app)/(frapp)/x/` instead
  ([`spec/ui/cutover.md` § Where the new tree lives](../../../spec/ui/cutover.md#where-the-new-tree-lives)).
- Route strings aren't compile-checked in CI, because typed-route output is gitignored and only
  `expo start` writes it. `apps/mobile/lib/routes.spec.ts` is the guard that runs.
- Everything under `app/` ships. expo-router bundles every file there as a route module, so a spec
  or fixture beside a screen pulls `vitest` into Metro and breaks `expo export`. `routes.spec.ts`
  fails on one. Put testable logic, and whole-screen render specs, in `lib/` (for example
  `lib/onboarding/join-screen.spec.tsx`). See
  [`docs/mobile/testing.md`](../../../docs/mobile/testing.md) § Gotchas.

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
  both ([`spec/ui/cutover.md` § The new tree's root](../../../spec/ui/cutover.md)). There is no
  theme provider.
- **Forms:** a form's rules live in a pure draft-and-check model in a shared package
  (`packages/chat-core/src/event-form.ts` is the one to copy), reading shared limits from
  `@repo/validation`, held in screen state, and submitted through a hook mutation; no React Hook Form
  and no Zod in app code ([`spec/engineering.md` § 7](../../../spec/engineering.md#7-forms)).
- **Client gates:** `@repo/validation` (`packages/validation/src/index.ts`) owns the shared client
  gates (`can`/`canAll`/`canAny`, `isModuleEnabled`, `subscriptionWriteState`,
  `isAnalyticsOptedOut`), so import them from `@repo/validation` rather than re-deriving permission,
  module, subscription, or analytics opt-out state.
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

During the cutover ([`ui-cutover`](../ui-cutover/SKILL.md)), a screen a picked reference board draws
needs no proposal: the board is its concept. Screens no board draws are gathered on one sheet per stage
for Paul's one look before they are built (Paul, 2026-11-30).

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
