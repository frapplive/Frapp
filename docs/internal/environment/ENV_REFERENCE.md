# Environment Variable Reference

This page lists every environment variable the apps, their builds and the deploys read: what reads it, which environments need it, and what goes wrong with it. A script's own settings are at the top of that script, and a session's credentials are in [`AGENT_CREDENTIALS.md`](./AGENT_CREDENTIALS.md). The old text is in Git history at `89bcc2a`.

App values live in Infisical. Two sets do not: the mobile `EXPO_PUBLIC_*` values ([§ apps/mobile](#appsmobile-expo--eas)) and the GitHub environment secrets ([§ GitHub Secrets](#github-secrets)). This page names secrets and never holds one: the only values here are public addresses and plain settings.

---

## Infisical Environments

| UI name     | **Slug**      | When it's used                                                                                  | Maps to                                                                                  |
| ----------- | ------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Development | **`dev`**     | Running the app on your machine against local Docker Supabase                                   | `npm run dev:stack` (API + web + landing); per-app: see [`LOCAL_DEV.md`](./LOCAL_DEV.md) |
| Staging     | **`staging`** | Nothing. It was deleted on 2026-12-24 ([#7643](https://github.com/frapplive/Frapp/issues/7643)) | Nothing                                                                                  |
| Production  | **`prod`**    | Deployed to production infra when a commit is dispatched through `deploy-production.yml`        | Vercel Production, Cloud Run production (#5228), Supabase production project             |

Use the slug, never the UI name: `infisical run`, a workflow's `env-slug:` and `.infisical.json` all take the slug. `npm run check:env-slugs` fails on any other.

---

## Canonical Variables — The Complete Grid

Each value is stored once per environment, under one name with no `_STAGING` or `_PRODUCTION` suffix. In the environment columns, **set** means it needs a value, **empty** means leave it out, and **optional** means it works without one. Give an empty name no placeholder. The marks say what an environment needs, not what it holds today: Infisical shows that.

A changed value reaches the API at its next deploy and a web or landing build at its next deploy.

### Core App Secrets

| Variable                    | `dev`                          | `prod`                   | What it is, and its trap                                                                                                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`              | `http://127.0.0.1:54321`       | set                      | The project's origin: Supabase dashboard → Settings → API → Project URL                                                                                                                                                                                                                                                           |
| `SUPABASE_SERVICE_ROLE_KEY` | set                            | set                      | A secret key (`sb_secret_…`) or the legacy `service_role` key: Settings → API Keys. It bypasses RLS, so it never goes under a public prefix. The API refuses to boot on a client key or an unresolved `${…}`                                                                                                                      |
| `SUPABASE_ANON_KEY`         | set                            | set                      | The publishable key (`sb_publishable_…`) or the legacy anon key, from the same screen. The API doesn't read it: web takes it through `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and the App Review seed reads `prod`'s                                                                                                                      |
| `STRIPE_SECRET_KEY`         | set, test mode                 | set, live mode           | Stripe dashboard → Developers → API keys. Its account and mode must hold the Prices of both plans, Frapp Pro and Frapp Council (`frapp-internal/services/stripe.mdx`)                                                                                                                                                             |
| `STRIPE_WEBHOOK_SECRET`     | the one `stripe listen` prints | set                      | Stripe dashboard → Developers → Webhooks → the environment's endpoint → Signing secret                                                                                                                                                                                                                                            |
| `FREE_MONTHS_RULE`          | empty                          | set by Paul              | When a chapter that another brought in counts as up and running, so both get free months ([`billing.md` § Free months](../../../spec/behavior/billing.md#free-months)). Three whole numbers separated by commas. They are private: write them nowhere in this repo. Empty means nobody gets any yet, and anything else fails boot |
| `API_URL`                   | `http://localhost:3001`        | `https://api.frapp.live` | The bare origin: no `/v1` and no trailing slash. The SDK's paths already carry `/v1`, so adding it gives `/v1/v1/…`                                                                                                                                                                                                               |
| `APP_URL`                   | `http://localhost:3000`        | `https://app.frapp.live` | The web dashboard's origin, used in invite emails, check-in codes and the Discord return. Unset falls back to production's. Against the production database, any other value fails boot                                                                                                                                           |

- Local Supabase values: `npm run -s supabase -- status -o env`.
- To receive Stripe webhooks on a laptop, run `stripe listen --forward-to localhost:3001/v1/webhooks/stripe` and start the API with the signing secret it prints.
- Use the main account's own test mode for `dev`, not a separate Stripe sandbox: a sandbox is another account, and the Prices aren't in it.
- At boot the API looks up the four Prices of Frapp Pro and Frapp Council by lookup key and refuses to start when the account doesn't have one, or has it at another amount. With a public `API_URL` it also refuses when the account has no webhook endpoint at all. It skips both checks when `STRIPE_SECRET_KEY` doesn't look like a real `sk_test_` or `sk_live_` key, which is how CI, OpenAPI export and the cloud sandbox run on placeholders.
- A healthy boot does not prove `STRIPE_WEBHOOK_SECRET` right: nothing can check its value until Stripe sends an event. An endpoint that is disabled, on another host or missing an event type is only logged, and the API still boots. Setting the endpoint up: `frapp-internal/services/stripe.mdx`.
- Google and Apple sign-in secrets are not variables. They live on each Supabase project (`frapp-internal/services/google-apple-sign-in.mdx`); don't add a copy here.

### API-Only Settings

`apps/api` reads all of these. "Fails boot" means the API refuses to start, so a deploy with a bad value never takes traffic.

**The server**

| Variable                      | `dev`         | `prod`       | What it does, and its trap                                                                                                                                                                                           |
| ----------------------------- | ------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                        | optional      | empty        | Default `3001`. Cloud Run owns this name, so the deploy skips one set in Infisical                                                                                                                                   |
| `NODE_ENV`                    | `development` | `production` | Picks the allowed dashboard origins, the proxy count, Sentry's environment tag and the default AI caps. Only these exact words count. A `SUPABASE_URL` naming the production project is always treated as production |
| `SENTRY_DSN`                  | set           | set          | The `frapp-api` project's DSN. Unset turns Sentry off. Set it together with `ANALYTICS_HMAC_SALT`. The nightly production backup also reads it from `prod`, at path `/`                                              |
| `SENTRY_TRACES_SAMPLE_RATE`   | optional      | optional     | 0 to 1, default 0.1                                                                                                                                                                                                  |
| `SENTRY_AUTH_TOKEN`           | empty         | set          | Build time only: see [§ apps/api](#appsapi-nestjs--cloud-run)                                                                                                                                                        |
| `SUPABASE_JWT_SECRET`         | empty         | empty        | Read only for tokens signed with HS256. All our projects sign with ES256, so leave it out                                                                                                                            |
| `EVENT_CHECK_IN_TOKEN_SECRET` | optional      | set          | Signs event check-in codes. `openssl rand -base64 48`, a different one per environment. Unset, showing a check-in code answers 503                                                                                   |
| `LOG_REQUEST_TRIPS`           | optional      | empty        | `1` logs each request's database trips, for measuring on a laptop. CI's demo stack sets it, so its API log lists each request                                                                                        |

**The phone app's minimum version and install links**

| Variable                                               | `dev` | `prod`   | What it does, and its trap                                                                                                                                                                                                                                                              |
| ------------------------------------------------------ | ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MOBILE_MIN_VERSION_IOS`, `MOBILE_MIN_VERSION_ANDROID` | empty | optional | The oldest build still served, as `1.2.3` or `1.2.3+45`. Older ones are held at the update screen. Leave empty until a build must be retired. A malformed value fails boot, and a production minimum above the newest build in `apps/mobile/store/shipped-builds.json` fails the deploy |
| `MOBILE_UPDATE_URL_IOS`, `MOBILE_UPDATE_URL_ANDROID`   | empty | optional | Where the update screen sends people, `https://` only. Never put them in code, because the repo is public (Paul, 2026-12-07). Empty in production means the store listings                                                                                                              |

**AI**

| Variable                                                                                                                                              | `dev`               | `prod`                | What it does, and its trap                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_PROVIDER`                                                                                                                                         | `scripted` or empty | empty                 | `live` is the default. `scripted` gives canned replies with no key. Any other word fails boot, and so does `scripted` on the production database                             |
| `AI_SCRIPTED_PACE_MS`                                                                                                                                 | optional            | empty                 | How long a scripted reply waits, up to 10000 ms, so a working state can be seen                                                                                              |
| `ANTHROPIC_API_KEY`                                                                                                                                   | set                 | set, its own          | Unset, the tasks that go to Anthropic are unavailable                                                                                                                        |
| `GOOGLE_VERTEX_PROJECT`                                                                                                                               | empty               | set, the prod project | The Google Cloud project for Google's models and embeddings. On Cloud Run the API signs in as itself. Anywhere else it needs the key file below or boot fails                |
| `GOOGLE_VERTEX_CREDENTIALS_JSON`                                                                                                                      | optional            | empty                 | A service account key file, for a laptop only. Fails boot without `GOOGLE_VERTEX_PROJECT`. AI Studio keys are never used, because their terms allow training on what is sent |
| `ASSEMBLYAI_API_KEY`                                                                                                                                  | empty               | set, its own          | Meeting recordings. Unset, uploading one isn't offered. It doesn't turn AI on by itself                                                                                      |
| `AI_CHAPTER_MONTHLY_CAP_USD`, `AI_MEMBER_DAILY_CAP_USD`, `AI_ANTHROPIC_MONTHLY_CAP_USD`, `AI_GOOGLE_MONTHLY_CAP_USD`, `AI_ASSEMBLYAI_MONTHLY_CAP_USD` | optional            | optional              | Spending caps in US dollars, written as `25` or `2.50`. Empty means the defaults in `apps/api/src/config/ai-spend-config.ts`. Anything else fails boot                       |
| `AI_STORED_TEXT_KEY`                                                                                                                                  | empty               | set, its own          | Seals stored AI text. Unset, none is stored. [Key format](#key-format); setup: `frapp-internal/ai-records/stored-text.mdx` § Setting the key                                 |

With `ANTHROPIC_API_KEY`, the Vertex settings and `AI_PROVIDER=scripted` all missing, the server has no AI and every AI route answers 404.

**Google Calendar and Drive.** Setup: `frapp-internal/services/google-calendar.mdx` and `frapp-internal/services/google-drive.mdx`.

| Variable                                                                                  | `dev`    | `prod`       | What it does, and its trap                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------- | -------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_TOKEN_KEY` | empty    | set, its own | All three or none, or boot fails. They also need `API_URL`, which builds the redirect address. [Key format](#key-format); dropping an old key makes its members reconnect                                         |
| `CALENDAR_FEED_TOKEN_KEY`                                                                 | optional | set, its own | Seals calendar subscription links. Unset, making or showing a link answers 503 while links people already have keep working. [Key format](#key-format)                                                            |
| `GOOGLE_DRIVE_SERVICE_ACCOUNT`                                                            | empty    | set, its own | The account chapters share Drive folders with. Cloud Run only, needs `GOOGLE_DRIVE_PROOF_SECRET`, and can't sit beside `GOOGLE_DRIVE_CREDENTIALS_JSON`; otherwise boot fails. Unset, Documents hides Google Drive |
| `GOOGLE_DRIVE_PROOF_SECRET`                                                               | optional | set, its own | `openssl rand -hex 32`, at least 32 characters. Changing it spoils only unused proof codes                                                                                                                        |
| `GOOGLE_DRIVE_CREDENTIALS_JSON`                                                           | optional | empty        | A key file for trying Drive on a laptop. The Google organization blocks key files, so the hosted API never uses one                                                                                               |
| `GOOGLE_PICKER_API_KEY`                                                                   | empty    | set          | Opens Google's folder picker, with `GOOGLE_CALENDAR_CLIENT_ID`. The API sends it to browsers, so it is restricted by address, not secret. Unset, officers paste a folder link instead                             |

**Chat: GIFs, Discord and the suggestions board**

| Variable                                     | `dev` | `prod`      | What it does, and its trap                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ----- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `KLIPY_API_KEY`                              | set   | set         | GIF search. Unset hides the picker. Both environments share one test key and its 100 calls an hour. It also signs each GIF result, so changing it spoils results already on someone's screen                                                                                                                             |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | set   | set         | A member linking their own Discord account (Settings, Linked apps). It is offered only when both, `API_URL` and `APP_URL` are set. `dev` and production share one Discord application, so resetting the secret for one breaks the other until both are updated (`frapp-internal/services/discord-sign-in.mdx`)           |
| `FRAPP_TEAM_EMAILS`                          | empty | set by Paul | Who gets the team's view of the suggestions board: the sign-in emails, separated by commas ([`suggestions.md` § Frapp's team](../../../spec/behavior/suggestions.md#frapps-team)). Empty means nobody, and members use the board all the same. An address that isn't one fails boot                                      |
| `AI_CONNECTION_EMAILS`                       | empty | set by Paul | Who may connect their own Claude or ChatGPT to Frapp: the sign-in emails, separated by commas ([`ai.md` § Connected AI apps](../../../spec/behavior/ai.md#connected-ai-apps)). Empty means nobody, and taking an address out ends that person's connections at their next question. An address that isn't one fails boot |

#### Key format

`AI_STORED_TEXT_KEY`, `GOOGLE_CALENDAR_TOKEN_KEY` and `CALENDAR_FEED_TOKEN_KEY` share one: `<key id>:<base64 of 32 bytes>`, for example `k1:` followed by the output of `openssl rand -base64 32`. To rotate, put the new key first and keep the old ones after it, separated by commas. A malformed value fails boot. Give each environment its own.

### Analytics (Pseudonymous)

| Variable              | `dev`    | `prod`       | What it does, and its trap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | -------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANALYTICS_HMAC_SALT` | optional | set, its own | `openssl rand -hex 32`. Turns user and chapter ids into pseudonyms in PostHog, Sentry and the API's own logs and rows. Never give it a `NEXT_PUBLIC_` or `EXPO_PUBLIC_` twin: anyone holding it can undo the pseudonyms. Changing it makes everyone a new person in all of them, and rows that carry an old code can no longer be found when their account is deleted                                                                                                                                                                                                                   |
| `POSTHOG_API_KEY`     | empty    | set          | The project's write-only key. Every event carries its `environment`. Unset, or malformed, sends nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POSTHOG_HOST`        | empty    | optional     | Default is PostHog US                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TEAM_ACCOUNT_EMAILS` | empty    | set by Paul  | The sign-in emails of the team's own accounts, separated by commas: the only people whose own rows carry their code, left out of what the API counts every night ([`observability.md` § Records](../../../spec/behavior/observability.md#records)), and never asked to rate the app ([`patterns.md` § Rating prompt](../../../spec/ui/mobile/patterns.md#rating-prompt)). Empty, or an address with no account, names nobody, leaves nobody out and fails nothing; the API says at start when that leaves no one. Not `FRAPP_TEAM_EMAILS`, which gives a right on the suggestions board |

### Invite Email (Optional — API-only)

| Variable            | `dev` | `prod` | What it does, and its trap                                                                                                                                                             |
| ------------------- | ----- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`    | empty | set    | Sends invites and school codes. Unset outside production, sends report success and nothing leaves; in production they report failure. School email codes can't be completed without it |
| `RESEND_FROM_EMAIL` | empty | empty  | Leave it out: the address is built from `APP_URL`. A set one must be on a `mail.` subdomain verified in Resend, not the apex                                                           |

Sign-in email doesn't use these. Supabase sends it with its own SMTP settings.

### CD Secrets (Deploy Workflows Only)

Workflows read these from Infisical when they run, through the `infisical-secrets` action, so none needs a GitHub copy. All are empty in `dev`.

| Variable                | `prod`                          | What it is, and its trap                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `API_HEALTHCHECK_URL`   | `https://api.frapp.live/health` | Must end in `/health`: the deploy checks strip it to find the API                                                                                                                                                                          |
| `SUPABASE_PROJECT_REF`  | set                             | Supabase dashboard → Settings → General → Reference ID. Must match `.github/environments.json`                                                                                                                                             |
| `SUPABASE_ACCESS_TOKEN` | set                             | A read-only token for that one project (below)                                                                                                                                                                                             |
| `SUPABASE_DB_PASSWORD`  | set                             | The database password. Always needed: without it the pinned CLI dies with `42501: permission denied to alter role`, an upstream bug ([supabase/cli#5091](https://github.com/supabase/cli/issues/5091)) that looks like a privilege problem |

To make the token: https://supabase.com/dashboard/account/tokens → **Generate new token** → Resource access **Project** → pick `frapp-prod` alone → set the permission below → copy it into that environment.

- `SUPABASE_ACCESS_TOKEN`: the **Read-only** preset. `supabase-quota.yml` also needs **Disk Config** and **Database** read; without one its alert reports HTTP 403.

Supabase tokens expire, so note the date when you make one.

### Offsite Backup Secrets

The nightly backup and the backup a deploy takes before a migration (`_deploy.yml`) read these. Staging's Infisical environment held this same token until it was deleted on 2026-12-24 (#8663), so roll the token and set the new one in `prod`.

| Variable                                                 | `prod`   | What it is                                                                                                  |
| -------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `BACKUP_S3_ENDPOINT`                                     | set      | Cloudflare dashboard → R2 → Account Details → the S3 API address, with no trailing slash and no bucket name |
| `BACKUP_S3_BUCKET`                                       | set      | The private backup bucket's name alone, with no `s3://`                                                     |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | set      | An R2 API token with Object Read & Write on that one bucket. The secret is shown once                       |
| `BACKUP_S3_REGION`                                       | optional | Default `auto`                                                                                              |
| `BACKUP_RETENTION_DAYS`                                  | optional | Default 30                                                                                                  |

After you change the bucket, run **Nightly Backup** once with `storage_new_destination` ticked. Without it the next Storage run refuses. Restoring: `frapp-internal/database/backups.mdx` § Backups: what exists.

---

## References — Framework-Specific Names

Next inlines only `NEXT_PUBLIC_*` names into a bundle, so web and landing need their own names. Store them in Infisical as references, in `dev` and `prod` unless the row says otherwise.

| Variable                              | Value to enter in Infisical                                   | Which app reads it     | Required |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------- | -------- |
| `NEXT_PUBLIC_SUPABASE_URL`            | `${SUPABASE_URL}`                                             | apps/web               | ✅       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`       | `${SUPABASE_ANON_KEY}`                                        | apps/web               | ✅       |
| `NEXT_PUBLIC_API_URL`                 | `${API_URL}`                                                  | apps/web               | ✅       |
| `NEXT_PUBLIC_APP_URL`                 | `${APP_URL}`                                                  | apps/landing           | ✅       |
| `NEXT_PUBLIC_SENTRY_DSN`              | _(literal DSN — see below, **not** a `${…}` reference)_       | apps/web               | ❌       |
| `NEXT_PUBLIC_LANDING_SENTRY_DSN`      | _(literal DSN — `frapp-landing`, **not** a `${…}` reference)_ | apps/landing           | ❌       |
| `NEXT_PUBLIC_POSTHOG_KEY`             | `${POSTHOG_API_KEY}`                                          | apps/web, apps/landing | ❌       |
| `NEXT_PUBLIC_POSTHOG_HOST`            | `${POSTHOG_HOST}`                                             | apps/web, apps/landing | ❌       |
| `NEXT_PUBLIC_APPLE_TEAM_ID`           | _(literal Team ID — `prod`; see below)_                       | apps/web               | ❌       |
| `NEXT_PUBLIC_ANDROID_APP_CERT_SHA256` | _(literal fingerprint(s), `prod`; see below)_                 | apps/web               | ❌       |
| `NEXT_PUBLIC_IOS_INSTALL_URL`         | `${MOBILE_UPDATE_URL_IOS}`                                    | apps/web               | ❌       |
| `NEXT_PUBLIC_ANDROID_INSTALL_URL`     | `${MOBILE_UPDATE_URL_ANDROID}`                                | apps/web               | ❌       |

- The two DSNs are literals because each app reports to its own Sentry project: `frapp-web` and `frapp-landing`, never the API's `SENTRY_DSN`.
- `NEXT_PUBLIC_APPLE_TEAM_ID` is the **App ID Prefix** on any App ID page in the Apple developer console. `NEXT_PUBLIC_ANDROID_APP_CERT_SHA256` is the SHA-256 of the Play **app signing** key, not the upload key: Play Console → the app → App integrity → App signing. Separate several with commas. While either is unset or malformed, the web's `.well-known` file answers 404 and links open the browser instead of the app.
- Unset in `prod`, the two install links are the store listings. One exception: until Google grants Play production access, `prod`'s `NEXT_PUBLIC_ANDROID_INSTALL_URL` holds the testers' Google Group join page instead of the reference (`frapp-internal/releases/store-testers.mdx` § Install links).
- Four names the builds read are not references, so they have no row: `NEXT_PUBLIC_LANDING_URL`, `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`, `NEXT_PUBLIC_SENTRY_MOVE_SAMPLE_RATE` and `SENTRY_AUTH_TOKEN`.
- A build receives only the names in `APP_CONFIG_KEYS` (`scripts/ci/lib/vercel-build-env.mjs`). Anything else set in Infisical or on the Vercel project does not reach it.
- Put no `EXPO_PUBLIC_*` name in Infisical. EAS never reads Infisical, and Expo doesn't override a variable that is already set, so one in `dev` would silently beat `apps/mobile/.env.local`.

---

## What Each App Actually Reads

### apps/api (NestJS — Cloud Run)

The API reads the [canonical grid](#canonical-variables--the-complete-grid) from its environment, then `.env.local`, then `.env`. Four names are required to boot: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

`SENTRY_AUTH_TOKEN` is one organization token, in `prod`, that uploads source maps for the API image, web and landing. The deploy also reads it to watch a new revision and to check the maps arrived. Without it a build succeeds and its stack traces stay minified. Never put it in the Dockerfile as an `ENV`, and give it no public prefix.

These are set for the API by the platform or the deploy. Never set them yourself:

| Variable                                                                                                                  | Set by                                                | Used for                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEPLOYED_GIT_COMMIT`, and its old name `RENDER_GIT_COMMIT` until [#7312](https://github.com/frapplive/Frapp/issues/7312) | The deploy                                            | The commit `/health` reports and Sentry's release                                                                                                                                                           |
| `K_SERVICE`                                                                                                               | Cloud Run                                             | Knowing it runs on Cloud Run                                                                                                                                                                                |
| `OFFICE_CONVERTER_URL`                                                                                                    | The deploy (`scripts/ci/deploy-office-converter.mjs`) | Where the Office converter answers. Unset, Word, Excel and PowerPoint files have no preview. To try them locally, run the image in `services/office-converter` and put its address in `apps/api/.env.local` |

### apps/web (Next.js — Vercel)

| Variable                                                           | Need                                       | What it does, and its trap                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`        | required, at build too                     | Sign-in and Realtime                                                                                                                |
| `NEXT_PUBLIC_API_URL`                                              | required                                   | Unset, the bundle calls `http://localhost:3001`                                                                                     |
| `NEXT_PUBLIC_LANDING_URL`                                          | optional                                   | Base of the Terms, Privacy and FERPA links. Default `https://frapp.live`. Leave it unset, not blank: a blank value breaks the links |
| `NEXT_PUBLIC_SENTRY_DSN`                                           | optional                                   | Unset, web reports nothing                                                                                                          |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`                            | optional                                   | 0 to 1, default 0.1                                                                                                                 |
| `NEXT_PUBLIC_SENTRY_MOVE_SAMPLE_RATE`                              | optional                                   | The same for screen-to-screen timing, default 1                                                                                     |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`              | optional                                   | Unset key, no analytics                                                                                                             |
| `NEXT_PUBLIC_APPLE_TEAM_ID`, `NEXT_PUBLIC_ANDROID_APP_CERT_SHA256` | `prod`                                     | Links that open the phone app ([§ References](#references--framework-specific-names))                                               |
| `NEXT_PUBLIC_IOS_INSTALL_URL`, `NEXT_PUBLIC_ANDROID_INSTALL_URL`   | `prod`, only to override the store listing | The install buttons                                                                                                                 |
| `SENTRY_AUTH_TOKEN`                                                | optional, build only                       | [§ apps/api](#appsapi-nestjs--cloud-run)                                                                                            |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_SENTRY_RELEASE`     | never set                                  | `next.config.js` derives them from Vercel's `VERCEL_ENV` and `VERCEL_GIT_COMMIT_SHA`.                                               |
| `SUPABASE_AUTH_BYPASS`                                             | tests only                                 | Stops the proxy redirecting to sign-in, so Playwright runs without Supabase. Ignored when `NODE_ENV` is `production`                |

A production build fails unless the API and Supabase addresses are production's and the key is a client key. A secret key would publish access past RLS to every visitor. If the message says the anon key is empty, fix `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Infisical `prod`, not on Vercel.

### apps/landing (Next.js — Vercel)

| Variable                                                       | Need                 | What it does, and its trap                                                                        |
| -------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                                          | required             | The dashboard its buttons open. A production build fails unless it is production's                |
| `NEXT_PUBLIC_LANDING_SENTRY_DSN`                               | optional             | The `frapp-landing` project's DSN. It has its own name so landing can't report into web's project |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`                        | optional             | 0 to 1, default 0.1                                                                               |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`          | optional             | As web                                                                                            |
| `SENTRY_AUTH_TOKEN`                                            | optional, build only | As web                                                                                            |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_SENTRY_RELEASE` | never set            | Derived, as web                                                                                   |

### apps/desktop

The app reads one variable, `FRAPP_DESKTOP_APP_URL`, and only in an unpackaged run: the web app to open instead of production's. Signing secrets are GitHub's: `frapp-internal/releases/desktop-setup.mdx` § 2. Signing secrets.

### apps/mobile (Expo — EAS)

A hosted build takes these from its profile in `apps/mobile/eas.json` and from the EAS environment of that profile, a laptop from `apps/mobile/.env.local` (`frapp-internal/phone/run-on-device.mdx` § 1. Provide the environment). The commands that set them in EAS: `frapp-internal/releases/phone-build-settings.mdx`. They are fixed into the bundle, so a change needs a new build or update.

| Variable                                                               | Where                                                                                              | What it does, and its trap                                                                                                                                                                                                               |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`            | EAS                                                                                                | Without them the app opens and the sign-in screen says so. The key must be a client key with nothing around it                                                                                                                           |
| `EXPO_PUBLIC_API_URL`                                                  | `eas.json`                                                                                         | The bare origin                                                                                                                                                                                                                          |
| `EXPO_PUBLIC_APP_URL`                                                  | `eas.json`, staging only                                                                           | Unset means `https://app.frapp.live`, and a production build refuses anything else                                                                                                                                                       |
| `EXPO_PUBLIC_LANDING_URL`                                              | leave unset                                                                                        | Base of the legal links. Unset, not blank                                                                                                                                                                                                |
| `EXPO_PUBLIC_SENTRY_DSN`                                               | EAS; `eas.json` for staging                                                                        | The `frapp-mobile` project's DSN. Give it Plain text or Sensitive visibility: publishing a production update needs to read it                                                                                                            |
| `EXPO_PUBLIC_SENTRY_ENVIRONMENT`                                       | `eas.json`                                                                                         | Sentry's environment tag                                                                                                                                                                                                                 |
| `EXPO_PUBLIC_POSTHOG_KEY`, `EXPO_PUBLIC_POSTHOG_HOST`                  | EAS                                                                                                | Unset key, no analytics                                                                                                                                                                                                                  |
| `EXPO_PUBLIC_WEB_SECURE_STORE`                                         | laptop only                                                                                        | `1` stores the session in the browser for the local web demo. Never in a hosted build                                                                                                                                                    |
| `GOOGLE_SERVICES_JSON`                                                 | EAS File variable, `production` and `preview`                                                      | Firebase's Android config; a production Android build stops without it. Give it Plain text or Sensitive visibility: GitHub's runners can't read a Secret one. A laptop uses `apps/mobile/google-services.json`, which is never committed |
| `SENTRY_AUTH_TOKEN`                                                    | EAS, Secret; GitHub `automation`                                                                   | See below                                                                                                                                                                                                                                |
| `MAESTRO_SMOKE_EMAIL`, `MAESTRO_SMOKE_PASSWORD`                        | EAS `preview`, Secret                                                                              | The account the phone smoke test signs in with                                                                                                                                                                                           |
| `FRAPP_APP_VARIANT`                                                    | `eas.json`, staging only                                                                           | `staging` makes the build Frapp Staging, and it then refuses production's addresses                                                                                                                                                      |
| `FRAPP_STAGING_RUNTIME`                                                | set by `npm run eas -- update`, or printed by `node scripts/staging-runtime.mjs` for a local build | Which installed builds an update reaches. Never store it in EAS                                                                                                                                                                          |
| `FRAPP_EAS_UPDATE_PROFILE`, `FRAPP_EAS_UPDATE_GIT_SHA`                 | set by `npm run eas -- update`                                                                     | They make an update pass the same checks as a build. A bare `eas update` skips them, so use the wrapper                                                                                                                                  |
| `EXPO_PUBLIC_RELEASE_VERSION`                                          | set by `npm run eas -- update` and `_mobile-build.yml`                                             | The version Settings shows. Local and staging builds have none                                                                                                                                                                           |
| `EAS_BUILD_PROFILE`, `EAS_BUILD_PLATFORM`, `EAS_BUILD_GIT_COMMIT_HASH` | set by EAS                                                                                         | Read by `app.config.js`                                                                                                                                                                                                                  |

- **A production build refuses the legacy anon key**, though it is a client key. A store binary keeps the key it shipped with for years, and Supabase supports the legacy ones only until the end of 2026. It also refuses any Supabase or API address that isn't production's.
- **`SENTRY_AUTH_TOKEN`: a Release build without it fails**, unlike web and the API, which skip the upload. The message is `Auth token is required for this request`, late in the build, after the JavaScript is bundled. Fix it by setting the token. `SENTRY_DISABLE_AUTO_UPLOAD=true` skips the upload and leaves that build's native crashes unreadable. Frapp Staging's builds always set it, and a store build on GitHub does when `automation` has no token. `SENTRY_ALLOW_FAILURE` softens iOS only, so don't rely on it.
- **Store and push keys are not variables.** The Play service account key, the Android push key and Apple's push key live in EAS credentials: `npm run eas -- credentials`.

### Client-exposure audit

Everything under `NEXT_PUBLIC_` or `EXPO_PUBLIC_` is public the moment it ships, and an installed app keeps it. Before you add the prefix, be sure the value is fine in anyone's hands. Never give one to a service role key, `ANALYTICS_HMAC_SALT`, a Sentry auth token or any provider's secret key.

---

## GitHub Secrets

Every GitHub secret sits in an environment restricted to `main`, never at repository scope, because any branch can read a repository secret. The list, and which environment holds each: [`agent-infra.md` § GitHub environments and bootstrap secrets](../../ci-cd/agent-infra.md#github-environments-and-bootstrap-secrets).

Workflows open Infisical with two of them, `INFISICAL_MACHINE_IDENTITY_ID` and `INFISICAL_CLIENT_SECRET`. The first must be the **Client ID** on the identity's Universal Auth panel, not the ID on its Details page. The wrong one gives `401 Invalid credentials` ([`SECRETS_MANAGEMENT.md` § 6](./SECRETS_MANAGEMENT.md#6-configure-github)).

`INFISICAL_PROJECT_ID` needs no GitHub copy: every workflow names the project itself, or reads it from `.infisical.json`.

How Infisical reaches Google Cloud: [`SECRETS_MANAGEMENT.md` § 5](./SECRETS_MANAGEMENT.md#5-configure-secret-syncs).

### App Review login

`APP_REVIEW_EMAIL` and `APP_REVIEW_PASSWORD`, in Infisical `prod` only, are the login Apple's reviewer uses. The **App Review seed** workflow and Deploy production's `app-review-seed` job set that login's password to this value, so change it here and in App Store Connect → App Review Information together. Unset, the seed stops before touching production. More: [`demo-data.md`](../../guides/demo-data.md#production-app-review).

---

## Local Development

Sign in once with `npm run infisical -- login`, then `npm run dev:stack` runs the API, web and landing on `dev`. Without Infisical, put the values in a `.env.local` in each app's folder. More: [`LOCAL_DEV.md`](./LOCAL_DEV.md).

`dev` uses your local Supabase but the shared Stripe test account and Sentry projects, so a local error shows up in Sentry, tagged `development`.

### Production builds (`npm run build`) and `NODE_ENV`

Web and landing build through `scripts/next-build.mjs`, which pins `NODE_ENV=production`. Don't change `build` back to a bare `next build`: that keeps a shell's `NODE_ENV=development`, and every page then fails with `Cannot read properties of null (reading 'useContext')`.

Web also needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to build. On a laptop, run the build under `npm run infisical -- run --env=dev --path=/ -- npm run build -w apps/web`, or put both in `apps/web/.env.local`.

---

## Adding a New Variable

1. Read it in the code.
2. Add its row above, then set it in each Infisical environment the row marks as set.
3. If web or landing reads it, give it a `NEXT_PUBLIC_` name only when it is safe to publish, store that name as a reference (`${YOUR_VAR}`), and add its row to [§ References](#references--framework-specific-names). Add it to `APP_CONFIG_KEYS` in [`scripts/ci/lib/vercel-build-env.mjs`](../../../scripts/ci/lib/vercel-build-env.mjs), as required or optional: a build gets only the names listed there.
4. If mobile reads it, set it in `eas.json` or EAS, never in Infisical, and add the local one to `frapp-internal/phone/run-on-device.mdx` § 1. Provide the environment.

## Removing a Variable

Remove it from the code and `APP_CONFIG_KEYS`, then from every Infisical environment (the reference too) or EAS, then from this page.
