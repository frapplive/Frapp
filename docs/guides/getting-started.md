# Getting Started with Frapp

Set up a laptop and run Frapp on it, from clone to a healthy API.
The old text is in Git history at `89bcc2a`.

Claude Code on the web sets itself up: skip this page and see [`CLOUD_SANDBOX.md`](../internal/environment/CLOUD_SANDBOX.md). Ports, separate terminals, running without Infisical, mobile and troubleshooting are in [`LOCAL_DEV.md`](../internal/environment/LOCAL_DEV.md).

## Prerequisites

- **Node.js** at or above `engines.node` in the root `package.json`. `.nvmrc`, CI and the API's Dockerfile name only the major, so `nvm use` can give you a release that is too old. Check `node -v` against `engines.node`.
- **Docker** running: `docker info` succeeds in the terminal you will use. On Windows, that is Docker Desktop, with WSL integration if you use WSL.
- **Git**.
- **Expo Go** on a phone, only for the mobile app.

Don't install the Supabase CLI. `npm run supabase -- <args>` downloads and runs the version CI deploys with.

## 1. Clone the repository

```bash
git clone git@github.com:frapplive/Frapp.git
cd Frapp
```

## 2. Bootstrap Docker + Supabase (recommended)

```bash
bash scripts/local-dev-setup.sh
```

It installs packages, starts Supabase, applies the migrations and ends with "Local stack is ready." If it stops, it says why. Its options are in `--help`.

It also repairs Postgres permissions. The Supabase image leaves the API without access to its own tables, so a stack started without that repair looks fine and then fails every query with `42501 permission denied`.

### Postgres 17 and local Supabase volumes

"Database files are incompatible with server" means your local data was made by an older Postgres. `--reset-supabase` keeps the data, so it can't fix this. Delete the local data and start again:

```bash
bash scripts/local-dev-setup.sh --reset-supabase-data
```

Everything that exists only in your local database is lost.

## 3. Start local Supabase (manual alternative)

Only if the script can't run:

```bash
npm install
npm run supabase -- start
npm run supabase -- db push --local
bash -c '. scripts/lib/supabase-cli.sh && . scripts/lib/local-postgres-acl.sh && frapp_repair_local_acls "$PWD" frapp_supabase'
```

The last line is the permission repair. Don't skip it.

## 4. Configure environment variables

1. Sign in once: `npm run infisical -- login`.
2. Check that Infisical's `dev` environment ("Development" on screen) holds your local Supabase values, from `npm run -s supabase -- status -o env`, and the keys in [`ENV_REFERENCE.md`](../internal/environment/ENV_REFERENCE.md). Setting up the project: [`SECRETS_MANAGEMENT.md`](../internal/environment/SECRETS_MANAGEMENT.md).

Without Infisical, write a `.env.local` for each app: [`LOCAL_DEV.md` § Fallback without Infisical](../internal/environment/LOCAL_DEV.md#fallback-without-infisical). Never commit one.

## 5. Run the dev servers

```bash
npm run dev:stack
```

This runs the API, web and landing in one terminal.

## 6. Verify everything is healthy

Open `http://localhost:3001/health`. It reads `"status":"ok"`. Then open the web app at `http://localhost:3000`.
