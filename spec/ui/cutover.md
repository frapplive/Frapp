# The UI cutover: paths, the preview switch, the fence and the flip

The whole app is being rebuilt in a new look on `main`, in a fenced new tree, and switched over for
everyone in one flip PR (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). This page owns
the mechanics: where the new tree lives, how an account previews it, what keeps it apart from legacy,
and how the flip moves it into place. Why and in what order is the `ui-cutover` skill
(`.claude/skills/ui-cutover/SKILL.md`); what the new look is, the reference boards
(`spec/ui/reference/`). Written by Stage 0 ([#6443](https://github.com/frapplive/Frapp/issues/6443)).

## Where the new tree lives

| | Web (`apps/web`) | Phone (`apps/mobile`) |
| --- | --- | --- |
| Screens, shell, components | `frapp/` | `frapp/` |
| Routes | `app/(frapp)/x/<route>/page.tsx` | `app/(app)/(frapp)/x/<route>.tsx` |
| Tokens | `frapp/frapp.css` (Tailwind 4, every class `fr:`-prefixed) | `frapp/theme.ts` |
| What a member's address bar or link shows | `/<route>`, the same as today | `/x/<route>` inside the app |

Every new route sits under the `/x` prefix, so the new tree and legacy can both serve `/messages` until
the flip. On web the prefix never shows: a switched-on browser asking for `/messages` is served
`/x/messages` (a rewrite in `next.config.js`, from `frapp/preview.js`), and anyone typing `/x/...` without
the switch is sent to the plain path. The phone's routes are internal, so `/x/...` is used directly.

A route joins the new tree by adding its page under `x/` on both apps and its path to
`NEW_FRAPP_ROUTES` in `apps/web/frapp/preview.js`. On the phone it joins the shell's tabs
(`apps/mobile/frapp/shell/frapp-shell.tsx`) or is pushed from a new screen.

## The preview switch

Only an account on the allowlist can see the switch or turn it on. Everyone else sees today's app,
with no switch anywhere, and the API answers `403 new_frapp.not_allowed` to a write.

- **The allowlist** is the table `public.new_frapp_preview`: a row puts an account on it, and its
  `switched_on` is that account's switch. RLS is on with no policy, so no client reads or writes it; the
  API does, through the service role, at `GET` and `PUT /v1/users/me/new-frapp` (`{ allowed, on }`).
  Nothing in the app adds a row. Production gets none. A deleted account's row goes with it.
- **Turning it on, web:** the account menu (your name at the foot of the sidebar) shows **New Frapp**
  to an allowlisted account. Pressing it turns the switch on and opens `/messages` in the new app. The
  new sidebar's **Back to the current Frapp** turns it off.
- **Turning it on, phone:** You shows **New Frapp** under Settings to an allowlisted account. Pressing
  it turns the switch on and opens the new Messages. **Current Frapp** at the top of the new Messages
  turns it off. While it is on, the app opens in the new Frapp when it would have opened on Chat home;
  a notification or a link still opens the screen it names.
- **The API is the truth.** Web keeps a `frapp_new` cookie only so the server can pick the tree before
  the page loads; the new tree's gate draws nothing until the API says the switch is on, and if it is
  off, the account isn't allowed or the read fails, clears the cookie and reloads the same address in
  today's app. Signing out clears the cookie too. The phone reads the API at launch.

### Adding an account on staging

Paul names the accounts. Run in the staging project's SQL editor (Supabase, staging only), with the
account's sign-in email:

```sql
insert into public.new_frapp_preview (user_id)
select id from public.users where email = '<their sign-in email>'
on conflict (user_id) do nothing;
```

To check it took: `select u.email, p.switched_on from public.new_frapp_preview p join public.users u on u.id = p.user_id;`
lists every allowlisted account. The account then sees
**New Frapp** after a reload on web, or after reopening the app on the phone. To take an account off:
`delete from public.new_frapp_preview where user_id = (select id from public.users where email = '...');`.

## The fence

The new tree never imports legacy UI, and draws from its own tokens only, so the flip can delete legacy
whole and the new look can't drift one unnamed value at a time. Three checks in CI hold that. This
section is the one statement of what each catches and what it leaves alone; the rules, their tests and
the `ui-cutover` skill point here instead of restating it. The real tree gives the checks almost
nothing to catch, so each has a standing proof: a probe per line below, in the test named beside it.

Legacy keeps its own rules. Nothing here applies outside the new tree.

### Imports

Two dependency-cruiser rules in `scripts/dependency-cruiser.cjs`, run by `npm run check:dep-cruiser`.
`npm run check:dep-cruiser:rules` proves each line.

**Checked:** every file under `frapp/` or a route group named `(frapp)`, in `apps/web` and
`apps/mobile`. Only a test is exempt, by its filename (`*.spec.*`, `*.test.*`, `*.e2e-spec.*`): a spec
never ships, so it may reach across to set a test up. A `*.config.ts` or a helper under `test/` inside
the new tree is checked like any other file, because a shipped file can import it.

**Fenced** (`new-ui-no-legacy`, a direct import):

- Web: the app's own `components/`, `lib/` and `hooks/`, everything under `app/` outside a `(frapp)`
  group, and the root `tailwind.config.*`.
- Phone: `components/`, everything under `app/` outside a `(frapp)` group, and the look modules in
  `lib/`: `theme`, `navigation-theme`, `glass-paint`, `surfaces`, `chapter-branding`,
  `activity/badge-hue`, `tasks/status-hue` and `onboarding/step-fade`. Each holds or hands out the
  legacy theme's colours, sizes or motion.
- Both: all of `@repo/theme`, except `src/tokens.ts` and `src/frapp.css`, the new tree's tokens and the
  stylesheet generated from them ([#6444](https://github.com/frapplive/Frapp/issues/6444)). Another
  module of that package crosses only by being added to that list on purpose.

**Fenced through a chain** (`new-ui-no-legacy-reachable`): nothing in the app's own fenced list above
may be reachable from the new tree through any chain of imports. This is what stops an open module
carrying legacy across. The phone's `lib/events/use-event-menu` is open by its path, but it imports
three legacy components, so a new screen that imports it fails. The failure names the two ends of the
chain, the new-tree file and the legacy module, not the import between them.

**Open:**

- The phone's other `lib/` modules: the plumbing a screen must go through (the API client, the auth
  session, the Expo Go isolation modules) and any other that leads to nothing fenced. On 2026-12-01,
  36 of its 333 modules led to a legacy component or the legacy theme (half of `lib/tasks/` among
  them); the chain rule closes those until what a new screen needs is moved out of them.
- Every package other than `@repo/theme`: `@repo/hooks`, `api-sdk`, `validation`, `formatting`,
  `color`, `chat-core`, `observability`, `org-archetypes`, and `@repo/chapter-theme` (the accent
  engine: logic, not look). And anything from npm.

**Not caught:**

- What a shared package reaches inside `packages/`. `@repo/hooks` reads the legacy theme today (its
  `member-avatar-color` and `chapter-identity` read legacy tokens, and two more modules take glyph
  names from it), so a new screen that calls those draws legacy values with both rules green, and the
  flip can't delete `@repo/theme` until that is undone. The chain rule can't be limited to the modules
  it passes through, so it stops at the app's own legacy until the packages are clean.
- A phone `lib/` module that imports `@repo/theme` and nothing else fenced, for the same reason. The
  three that exist are in the list above; a new one is caught only once it is named there.
- Anything that isn't an import: a value handed over in props, a route named in a string. CSS has its
  own check, below.

### Tokens

The new tree's lint: `packages/eslint-config/ui-rules.js`, applied to the new tree's paths by each
app's ESLint config, with `eslint-plugin-better-tailwindcss` on web. `npm run check:ui-rules` proves
each line fires in the new tree and not in legacy, and that each legal form stays legal. A spec in the
new tree (`*.spec.*`, `*.test.*`) draws nothing a member sees: it is held to the class check on web and
to none of the other token rules.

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

**Web leaves alone,** each on purpose:

- The spacing scale. `fr:w-67`, `fr:p-2.5` and `fr:gap-3` are multiples of the sheet's one `--spacing`
  step, so every number is a class the sheet defines. Lint can't tell a size the board drew from one
  it didn't; naming sizes is the token sheet's job, and review's until it does.
- Border, outline and ring widths, fractions (`fr:w-1/2`), grid columns and line clamps: layout
  arithmetic, not values of the look.
- A bracketed variant (`fr:data-[state=open]:...`): it selects, it doesn't style. That includes an
  arbitrary breakpoint (`fr:min-[900px]:...`), which is a size nobody named; review catches it.
- A style object held in a constant and passed as `style={x}`, and a number passed as a call's argument
  (`Math.max(h, 40)`): the rule reads what is written in the `style` attribute itself.
- A class that reaches the page some other way than a `className`: `classList`, a prop by another
  name, a class constant imported under a new name.

**Phone catches,** everywhere in the new tree but `frapp/theme.ts`, the token sheet (it stops being
exempt when #6444 moves the tokens to `@repo/theme`):

- A raw colour in any string, as on web.
- Any string or template under a key ending in `color` or `Color`, or a prop so named: `"white"`,
  `"transparent"`, `` `#${hex}` ``. A read of a token (`color.pane`, `accent.text`) is legal.
- A number written under a size key: a radius, a margin, a padding or a gap in any of their forms,
  `width`, `height` and their `min` and `max`, `top`, `right`, `bottom`, `left`, `start`, `end`, `inset`
  and its sides, `fontSize`, `lineHeight` and `letterSpacing`. Written means the value itself, an arm of
  a conditional or of `&&`, `||`, `??`, an operand of arithmetic (`space[3] + 2`), or under a minus
  sign. Legal: `0`, a percentage (a string), and every read of a token, whose index or argument may be
  a literal: `space[2]`, `space[2.5]`, `size.row`, `radius.pane`, `...text("body", "bold")`,
  `...elevation("float")`.
- A key however it is written: `gap`, `"gap"`, `["gap"]`.
- `fontWeight` at all, and a string under `fontFamily`. Android ignores a weight on a static face, so
  the family carries it, and the theme's `text()` picks the family.

**Phone leaves alone,** each on purpose:

- `flex`, `opacity`, `zIndex`, `aspectRatio` and border widths: ratios, layers and hairlines, where
  `StyleSheet.hairlineWidth` or `1` is the whole scale.
- A number passed as a prop (`size={22}` on an icon, `hitSlop`) or as a call's argument
  (`Math.max(insets.bottom, 12)`): a prop is not a style key, and no list says which props are sizes.
  Review catches these.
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
  `@import` of `tailwindcss/theme.css`, `tailwindcss/utilities.css` or `@repo/theme/frapp.css`, an
  `@source` path inside the new tree, and `@theme` (Stage 0's tokens, until #6444 moves them).
- Everything else in it fails: any other `@import`, `@config`, `@plugin`, an `@source` that leaves the
  new tree, `@utility`, `@custom-variant`, `@media` and every other at-rule, and a style rule written
  by hand. One is added to the check's list on purpose, with its reason.

Not checked: the values inside `@theme`, which is where a value is written, and
`@repo/theme/frapp.css`, which is generated from the tokens.

## What the switch shows in Stage 0

The empty shell: on web the glass sidebar (Messages, Calendar, Resources, More) beside an empty
Messages pane; on the phone the glass tab bar (Chat, Calendar, Messages, Profile) under an empty
Messages pane. Messages is the only new route. The other sidebar rows and tabs open today's screens
until their stage builds them.

Known limits until Stage 1:

- On web the root layout (its stylesheet, connection pill, toaster and providers) is still legacy and
  wraps the new tree. Stage 1 gives the new tree its own root.
- The phone opens on Chat home for a moment before the new Frapp, while it reads the switch.
- Links and notifications open today's screens, because no new screen they could name exists yet. On
  web an address that names a conversation or a "new message" (`/messages?channel=...`, `?new=1`)
  stays on today's Messages page even with the switch on (`LEGACY_ADDRESS_PARAMS` in
  `apps/web/frapp/preview.js`); only the bare `/messages` opens the new pane. Each screen's stage maps
  its links when it lands and empties that list.
- Every signed-in member's app reads the switch once a session (`GET /v1/users/me/new-frapp`, cached
  for the session), production included, where it always answers off. The same code runs everywhere,
  as staging and production share one system; the read goes at the flip.

## Seeing the phone layout in a browser

Expo web renders the new tree: `npx expo export --platform web` from `apps/mobile` builds it (about two
minutes), and the shell draws at iPhone size in Chromium (checked on 2026-12-01, Stage 0). The real
`/x/messages` sits behind the auth gate, so a browser render needs a signed-in session against a running
API (the cloud sandbox's local stack, `docs/internal/environment/CLOUD_SANDBOX.md`). Glass is CSS
`backdrop-filter` there, not the phone's blur, and native-only modules are absent, so a browser render
answers layout, order and words, not feel. The review checklist's phone step uses it where a device
can't run.

## How the flip moves routes

The flip is one PR, at Stage 5, once every screen is in the new tree:

1. Each route moves out from under `x/`: web `app/(frapp)/x/<route>` to `app/(frapp)/<route>`, phone
   `app/(app)/(frapp)/x/<route>` to `app/(app)/<route>` or its tab.
2. The legacy route it replaces is deleted in the same PR, with every legacy component and the Signet
   theme nothing imports any more.
3. The rewrites and redirects in `apps/web/frapp/preview.js`, the cookie, the switch rows, the launch
   redirect, the `x/` gates and this page's switch section go.
4. A forward migration drops `public.new_frapp_preview`
   (`docs/ops/database/migrations/20261201024318_new_frapp_preview.md`).
5. The flip PR writes the What's new line; nothing behind the switch does before it.
