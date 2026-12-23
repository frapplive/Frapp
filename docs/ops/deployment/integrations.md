## 7. Stripe Setup

### 7.1 Test Mode (Staging)

1. Go to https://dashboard.stripe.com/test → Developers → API keys.
2. Copy `sk_test_...` → use as `STRIPE_SECRET_KEY` for staging API.
3. Create a webhook endpoint pointing at `https://api-staging.frapp.live/v1/webhooks/stripe`,
   and enable **exactly these seven event types**:

   ```
   checkout.session.completed
   customer.updated
   customer.subscription.updated
   customer.subscription.deleted
   invoice.paid
   payment_intent.succeeded
   payment_intent.payment_failed
   ```

   This list is `HANDLED_WEBHOOK_EVENT_TYPES` in
   [`apps/api/src/infrastructure/billing/stripe-webhook-events.ts`](../../../apps/api/src/infrastructure/billing/stripe-webhook-events.ts),
   which is the source of truth — re-read it rather than trusting this copy, and
   update this step if it ever changes. Anything not on the list is dropped by the
   allowlist before the database is touched, so enabling extras is noise rather than
   risk; enabling **fewer** is the failure that keeps happening. Every endpoint
   registered before 2026-09-28 was missing at least one type (#1978, #2285), because this step used to name none of them. `StripeWebhookConsistencyService`
   warns at boot when the registered endpoint is missing one — read the API's startup
   log after creating an endpoint, and do not treat a green deploy as confirmation.

   **Payload API version.** A webhook payload's shape follows the endpoint's own API
   version, or the account default when the endpoint has none. The version can be set
   only when the endpoint is created (the update API has no `api_version`), so pinning
   an existing endpoint means re-creating it, which issues a new signing secret (step 4).
   Staging's `we_1U93QB3Dzz3XLCb6mYeeNzUF` is not pinned, and its `invoice.paid` events
   arrive as `2026-08-26.dahlia` (both read from the test-mode account, 2026-11-04). The
   live endpoint, `we_1UFnMC3Dzz3XLCb6m9G8Wpai`, shows `2026-08-26.dahlia` in the live
   dashboard (read by the owner, 2026-11-05,
   [#2285](https://github.com/pdcarlson/Frapp/issues/2285)); the dashboard doesn't say
   whether that is a pin or the account default. Agent sessions have test-mode access
   only, so a later check comes from the live dashboard or from the API's log:
   `BillingService` prints the API version of every delivery it processes, while
   `StripeWebhookConsistencyService` logs at boot only the endpoint's pin, if it has one.
   Since `2025-03-31.basil` an invoice names its subscription at
   `parent.subscription_details.subscription`. The handler read the removed top-level
   field, so every `invoice.paid` was ignored until
   [#3204](https://github.com/pdcarlson/Frapp/issues/3204); it still reads that field as
   a fallback. The SDK's pinned version shapes only outbound requests.

4. Copy the webhook signing secret → `STRIPE_WEBHOOK_SECRET`.
5. Create the product **Frapp Pro** with two recurring USD Prices, and give each its
   lookup key. The API finds them by that key, so no Price id is stored anywhere. The
   amounts and keys are `FRAPP_PRO_PRICES` in
   [`packages/validation/src/chapter-billing.ts`](../../../packages/validation/src/chapter-billing.ts),
   and the API won't start when Stripe's differ:

   | Price | Lookup key |
   | ----- | ---------- |
   | $39.00 every month | `frapp_pro_monthly` |
   | $390.00 every year | `frapp_pro_yearly` |

   To change a price, make a new Price with a new lookup key first, then change both in
   the constant. Leave the old Price active and its key where it is: builds that are
   still running, or that production is rolled back to, look for it when they start.
   Chapters already paying keep the old Price until they are moved.
6. Set the customer portal (Settings → Billing → Customer portal), and save it:

   | Setting | Value | Why |
   | ------- | ----- | --- |
   | Payment methods | On | Adding a card, and fixing a declined one |
   | Invoice history | On | Receipts |
   | Cancellations | On, at the end of the billing period | The chapter keeps what it paid for |
   | Switch plans | On, with both Frapp Pro Prices | "Go yearly"; without it Stripe refuses that page |
   | Switching during free time | Keep the free time (`trial_update_behavior: continue_trial`) | Stripe's default ends a chapter's free months and charges it when it goes yearly |
   | Prorations | Charge the difference right away | A chapter going yearly pays then, and sees the amount first |

   The API opens a portal session with no `configuration` (`createCustomerPortalSession` in
   [`stripe.service.ts`](../../../apps/api/src/infrastructure/billing/stripe.service.ts)),
   so Stripe uses the mode's saved default and refuses the session when there is none.

### 7.2 Live Mode (Production)

Same steps but toggle to Live mode in Stripe dashboard. Requires business verification.

**Live mode is a separate object graph.** Its webhook endpoints, products and prices are
distinct from test mode's. So "an endpoint exists at `api.frapp.live`" seen in test
mode says nothing about live mode, and the seven event types above must be enabled again,
by hand, on the live endpoint. Agent sessions cannot check this: their Stripe access is
test-mode only.

**Never register a test-mode endpoint against the production URL.** Production verifies
with the live endpoint's secret, so every test-mode event sent there fails with 401,
Stripe retries it, and then emails the owner that the endpoint is failing. The
test-mode endpoint `we_1U9Qrn3Dzz3XLCb6VQw047AJ` sat on `api.frapp.live` from
2026-08-28. Once production moved to the live endpoint's secret on 2026-09-15, every
staging billing event it carried got a 401. It was deleted on 2026-09-28. Test mode now
holds one endpoint, staging's `we_1U93QB3Dzz3XLCb6mYeeNzUF`, which the owner brought to
all six types the same day ([#1978](https://github.com/pdcarlson/Frapp/issues/1978); read from
the dashboard).

### 7.3 What customers see (live mode)

Checkout, the customer portal, receipts and Stripe's emails show what the dashboard
holds here. No repo state sets it and no check reads it back. The owner set these on
2026-09-24, and this table records them from the owner's dashboard screenshots
([#2669](https://github.com/pdcarlson/Frapp/issues/2669)). Re-read the dashboard to refresh it. Test mode
was not matched to it; of these settings, staging depends only on the portal (§ 7.1 step 6).

| Where | Field | Value |
| --- | --- | --- |
| Settings → Business → Business details → Public details | Public business name | Frapp (the value before was not reported) |
| Business details → Public details | Statement descriptor | `FRAPP.LIVE` (the value before was not reported) |
| Business details → Business information | Business website | `https://www.frapp.live`, because the apex only redirects there ([`vercel.md`](vercel.md)) |
| Business details → Public details | Support email | `team@frapp.live`, the address the landing, Privacy and Support pages publish |
| Business details → Public details | Customer support, privacy and terms URLs | Set. The portal links `https://www.frapp.live/terms` and `https://www.frapp.live/privacy` from them. |
| Business details → Public details | Support phone and address | Set to the owner's own; not copied here |
| Branding | Icon | `packages/brand-assets/assets/signet-emblem-B-1024.png` (the crest on its charcoal tile) |
| Branding | Logo | **Empty; the owner's call** ([#2669](https://github.com/pdcarlson/Frapp/issues/2669)). It waited on a lockup that says Frapp. `packages/brand-assets/assets/frapp-lockup.svg` does since ADR-25 step 5 ([#2580](https://github.com/pdcarlson/Frapp/issues/2580)), but it is drawn for the dark page header: the crest has no tile and the word is `currentColor`, so on Stripe's light header it would show a bare gold crest beside black text. The Logo needs a raster made for a light background, or the Icon alone, which carries the tile. |
| Branding | Brand color / accent color | `#1A1A1A` (the mark field) / `#EFB63B` (house gold), per [`brand-identity.md` § 2](../../../spec/ui/brand-identity.md#2-the-mark) |
| Billing → Customer portal | Features | Stripe's defaults on 2026-09-24: update payment method, invoice history, update billing info, cancel. Frapp Pro needs switching plans too (§ 7.1 step 6). Updating the payment method is how a `past_due` chapter recovers ([`billing.md`](../../../spec/behavior/billing.md)), and Billing promises invoices ([`surfaces.md`](../../../spec/product/surfaces.md)). The portal header and redirect link are empty, because the API passes `return_url` on every session. |
| Business → Customer emails | Successful payments, refunds | On (were off) |
| Billing → Subscriptions and emails | Trial-ends reminder (7 days), upcoming renewals, expiring cards, card payment failures, bank debit failures | All on (all were off). Stripe calls every chapter's free days a trial, so its trial reminder goes to a chapter whose Stripe customer has an email, which it gets the first time someone opens the portal. |
| Billing → Subscriptions and emails | Payment method updates | A link to a Stripe-hosted page (was "mix of both (Legacy)", with every custom link pointing at the `www.frapp.live` homepage) |
| Billing → Subscriptions and emails | Include a link for customers to manage their subscriptions | On (was off) |

---

## 7A. Discord sign-in, for linking an account

**Optional.** It lets a member link their own Discord account (Settings, Linked apps), so the
messages an earlier Discord import brought in carry their name (#2878). The import itself, its bot and
its upload path were removed on 2026-12-22
([#8715](https://github.com/frapplive/Frapp/issues/8715)). Unset, the row isn't offered.

Everything here is set up in Discord's portal. No repo state creates it and no check sees it.

1. **The application** is `1541430523090698250`, named **Frapp**, at
   https://discord.com/developers/applications. Staging and production share it (observed 2026-09-15).
2. **OAuth2 credentials.** OAuth2 → copy Client ID → Infisical `DISCORD_CLIENT_ID`; Reset Secret →
   copy → `DISCORD_CLIENT_SECRET`. An application has one secret, so resetting it breaks linking in
   every environment that shares it until each one is updated.
3. **Register the redirect URI**, OAuth2 → Redirects → Add, **exactly**:

   | Environment | Redirect URI                                                 |
   | ----------- | ------------------------------------------------------------ |
   | local       | `http://localhost:3001/v1/discord/connect/callback`          |
   | staging     | `https://api-staging.frapp.live/v1/discord/connect/callback` |
   | production  | `https://api.frapp.live/v1/discord/connect/callback`         |

   It is `API_URL` (less any trailing `/v1`) + `/v1/discord/connect/callback`, and Discord matches it
   character for character. The list belongs to the application, so a row works only on the
   application that environment's `DISCORD_CLIENT_ID` names.

Linking asks Discord for the `identify` scope alone. The callback parks what Discord approved and binds
nothing; the member's own signed-in request confirms it. Don't simplify that by binding on the callback,
because a link can be sent to someone else.

**When it breaks:**

| What is wrong | How it presents |
| --- | --- |
| Redirect URI not registered | Discord's own **`Invalid OAuth2 redirect_uri`** page, and the callback never fires. |
| Client secret reset or wrong | The member gets through Discord's consent screen, and Settings then says it didn't connect. |

---

## 7B. Google Calendar

**Optional.** Unset, the Subscribe menu's Google Calendar row hands Google the
subscription link as before; set, it connects the member's Google account and
Frapp writes their events and tasks into a calendar of its own there
([`events.md` § Google Calendar](../../../spec/behavior/events.md#google-calendar),
#3322). Everything below is provider-side configuration no repo state creates.
Owner-only: it is the `signet-frapp` Google Cloud project (display name
"Frapp sign-in", in the frapp.live organization since 2026-11-17:
[`google-cloud.md`](google-cloud.md)), the one whose
consent screen Google sign-in already uses (brand "Frapp", verified;
publishing status In production, user type External:
[`supabase.md`](supabase.md#auth-oauth-providers-google-and-apple)).

1. **Enable the API.** Google Cloud console, project `signet-frapp` → APIs &
   Services → Library → **Google Calendar API** → Enable.
2. **Add the permission.** Google Auth Platform → Data Access → Add or remove
   scopes → `https://www.googleapis.com/auth/calendar.app.created` ("Make
   secondary Google calendars, and see, create, change and delete events on
   them") → Update → Save. `openid` and `email` are there already for sign-in.
   The console files it under non-sensitive or sensitive scopes. If
   **sensitive**, Google reviews the app before the warning screen goes away
   (the console's Verification Center; about 3 to 5 business days, with a
   short video of the connect flow and a sentence on why: "Frapp makes one
   calendar of its own and keeps the chapter's events on it; it reads nothing
   else"). Until then members see "Google hasn't verified this app" and at
   most 100 accounts can connect. Non-sensitive needs no review.
3. **Make two clients**, one per environment, so production's secret is never
   in staging (agent sandboxes read staging's Infisical, never prod's).
   Google Auth Platform → Clients → Create client → type **Web
   application**, name **Frapp Calendar (staging)** (a dashboard label;
   members see the brand), one authorized redirect URI, exactly
   `https://api-staging.frapp.live/v1/google-calendar/callback` (add
   `http://localhost:3001/v1/google-calendar/callback` to try it locally,
   on this client only). Then again, **Frapp Calendar (production)**, with only
   `https://api.frapp.live/v1/google-calendar/callback`. Each also lists its
   web app under Authorized JavaScript origins (`https://app.staging.frapp.live`,
   `https://app.frapp.live`), for Drive's folder picker, which signs in with
   the same client (§ 7C, #5583; added by the owner 2026-11-20). The redirect is the API's origin plus that path:
   `API_URL` less any trailing `/v1`, as for Discord. Both are separate from
   the sign-in Web clients ("Frapp Web (staging)" and "Frapp Web (production)"), whose secrets live in Supabase: these live in
   Infisical.
4. **Store the values in Infisical**, names only here: in staging, the
   staging client's `GOOGLE_CALENDAR_CLIENT_ID` and
   `GOOGLE_CALENDAR_CLIENT_SECRET`; in prod, the production client's. And
   `GOOGLE_CALENDAR_TOKEN_KEY`, a different key per environment, made with
   `echo "k1:$(openssl rand -base64 32)"`. All three or none: the API refuses
   to boot on a partial set. Redeploy the API after the sync reaches Secret Manager: each
   deploy pins the secret versions it finds (on staging, a re-run doesn't:
   [`cloud-run.md` § Deploys](cloud-run.md#deploys)).

**Verify after setup.** `GET /v1/google-calendar` (signed in, any chapter)
answers `"available": true`. Then connect from the web Subscribe menu: Google's
page names Frapp and asks only to make calendars and manage their events; back
on Events, a toast says connected, and within a minute a calendar named
"<chapter> (Frapp)" appears in Google Calendar holding the chapter's events.

**What goes wrong.**

| Symptom | Cause |
| --- | --- |
| Google says `redirect_uri_mismatch` | Step 3's redirect URI differs from the API's origin (`API_URL` less any trailing `/v1`) + `/v1/google-calendar/callback`, or the environment holds the other environment's client |
| Connected, but nothing appears, and the API logs `Google Calendar sync failed for connection …: … accessNotConfigured` | Step 1: the sign-in works without the Calendar API, the first sync doesn't |
| The member is told Frapp needs permission to make its calendar | They unticked it on Google's page, or step 2's scope is missing |
| "Google hasn't verified this app" | Step 2's scope is sensitive and the review is pending |
| Connected, but nothing appears | The API logs `Google Calendar sync failed for connection …` with Google's reason |

## 7C. Google Drive

**Optional.** Unset, Documents doesn't offer Google Drive; set, an officer can
connect a chapter's Drive folder and Frapp copies its files into Documents and
keeps them matching it
([`chapter-docs.md` § Google Drive folder](../../../spec/behavior/chapter-docs.md#google-drive-folder),
#5157). Frapp reads only what a chapter shares with its Drive account, or
what anyone with the link can open. Reading needs no consent screen, no scope
review and nothing on a Google sign-in client; only step 4's folder picker,
which shares the folder for the officer, uses one (the Calendar client and the
non-sensitive `drive.file` scope). Owner-only.

**No key file (2026-11-17, #5434).** The frapp.live organization blocks
service account key files (#5323), so the API signs in to Drive the way it
signs in to Vertex AI: on Cloud Run, as its runtime identity
`frapp-api-runtime`, which may mint tokens for one other account,
`frapp-docs`. Chapters share with `frapp-docs`, never with the runtime
identity, so what Drive grants stays on an account that can do nothing else.
Each environment's project has its own `frapp-docs`, so a staging chapter can
never read something shared with production.

For each environment, staging first:

1. **Run the setup script again** in Cloud Shell, signed in as
   `pdcarlson@frapp.live`. It turns on the Google Drive API, makes
   `frapp-docs` ("Frapp Documents (Google Drive)") and lets
   `frapp-api-runtime` act as it (Service Account Token Creator on that one
   account). Nothing else changes, and it makes no key.

   ```bash
   bash scripts/gcp/bootstrap.sh staging cs-project-6vw9f5xp
   bash scripts/gcp/bootstrap.sh production cs-project-nyit2x59 --staging-project cs-project-6vw9f5xp
   ```

   Its last block prints `driveAccount:`, the address chapters share with.
2. **In Infisical**, set two values in that environment (staging, then prod;
   never the same values in both):
   - `GOOGLE_DRIVE_SERVICE_ACCOUNT`: the `driveAccount:` address from step 1.
   - `GOOGLE_DRIVE_PROOF_SECRET`: a new random value, `openssl rand -hex 32`.
     It keys the codes that prove a folder or file is the chapter's (#5185).
3. **Redeploy the API** once the sync has reached Secret Manager: each deploy
   pins the secret versions it finds.

4. **Google's folder picker** (#5583), so an officer signs in with Google and
   picks the folder instead of sharing it with `frapp-docs` by hand. It
   reuses that environment's Google Calendar client (§ 7B, with its web app
   among the client's Authorized JavaScript origins), so it needs § 7B done
   first, plus, in the `signet-frapp` project: the **Google Picker API**
   and **Google Drive API** enabled, the `drive.file` scope added under
   Google Auth Platform → Data Access (non-sensitive: no review), and one
   browser **API key** restricted to the Google Picker API and the web
   apps' addresses. That key goes in Infisical as `GOOGLE_PICKER_API_KEY`
   in each environment; it is public by design (the browser loads the
   picker with it), and the API serves it from `GET /v1/google-drive`, so
   the web build needs no copy. Done by the owner 2026-11-20 for both environments
   (staging's names read back from Infisical; production's from the session
   notes). Without
   `GOOGLE_PICKER_API_KEY` the panel keeps the share-and-paste-link flow.

`GOOGLE_DRIVE_CREDENTIALS_JSON` (a key file) still works, for a laptop or a
project the policy doesn't cover; leave it unset in staging and prod. Setting
it beside `GOOGLE_DRIVE_SERVICE_ACCOUNT` fails boot.

**Verify after setup.** `GET /v1/google-drive` (signed in as an officer with
Manage documents) answers `"available": true` with the `frapp-docs` address.
With step 4 done it also carries `"picker"`; in a test chapter, Documents'
add menu → Connect Google Drive opens Google's sign-in and picker: pick a
folder you can edit, then Connect in the dialog. Google lets the picker's
sign-in share only an empty folder, so for one with files the dialog shows the
address to share it with: share it in Drive, and the dialog connects by
itself. Within a minute its files appear
in Documents, and the folder's Share list in Drive shows `frapp-docs` as a
Viewer. Without step 4, share a
Drive folder with that address as a Viewer and connect it by its link.

**What goes wrong.**

| Symptom | Cause |
| --- | --- |
| The API won't boot: `GOOGLE_DRIVE_SERVICE_ACCOUNT needs GOOGLE_DRIVE_PROOF_SECRET`, or `must be a service account address` | Step 2 is half done, or holds something other than the address |
| The API won't boot: `Only Cloud Run signs in without a key file` | `GOOGLE_DRIVE_SERVICE_ACCOUNT` reached a laptop or another host; leave it unset there |
| `available` stays `false` after the deploy | The deploy pinned the secrets before the sync reached Secret Manager: step 3 again |
| Connecting says it couldn't reach Google Drive, and the API logs `Google Drive: failed (403): act_as_PERMISSION_DENIED` (or `failed (404): act_as_NOT_FOUND`, or `no_runtime_token`) | Step 1 didn't finish, or step 2's address is wrong: `frapp-api-runtime` can't act as `frapp-docs`. Run step 1 again and check the address |
| Connecting says it couldn't reach Google Drive, or a connected folder stops syncing and the API reports `accessNotConfigured` | The Google Drive API is off in the project: step 1 |
| Choosing a folder says the browser blocked Google's sign-in window | Pop-ups are blocked for the web app; allow them |
| Google's picker says "The API developer key is invalid" | `GOOGLE_PICKER_API_KEY` is restricted to the wrong addresses or APIs, or is another project's key |
| `GET /v1/google-drive` answers `"picker": null` though `GOOGLE_PICKER_API_KEY` is set | `available` is false too (no Drive account yet: steps 1 and 2), `GOOGLE_CALENDAR_CLIENT_ID` is unset or isn't a Google client id (`<project number>-<id>.apps.googleusercontent.com`), or the deploy pinned the secrets before the sync (step 3) |
| Google's sign-in shows `redirect_uri_mismatch` or `origin_mismatch` | The web app's address is missing from the Calendar client's Authorized JavaScript origins (§ 7B step 3) |
| Connecting a picked folder says your organization doesn't let its folders be shared outside it | The officer's school or company Workspace blocks sharing outside it; a personal Google account's folder, or the admin, fixes it |
| Connecting a picked folder says only the owner, or the shared drive's Managers, can share it | Google says the officer can edit but not share it (`canShare`): the My Drive owner turned off sharing for editors, or the officer is a Content manager or Contributor in a shared drive. The owner or a Manager connects it, or shares it with `frapp-docs` by hand. Any other refusal is a Sentry warning, "Google Drive refused to share a picked folder", tagged with Google's reason |
| Connecting a picked folder shows "Share it with Frapp as a Viewer" | Expected for any folder with files in it: Google lets the picker's sign-in share only the folder, not what's inside (`appNotAuthorizedToChild`). Sharing it with `frapp-docs` in Drive connects it |
| Connecting says Frapp can't see the folder, though it is shared | It was shared with the other environment's `frapp-docs`, or with a person instead of the address |
