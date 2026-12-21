# The UI cutover: where the new tree lives, the fence and the sweep

The whole app was rebuilt in a new look on `main`, in a fenced new tree, and switched over for
everyone in one flip PR (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). This page owns
the mechanics that are still true: where the new tree lives, what keeps it apart from legacy, and the
sweep that deletes legacy. What the new look is: the reference boards (`spec/ui/reference/`).

Since the flip ([#6460](https://github.com/frapplive/Frapp/issues/6460), 2026-12-17) the new tree is
the app. Every member gets it at the real addresses. There is no `/x` prefix, no preview switch, no
cookie and no way back. Legacy components, hooks and specs stay in the repo until the sweep
([#6461](https://github.com/frapplive/Frapp/issues/6461)), but nothing routes to them, so never
extend, copy or cite them. How the preview ran before the flip is in this page's git history
(`git log -- spec/ui/cutover.md`) and on the epic; it is no longer described here.

_Rewritten 2026-12-17 after the flip: the preview's `/x` routes, its switch, its route lists and the
flip PR's steps were removed, because they described code that no longer exists._

## Where the new tree lives

|                   | Web (`apps/web`)                                                                                               | Phone (`apps/mobile`)                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Components, shell | `frapp/` (the kit in `frapp/ui/`)                                                                              | `frapp/` (the kit in `frapp/ui/`)                                                             |
| Pages             | `app/(frapp)/(shell)/<route>/page.tsx`, beside the `(standalone)`, `(open)`, `(public)` and `(handoff)` groups | `app/(app)/<route>.tsx`, the tabs in `app/(app)/(tabs)/`, signed-out screens in `app/(auth)/` |
| Tokens            | `@repo/theme/frapp.css`, loaded by `frapp/frapp.css` (Tailwind 4, every class `fr:`-prefixed)                  | `@repo/theme/tokens`, through `frapp/theme.ts`                                                |
| The shell's table | `SHELL_PAGES` in `frapp/shell/pages.ts`: a page's name, the sidebar row it lights and whether it closes        | `frapp/shell/places.ts`: `TABS` for a tab, `PLACE_PATHS` or `SHELL_PATHS` for a pushed screen |
| Old addresses     | `frapp/flip-map.js`, which `next.config.js` serves as redirects                                                | `frapp/flip-map.ts`, read by `+native-intent.tsx` and the push runtime                        |

The tokens have one source for both apps and the desktop frame, `packages/theme/src/tokens.ts`
([`design-system/tokens.md`](design-system/tokens.md)); neither app writes a value of its own. The
desktop frame reads the same tokens: the title strip, the window buttons and the offline page
(`apps/desktop/src/shared/`). Its unread marks keep the app icon's own gold and cream, which are the
emblem's and not the UI's.

A new page goes in the page folder above and gets its line in the shell's table. On web a walk fails
a page `SHELL_PAGES` doesn't name (`apps/web/frapp/shell/every-page-has-a-way-back.spec.ts`,
and `every-page-has-an-address.spec.ts` beside it: live guards that still sit in the legacy folder,
so the sweep moves them into `frapp/` rather than deleting them). On the phone a tab also goes in
`app/(app)/(tabs)/`, which must hold exactly the tabs `TAB_KEYS` names (`lib/routes.spec.ts`); every
other screen is pushed and draws its own way back. An old address that should still work gets a line in its app's flip map, whose spec walks
every entry.

### The new tree's own root

On web, the root layout (`app/layout.tsx`) holds only the document and the typeface. Each group under
`app/(frapp)/` mounts the new tree's root itself: its stylesheet, its providers
(`frapp/root/frapp-root.tsx`), and for the shell the gate (`frapp/gate/app-gate.tsx`) and then the
shell (`app/(frapp)/(shell)/layout.tsx`). A page that throws lands on the shell's error page
(`app/(frapp)/(shell)/error.tsx`); a layout that throws lands on `app/(frapp)/error.tsx`. An address
nothing answers draws the shell's not-found page through the catch-all `app/(frapp)/(shell)/[...missing]`.

Two legacy pieces still run outside `(frapp)` and are rebuilt before the sweep can delete
`components/`:

- Web: `app/current-app-root.tsx`, which mounts the legacy providers, connection pill and toaster for
  the only routes left outside `(frapp)` (`/`, `/dashboard`, both redirects), and the root
  `app/error.tsx`, `app/not-found.tsx` and `app/global-error.tsx`, which still draw in the old look.
- Phone: `app/_layout.tsx` mounts `components/app-runtime.tsx` (`AppRuntime`), which is live and
  hosts the push runtime, the chat realtime binding, the badge and notification sync, presence, the
  meeting recorder, update checks on resume and `useOnboardingRedirect` (which still runs over every
  phone route beside the new gate); several `lib/` modules are reached only through it. The root also
  mounts the legacy launch cover, the update prompt (`ClientPolicyGate`), the root error screen, the
  Signet theme provider and navigation theme, and a second font loader. These are live code: they
  get fixes where they are until they move. (gorhom's sheet provider and the legacy item menu went
  in [#8284](https://github.com/frapplive/Frapp/issues/8284).)

### The new tree's gate

No page of the new tree draws until the account is known to be in a chapter, to have agreed to the
current Terms, to hold a role that grants something, and to have finished joining. The rule is
`resolveAppGate` in `@repo/hooks` (`app-gate.ts`), one function for both apps, and it holds until
every read it depends on has answered. What the gate does with each answer:

| Answer                                         | Web                                                                       | Phone                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| A read has not answered                        | Draws nothing                                                             | Draws nothing                                                           |
| A read failed with nothing to go on            | An error card with Try again, in place of the app                         | The same                                                                |
| In no chapter                                  | Hands the account to `/join`                                              | Hands the account to `/join`                                            |
| The current Terms are not agreed to            | The Terms page (`frapp/gate/terms-page.tsx`), in place of the app         | Hands the account to `/terms`                                           |
| In several chapters with none chosen           | A list of them to open one; a member of one has it opened for them        | Hands the account to `/chapters`                                        |
| Roles grant nothing in an only chapter         | Its own page, in place of the app: "No access yet", Check again, Sign out | The same                                                                |
| Joined, but the welcome was never finished     | Hands the account to `/welcome`, except on Settings                       | Hands the account to `/welcome`                                         |
| A council's space, on a page it does not serve | The app's first page                                                      | The first tab, Chat                                                     |
| A chapter's space, on a council's own page     | The app's first page (`/chapters`, #7695)                                 | The app's first page (`/council-chapters`, `COUNCIL_ONLY_PATHS`, #8307). _(Changed in #8500 by gampheadband, 2026-12-21: Paul said yes to the phone's council Chapters on 2026-12-18, #8307.)_ |

Check again reads the permissions again, and the gate opens the page that was asked for once they
grant something. `/no-access` redirects to the app's first page, where the gate draws it
(`AUTH_FLIP_MAP`).

On the phone the screens before the app (sign-in, the Terms prompt, joining and its welcome, a bid
and its paper confirm, founding a chapter, the chapter list and Welcome back) live in
`app/(auth)/`, outside the shell and its gate, in the new look's frame (`JoinLayout`), because an
invite's house shows before sign-in. Founding, the chapter list and Welcome back are spared by every
gate by name (`DELIBERATE_NEW_FRAPP_PATHS` in `frapp/onboarding/join/join-paths.ts`), because founding
makes the account a member mid-flow. A bid's link (`/bid#<token>`) and the paper bid's confirm
(`/recruitment/confirm#<token>`) are web addresses whose token rides the fragment;
`app/+native-intent.tsx` reads each as the phone's route (`frapp/onboarding/bid/bid-link.ts`). In
chat, a `bid_accepted` message draws on both apps from one reader, `readBidAcceptedPayload` in
`@repo/chat-core/bid-accepted`.

## The preview switch

Gone since the flip ([#6460](https://github.com/frapplive/Frapp/issues/6460), 2026-12-17). No client
in this repo reads it. The API still answers `GET` and `PUT /v1/users/me/new-frapp` from
`public.new_frapp_preview`, because phone builds already installed read it at launch. The sweep
removes the API's side and a later PR drops the table
([§ How the flip moves routes](#how-the-flip-moves-routes), steps 6 and 7).

## The fence

The new tree never imports legacy UI, and draws from its own tokens only, so the flip can delete legacy
whole and the new look can't drift one unnamed value at a time. Three checks in CI hold that. This
section is the one statement of what each catches and what it leaves alone; the rules and their tests
point here instead of restating it. The real tree gives the checks almost
nothing to catch, so each has a standing proof: a probe per line below, in the test named beside it.

Legacy keeps its own rules. Nothing here applies outside the new tree.

### Imports

Two checks run by `npm run check:dep-cruiser`, reading one statement of the fence
(`scripts/ui-fence.cjs`): a dependency-cruiser rule in `scripts/dependency-cruiser.cjs` for a direct
import, and for a chain a walk of the same cruise's graph in `scripts/check-dep-cruiser.mjs`.
`npm run check:dep-cruiser:rules` proves each line.

**Checked:** every file under `frapp/` or a route group named `(frapp)`, in `apps/web` and
`apps/mobile`, and since the flip the phone's route groups `(app)` and `(auth)`, which hold only the
new tree's screens (`PHONE_ROUTES` in `scripts/ui-fence.cjs`; the phone's root files beside them are
the app's root, as web's `app/layout.tsx` is). Only a test is exempt, by its filename (`*.spec.*`, `*.test.*`, `*.e2e-spec.*`): a spec
never ships, so it may reach across to set a test up. A `*.config.ts` or a helper under `test/` inside
the new tree is checked like any other file, because a shipped file can import it.

**Fenced** (`new-ui-no-legacy`, a direct import):

- Web: the app's own `components/`, `lib/` (but for the plumbing named under Open, below) and
  `hooks/`, everything under `app/` outside a `(frapp)` group, and the root `tailwind.config.*`.
- Phone: `components/`, everything under `app/` outside a `(frapp)` group, and the look modules in
  `lib/`: `theme`, `navigation-theme`, `surfaces`, `chapter-branding`,
  `status-tone-hue` and `onboarding/step-fade`. Each holds or hands out the legacy theme's colours,
  sizes or motion.
- Both: all of `@repo/theme`, except `src/tokens.ts` and `src/frapp.css`, the new tree's tokens and the
  stylesheet generated from them ([#6444](https://github.com/frapplive/Frapp/issues/6444)), and
  `src/symbols.ts`, the icon each meaning draws on both apps ([#7952](https://github.com/frapplive/Frapp/issues/7952)), and
  `src/role-tint.ts`, a role's colour as a member card's band or its title chip's fill
  ([#8176](https://github.com/frapplive/Frapp/issues/8176)). Another
  module of that package crosses only by being added to that list on purpose.

**Fenced through a chain** (`new-ui-no-legacy-reachable`): nothing in the app's own fenced list above,
and nothing in `@repo/theme` but its two token modules, may be reachable from the new tree through
any chain of imports. This is what stops an open module carrying legacy across. The phone's
`lib/events/use-event-menu` is open by its path, but it imports three legacy components, so a new
screen that imports it fails. A shared package is followed the same way: one whose module reads the
legacy theme fails every new-tree file that leads to it, whether or not the new screen uses that
module (a package's barrel leads to everything in it).

A failure is one import that crosses the fence: the import, in an open module or a shared package,
that lands on something fenced. It is reported once. The line names the two ends, the new-tree file
with the shortest way to it and the fenced module, with every module on the way, in order, on a
`through:` line under it, and an `also reached from` line counts the other new-tree files that lead
to the same import. What the fenced module itself goes on to import is not listed, and an import
written in a new-tree file is reported by the direct rule only. A chain is never grandfathered:
the gate's baseline can't record one.

**Open:**

- Web's root plumbing, named module by module in `scripts/web-plumbing-modules.cjs`: the root's five
  providers (the query client, the session and API client, error and usage reporting, the connection
  state), the session (its browser client, its token, who is signed in, signing out, a session the
  API stops accepting), the chapter the app is showing (its store, the sign-in's claim, choosing
  another), the role preview's store, the caches the session provider drops when the account or the
  chapter changes, the reporting set-up, and What's new's markers (which entry this browser has shown,
  which lines the last deploy brought, and whether a new member's welcome card is due, so both apps'
  hosts show an entry once; added 2026-12-02 with the new tree's What's new host, #6447), and chat's
  live wiring and hot path (the one realtime manager and its app-wide binding, the chapter's presence,
  the open channel's messages, the outbox, the draft, the first screenful kept for a fast open, the
  channel last open, and the toast store they report through; added 2026-12-03 with the Messages
  pilot, #6450; and an open thread's replies, read cursor and follow, added later that day with its
  thread pane), and the member's chat density on this browser (2026-12-09, #7444: Settings › Chat in the new window sets the one today's chat draws), and linking Google or Apple to the account with its return address and error mark, the Discord routes' member-facing refusals, and the three returns' reading, stripping and spend-once (`linked-apps/returns`, which today's rows call too) (2026-12-10, #7445: Settings' Account and Linked apps start and finish the same round trips as today's rows), and the desktop shell's bridge and its waiting update, for the sidebar's Restart to update
  (added 2026-12-03), and the desktop app's runtime: the icon's count and dot, system notifications,
  update-failure reports and the install record, with where a notification opens (`deepLinkFor`, moved
  out of today's bell) and the address helpers it names (moved out of `components/` whole; added
  2026-12-04, #6723). The pilot's third slice opened no module: what its search, pinned list, reminders
  and jump needed from today's components moved to shared packages instead: the search's date
  filter and the reminder's words and rules to `@repo/hooks`, which both apps now read, and a
  jump's bound and words to `@repo/chat-core/jump`. The jump's decision itself (`nextJumpMove`
  there) is the new chat's; today's chat keeps its own effect in `chat-shell.tsx`, reading only the
  bound and the words, until the sweep deletes it. Step 3b opened a photo or file sent from chat: the
  one upload both trees' composers call (`chat/chat-upload`, moved out of today's composer), what it
  goes through (`chat/photo-preview`, `photo-upload`; and `downscale-image`, which Profile's Change photo shares, #7437; and `photo-image`, how a stored photo draws while it loads, which Photos' albums share, #7694), and the files a paste carries
  (`chat/clipboard-files`; added 2026-12-04, #6450). Backwork opened its zip of a narrowed list
  (`backwork-zip`) and bulk upload's batch with everything it goes through (`bulk-upload/*`'s queue,
  read, hash and stall, and `backwork-bulk/*`: the session, the PDF, the suggested boxes, the
  flattener, the drafts, the AI fill), with the hooks both trees now draw the workspace, the box
  editor, Check pages and the drafts with, moved out of today's components into
  `lib/backwork-bulk/` (added 2026-12-09, #7304 and #7305): one batch per tab, whichever app is
  showing. One sign-in, one stored chapter and one realtime connection serve both apps
  while a tester moves between them, so these are one implementation, not a copy per tree. A module
  crosses only by being added to that file on purpose; no folder and no pattern is open. The chain
  rule still fails any of them that leads to a legacy component, the legacy theme or a `lib/` module
  not on the list, and `npm run check:dep-cruiser:rules` proves both halves for every line.
- The phone's other `lib/` modules: the plumbing a screen must go through (the API client, the auth
  session, the Expo Go isolation modules) and any other that leads to nothing fenced. On 2026-12-01,
  36 of its 333 modules led to a legacy component or the legacy theme (half of `lib/tasks/` among
  them); the chain rule closes those until what a new screen needs is moved out of them.
- Every package other than `@repo/theme`: `@repo/hooks`, `api-sdk`, `validation`, `formatting`,
  `color`, `chat-core`, `observability`, `org-archetypes`, and `@repo/chapter-theme` (the accent
  engine: logic, not look). And anything from npm. None of them imports the legacy theme, and the
  chain rule keeps it so: a shared package says who or what a thing is (whose face, which kind of
  row, which seed a chapter starts from) and each UI tree draws it from its own tokens. Where a hook
  must hand back something drawn, the tree hands it the paint: `@repo/hooks` tints a member's
  initials with whatever `MemberAvatarPaintContext` holds, which legacy mounts at its roots from
  `@repo/theme/member-avatar-tint` and the new tree mounts over them from its `faceTint` tokens, in
  its own layout (`frapp/face-paint.tsx` in each app, pinned by a spec beside it).
  The Holiday season's glyphs (a hat, holly, a menorah, each with its own fixed paints) are
  `@repo/chat-core/holiday-flair`: they moved out of `@repo/theme` on 2026-12-05 with the phone's
  new chat (#6851 step 4a2), which draws them, as today's chat on both apps still does.
  The chat backgrounds' paints are `@repo/chat-core/chat-backgrounds` for the same reason, since
  2026-12-06 (#6851 step 4a3b): a background is what a chapter picked, so both looks draw the same
  paints, and each hands in its own ground for the two values that belong to a look (Plain, and the
  scrim over a photo). `@repo/theme/chat-backgrounds` is those paints bound to the legacy ground.

**Not caught:**

- Anything that isn't an import: a value handed over in props or through a context, a route named in
  a string. On web the new tree has its own root since the shell brief (#6447), so nothing today's
  app mounts in a context reaches a new page ([§ The new tree's own root](#the-new-trees-own-root)).
  On the phone the new routes still sit under today's root layout, so anything it mounts in a
  context reaches a new screen unless the new tree mounts its own over it, as it does for the avatar
  paint above; a context added there is checked for that in review. CSS has its own check, below.
- A raw colour written as data in a shared package: the role palette and the event-type hues in
  `@repo/validation` and the accent presets in `@repo/hooks` are stored values (a role's colour, a
  chapter's seed), which is why they are there. So are the Holiday season's glyphs in
  `@repo/chat-core/holiday-flair` and the chat backgrounds in `@repo/chat-core/chat-backgrounds`,
  whose paints the phone's new chat draws as they are (#6851). Whether the new tree draws with them is each family
  brief's to settle; the token lint holds the new tree's own files, not a value a package hands it.

_Changed 2026-12-02 ([#6447](https://github.com/frapplive/Frapp/issues/6447)): until then web's
`lib/` was fenced whole, and the new tree got its API client, its session and its query client from
today's root, in context, where no rule could see them. Giving the new tree its own root needed them
by import. The session provider (`lib/providers/frapp-client-provider.tsx`) led to today's UI
through the bulk-upload clean-up it ran when the account changed; that clean-up moved to today's
root, which hands it in, so the provider is the same for both apps and leads to nothing fenced._

_Changed 2026-12-01 ([#6515](https://github.com/frapplive/Frapp/issues/6515)): until then this list
opened with what a shared package reaches inside `packages/`. `@repo/hooks` read the legacy theme
(its avatar tint and default chapter colour, and two glyph-name types), so the chain rule had to stop
at the app's own legacy. It also listed a phone `lib/` module that imports only `@repo/theme`, which
the chain rule now catches without being named a look module._

_Changed 2026-12-02 ([#6516](https://github.com/frapplive/Frapp/issues/6516)): until then the chain
was dependency-cruiser's own `reachable` rule. It gave the same verdict, but its cost grew steeply
with the new tree, on a gate every PR waits for, and it
printed one line for every legacy module a bad import led to, for every new-tree file that reached
it. The numbers are in [`quality-gates.md`](../../docs/ci-cd/quality-gates.md#dependency-cruiser--architectural-boundaries)._

### Tokens

The new tree's lint: `packages/eslint-config/ui-rules.js`, applied to the new tree's paths by each
app's ESLint config, with `eslint-plugin-better-tailwindcss` on web. `npm run check:ui-rules` proves
each line fires in the new tree and not in legacy, and that each legal form stays legal. A spec in the
new tree (`*.spec.*`, `*.test.*`) draws nothing a member sees: it is held to the class check on web and
to none of the other token rules.

**Both apps catch** ([#6685](https://github.com/frapplive/Frapp/issues/6685)), except in the files
each app's ESLint config excuses from one of these rules by name: five held back while open PRs
rewrote them, until [#6911](https://github.com/frapplive/Frapp/issues/6911), and the phone's glass
measurement harness (`frapp/dev/glass-test.tsx`), whose timings are what it measures:

- A number written as a prop, other than `0`, or as an arm of a choice that is the prop's value:
  `sideOffset={6}`, `duration={5000}`, `delayMs={src ? 300 : 0}`. It is an offset, a size or a wait
  nobody named; `float`, `timing` and `size` in the tokens name them. Legal: a prop whose number is a
  count, an order or data, not a value of the look (`numberOfLines`, `rows`, `count`, `tabIndex`,
  `maxLength`, a list's batching, `value`, `min`, `max`, `aria-*`), how a touch behaves
  (`scrollEventThrottle`, `delayLongPress`, `delayPressIn`, `delayPressOut`), a glyph's own drawing
  (`strokeWidth`, `cx`, `cy`, `r`, `rx`, `ry`, `x1`, `y1`, `x2`, `y2`), a gradient stop at full strength
  (`stopOpacity={1}`), and a number deeper in than the prop's own value (in a callback, or a style
  object, which its own rules read).
- A module constant holding a number, when its name says it is a time or a distance (`…_MS`,
  `…MILLISECONDS`, `…DURATION`, `…DELAY`, `…OFFSET`, `…_PX`, and their camel-case forms):
  `TOAST_DURATION_MS = 5000`, also under `as const`, a minus or arithmetic of numbers alone. By name on purpose: most numeric constants are counts (`FACES_SHOWN = 3`).
  A poll, a timeout, a retry, an interval or a refresh is how the app behaves, not how it looks, and
  stays legal; a debounce the two apps share is `timing.searchDebounce`.

A TypeScript wrapper changes a value's type and nothing else, so every rule below that reads a written
value, or a `className`'s source, reads through `as`, `satisfies` and `!`, two deep: `4 as const`,
`"white" satisfies string` and `13 as const satisfies number` are caught as the bare values are. A
wrapped read of a token (`space[2] as number`, `text("body" as const)`) is still a read.

**Web catches:**

- A class `frapp/frapp.css` doesn't define (`bg-background`, `fr:bg-red-500`). The plugin reads a
  `className` (and a prop named `...ClassName`), a `cn()`, `clsx()`, `cx()`, `cva()`, `twMerge()` or
  `twJoin()` call, and a constant, a table or a helper named for the classes it holds (`rowClass`,
  `ROW_CLASSES`, a `rowClass` key in a table of rows).
- A `className` fed from anywhere the plugin doesn't read: a constant, a property or a call by any
  other name, or a declared function named as a class helper. The fix is the name, or `cn()`.
- An arbitrary value: `fr:p-[13px]`, `fr:w-(--w)`, an arbitrary property (`fr:[color:#111]`), and an
  arbitrary or variable alpha (`fr:bg-pane/[0.37]`, `fr:bg-pane/(--x)`).
- A number after a slash on a named value: `fr:bg-pane/50`, `fr:text-text/70`. It is an alpha nobody
  named. The same form on a type size (`fr:text-body/6`) is a line height, and fails too: the type
  tokens carry their own.
- A bare number for a duration, a delay, a layer or an opacity: `fr:duration-150`, `fr:delay-75`,
  `fr:z-10`, `fr:opacity-50`. Tailwind takes any number there whatever the theme defines. The named
  steps (`fr:duration-micro`, `fr:z-float`, `fr:opacity-disabled`) are the tokens.
- A raw colour in any string: a hex, `rgb()`, `hsl()`, `oklch()` and their kin.
- A colour keyword (`"white"`, `"tomato"`) under a key or a prop that takes a colour. `transparent` and
  `currentColor` are legal.
- A string or a number written into a `style` object, also as an arm of a conditional or an operand of
  arithmetic. A style object is for a value the code works out (a measured height). Legal: that, `0`,
  `currentColor`, `transparent`, and a read of a token (`var(--fr-...)`).
- A raw paint on an SVG's `fill`, `stroke`, `stopColor`, `floodColor` or `lightingColor`. Legal:
  `currentColor`, `none`, `transparent`, `inherit`, a reference (`url(#id)`), and a token read.
- A `chrome-glass` token named anywhere but the Glass primitive (`frapp/ui/glass.tsx`), as a class
  (`fr:bg-chrome-glass`, `fr:backdrop-blur-chrome-glass`) or as a variable read
  (`var(--fr-color-chrome-glass)`). Glass is for chrome only and has one recipe, so chrome is wrapped
  in `<Glass>`; the primitive is excused from this rule alone and held to every other
  ([#6445](https://github.com/frapplive/Frapp/issues/6445)).
- A spacing step as a glyph's, a target's or a control's size (#6685): a box sized both ways at a
  step up to 24 (`fr:size-4.5`, `fr:[&>svg]:size-3.5`, or `fr:h-5` with `fr:w-5` in one string), where
  the symbol sizes (`fr:size-icon-small`, `fr:size-icon`, `fr:size-icon-large`) and `fr:size-dot` name
  the jobs; and a height of 32 (`fr:h-8`, `fr:min-h-8`), a small control's, which
  `fr:h-control-small` names. Legal: `fr:size-0`, a fraction, the named sizes, and a tile larger than
  any symbol (`fr:size-16`), which is review's.

**Web leaves alone,** each on purpose:

- A step that is not in the scale: since #6444 the theme lists its spacing steps and its sizes one by
  one (`@repo/theme/tokens`), so `fr:w-67` or `fr:p-9` is simply not a class, and the unknown class
  check catches it.
- A spacing step for one side of a box (`fr:h-4` on a hairline, `fr:w-1` on a bar, `fr:min-w-16`),
  and a tile larger than any symbol (`fr:size-16`):
  the scale and the size tokens share one namespace, and a line's length or a bar's width has no size
  job to name. Review catches one that should be a size token.
- Border, outline and ring widths, fractions (`fr:w-1/2`), grid columns and line clamps: layout
  arithmetic, not values of the look.
- A bracketed variant (`fr:data-[state=open]:...`): it selects, it doesn't style. That includes an
  arbitrary breakpoint (`fr:min-[900px]:...`), which is a size nobody named; review catches it.
- A constant whose name doesn't say it is a time or a distance, as on the phone.
- A style object held in a constant and passed as `style={x}`, and a number passed as a call's argument
  (`Math.max(h, 40)`): the rule reads what is written in the `style` attribute itself.
- A class that reaches the page some other way than a `className`: `classList`, a prop by another
  name, a class constant imported under a new name.

**Phone catches,** everywhere in the new tree (no file is exempt: the values are written in
`@repo/theme/tokens`, and `frapp/theme.ts` only adapts them):

- A raw colour in any string, as on web.
- Any string or template under a key ending in `color` or `Color`, or a prop so named: `"white"`,
  `"transparent"`, `` `#${hex}` ``. A read of a token (`color.pane`, `accent.text`) is legal.
- A number written under a size key: a radius, a margin, a padding or a gap in any of their forms,
  `width`, `height` and their `min` and `max`, `top`, `right`, `bottom`, `left`, `start`, `end`, `inset`
  and its sides, `fontSize`, `lineHeight` and `letterSpacing`. Written means the value itself, an arm of
  a conditional or of `&&`, `||`, `??`, an operand of arithmetic (`space[3] + 2`), under a minus
  sign, or spelt out in a template (`` `${4}` ``). Legal: `0`, a percentage (a string), and every read of a token, whose index or argument may be
  a literal: `space[2]`, `space[2.5]`, `size.row`, `radius.pane`, `...text("body", "bold")`,
  `...elevation("float")`.
- A key however it is written: `gap`, `"gap"`, `["gap"]`, ``[`gap`]``.
- A spacing step read as a box's size (#6685), web's `size-` and `h-8` on the phone: a style that
  gives both its `width` and its `height` a step up to `space[6]` (`width: space[5], height:
space[5]`), and a `height`, `minHeight` or `maxHeight` of `space[8]`. A larger tile, and a step for
  one side only (a skeleton bar's height), are review's, as on web.
- `fontWeight` at all, and a string under `fontFamily`. Android ignores a weight on a static face, so
  the family carries it, and the theme's `text()` picks the family.

**Phone leaves alone,** each on purpose:

- `flex`, `opacity`, `zIndex`, `aspectRatio` and border widths: ratios, layers and hairlines, where
  `StyleSheet.hairlineWidth` or `1` is the whole scale.
- A number passed as a call's argument (`Math.max(insets.bottom, 12)`), or kept in a constant whose
  name doesn't say it is a time or a distance. Review catches these.
- `shadowRadius`, `elevation` and `flexBasis`: not on the size list. A shadow comes from the theme's
  `elevation()`.

### CSS

Neither check above reads a stylesheet: dependency-cruiser follows no `@import` inside one, and the
lint reads no CSS. And `frapp/frapp.css` is where the class check takes its list of known classes from,
so one line there could switch that check off. `npm run check:ui-rules` holds it
(`scripts/ui-rules.test.mjs`):

- The new tree has one stylesheet, `apps/web/frapp/frapp.css`. Any other stylesheet under the new tree
  fails, in either app.
- That file sets up the new tree's Tailwind build and nothing else. It may hold the layer order, an
  `@import` of `tailwindcss/theme.css`, `tailwindcss/preflight.css` (the browser reset, added with
  #6447: the new tree has its own root, so today's stylesheet no longer resets the page for it),
  `tailwindcss/utilities.css` or `@repo/theme/frapp.css`, an `@source` path inside the new tree.
- Everything else in it fails: any other `@import`, `@config`, `@plugin`, an `@source` that leaves the
  new tree, an `@theme` (a token is added to `packages/theme/src/tokens.ts`, never written here), `@utility`, `@custom-variant`, `@media` and every other at-rule, and a style rule written
  by hand. One is added to the check's list on purpose, with its reason.

Not checked here: `@repo/theme/frapp.css`, which is generated from the tokens and pinned to them by
`packages/theme/src/tokens.spec.ts`.

## What the shell shows

_Written while the new tree was a preview, and still the only statement of what the shell, its status mark, swipe-to-last and the gallery do. Read `/x/<route>` as `/<route>`, and ignore the switch and the way back, which the flip removed (#6460). The sweep ([#6461](https://github.com/frapplive/Frapp/issues/6461)) rewrites it as the shell's own spec._

Stage 0 showed the empty shell: on web the glass sidebar (Messages, Calendar, Resources, More)
beside an empty Messages pane; on the phone the glass tab bar (Chat, Calendar, Messages, Profile)
under an empty Messages pane, with the other rows and tabs opening today's screens. The shell
(#6447) replaced both halves, as the next paragraphs say.

**On web, since the shell (Stage 1.4, [#6447](https://github.com/frapplive/Frapp/issues/6447)),**
the switch shows the whole shell and nothing of today's app from inside it. The sidebar is built
from the new components on the chapter's real data; what it holds, and who sees each place, is
[`spec/product/surfaces.md` § The new app's shell](../product/surfaces.md#the-new-apps-shell-ui-cutover-behind-the-preview-switch),
plus the way back to today's app at the foot of your menu, which goes with the switch. Under 720
pixels it folds to a rail of symbols. Every one of those opens a page of
the new tree, served at today's address (Calendar at `/events`, Resources at `/documents`, the
Directory at `/members`, Recruitment at `/rush`, New at `/ask`, and `/chat`, `/profile`,
`/settings`, `/whats-new`), and every page but the gallery, chat, Messages, Calendar (built
2026-12-08, #7002 and #7003; its Tasks view is still to come, #7004), Resources (built 2026-12-08,
#7294 to #7297; its Backwork view at `/documents?view=backwork` and Backwork's bulk upload at
`/backwork/upload` built 2026-12-09, #7304 and #7305, with today's `/backwork` sent to the view;
its Minutes folder as one dated list built 2026-12-10, #7302 and #7284),
Recruitment (#7360), the Directory (built 2026-12-09, #7434 to #7436)
with your Profile beside it (`/profile`, built 2026-12-09 and 2026-12-10, 3D5 and 3D6, #7437 and
#7438: your page, Edit profile, status, photo, Points and Hours),
Appearance (`/settings/appearance`, built 2026-12-06, #6720; a page of the window under User since
2026-12-10, 3F10, #7452) and Settings (the window at `/settings`,
`/settings/<page>` and `/settings/chapter/<page>`, since 3F1, #6456: until 3F10 a page not yet built
listed its settings, each opening today's page, and #7573 took that list out; Notifications and Chat built 2026-12-09, #7444; Chapter profile,
Semester, Roles and permissions, and Members and invites built 2026-12-10, #7446 to #7448; Linked
apps, Frapp Intelligence and Account built 2026-12-10, #7445, where today's `/preferences?section=apps`
and `?section=account`, the addresses Google Calendar's, Discord's and Link a sign-in method's
returns come back to, are served from the new pages with the switch on (`PREFERENCES_RETURNS`) so the
handshake finishes there; each page's
own pages opening inside the window, where a link lands with `?view=` and, for a tier or a role,
`&item=<id>`; Chapter › Chat, the first feature page, 2026-12-10, #7449, at `/settings/chapter/chat?tab=`
with `&view=reports` for the report queue and, since 3H step 5 (#7697), `&view=discord-import` for Discord import; Calendar, Meetings, Resources, Points and hours, Recruitment,
chapter Frapp Intelligence, Plan and billing, Logs, and Reports and data built 2026-12-10, #7450 to #7452,
a tool or list each opens landing with `?view=`, a report with `?item=`; and since 3F10 an old settings
link, `/settings?tab=&page=` and `/preferences?section=`, opens its page here (a Discord import's,
`tool=discord-import`, opens Chat's Discord import view, carrying its page and Discord's return; a
study zone's, `zone=`, opens its map editor on Study zones since #7713, and a Stripe return's
`checkout` Plan and billing's activation wait), while one naming a channel keeps today's page, and
one naming the ledger's member goes to that member in the Directory) and What's new (`/whats-new`,
built 2026-12-11, 3H #7693: every change under its day, with a search) is a placeholder that
says "Not built yet." until its stage builds it. An address under one the new tree serves with no
page of its own draws the new not-found page inside the shell (`x/[...missing]` and
`x/not-found.tsx`), a page on its way draws the still shape of rows under its name
(`x/loading.tsx`), and a page that throws draws the new error card (`x/error.tsx`). Appearance and the Settings window's pages are the pages there at addresses today's
app does not have: see the paragraph on such pages under
[§ Where the new tree lives](#where-the-new-tree-lives). Until 2026-12-03 a channel pressed in the list
opened the chat placeholder, and the shell, not the address, kept which channel.
Since 2026-12-03 (the Messages pilot's first slice, [#6450](https://github.com/frapplive/Frapp/issues/6450))
`/chat` and `/messages` are built: a channel opens at `/chat?channel=<id>`, a direct conversation at
`/messages?channel=<id>` (one named on `/chat`, as search names it, moves there, as today's chat
does), and the address keeps it. An open thread is in the address too (`&thread=<id>`, since the
pilot's second slice the same day), so a reload and Back reopen it. A message a link names
(`&message=<id>`, since the third slice) is gone to as its conversation opens, by today's rules
(`@repo/chat-core/jump`), and the mark then comes off the address, so a reload doesn't jump again.

The shell carries the app-wide pieces too. The one connection indicator is a symbol beside the bell,
only while something is wrong, saying what today's pill says (`connectionIndicator`). What's new
opens by itself on today's rule and markers (`decideWhatsNew`), so an entry shown in one app is not
shown again in the other, and your menu's What's new row carries a dot while one waits. Over the page, beside the sidebar, the shell carries today's three notices
on today's rules and markers, as glass bars (`frapp/shell/shell-notices.tsx`, 3H #7693): Get the
desktop app in a computer's browser, Role preview while an officer views the app as a role, and Get
the app in a phone's browser. A fourth is new: "This chapter needs a new President" with Claim
presidency, while the presidency is vacant and only for the officer who may claim it (#7517; the
phone draws it as a pill over its screens, and the rule is
[`rbac.md` § Presidency Transfer](../behavior/rbac.md#presidency-transfer)). Two pieces
wait for their stage: the channel list, the Messages count and the bell read on load and on refetch,
not live, until Stage 2 opens the realtime plumbing chat needs anyway ([#6450](https://github.com/frapplive/Frapp/issues/6450);
live since 2026-12-03, when that plumbing opened);
and web has no recording bar, because recording minutes happens on the phone (its bar comes with
the phone's shell) and today's live-meeting card belongs to the meetings family in Stage 3.

Since Stage 1 ([#6445](https://github.com/frapplive/Frapp/issues/6445)) web has one more new
route, which is not a page of the app: `/gallery`, the new tree's component gallery, showing every
component in every state, on made-up people and files. It is served only to a signed-in,
switched-on account (the proxy sends anyone signed out to sign-in, and today's app has no page at
that address, so anyone else gets a 404), no sidebar row leads to it, and it has no row in the
address table. The address walk exempts it as preview only (`NEW_TREE_PREVIEW_ONLY`, pinned to
`PREVIEW_ONLY_ROUTES` in `frapp/preview.js`), and the way-back walk names it in `NEW_TREE_OWES`
with what the flip owes. Leaving the preview from it lands on today's front door, since the same
address would be a 404 there. The flip PR decides whether it stays as an internal page.

Since 3G9 ([#7422](https://github.com/frapplive/Frapp/issues/7422)) web also has the new tree's
**public pages**, which a prospect opens with no account: a chapter's interest form at `/f/<slug>`,
the withdraw link's page at `/withdraw` and the bid confirmation at `/recruitment/confirm` (served to
every browser since #6561, below). They live
in their own route group inside `(frapp)`, `app/(frapp)/(public)/x/<route>/page.tsx`, under a layout
of their own (`app/(frapp)/(public)/x/layout.tsx`: the new tree's root and stylesheet, with no
preview gate, no app gate and no shell, and its own `error.tsx` with no shell). Being inside
`(frapp)`, the fence holds them as the new tree's. They join through `PUBLIC_ROUTES` in
`frapp/preview.js`, not `NEW_FRAPP_ROUTES`: rewritten the same way, with the cookie on, but held
ungated by `tests/proxy.spec.ts` and kept out of the shell's table and the member's address table
(`NEW_TREE_PUBLIC` in the address walk, `NEW_TREE_OWES` in the way-back walk). Until the flip only a
previewing browser sees them in the new look; signing out clears the cookie, so a tester checks
them signed in. Every prospect keeps today's `(public)` pages until the flip.

One new-tree page is **served to every browser**, cookie or not: the bid page at `/bid` (Cutover 4.3,
[#6561](https://github.com/frapplive/Frapp/issues/6561)). The API emails a prospect
`<origin>/bid#<token>` when a bid is extended, and today's app has no page there, so holding it
behind the switch would answer every real prospect with a 404. It joins through `OPEN_ROUTES` in
`frapp/preview.js`, rewritten to `/x/bid` with no condition, ungated by the proxy like the public
pages (`tests/proxy.spec.ts`), and is named in the address walk's `NEW_TREE_OPEN`. It lives in its
own route group, `app/(frapp)/(open)/x/`, whose layout is `StandaloneGate` with the switch left out
(`preview={false}`): signed out it draws as the invite card does, and signed in it reads the account
but never asks the switch, whose refusal would send a member to today's address, where nothing
answers. It draws no shell and links into none; after a yes it hands the member to the chapter's real
addresses, which the switch serves as it would anyway. A page joins `OPEN_ROUTES` only when today's
app has nothing at its address, with one exception: the paper bid's confirm at
`/recruitment/confirm` (#6561), and only that address. A yes confirmed there now saves a seat and
sends no invite email, which today's page still promised, so every real prospect gets the new page;
it stays in the public pages' route group and frame (`(public)`, no account), and the address walk
names it in `NEW_TREE_OPEN`. After Yes and a sign-in it checks the account against the seat: the
account's waiting invites (`GET /v1/invites/mine`, which now names each one's `chapter_id`) hold one
in the bid's chapter, and Move in goes on to joining; else it is the bid page's Wrong account, with
the masked address and a way to sign in with it. A sign-in through Apple or Google comes back to
the page with the seat kept in the tab (`sessionStorage`), since the Yes spent the link. The phone's
`/x/bid-confirm` makes the same check.

Since 3H step 3 ([#7695](https://github.com/frapplive/Frapp/issues/7695)) web also has pages
**outside the shell**: Start a council at `/start-council`, which a founder may open with no chapter
yet, and, since Cutover 4.2 ([#6560](https://github.com/frapplive/Frapp/issues/6560)), joining:
`/join`, the invite card, and `/welcome`, the steps after it. They live in their own route group,
`app/(frapp)/(standalone)/x/<route>/page.tsx`, under a layout (`StandaloneGate`) with the new tree's
root but not the app gate (which sends an account with no space to `/join`) and no shell; each page
draws its own window. Signed in, the gate is the preview switch, as everywhere else. Signed out it
draws on the cookie alone, reading nothing of an account, because the switch lives on the account:
the one signed-out visit that reaches a page here is an invite link, which the proxy lets through to
`/join` (`isInviteVisit`) so the invite's house shows before sign-in; every other address here signs
in first. What that public card carries is the token-scoped `POST /v1/invites/details`: faces and
initials, the sharer's first name and initial, no member's full name but the inviting officer's
(`spec/behavior/onboarding.md`). Since Cutover 4.3 ([#6561](https://github.com/frapplive/Frapp/issues/6561))
bid night is here too: `/bid-night`, the projector page a recruitment chair puts up, counts only.
Today's app has no page there, so it is also in `NEW_ADDRESS_ROUTES`, and leaving the preview, or
the address opened without the cookie, lands on Recruitment (`/rush`). Since Cutover 4.6
([#6564](https://github.com/frapplive/Frapp/issues/6564)) sign-in is here too, at `/x/sign-in`,
served at today's `/sign-in` with the cookie on (`SIGN_IN_ROUTES` in `frapp/preview.js`).
`/sign-up` stays on today's page until the flip, which sends it to sign-in: Paul dropped password
sign-up on 2026-12-17, since sign-in's Apple, Google and email code create an account too, and
accounts that have a password keep signing in with it there (`AUTH_FLIP_MAP` in
`frapp/flip-map.js`). Since the same day `/desktop-sign-in`, the browser page a desktop app's
Google or Apple sign-in ends on, is here too (`SIGN_IN_ROUTES`). `/sign-in` is a signed-out address
the proxy never gates, so it stays out of `NEW_FRAPP_ROUTES`, and a browser that has never had a member signed in keeps today's sign-in until
the flip. The other pages here join through
`NEW_FRAPP_ROUTES`, but have no line in
`SHELL_PAGES`: the way-back walk names them in `NEW_TREE_OWES`, and the address walk in
`NEW_TREE_OUTSIDE_DASHBOARD`, since today's pages are `(auth)` pages the address table doesn't walk.
The flip deletes today's `app/(auth)/start-council/` with the rest of today's council pages, and
today's join pages with theirs, or their addresses collide with these once the `/x` prefix goes.

Since Cutover 4.4 ([#6562](https://github.com/frapplive/Frapp/issues/6562)) founding a chapter is
one of them too: `/found`, which `/join`'s Start a chapter opens. Its steps (Find your chapter, the
colour, the house opening, Bring them in, the rooms lighting) are state on one page, because opening
the chapter switches the account's chapter mid-flow. Today's app has no page at `/found` (its
chapter wizard opens over chat), so without the switch, or marked for today's app, the address goes
to that wizard (`FOUND_TODAY` in `frapp/preview.js`), and the address walk names `/x/found` in
`NEW_TREE_OUTSIDE_DASHBOARD`. The flip moves `/found` out from under `/x` and deletes today's wizard
(`components/onboarding/chapter-wizard.tsx`) with the rest of today's onboarding.

**On the phone, since the shell's phone half ([#6447](https://github.com/frapplive/Frapp/issues/6447)),**
the switch shows the whole shell there too, and no tab opens today's app. The new routes are one
stack that opens on a tab navigator (`app/(app)/(frapp)/x/(tabs)/`): Chat at `/x/chat`, where the
new Frapp opens, then Calendar, Messages and Profile, on the glass tab bar with the plus. What each
holds, and who sees it, is the same section of `surfaces.md`. The shell's own pushed screens are
the chapter's page, Search and Notifications, and the pilot adds a channel's conversation
(`/x/channel`, #6851), with a thread (`/x/thread`), the channel's details (`/x/channel-details`) and its members (`/x/members`) pushed
over it, since the phone has no room for web's pane beside the conversation (#6979: a message's
thread summary opens the thread; the channel's title opens its details, #7038, a screen of their own
since #7899, with Members a row there), a search inside the
conversation (`/x/channel-search`) from the header's search and its pinned messages
(`/x/channel-pinned`) from its More (#6993), the composer plus's forms (`/x/channel-create`,
#7037 and #7090: Poll, Event and Task) over the conversation, a form a card opens
(`/x/form?channel=&message=`, its poster's Responses at `&view=responses`, #7590), New message (`/x/new-message`, #6989) from the pencil
in Messages' header and the plus's Message tile, #6720 added Appearance
(`/x/appearance`, since 3F10 a page of Settings at `/x/settings-page?page=appearance`, and the route
gone), Calendar's 3A6 an event's page (`/x/event`, #7005), 3A7 its Take / Edit
attendance (`/x/attendance`, #7006; since 2026-12-15 the event's People tab, `/x/event?id=<id>&tab=people`), 3A8 a task's page (`/x/task`, #7007) and 3A9 New event, New task and their Edit (`/x/event-new`, `/x/event-edit`, `/x/task-new`, `/x/task-edit`, #7008, which the plus's New event and New task tiles open too, and a Find a time's Schedule as `/x/event-new?schedule=<key>`, #7590, and an event's Duplicate as `/x/event-new?duplicate=<id>`, a task's as `/x/task-new?duplicate=<id>`, #7897), 3B4 a part of a meeting's posted minutes pushed from its Notes row (`/x/minutes-part?id=&part=`, #7287), 3B6 the one-page minutes editor (`/x/minutes?id=`, #7288), 3C3 Resources
(`/x/resources`, #7295, a folder pushed as `/x/resources?folder=<key>`), 3D5 and 3D6 (#7437, #7438) the
Profile tab's Edit profile (`/x/edit-profile`) and one of your service entries
(`/x/service-entry?entry=<id>`), and 3F1 (#6456) your
Settings and Chapter settings (`/x/settings`, `/x/chapter-settings`, each page at
`/x/settings-page?page=<id>`, and a list a page opens as its own screen at `&view=`: Conversations you
changed and Blocked members, 3F2, #7444; Chapter profile's, Semester's, Roles and permissions' and
Members and invites' own pages, 3F4 to 3F6, #7446 to #7448, with the tier, role, field or class one
opens at `&item=<id>`; Chapter › Chat's report queue and channel list, and a feature page's tab and
one permission's Who can at `&tab=` and `&can=`, 3F7, #7449), 3D2 to 3D4 the Directory
(`/x/directory`, #7434 to #7436) with a member's card over it (`/x/directory?member=<userId>` since 2026-12-17, when the
member's own page at `/x/member?member=` was deleted for one card, which a channel's members, who
reacted, Search's people, and a message's name, face or `@` chip open too, #7590), 3E5 Frapp Intelligence
(`/x/ask`, #7366), which the plus's ask line and Search's "Ask about…" push, and 3G7, 3G8 and 3G10
Recruitment (`/x/recruitment`, #7500, the chapter's word for it, with the chair's one-stage board), a
prospect pushed over it (`/x/prospect?prospect=<id>`, #7501) and its sign-up codes at the table
(`/x/recruitment-signups`, #7502, from the list's More); every other page was a placeholder with a
way back that said "Not built yet." _(Corrected 2026-12-18,
[#8191](https://github.com/frapplive/Frapp/issues/8191): the last placeholders were three plus
tiles. Invite now opens the Directory's Invite sheet (`/directory?new=1`), Upload Resources'
Upload, and New minutes its own pick of a meeting (`/minutes-new`, web's New minutes pane as a
pushed screen); the placeholder route `/new` and its screen are deleted.)_ What's new is its own screen (`/x/whats-new`,
`frapp/shell/whats-new-screen.tsx`, 3H #7693): every change under its day, with a search. A path
under `/x` that no screen answers draws the new tree's not-found screen (`/x/[...missing]`, one line
and Go to Chat), a screen that throws draws the new tree's error card
(`frapp/root/frapp-error.tsx`, each screen and tab in its own boundary), and while the preview
switch or the gate is still deciding the screen is the still shape of rows
(`frapp/shell/loading-screen.tsx`). The Chat tab holds the chapter's channel list under the shell's
header, and the Messages tab the member's direct conversations, as web's Messages lists them
(`frapp/chat/messages-list.tsx`, #6981); a direct conversation opens in the same `/x/channel`
screen, with the way back to Messages and its own three dots. A swipe left anywhere on the Chat tab
brings back the conversation last open, at the message that was at the top of the screen and with
its draft, as today's Chats list does (`spec/ui/mobile/screens.md` § s04, Discord's swipe between the
channel list and the open channel; [#7155](https://github.com/frapplive/Frapp/issues/7155),
`frapp/chat/swipe-to-last.tsx`). It reads today's rules (`lib/chat/swipe-to-last.ts`: the pan, its
thresholds, the touch claim, the remembered place), so the conversation is the one launch would
open, a direct message included; with reduced motion on it appears without the slide; while the pan
holds the touch, no row, heading or button under the finger also presses; and a screen reader gets
each channel row's **Return to #Brothers** action instead. The Messages tab has no swipe yet
([#7161](https://github.com/frapplive/Frapp/issues/7161)). New message
(`frapp/chat/new-message-screen.tsx`) is web's pane as a screen: who it is to, then the message, by
the same rules and words, with the draft kept for the pencil
(`@repo/chat-core/first-message`, one module for both apps); sending opens the conversation in its
place. Where each thing opens is one table,
`apps/mobile/frapp/shell/places.ts`. A link to a channel or a direct conversation tapped in a
message's words there opens `/x/channel` on it, at the message it names (`frapp/chat/message-jump.ts`,
#6993, by web's jump rules in `@repo/chat-core/jump`). An event's link or mention (a chat card's
Open event, a record pill, `/events?event=…`) opens `/x/event` on it, except one for its editor, a
day or the hours, which the new screen doesn't have yet (#7005). A task's link or mention (a chat
card's Open task, a record pill, Activity's `?task=`, `?review=` or `?extension=`, `/events?task=…`)
opens `/x/task` on it (#7007). A document's link or mention opens `/x/resource-file`, a folder's
`/x/resources`, minutes' `/x/minutes`, a member's `/x/member`, a prospect's `/x/prospect` and an album's
`/x/photo-album` (#7694), each pushed over the chat. One table decides all of these: the `frapp` rows of `@repo/validation`'s
`web-addresses.ts`, read by `frapp/chat/open-link.ts`. Every other link leaves the app as it does
today, a web page to the in-app browser and a `mailto:` to the mail app, until what it names has a
screen in the new look.

The phone's shell carries the app-wide pieces as one status mark, a round glass symbol in the new
tokens (`frapp/ui/status-mark.tsx`, gathered by `frapp/shell/status-marks.tsx`; Paul, 2026-12-15,
replacing the pills that floated over the window and hid a chat's title). The header in front draws it
with its buttons, ahead of them so none moves when it comes or goes (`frapp/ui/header.tsx`); the floating
header keeps room for it on both sides of the title pill, so the pill gives way and stays centred. A
screen with no header shows it floating in the top corner. It stands for every state there is, and wears
the most pressing one's symbol: the recording, on today's rule (`recordingBarView`), a mic for as long as
the phone records a meeting; the connection, on today's rule (`connectionIndicator`), a cloud; "This
chapter needs a new President" while the presidency is vacant and the viewer may claim it
(`frapp/shell/presidency-claim.tsx`, #7517); and Restart to update once an over-the-air update has
downloaded, on the rule today's pill reads (`lib/updates/update-ready.ts`, #7103), in the chapter's colour
like the desktop sidebar's. A second state shows as a dot in its colour on the round's edge. A press on
a lone recording opens its meeting's page and on a lone presidency opens the claim's confirm sheet; any other
press opens the states beside the mark, each on its line, the recording's and the presidency's pressable,
the update's with Dismiss and Restart. The mark's name is every state's words, and the connection is also
announced to a screen reader when it changes. In a header, an open sheet, menu or dialog covers the mark
(until 2026-12-15 the pills stayed over one, #6700); floating, it stays over them. The connection has no
dismiss, as web's has none: it covers nothing. While an officer views the chapter as a role, the Viewing
as bar stays a bar over the window, with Exit preview (`frapp/shell/role-preview-bar.tsx`, #7552), and the
mark floats under it, since the bar would cover a header's. Today's pills step aside under `/x`. A press on the recording
opens that meeting's page in the new tree, where its recorder is: the event's page, or the minutes' own
page for minutes with no event (#8045; until 2026-12-15 it opened a Recording screen of its own). Counts and the bell's dot read on load and on refetch, as
web's do, until Stage 2. What's new opens by itself, once, as the system's sheet with web's words
(`frapp/shell/whats-new-host.tsx`, #6697), inside the gate, so it decides nothing while the gate is
deciding. It shares today's decision and markers (`lib/whats-new-decision.ts`), so an entry shows
once across both apps. Today's sheet sits out under `/x`, and while the account's preview switch
is being read or is on, since that launch moves into the new Frapp. Its See all updates, like the Profile
tab's What's new row, opens the What's new screen. Not on the phone yet:
arranging the plus's tiles, which the sheet reads from the arrangement made in today's app.

Known limits until Stage 1:

- The phone's new routes sit under `(app)`, behind the sign-in gate, and today's join, Terms and
  welcome redirects still run from today's root layout for every path (`useOnboardingRedirect`,
  mounted by `apps/mobile/components/app-runtime.tsx`). Since the shell's phone half (#6447) the new
  tree has its own gate in front of its screens, which hands over to the same screens
  ([§ The new tree's gate](#the-new-trees-gate)); the legacy hook goes at the sweep. Web's root is
  its own too: [§ The new tree's own root](#the-new-trees-own-root).
- The phone opens on Chat home for a moment before the new Frapp, while it reads the switch.
- Links and notifications open today's screens wherever the new screen can't yet open what they name. On
  web an address that names a thing (a conversation, an event, a folder, a member, a settings page,
  or a "new" intent: `/events?edit=...`, `/documents?access=...`, `?new=1`) stays on today's page
  even with the switch on (`LEGACY_ADDRESS_PARAMS` in `apps/web/frapp/preview.js`); only the bare
  address opens the new page. A parameter a new page has learned leaves that list
  (`LEARNED_ADDRESS_PARAMS`): `channel`, `thread` and `message` on `/chat` and `/messages` since
  2026-12-03 (#6450; `message` with the pilot's third slice, so a copied link, a search hit and a
  notification that names a message, a thread reply's among them, open the new chat at it), and
  `new` on `/messages` (the pilot's step 2c: New message is written in the new Messages, and stays in
  the address while it is, so Back closes it), `event` and `excuse` on `/events` since 3A6 (#7005: an
  event's page and its Ask to be excused), `day` on `/events` since 2026-12-08 (#7002; corrected
  2026-12-20, #8480: the new Calendar opens Month with that day beside it in the side pane), `tab` and `part` on `/events` since 3B2 and 3B4 (#7280,
  #7287: a posted meeting's tab and a part of its minutes), `minutes` on `/events` since 3B6
  (#7288: the one-page minutes editor), `attend` on `/events` since 3A7 (#7006: Take / Edit
  attendance over the event's page), `task` since 3A8 (#7007: a task's page), and `view` and
  `whose` since 3A5 (#7004: the Tasks view, and whose tasks it shows), and `posting` since #7713 (an
  open task up for grabs, its row picked out on Whole chapter), and `duplicate` since #7897 (an
  event's Duplicate beside `new=1`, New event filled in from it, or a task's beside `new=task`). Since #7713 a parameter whose job
  another page does is sent there with the switch on (`MOVED_ADDRESS_PARAMS`): today's hour grid
  (`/events?hours=<day>`) opens that day (`day`), Google Calendar's sign-in return (`gcal`,
  `gcal_code`, `gcal_state`) goes to Linked apps, which spends the code, and the points ledger on one
  member (`/settings?member=`) opens that member in the Directory. Since #6450 chat's last ones go
  too: today's New message (`/chat?new=1`) to Messages' (`/messages?new=1`), today's chapter wizard
  (`/chat?setup=chapter`, where today's `/join` sends Start a chapter) to founding a chapter
  (`/found`), and one channel's settings (`/settings?channel=<id>`, where `/chat-admin?channel=`
  redirects) to `/chat?channel=<id>&pane=details`, the channel with its details beside it, where
  whoever may manage channels changes it; `pane=details` is a one-shot mark the conversation takes
  off the address once the details are open. The phone's `/channel-settings` hands an arrival from
  outside to the channel's details (`/x/channel-details`) the same way. Today's Activity, whose tasks
  Calendar now holds, is redirected rather than served: with the switch on, `/activity?posting=`
  goes to `/events?view=tasks&whose=chapter&posting=` (#7713), `/activity?task=` (and `?review=`,
  `?extension=`) to `/events?task=`, Everyone's and a group's (`?view=`, `?group=`) to
  `/events?view=tasks&whose=chapter`, New task (`?new=1`) to `/events?new=task`, and bare
  `/activity`, a feed item (`?item=`) among it, to `/events?view=tasks`; without it, or marked for
  today's app, `/events?task=` and `/events?view=tasks` go back to Activity
  (`movedActivityRedirects`). On the phone an arrival at today's `activity` route hands off the same
  way (`activityHandoff` in `apps/mobile/lib/links/link-arrival.ts`): a posting to Calendar's Tasks
  with its row picked out, a feed item to Tasks, and New task to New task.
  `folder` on `/documents` since 2026-12-08 (#7294: Resources stands in that folder), and
  `document` since 3C7 (#7299: the file opens in the new viewer), and `panel` and `access` since
  3C6 and 3C9 (#7298, #7301: Upload over a place, and a folder's or a file's Who can see, open in the
  new page; today's `panel=import` opens plain Resources there), and `type` and `new` since 3C13
  (#7305: today's Minutes view, `type=minutes`, stands in the Minutes folder's one dated list, and
  New's Upload, `new=1`, is replaced by Upload over the place), and New minutes (`new=minutes`, which
  `/meetings?new=1` also reaches) opens Resources' New minutes pane since #7713. Today's
  `/backwork?panel=` goes to the panel's new home with the switch on since #7713 (`BACKWORK_PANELS`):
  the clean-up list to the Backwork view's own (`/documents?view=backwork&panel=cleanup`), and the
  single-file Upload to `/backwork/upload`, which takes any file the sheet took since #7835. On the phone an
  arrival from outside at today's `documents` (with `type=minutes` or none) or `minutes` route hands
  off to the new Resources the way Calendar's routes do (`documentsHandoff` in
  `apps/mobile/lib/links/link-arrival.ts`).
  `prospect` on `/rush` since 3G3 (#7474: Recruitment opens that prospect beside its board or
  list), and `view` since #7713 (today's Follow up, `view=follow-up`, turns on Recruitment's Follow-up
  filter; New's mark, `new`, which nothing read or minted, lands on Recruitment).
  `tab`, `member` and `sort` on `/members` since 3D2 to 3D4 (#7434 to #7436: the Directory's
  Actives, Alumni or Invited list, a member's card open over it (beside it until 2026-12-17), and its sort), and New's mark (`new`)
  since 3D7 (#7439), which opens nothing on either Directory and nothing mints there.
  `open` and `new` on `/profile` since 3D7 (#7439): your Profile opens on Points
  (`open=points`), or on Hours' Service or Study view (`open=service|study`), with Log hours
  for New's `open=service&new=1`; today's `/points`, `/service` and `/study` already redirect
  there, so with the switch on they land on the tab. On the phone the Profile tab reads the same
  `open` and `new` (`profilePath`), and New's Log hours and Study open it.
  Nothing stays on today's chat any more (#6450): `/chat?new=1` and the chapter wizard's
  return (`setup`) go where the paragraph above says. The
  new shell's bell opens the bare page a thing lives on for the same reason, except a chat notice,
  which since that slice opens its conversation at the message it is about, and event, task,
  open-task posting and minutes notices, which open their own page (`/events?event=<id>`,
  `/events?task=<id>`, `/events?view=tasks&whose=chapter&posting=<id>`).
  Changed in #8378 by google-labs-stitch[bot], 2026-12-19.
  Since 3D7 (#7439), on both apps (`notificationTarget` in
  `@repo/hooks`), a new member's notice opens their card over the Directory when the roster holds them (the
  Directory for one who only asked to join, or where the roster isn't read, as in the desktop
  app's system notices), and a points or service hours notice opens your Profile on Points or
  Hours. Its search opened the
  bare page too until 2026-12-03; since then it opens a conversation at its own address. Each screen's stage maps
  its links when it lands and empties its list.
- Every signed-in member's app reads the switch once a session (`GET /v1/users/me/new-frapp`, cached
  for the session), production included, where it always answers off. The same code runs everywhere,
  as staging and production share one system; the read goes at the flip.

## Seeing the phone layout in a browser

Expo's web build renders the new tree, and the shell draws at iPhone size in Chromium (checked on
2026-12-01, and the whole shell on 2026-12-03). The real `/chat` sits behind the sign-in gate, so
it needs a signed-in account against a running API. On the local stack (a cloud sandbox's, `docs/internal/environment/CLOUD_SANDBOX.md`, or a laptop's):

1. `apps/mobile/.env.local` exists with the local Supabase URL and anon key, the API's address and
   `EXPO_PUBLIC_WEB_SECURE_STORE=1`. A cloud sandbox's bring-up writes it; on a laptop write it by
   hand ([`demo-data.md` § Mobile setup](../../docs/guides/demo-data.md#mobile-setup) has the four
   lines). Without that flag the web build keeps no session and every route goes back to `/sign-in`.
   Expo inlines these values when it bundles, so the file comes first.
2. The API is running: `npm run start:dev -w apps/api`.
3. From `apps/mobile`: `npx expo start --web --port 3002 --clear`. Port 3002 because the API's local
   CORS list names `http://localhost:3002` and nothing else for Expo
   (`apps/api/src/interface/http/cors.options.ts`), so open it as `http://localhost:3002`, not by IP,
   in Chromium at phone size. Give the first bundle a minute.
4. Sign in as the seeded demo account ([`demo-data.md`](../../docs/guides/demo-data.md)). The app
   opens on Chat.

`npx expo export --platform web` from `apps/mobile` also builds the new tree (about two minutes),
which proves it bundles, but nothing in this repo serves the exported `dist/` folder, and a server
on any other port is refused by the API's CORS list. Use the dev server above to look at a screen.

Glass is CSS `backdrop-filter` there, not the phone's blur, and native-only modules are absent, so a
browser render answers layout, order and words, not feel. The review checklist's phone step uses it
where a device can't run. Running Expo web leaves two generated files that break
`npm run check-types -w apps/mobile` until they are deleted
([`demo-data.md`](../../docs/guides/demo-data.md), "Running Expo web breaks `check-types` afterwards").

Two things a browser render does that a phone doesn't (seen 2026-12-03):

- A pushed screen shows no wash, and a tab does. Every `Wash` names its SVG gradients the same, and
  a browser resolves a name to the first one in the page, which belongs to the tab hidden under the
  pushed screen; that is the likely cause, and it has not been compared on a device.
- Expo's warning toast (`#error-toast`) sits over the tab bar and takes its presses. Hide it before
  pressing a tab from a script.

## How the flip moves routes

Stage 5 is two PRs and then one migration, once every screen is in the new tree: the flip PR moves
everyone over, and the sweep PR right after it deletes everything legacy (the epic: "one flip PR
moves everyone over; the next PR deletes everything legacy"). Two PRs keep the flip small enough to
review and to revert. This section owns the sequence.

_Corrected 2026-12-01 (audit of Stage 0, #6440): this section first described one PR that also
deleted every legacy component and the Signet theme, and a migration that dropped only the table._

### The flip PR

Merged in [#6460](https://github.com/frapplive/Frapp/issues/6460) on 2026-12-17. Its steps are kept
below because the flip maps and their specs cite them; they record what the PR did, not work still
owed.

On Paul's go. Everything that decides which app a member gets changes here, and nothing else:

1. Each route moves out from under `x/`: web `app/(frapp)/x/<route>` to `app/(frapp)/<route>`, and
   the public pages' `app/(frapp)/(public)/x/<route>` to `app/(frapp)/(public)/<route>` (their
   legacy files are today's `app/(public)/f`, `app/(public)/withdraw` and
   `app/(auth)/recruitment/confirm`), and the bid page's `app/(frapp)/(open)/x/bid` to
   `app/(frapp)/(open)/bid` (no legacy file: `OPEN_ROUTES`' rewrite goes with the rest); phone `app/(app)/(frapp)/x/<route>` to `app/(app)/<route>` or
   its tab.
2. The legacy route file at each of those addresses goes in this PR, because two pages can't answer
   one address: on web the legacy page under `app/` with its own `layout.tsx` and `loading.tsx`, on
   the phone the screen file the new one takes the place of. Only the route files go; the components
   they drew wait for the sweep. A legacy address whose job now lives at another address gets a
   redirect to it. A legacy screen the new app has no page for loses its route here as well, so no
   member is left on the legacy shell: the epic names Dues, deleted at the flip and rebuilt in the
   new look when dues returns after the beta. Each member route's home or redirect (web
   `app/(dashboard)` and `/check-in`, the phone's `app/(app)` outside `(frapp)`) is in the flip maps,
   `apps/web/frapp/flip-map.js` and `apps/mobile/frapp/flip-map.ts` (#7698), which this PR reads;
   their specs walk every route there, and the PR can't land while either map's `STILL_BUILDING`
   lists a route or its `STILL_OWED` an address today's page still answers, or a job its new page
   lacks (`lacks`; managing a posting, #7840, was the last, built 2026-12-16). The web map's `by` rules
   are the finer redirects `preview.js` holds behind the switch today, which step 3 deletes. Since
   Cutover 4.6 (#6564) each map also has an `AUTH_FLIP_MAP` for the signed-out pages (web `(auth)`
   other than `/check-in`, the phone's `(auth)`), and the PR can't land while web's
   `AUTH_STILL_BUILDING` lists one either (none since 2026-12-17: `/sign-up` redirects to sign-in,
   Paul having dropped password sign-up, and `/desktop-sign-in` is drawn; `/no-access` redirects to the app's first page, where the gate
   draws it, since #6459). The maps don't cover `(public)` and `/dashboard`,
   which `PUBLIC_ROUTES` owns.
3. The preview machinery goes, since it would now misroute everyone: the rewrites and redirects in
   `apps/web/frapp/preview.js` and their use in `next.config.js`, the `frapp_new` cookie, the `x/`
   gates (web's `PreviewGate`, `NewFrappPrefetch`'s preview check, and the phone's `x/_layout.tsx`), the switch rows on both apps, the
   first-time notice on both apps (`NewFrappNotice`, `useNewFrappNotice`, `NEW_FRAPP_ROW_WORDS`,
   `NEW_FRAPP_NOTICE_WORDS`, and the phone `WhatsNewHost`'s wait behind it), the way back in
   Settings (`PREVIEW_WORDS.previousLook`), the phone's launch redirect and its memory of the look,
   the push runtime's `newFrappTargetOf` (its screens become the targets themselves), both apps'
   read of the switch (`withNewLookDefault`), and this page's switch section. The notice names the way
   back, which this step removes, so it can't outlive it.
4. The flip PR writes the What's new line; nothing behind the switch does before it. The default flip
   (#8023) adds none either: its one announcement is the one-time notice, in the words Paul approved.

The flip PR leaves the API route and the table alone: phone builds already installed still read
`GET /v1/users/me/new-frapp` at launch.

### The sweep PR

The next PR, opened once the flip is merged and staging serves the new app to everyone. Before it can
delete `components/`, four things that still run from legacy folders move or are rebuilt: the phone's
`AppRuntime` and the `lib/` modules only it reaches (moved into `frapp/` or a package, not deleted), the
other root pieces listed under [§ The new tree's own root](#the-new-trees-own-root), the web route walks in
`apps/web/components/layout/`, and the live code that still writes to the legacy toast store
(`lib/chat/chat-provider.tsx`, `lib/chat/use-chat-channel.ts`, `lib/realtime/use-own-status.ts`,
`lib/backwork-bulk/*`), so `frapp/root/toast-bridge.tsx` can go.

5. Every legacy file nothing routes to any more: the legacy components, hooks and `lib/` modules on
   both apps, the Signet theme and its tokens in `@repo/theme`, the legacy specs, the Signet name in
   code, and the features the cutover removes (the epic names Groups: its screens and API here, its
   tables after that API is live, by the rule in step 7). The Signet theme goes only once nothing
   outside the app reads it. Checked 2026-12-01 with
   `git grep -l -E "@repo/theme/(signet|tailwind)" -- apps/landing apps/desktop`: the marketing site
   and two of the desktop app's specs drew from it then. Checked again 2026-12-09: neither does now,
   since the site moved to the new look's `frapp.css` (#6138). What still reads the theme from
   outside the app is `packages/theme`'s own specs, which hold `signet.css` to the web app and
   `packages/theme/src/signet.spec.ts` to the page it reads
   (`spec/ui/design-system/foundations.md`); the sweep deletes them with the theme. The two legacy
   component folders' ignore entries in `.jscpd.json` go with the folders
   ([`quality-gates.md` § jscpd](../../docs/ci-cd/quality-gates.md#jscpd--duplicate-detection)). The spec pages and sections
   the sweep deletes or rewrites are listed on
   [#6461](https://github.com/frapplive/Frapp/issues/6461#issuecomment-7325261357), and each legacy
   page says the same at its own top.
6. The API stops reading `public.new_frapp_preview`: `GET` and `PUT /v1/users/me/new-frapp` and what
   is behind them are removed, along with the `new_frapp_preview` section in `BootstrapService` (and
   `BootstrapModule`'s import of `NewFrappPreviewModule`), the `new_frapp_preview` field on
   `BootstrapDto` (regenerating `apps/api/openapi.json` and `packages/api-sdk/src/types.ts`), and
   the `/v1/users/me/new-frapp` → `new_frapp_preview` mapping in `@repo/api-sdk`'s first-screen
   batcher (`packages/api-sdk/src/first-screen-batch.ts`). `npm run check:api-breaking:shipped`
   decides whether a phone build still installed needs the `GET` kept for now; if it does, the route
   stays and answers `{ allowed: false, on: false, notice_seen: true }` without touching the table.

### Dropping the table

7. Last, in its own PR, after the sweep's API is live on staging and production: a forward migration
   drops trigger `users_drop_new_frapp_preview` on `public.users`, then function
   `public.new_frapp_preview_drop_for_deleted_user()`, then table `public.new_frapp_preview`, in that
   order (the SQL is under Rollback in
   [`20261201024318_new_frapp_preview.md`](../../docs/ops/database/migrations/20261201024318_new_frapp_preview.md)).
   Dropping only the table succeeds and leaves the trigger on `users`: its function deletes from the
   table, so the next account deletion (`anonymize_user` sets `deleted_at`) fails with
   `relation "public.new_frapp_preview" does not exist`. It is its own PR because a merge to `main`
   applies migrations before it deploys the API
   ([`promotion.md` § How migrations reach each environment](../../docs/ops/database/promotion.md#how-migrations-reach-each-environment)),
   and the API before the sweep reads the table on every `GET`, which answers 500 without it.
