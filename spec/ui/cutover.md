# The UI cutover: paths, the preview switch, the fence and the flip

The whole app is being rebuilt in a new look on `main`, in a fenced new tree, and switched over for
everyone in one flip PR (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). This page owns
the mechanics: where the new tree lives, how an account previews it, what keeps it apart from legacy,
and how the flip and the sweep after it move it into place. Why and in what order is the `ui-cutover` skill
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
with no switch anywhere, and the API refuses to turn it on for them (`403 new_frapp.not_allowed`).
Turning it off for an account with no row changes nothing and answers `{ allowed: false, on: false }`,
the same as a read.

- **The allowlist** is the table `public.new_frapp_preview`: a row puts an account on it, and its
  `switched_on` is that account's switch. RLS is on with no policy, so no client reads or writes it; the
  API does, through the service role, at `GET` and `PUT /v1/users/me/new-frapp` (`{ allowed, on }`).
  Nothing in the app adds a row. Production gets none. A deleted account's row goes with it.
- **Turning it on, web:** the account menu (your name at the foot of the sidebar) shows **New Frapp**
  to an allowlisted account. Pressing it turns the switch on and opens `/messages` in the new app. The
  new sidebar's **Back to the current Frapp** turns it off.
- **Turning it on, phone:** You shows **New Frapp** under Settings to an allowlisted account. Pressing
  it turns the switch on and opens the new Messages. **Current Frapp** at the top of the new Messages
  turns it off. While it is on, the app opens in the new Frapp when it would have opened on Chat home,
  if the switch is read within the launch window (10 seconds from app start, the same window as the
  jump to the last channel); a notification or a link still opens the screen it names. The new Frapp
  opens over today's tabs, so back from the new Messages lands on them.
- **The API is the truth.** Web keeps a `frapp_new` cookie only so the server can pick the tree before
  the page loads; the new tree's gate draws nothing until the API says the switch is on, and if it is
  off, the account isn't allowed or the read fails, clears the cookie and reloads the same address in
  today's app. It reloads once a tab at most, and only when it can see the cookie is gone; a cookie
  it can't clear (set by hand with another path or domain) is left by an address no rewrite takes,
  the same address with `frapp_new=0` in its query. That key keeps any address on today's app,
  whatever the cookie says (`CURRENT_APP_PARAM` in `apps/web/frapp/preview.js`). A switch write that
  fails says so in plain words on both apps, and the app reads the switch again. Signing out clears
  the cookie too. The phone reads the API at launch.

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

### Adding an account on the local stack

"Staging only" above is about hosted projects: production gets no rows. A laptop's or a cloud
sandbox's own Supabase stack has none either (the migration writes no rows and the demo seed adds
none), so a seeded demo account sees no switch until it has a row. Run the same insert against the
local database, with the demo account's sign-in email
([`docs/guides/demo-data.md`](../../docs/guides/demo-data.md)):

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "insert into public.new_frapp_preview (user_id) select id from public.users where email = '<the demo account's sign-in email>' on conflict (user_id) do nothing;"
```

That address is the local stack's database, the one `scripts/db-restore-rehearsal.sh` uses. A row
alone leaves the switch off, so `/x/messages` still sends the account back to today's app: reload,
then press **New Frapp** (the account menu on web, You on the phone build) to turn it on. A stack
that is reset or reseeded from scratch loses the row.

## The fence

The new tree never imports legacy UI, and draws from its own tokens only. Both are checked by CI:

- **Imports:** dependency-cruiser's `new-ui-no-legacy` (`scripts/dependency-cruiser.cjs`, run by
  `npm run check:dep-cruiser`). From `frapp/` or any `(frapp)` route group, nothing in the app's own
  `components/` or legacy `app/`, nothing in web's `lib/` or `hooks/`, not the phone's theme modules
  (`lib/theme`, `lib/navigation-theme`), and
  not the Signet theme in `@repo/theme`. The phone's other `lib/` modules (the API client, the auth
  session, the Expo Go isolation modules) stay open. Shared data and logic packages stay open. Tests may
  reach across. `npm run check:dep-cruiser:rules` proves the rule fires.
- **Tokens:** the new tree's lint (`packages/eslint-config/ui-rules.js`, `NEW_TREE_FILES`). On web, no
  arbitrary Tailwind value (`fr:p-[13px]`, `fr:w-(--w)`), no raw colour (`#0b0a0d`, `rgb(...)`), and no
  class `frapp/frapp.css` doesn't define (`bg-background`, `fr:bg-red-500`), through
  `eslint-plugin-better-tailwindcss`. On the phone, no raw colour and no bare number for a radius, a
  margin, a padding, a gap or a type size outside `frapp/theme.ts`. Legacy keeps its own rules.
  `npm run check:ui-rules` proves both fire in the new tree and not in legacy.

## What the switch shows in Stage 0

The empty shell: on web the glass sidebar (Messages, Calendar, Resources, More) beside an empty
Messages pane; on the phone the glass tab bar (Chat, Calendar, Messages, Profile) under an empty
Messages pane. Messages is the only new route. The other sidebar rows and tabs open today's screens
until their stage builds them.

Known limits until Stage 1:

