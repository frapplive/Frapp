# Cloud sandbox (Claude Code web)

How to set up a Claude Code web environment for this repo, and what to do when its local stack doesn't come up.
The old text is in Git history at `89bcc2a`.

A laptop is set up differently: [`LOCAL_DEV.md`](./LOCAL_DEV.md). Which credentials a session carries: [`AGENT_CREDENTIALS.md`](./AGENT_CREDENTIALS.md).

## What's configured in the web UI

Open the environment's settings and set three fields. A change to any of them reaches **new sessions only**.

**1. Setup script**

```
bash scripts/cloud-sandbox-setup.sh || true
```

It caches Node and the Docker images on disk. Without it every session pulls them again.

**2. Network access:** **Custom**, "include default list" **on**, with these **Allowed domains**, one per line:

```
public.ecr.aws
*.cloudfront.net
staging.frapp.live
*.staging.frapp.live
api-staging.frapp.live
hnoyzpidbmizhbqaiity.supabase.co
app.infisical.com
```

- The first two are where `supabase start` pulls most of its images. The default list alone is not enough, and the pull fails with `403 Forbidden` / `Host not in allowlist`.
- The next four are [live staging](#live-staging-egress). Without them the local stack still works.
- `app.infisical.com` lets a session read secret names. The boundary there is the service token (`dev` and `staging`, read-only, never `prod`), not the network.
- `nodejs.org` (Node 24) and `registry.npmjs.org` need no line. They come with the default list.
- Never choose **Full**, though it also fixes image pulls: it opens production.
- Don't add `vercel.com` back. Paul dropped it on 2026-09-30, because providers are reached through MCP connectors.

**3. Environment variables**, one `KEY=value` per line, no quotes. Anyone who can edit the environment can read them, so use test-mode and read-only values only.

| Name | Value |
| ---- | ----- |
| `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` | The account's username (not its email) and a **read-only** access token. They lift Docker Hub's anonymous pull limit |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID` | Restricted **test-mode** values. Without them the API boots on placeholders and billing calls fail |
| `INFISICAL_SERVICE_TOKEN`, `INFISICAL_PROJECT_ID` | [`AGENT_CREDENTIALS.md`](./AGENT_CREDENTIALS.md) |
| `FRAPP_CLOUD_SANDBOX` | Optional. Set to `1` to force bringup where the setup script hasn't left its marker, `/etc/frapp-cloud-sandbox` |

## How it works (two phases)

Files are cached between sessions for about 7 days. Running processes are not. So the work is split:

| When | Script | Does |
| ---- | ------ | ---- |
| Once, cached, as root, in about 5 minutes | `scripts/cloud-sandbox-setup.sh` | Leaves the marker, installs Node 24 in `/opt/node24`, runs `npm ci`, pulls the Docker images |
| Every session start | `.claude/hooks/session-start.sh` | Turns on the Git hooks, puts Node 24 on `PATH`, runs `npm ci` if turbo can't run, launches bringup |
| Every session, in the background | `scripts/cloud-sandbox-up.sh` | Probes egress, builds `packages/*`, starts Docker and Supabase, applies migrations, writes the `.env.local` files, repairs database grants |

- Bringup never writes to `node_modules`, because the session may be using it. It only reports a broken one, as `(dependencies)`.
- A setup failure never stops a session. It is logged only in the web UI's setup log, which a session can't read.
- Bringup builds `packages/*` in its first seconds. If your own `turbo` run in that window reports errors in a `dist/*.d.ts`, run it again.
- New scripts use the pinned Supabase CLI (`cs_supabase`, or `npm run supabase --`), never `npx supabase`, which picks up whatever is latest that day.

### Auto-bringup and how the agent waits

Before using the database or booting the API, wait for one of these at the repo root:

- `.cloud-sandbox-up.done`: the stack is up. Read the file, because it can carry a `WARN` line.
- `.cloud-sandbox-up.failed`: it isn't, and the file says why. Go to [When bringup fails](#when-bringup-fails--stop-and-report).

The live log is `/tmp/cloud-sandbox-up.log`. A healthy run takes 60 to 90 seconds, and longer when it retries a download.

A lock keeps two bringups from running at once, and a dead or pre-restart lock is replaced by itself, so never delete it by hand. If a bringup is alive but its log has stopped moving:

```bash
bash scripts/cloud-sandbox-up.sh --stop
bash scripts/cloud-sandbox-up.sh
```

Don't `kill` the pid instead. That orphans the command it was waiting on, and the next bringup starts beside it. `--stop` leaves containers running, so the next run can hit the port conflict in the table below.

### Booting the API

```bash
npm run start:dev -w apps/api
```

It answers `/health` and `/docs` on `:3001`. It reads `apps/api/.env.local`, which bringup wrote, so it needs no Infisical. `npm run dev:api` does.

### What bringup provisions, per app

Three gitignored files, rewritten every session from `supabase status`:

| File | Holds |
| ---- | ----- |
| `apps/api/.env.local` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, the three `STRIPE_*`, `PORT=3001`, `NODE_ENV=development`, `EVENT_CHECK_IN_TOKEN_SECRET` |
| `apps/web/.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL=http://127.0.0.1:3001` |
| `apps/mobile/.env.local` | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_URL=http://localhost:3001`, `EXPO_PUBLIC_WEB_SECURE_STORE=1` |

- `NEXT_PUBLIC_*` and `EXPO_PUBLIC_*` values ship in the client bundle. Never give the service-role key one of those names.
- `EXPO_PUBLIC_WEB_SECURE_STORE` keeps the sign-in in `localStorage`. Never set it for a hosted build.
- `apps/landing` gets no file on purpose. Its defaults suit the sandbox.
- Build with `npm run build -w apps/web`, not a bare `next build`. The sandbox sets `NODE_ENV=development`, which breaks one ([`ENV_REFERENCE.md`](./ENV_REFERENCE.md#production-builds-npm-run-build-and-node_env)).
- The mobile file is for the phone app's web build, which the capture scripts drive: [`demo-data.md` § Mobile setup](../../guides/demo-data.md#mobile-setup).

## When bringup fails — STOP and report

Read `.cloud-sandbox-up.failed` first. If the cause is the environment's settings, don't work around it: tell the user exactly which field to change, then stop. The change needs a new session.

The word in brackets is the class:

| Class | What to do |
| ----- | ---------- |
| `(policy)` | Report. The network list is missing a line: set **Custom** with the domains [above](#whats-configured-in-the-web-ui). The message also offers **Full**. Don't suggest it, because it opens production |
| `(ratelimit)` | Report, by how the Docker Hub login went (the sentinel says). No credentials: add `DOCKERHUB_USERNAME` and a read-only `DOCKERHUB_TOKEN`. Login failed with `unauthorized`, `incorrect username or password` or `expired`: check that the username isn't the email, and replace the token with a new read-only one. Login failed for another reason, such as a timeout or a blocked host: fix that, not the credentials. Login worked: retry later |
| `(transient)` | A registry outage that outlasted every retry. Nobody's settings are wrong. Try a new session later, and check the Supabase and AWS ECR Public status pages. `FRAPP_SANDBOX_START_RETRIES` raises the number of attempts |
| `(deterministic)` | Match the error in the log to the next table |
| `(toolchain)` | The pinned Supabase CLI didn't install. Read `.cache/supabase-cli/install.log`, delete `.cache/supabase-cli/`, run bringup again |
| `(dependencies)` | Fix it yourself. The stack is up and only `node_modules` is broken: run `npm ci`, then `npx turbo run build --filter='./packages/*'`. Read npm's own output before blaming the network. If the registry really is blocked, "include default list" is off or network access is None: report that, because a new session gets the same cached tree |
| `(unknown)`, or no class | Read `/tmp/cloud-sandbox-up.log` and match it to the next table. `'supabase db push --local' failed` is usually a bad migration on your branch: fix it, don't report it |

| Symptom | What to do |
| ------- | ---------- |
| `address already in use` or `port is already allocated` | Something holds a Supabase port. Run `docker ps -a`. If it lists `supabase_*` containers from an earlier bringup, clear them: `bash -c '. scripts/lib/cloud-sandbox-common.sh && cs_supabase stop'`, without `--no-backup`, which would delete the database. If any survive: `docker ps -aq --filter name=supabase_ \| xargs -r docker rm -f`. Then `bash scripts/cloud-sandbox-up.sh`. If the list is empty, the holder is outside Docker: report it |
| `cannot connect to the docker daemon` | Docker started, then died. Read `/tmp/dockerd.log`, which has the reason. If it lacked privileges, that is a platform limit no setting changes: report it. Otherwise run `bash scripts/cloud-sandbox-up.sh` again, and report it if it keeps dying |
| `Docker daemon did not start` | Docker never came up. Read `/tmp/dockerd.log` and treat it the same way |
| `database files are incompatible with server` | The data volume was made by another Postgres major version. Sandbox data is rebuilt from migrations, so discard it. If you think something in it matters, ask first. Run `bash -c '. scripts/lib/cloud-sandbox-common.sh && cs_supabase stop --no-backup'`. If that errors: `docker ps -aq --filter name=supabase_ \| xargs -r docker rm -f`, and only then `docker volume ls -q --filter name=supabase_db \| xargs -r docker volume rm`. Then run bringup again. On a laptop: [`getting-started.md`](../../guides/getting-started.md#postgres-17-and-local-supabase-volumes) |
| `error setting rlimit` on `supabase_edge_runtime_*` | The sandbox denies that limit, so bringup leaves edge-runtime out. Seeing this means the exclusion was lost: check `FRAPP_SUPABASE_START_ARGS`. A Discord bot import therefore fails here at its attachment copy. Test that function with `npm run check:edge-functions` ([`testing.md` § 5b](../../guides/testing.md#5b-edge-function-tests-adr-26)) |
| `turbo: not found` while plain Node checks pass | `node_modules` is broken, as in `(dependencies)` above. It isn't `turbo.json` |
| `Cannot find module` after a green `.done` | `.done` means turbo runs, not that every dependency is installed. Run `npm ci` |
| `Must use import to load ES Module` in API tests | Node is older than `engines.node`. The sentinel's `WARN` line says why Node 24 didn't install. If `nodejs.org` was refused, report that it needs adding to the allowed domains |
| API: `Missing required environment variables` | `apps/api/.env.local` is missing because bringup failed earlier. Fix that failure |
| Web build dies on `/chat` with `Your project's URL and API key are required to create a Supabase client!` | `apps/web/.env.local` is missing. It isn't your change. Run `bash scripts/cloud-sandbox-up.sh`, then build again |
| API: `42501 permission denied for table ...`, and `/health` says `degraded` | The local Postgres image ships without the API's grants. Bringup repairs them, and **`supabase db reset --local` undoes the repair**. Run `bash scripts/cloud-sandbox-up.sh` after any reset. Check with `/health/ready`, because `/health` can repeat an old answer for a minute |
| `supabase start` pulls every image, every session | The setup script field is empty. Report it |
| No `.done`, no `.failed`, no log | The marker is missing and `FRAPP_CLOUD_SANDBOX` isn't set. Report it: set the setup script, or `FRAPP_CLOUD_SANDBOX=1` |
| Log stops mid-step with no sentinel | Bringup was killed with the session. Run `bash scripts/cloud-sandbox-up.sh`. If it refuses because the old one is hung, run it with `--stop` first |
| The hook says bringup finished, but Docker can't connect and the machine just restarted | Run `bash scripts/cloud-sandbox-up.sh` |
| `503`, `502`, `504` or `connection reset` in the log beside a `.done`, or a blocked `posthog` call | Nothing. The first were retried, and the second is telemetry |

## Manual / fallback bringup

```bash
bash scripts/cloud-sandbox-up.sh
```

To step through it instead:

1. Start Docker: `sudo dockerd &>/tmp/dockerd.log &`, and wait for `/var/run/docker.sock`.
2. Load the helpers: `. scripts/lib/cloud-sandbox-common.sh`.
3. `cs_supabase start -x edge-runtime`
4. `cs_supabase db push --local`
5. Write the three `.env.local` files from `cs_supabase status -o env`, as [listed above](#what-bringup-provisions-per-app).
6. Repair the grants. Without this the API's first query fails with `42501`. Source [`scripts/lib/local-postgres-acl.sh`](../../../scripts/lib/local-postgres-acl.sh) and run `frapp_repair_local_acls "$PWD"`, or run this as `postgres` with `psql -X`:

```sql
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role;
```

Don't add grants for `anon` or `authenticated`, or `EXECUTE` on functions. Migrations take those away on purpose.

To check migrations with no Docker at all: `npm run check:pglite-migrations`.

## Live staging egress

These lines let a session reach deployed staging. How to use it: [`live-verification`](../../../.claude/skills/live-verification/SKILL.md).

| Line | Reaches |
| ---- | ------- |
| `staging.frapp.live` | The landing site. `*.staging.frapp.live` doesn't cover it |
| `*.staging.frapp.live` | `app.staging.frapp.live`, the web app |
| `api-staging.frapp.live` | The API. It is beside `staging.frapp.live`, not under it, so it needs its own line |
| `hnoyzpidbmizhbqaiity.supabase.co` | The `frapp-staging` Supabase project |

If the staging project is ever replaced, change its ref here, in the environment's allowed domains, in [`.github/environments.json`](../../../.github/environments.json) and in `scripts/cloud-sandbox-egress-probe.sh`. The migration scripts read `environments.json` and refuse a project it doesn't name.

### Enumerate, do not wildcard

Production and staging share a parent domain on both services, so a wildcard opens production:

| Never add | It also opens |
| --------- | ------------- |
| `*.frapp.live` | `app.frapp.live` and `api.frapp.live` |
| `*.supabase.co` | `unttyvyfezddlyafcydh.supabase.co`, the production database project. Neither ref says which project it is |

Don't add a bare `frapp.live` or `supabase.co` either. Nobody has tested whether that covers subdomains.

`*.staging.frapp.live` is allowed only because everything under it is staging. Don't count on a custom `*.` matching more than one label, whatever the Claude docs say: name the host.

### What this does not unlock

- **Signing in.** Egress only reaches the host. Staging landing still answers with Vercel's own login ([`live-verification` § Vercel Authentication](../../../.claude/skills/live-verification/SKILL.md#vercel-authentication)), and a signed-in check needs a staging test account ([§ Staging smoke credentials](../../../.claude/skills/live-verification/SKILL.md#staging-smoke-credentials)), never a real member's.
- **Provider APIs.** Vercel, Sentry, PostHog and the Supabase Management API are blocked to direct calls, so a `403` there says nothing about a token. Use their MCP connectors, which skip this list. Infisical is the exception: no connector can read its secrets, so it is called directly. An environment outside the token's scope answers `200` with no secrets, not `403`.
- **One deployment's own `*.vercel.app` address.** Only the staging hostnames are listed, and they can lag behind the newest build. Read the alias through the Vercel connector ([`vercel.md`](../../ops/deployment/vercel.md)).
- **Safe writes.** A `POST` to staging is real.

### Checking whether egress is live

Bringup probes it first and writes `.cloud-sandbox-capabilities.json` at the repo root. Read that instead of probing by hand:

```bash
python3 -m json.tool .cloud-sandbox-capabilities.json

# Again, after bringup or on a laptop
bash scripts/cloud-sandbox-egress-probe.sh
```

- Read `probe_ok` first. `false` means the probe couldn't run. Its empty lists don't mean staging is blocked or production is safe. Run it again, or say "unknown".
- `blocked` can also mean the host is down. Say "not reachable", and blame the allowlist only when the line is missing. `curl -sS "$HTTPS_PROXY/__agentproxy/status"` lists what the proxy refused.
- `timeout`, `no_dns` and `unknown` are neither pass nor fail.
- A `SECURITY` warning means a production host answered. Stop and report it: the allowlist has a wildcard or is set to Full. The probe checks three production hosts, not every one.
- The first session in a container gets no `EGRESS:` line at its start. That doesn't mean the probe didn't run: read the file. If the file is missing, look in `/tmp/cloud-sandbox-up.log`.

## Blocked tooling — known list

What a session can't run, beyond the network rules above. Add to this list in the PR that finds something new.

- **Docker and local Supabase** need bringup. Without it, check migrations with `npm run check:pglite-migrations`.
- **Supabase MCP tools.** `.claude/settings.json` doesn't pre-approve any, so they can prompt, and an unattended session can't answer a prompt. Try one before you plan around it.
- **System packages.** `apt-get update` can hang. Plan without it.

## Still out of scope

- **Push notifications, end to end.** Apple's push hosts are blocked. Google's (`fcm.googleapis.com`) is reachable, but a real push needs credentials and a device. Mark these checks blocked ([protocol](../../ci-cd/agent-infra.md#runtime-checks-blocked-protocol)).
- **Live Realtime, Presence, and database access rules under a real sign-in** need the staging lines and a staging test account.
- **Production.** Excluded on purpose, permanently.
