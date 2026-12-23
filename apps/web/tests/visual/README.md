# Dashboard browser suite

Playwright tests that drive the app's routes against a real server. The
signed-out suites run in the **required** `web-responsive-floor` job; since the
flip (#6460), when every page past sign-in became the new Frapp, whose gate draws
only an empty frame without a signed-in chapter, the layout floors run signed in with the app
walk, in the **required** `web-app-walk` job (`signed-in.ts`), and skip in
`web-responsive-floor`:

| Suite | Covers |
| --- | --- |
| `pre-auth-floor.spec.ts` | every `PRE_AUTH_ROUTES` entry at 375px, plus one guard. `web-responsive-floor` |
| `pre-auth-fit.spec.ts` | `/sign-in` fits a 1280×650 window without scrolling. `web-responsive-floor` |
| `responsive-floor.spec.ts` | every `DASHBOARD_ROUTES` entry at 375px, and a page header keeps its title at 375 and 390: the conversation, Recruitment and the Directory each show at least 64px of title (or all of it) and no header item overlaps another or runs past the edge (#6763). Signed in, `web-app-walk` |
| `document-fit.spec.ts` | no `DASHBOARD_ROUTES` entry scrolls the document, or the window that holds the shell, at 1280×420 (#4000). Signed in, `web-app-walk` |
| `nav-fit.spec.ts` | the sidebar's channel list keeps room for eight rows at 1024×768 (#5946). Signed in, `web-app-walk` |
| `holds-still.spec.ts` | nothing already drawn moves while a page loads: twelve pages opened with their API reads landing apart, judged by the browser's own layout-shift score (#7607). Signed in, `web-app-walk` |
| `composer-width.spec.ts` | the chat message box leaves the words at least 160px at 375 and in a thread's pane (#8151), and no line is cut off as the window changes width (#8605). Signed in, `web-app-walk` |
| `menu-floor.spec.ts` | a submenu opens inside a 375px screen: the Filter menu on Directory (#6350) and the account menu's Status (#6363); a right-click menu does too, and still opens at the pointer at 1440 (#6398); signed in only, so CI skips it, and its header says how to run it against the demo seed |
| `picker-scroll.spec.ts` | a picker's list takes the wheel in New event's pane and inside a dialog, where it opens above the dialog's scrim (#7685); signed in only, so CI skips it, and its header says how to run it against the demo seed |
| `settings-switch.spec.ts` | a switch between Settings pages makes no document or `_rsc` request, across the nine pages #7605 timed, and Back, Forward, a reload, a deep link and an unknown page still work (#7605); signed in only, so CI skips it, and its header says how to run it against the demo seed |

The old app's beside-chat floor (`beside-chat-floor.spec.ts`, #4033) went with
the old app's chat side panel at the flip.

| Walk | Covers |
| --- | --- |
| `app-walk.spec.ts` | signed in to the demo chapter on a disposable Supabase, the API and a production build: eighteen screens of the new look show their content, with no error and inside the app's 5 s stall line, and a sent message is there for a second browser (#8054). **Required**, in `web-app-walk` (`scripts/ci/web-walk.sh app-walk`); skips everywhere else. What it covers and what it cannot see: [`quality-gates.md` § The app walk](../../../../docs/ci-cd/quality-gates.md#the-app-walk) |
| `request-budget.spec.ts` | on the same stack, what each move asks of the network, against `scripts/request-budgets.json` (#7604). Advisory, a step of `web-app-walk`: [`quality-gates.md` § Request budgets](../../../../docs/ci-cd/quality-gates.md#request-budgets) |

`moves.ts` holds what the two walks share: the sign-in, and reading a move from the app's own timer.

The floor suites and `document-fit.spec.ts` read `routes.ts`. Add a screen
there and those specs pick it up. `nav-fit.spec.ts` measures one route, because the sidebar is the
same on every route, and `composer-width.spec.ts` measures one channel. Run the signed-in ones by hand on the cloud sandbox's stack
(the demo seeded, the API and the web app up, as either walk's header says) with
`PLAYWRIGHT_BASE_URL=http://localhost:3000 FLOOR_SIGN_IN=1 npx playwright test responsive-floor document-fit nav-fit composer-width holds-still`.

**Why a separate pre-auth floor suite and not one list.** The dashboard suite asserts each route did
*not* end up on `/sign-in` — the guard that stops a regressed
`SUPABASE_AUTH_BYPASS` from turning every one of those tests into green measurements
of the sign-in card. For a pre-auth route that assertion is backwards, so those
carry a per-route expected URL instead.

**Two things here are not covered**, and both are worth naming rather than
leaving to be discovered.

`/join` is the first. It sits in `proxy.ts`'s
protected prefixes *and* calls `getLiveSessionUser()` itself, redirecting a
sessionless harness to `/sign-in?redirectTo=/join` — so nothing here can
measure it. That needs a seeded session, which is the same piece of work the
last section of this file scopes. Measured by hand at 375px meanwhile: the
column measures 375 with a widest child of 327, the same as `/sign-in`, which
is expected — every pre-auth route, `/join` included, composes one column.

The **onboarding wizard** is the second, and it is the harder one. It is never
a route: `ChapterWizardGate` mounts it as a full-screen overlay when
`GET /v1/chapters` comes back empty and `GET /v1/invites/mine` finds no invite
waiting (one that does sends the account to `/join` instead, #5077, so a
seeded run needs an account with neither), so no `page.goto` reaches it and neither
suite can. `spec/ui/web-dashboard/README.md` asserted it held the floor for
some time on nothing at all; that claim now says what is true instead.

**The second suite pays for itself in a guard.** With more than one spec in
this directory, deleting or renaming the floor spec lets the run pass on the
survivors and exit 0 with the floor silently unmeasured
([`quality-gates.md`](../../../../docs/ci-cd/quality-gates.md)).
`pre-auth-floor.spec.ts` closes that: it reads `responsive-floor.spec.ts` off
disk and asserts both that the file exists and that `DASHBOARD_ROUTES` still
holds its exact entry count — the number lives in that assertion, so adding a
screen is a deliberate one-line edit. That is strictly stronger than the guard it replaces,
which only fired when the directory collected no tests at all.

## There used to be a snapshot suite here

`dashboard-routes.spec.ts` photographed each route at 1440×960 and compared it
to a committed PNG, running as the advisory `web-visual-regression` job. It has
been **deleted**, along with its sixteen baselines and the `test:visual` script.

The reason is the reason it was advisory in the first place. Baselines were
pinned to the exact Chromium build CI installs, so they drifted with every
Playwright bump, and refreshing one correctly required either CI's own browser
revision or a local `npx playwright install chromium` plus a careful check that
the revision matched. A gate that cannot block, and whose red X is usually
answered by regenerating the fixture, is not measuring anything — it is a tax on
every UI change. The 375px floor gate was split out of it in #1152 precisely
because it is the half worth keeping.

If pixel coverage comes back, it should come back as a hosted service with
per-PR review and accepted-baseline management (Percy, Chromatic, Argos), not as
PNGs in the repo.

## Running locally

```bash
npm run test:floor -w apps/web   # the 375px floor gate; boots its own dev server
```

`test:floor` runs the whole directory rather than a `--grep` slice, so a new spec
that runs signed out joins the required job by default. One that signs in skips
there: add it to the `specs` list in `scripts/ci/web-walk.sh`, or no job runs
it. Don't reintroduce a filter without a second job to catch what it excludes.

In **GitHub Actions**, `playwright.config.ts` sets `workers: 1` and `forbidOnly`
only when `CI=true`. Prefix with `CI=true` to reproduce a CI failure exactly.

### If the browser will not launch (cloud sandboxes)

Agent sandboxes preinstall a Chromium under `PLAYWRIGHT_BROWSERS_PATH`
(`/opt/pw-browsers`) whose revision may not match the one the pinned
`@playwright/test` expects — r1194 against r1234, at the time of writing — and
`playwright test` then fails to find a browser at all. **Do not run
`playwright install`**: the point of the preinstalled build is that the sandbox
has no egress for it.

Because this suite stores no baseline and compares no pixels, the revision skew
cannot affect its *result* — it only has to launch. An uncommitted config that
extends the real one is enough:

```ts
// apps/web/playwright.sandbox.config.ts — do NOT commit
import base from "./playwright.config";

export default {
  ...base,
  use: {
    ...(base as { use?: Record<string, unknown> }).use,
    launchOptions: {
      executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
    },
  },
};
```

```bash
cd apps/web && CI=true npx playwright test --config=playwright.sandbox.config.ts
```

Keep it uncommitted: it hardcodes one sandbox's revision path, and CI installs
the pinned browser properly. Check the actual directory name under
`/opt/pw-browsers` rather than copying the revision above.

**Delete it once the run is done.** `check-types` compiles everything under
`apps/web`, and this file fails it — `TS4082: Default export of the module has
or is using private name 'TestConfigWebServer'`, because spreading the base
config widens the inferred type past what the package exports. It is not in
`.gitignore` either, so leaving it behind turns both `npm run check-types` and
`git status` red for reasons that have nothing to do with the branch.

## What the harness does and does not exercise

`web-responsive-floor` runs with **no session and no active chapter**, so it
measures only what a signed-out visitor sees: `/` and sign-in. Every other page
is the new Frapp, whose gate holds the page until the account's reads answer, so
signed out it draws nothing worth measuring. Until the flip (#6460) this job
measured the old app's shell signed out, which showed empty states rather than a
chapter's content.

The floors on the app's own pages run signed in as the demo president, on the
demo chapter's populated pages (`signed-in.ts`, in `web-app-walk`). That closes
the gap this section used to name: a page whose populated content overflows at
375px while its empty state does not now fails. What they still don't see is a
chapter larger or stranger than the demo seed.

`menu-floor.spec.ts`, `settings-switch.spec.ts` and `picker-scroll.spec.ts` have
signed-in local modes, `MENU_FLOOR_SIGN_IN=1`, `SETTINGS_SWITCH_SIGN_IN=1` and
`PICKER_SCROLL_SIGN_IN=1`, that CI doesn't run; they sign in through
`demo-sign-in.ts`.

## Why `webServer.env` has benign defaults

`playwright.config.ts` boots `npm run dev` when no `PLAYWRIGHT_BASE_URL` is
exported. In CI the job has no Supabase credentials, so the merged
`webServer.env` injects non-routable stand-ins for:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_API_URL`

These make Next.js finish its boot handshake and point at no real service. The
env also sets `SUPABASE_AUTH_BYPASS=true`, which tells the proxy
(`apps/web/proxy.ts`) to skip auth redirects so protected routes render their
actual pages instead of `/sign-in`. Real deployments always receive production
values via Vercel + Infisical and never set the bypass flag.

If you export real values locally (`.env.local` or the shell), those win — the
defaults only fill gaps.

`pre-auth-floor.spec.ts` asserts the landed URL for each route, and the signed-in
floors that the route they asked for is the one that drew (`openScreen` in
`signed-in.ts`), so neither turns into green measurements of the sign-in card.
