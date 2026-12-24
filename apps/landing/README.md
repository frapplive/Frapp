# Frapp Landing Site (`apps/landing`)

Marketing site for Frapp (`frapp.live`).

## Local development

From repo root:

```bash
npm run dev -w apps/landing
```

Site URL: `http://localhost:3002`

## Environment

Canonical list: [`docs/internal/environment/ENV_REFERENCE.md`](../../docs/internal/environment/ENV_REFERENCE.md) (`apps/landing` table). There is no `.env.example`.

- `NEXT_PUBLIC_APP_URL` — web app origin used for the Sign in link and `/join`
- `NEXT_PUBLIC_API_URL` — the API the waitlist form posts to (Infisical's `${API_URL}`, which ends in `/v1`; the form drops it); unset → `http://localhost:3001`, and a production build fails unless it is `https://api.frapp.live`
- `NEXT_PUBLIC_LANDING_SENTRY_DSN` — optional; unset → Sentry never inits
- `NEXT_PUBLIC_POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_HOST` — optional write-only PostHog ingest; unset → PostHog never inits

## Common commands

```bash
# Build
npm run build -w apps/landing

# Lint
npm run lint -w apps/landing

# Type check
npm run check-types -w apps/landing
```

## Deployment

- Vercel project: `frapp-landing`
- Only a CI workflow deploys staging or production, because the Vercel project isn't linked to Git ([`spec/environments/README.md`](../../spec/environments/README.md)); there is no `production` branch
