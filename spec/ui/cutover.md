# The UI cutover: where the new tree lives, the fence and the sweep

The whole app was rebuilt in a new look on `main`, in a fenced new tree, and switched over for
everyone in one flip PR (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). This page owns
the mechanics that are still true: where the new tree lives, what keeps it apart from legacy, and the
sweep that deletes legacy. Why and in what order is the `ui-cutover` skill
(`.claude/skills/ui-cutover/SKILL.md`); what the new look is, the reference boards
(`spec/ui/reference/`).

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
a page `SHELL_PAGES` doesn't name (`apps/web/components/layout/every-page-has-a-way-back.spec.ts`,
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
- Phone: `app/_layout.tsx` mounts the legacy launch cover, the update prompt (`ClientPolicyGate`),
  the root error screen, the Signet theme provider and navigation theme, a second font loader, and
  gorhom's sheet provider and the legacy item menu (both unused by the new tree).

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
| A chapter's space, on a council's own page     | The app's first page (`/chapters`, #7695)                                 | No council page exists on the phone (web only: Paul, 2026-12-11, #6458) |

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
section is the one statement of what each catches and what it leaves alone; the rules, their tests and
the `ui-cutover` skill point here instead of restating it. The real tree gives the checks almost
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
  `lib/`: `theme`, `navigation-theme`, `glass-paint`, `surfaces`, `chapter-branding`,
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
review and to revert. This section owns the sequence; the `ui-cutover` skill links here.

_Corrected 2026-12-01 (audit of Stage 0, #6440): this section first described one PR that also
deleted every legacy component and the Signet theme, and a migration that dropped only the table._

### The flip PR

Merged in [#6460](https://github.com/frapplive/Frapp/issues/6460) on 2026-12-17, on Paul's go
(steps 1 to 4). It moved every route out from under `x/`, deleted the legacy route file at each
address, added the two flip maps for every old address, and removed the preview machinery: the
rewrites, the cookie, the `x/` gates, the switch rows, the first-time notice and the way back. It left
the API route and the table alone, because phone builds already installed still read
`GET /v1/users/me/new-frapp` at launch. The PR itself has the detail.

### The sweep PR

The next PR, opened once the flip is merged and staging serves the new app to everyone. Before it can
delete `components/`, three things that still run from legacy folders move or are rebuilt: the roots
listed under [§ The new tree's own root](#the-new-trees-own-root), the web route walks in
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