- On web the root layout (its stylesheet, connection pill, toaster and providers) is still legacy and
  wraps the new tree. Stage 1 gives the new tree its own root.
- On web, `/x/*` sits outside the legacy shell, so none of the gates that shell runs mount there:
  the Terms prompt, the no-access redirect, the council-route gate, the welcome flow and the chapter
  wizard (`TermsPromptGate`, `NoAccessRedirect`, `CouncilRouteGate`, `WelcomeGate` and
  `ChapterWizardGate` in `apps/web/components/layout/dashboard-shell.tsx`). The new tree's gate checks
  the preview switch and nothing else. That is harmless while the only new page is an empty pane, and
  it becomes a way round those gates the moment a page there loads member data, so the new tree must
  have its own before one does. The fence forbids importing the legacy ones. The shell brief owns it
  ([#6447](https://github.com/frapplive/Frapp/issues/6447): "gates (terms, welcome, no access), in the
  new look"). The phone is covered today: its new routes sit under `(app)`, behind the sign-in gate,
  and its join, Terms and welcome redirects run from the root layout for every path
  (`useOnboardingRedirect`, mounted by `apps/mobile/components/app-runtime.tsx`). Those are legacy
  modules, so the same brief gives the phone its own before the sweep.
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

Expo's web build renders the new tree, and the shell draws at iPhone size in Chromium (checked on
2026-12-01, Stage 0). The real `/x/messages` sits behind the sign-in gate and the preview switch, so
it needs a signed-in, switched-on account against a running API. On the local stack (a cloud
sandbox's, `docs/internal/environment/CLOUD_SANDBOX.md`, or a laptop's):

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
4. Sign in as the seeded demo account ([`demo-data.md`](../../docs/guides/demo-data.md)), give it a row ([§ Adding an account on the local stack](#adding-an-account-on-the-local-stack)),
   reload, and press **New Frapp** on You.

`npx expo export --platform web` from `apps/mobile` also builds the new tree (about two minutes),
which proves it bundles, but nothing in this repo serves the exported `dist/` folder, and a server
on any other port is refused by the API's CORS list. Use the dev server above to look at a screen.

Glass is CSS `backdrop-filter` there, not the phone's blur, and native-only modules are absent, so a
browser render answers layout, order and words, not feel. The review checklist's phone step uses it
where a device can't run. Running Expo web leaves two generated files that break
`npm run check-types -w apps/mobile` until they are deleted
([`demo-data.md`](../../docs/guides/demo-data.md), "Running Expo web breaks `check-types` afterwards").

## How the flip moves routes

Stage 5 is two PRs and then one migration, once every screen is in the new tree: the flip PR moves
everyone over, and the sweep PR right after it deletes everything legacy (the epic: "one flip PR
moves everyone over; the next PR deletes everything legacy"). Two PRs keep the flip small enough to
review and to revert. This section owns the sequence; the `ui-cutover` skill links here.

*Corrected 2026-12-01 (audit of Stage 0, #6440): this section first described one PR that also
deleted every legacy component and the Signet theme, and a migration that dropped only the table.*

### The flip PR

On Paul's go. Everything that decides which app a member gets changes here, and nothing else:

1. Each route moves out from under `x/`: web `app/(frapp)/x/<route>` to `app/(frapp)/<route>`, phone
   `app/(app)/(frapp)/x/<route>` to `app/(app)/<route>` or its tab.
2. The legacy route file at each of those addresses goes in this PR, because two pages can't answer
   one address: on web the legacy page under `app/` with its own `layout.tsx` and `loading.tsx`, on
   the phone the screen file the new one takes the place of. Only the route files go; the components
   they drew wait for the sweep. A legacy address whose job now lives at another address gets a
   redirect to it. A legacy screen the new app has no page for loses its route here as well, so no
   member is left on the legacy shell: the epic names Dues, deleted at the flip and rebuilt in the
   new look when dues returns after the beta.
3. The preview machinery goes, since it would now misroute everyone: the rewrites and redirects in
   `apps/web/frapp/preview.js` and their use in `next.config.js`, the `frapp_new` cookie, the `x/`
   gates (web's `PreviewGate`, the phone's `x/_layout.tsx`), the switch rows on both apps, the
   phone's launch redirect, both apps' read of the switch, and this page's switch section.
4. The flip PR writes the What's new line; nothing behind the switch does before it.

The flip PR leaves the API route and the table alone: phone builds already installed still read
`GET /v1/users/me/new-frapp` at launch.

### The sweep PR

The next PR, opened once the flip is merged and staging serves the new app to everyone:

5. Every legacy file nothing routes to any more: the legacy components, hooks and `lib/` modules on
   both apps, the Signet theme and its tokens in `@repo/theme`, the legacy specs, the Signet name in
   code, and the features the cutover removes (the epic names Groups: its screens and API here, its
   tables after that API is live, by the rule in step 7).
6. The API stops reading `public.new_frapp_preview`: `GET` and `PUT /v1/users/me/new-frapp` and what
   is behind them are removed. `npm run check:api-breaking:shipped` decides whether a phone build
   still installed needs the `GET` kept for now; if it does, the route stays and answers
   `{ allowed: false, on: false }` without touching the table.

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
