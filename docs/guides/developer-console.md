# The developer console

The console at `https://console.frapp.live` is where the people who build Frapp will see and steer the work: agents, issues and pull requests, the hub and its health ([epic #6608](https://github.com/frapplive/Frapp/issues/6608)). This page says what exists today, who can sign in, how a change reaches the machine and how the machine is rebuilt. As of 2026-12-04 it has sign-in, the allowlist, and two pages with content: Work and Health ([§ What the pages read](#what-the-pages-read)). Agents and Hub are still empty, and Settings shows who is signed in. [#6610](https://github.com/frapplive/Frapp/issues/6610) is the issue this page was written for.

The console is not part of the member app. It has its own Google Cloud project, its own Supabase project in its own Supabase organization, and its own Infisical project. Nothing of a chapter's is stored in it, and no identity of the console's holds a role on staging or production (the setup script checks, and stops if one does).

## The parts

| Part | What it is | Where it is defined |
| ---- | ---------- | ------------------- |
| App | `apps/console`: one Node process that serves the pages and the health route | [`apps/console/`](../../apps/console/) |
| Machine | One small Google Cloud VM, `console` in the project `frapp-console`, on Ubuntu 24.04 | [`scripts/gcp/console-bootstrap.sh`](../../scripts/gcp/console-bootstrap.sh), [`google-cloud.md`](../ops/deployment/google-cloud.md) |
| Front door | Caddy on port 443, with a certificate it gets and renews by itself | [`scripts/gcp/console/Caddyfile.template`](../../scripts/gcp/console/Caddyfile.template) |
| Data | The console's own Supabase project: its Postgres database, and Supabase Auth for GitHub sign-in | `console.supabaseProjectRef` in [`.github/environments.json`](../../.github/environments.json), [`apps/console/migrations/`](../../apps/console/migrations/) |
| Secrets | Two values, kept in the console's own Infisical project and synced to the console project's Secret Manager | [§ Secrets](#secrets) |
| Ids | Project, host and Supabase project, in one block | `console` in [`.github/environments.json`](../../.github/environments.json), read through `consoleIds()` |

The machine's public address is deliberately not in this repository, which is public. The owner has it, and DNS has it.

## Who can sign in

Only the accounts in [`apps/console/allowlist.json`](../../apps/console/allowlist.json). Everyone else who signs in with GitHub gets a plain "not available" page. To add someone, add their GitHub numeric id and login to that file (`gh api users/<login> --jq .id`) and merge; it takes effect at the next deploy.

The id is what the server checks. A GitHub login can be renamed and then registered by someone else, so the login in the file is only for people reading it.

How sign-in works, in order:

1. The browser goes to the console's Supabase project, which sends it to GitHub and holds the GitHub OAuth app's secret. The console never sees that secret.
2. Supabase returns a one-time code to `/auth/callback`. The server trades it for the person's tokens, using a PKCE verifier it put in a short-lived cookie at step 1.
3. The server asks GitHub who the account is, using the GitHub token from step 2, and compares the numeric id with the allowlist.
4. It ends the Supabase session either way, and for an allowed account starts a session of its own: a random id in an `HttpOnly` cookie, of which the database holds only the SHA-256, good for 12 hours.

The allowlist is checked again on every request, so removing an account ends its access at the next deploy even if it holds a session. Every sign-in, refusal and sign-out is a row in `console.audit_log`. Each form post carries the session's CSRF token and is refused from another origin.

Both tables have row level security on and no grants, and the project's Data API is off, so a signed-in GitHub account that is not on the allowlist can read nothing through Supabase either. Only the server, which connects as the database's owner, reads them.

## What the pages read

Work and Health read this repository from GitHub's public API, in [`apps/console/src/github.ts`](../../apps/console/src/github.ts). The repository is public, so the console holds no GitHub token and can change nothing on GitHub: every row is a link to the issue or pull request, and "+ New issue" opens GitHub's own form.

- **Work** lists the open issues labelled `in-review`, `in-progress` and `triage`, and the 25 most recently changed `P1` and `P2` issues of the Backlog with a count of the whole Backlog. `routine-state` and `incident` issues are left out. An issue's epic is its parent issue, its pull request is the open one whose body says `Fixes #N`, and "asked by" is the `Asked by:` line of its body, or its author.
- **Health** shows the console's own state (the release it runs, the database, signed-in sessions), the open `incident` issues, the newest `staging` and `production` deployment with how many commits on `main` production does not have, and the newest CI run on `main`.

Without a token GitHub allows one address 60 requests an hour and 10 searches a minute. A page is about ten requests, so the answer is kept for fifteen minutes in the process's memory, and a failed read is tried again after a minute. A page never waits on GitHub while it has an answer under an hour old: it shows that one, and the newer one is read behind it for the next look. The console also reads both pages once when it starts. When GitHub refuses or is down, the page shows the last answer with the time it was read and says why it is old. A restart forgets the answer. If the limit starts to bite, a read-only token in the console's Infisical project raises it to 5,000 an hour; nothing here needs one yet.

The pages are plain HTML from the server with one stylesheet and no script. The typeface is Figtree, copied from [`packages/theme/fonts/`](../../packages/theme/fonts/) into the build and served by the console itself, because its content policy lets a page load nothing from another site.

## The agent door

`/agent/*` is reserved for Claude sessions calling in, one token per person, built in a later phase. Today the server answers 404 there. The front door already enforces who may knock: it serves `/agent/*` only to Anthropic's published outbound address ranges and closes every other caller's connection without an HTTP response. The ranges are in [`anthropic-outbound-ranges.txt`](../../scripts/gcp/console/anthropic-outbound-ranges.txt) with the date they were read; when [Anthropic's page](https://platform.claude.com/docs/en/api/ip-addresses) changes, change the file, merge, and run the machine script again.

## How a change reaches the machine

Nobody logs in to the machine to deploy, and nothing in GitHub can.

1. A merge to `main` that touches the console runs [`console-deploy.yml`](../../.github/workflows/console-deploy.yml). It tests and builds the app, then publishes the build to the bucket `frapp-console-releases` as `releases/<commit>.tar.gz` and points `current.json` at it. The job signs in to Google with its OIDC token as `console-deployer`, which can write to that bucket and nothing else.
2. On the machine a timer runs the updater once a minute ([`console-release.mjs`](../../scripts/gcp/console/console-release.mjs)). It downloads the release `current.json` names, checks its SHA-256, unpacks it beside the others, points `/opt/console/current` at it in one rename and restarts the console.
3. The updater then asks the console's health route whether that release is serving. If it is not within 90 seconds, the updater points `current` back at the release before, restarts again, and remembers the failed release so it is not tried twice. The log line is `rolled_back` (`journalctl -u console-release.service`).

A release is not started while the running one is unhealthy, because then a failed health check would say nothing about the new release. So a paused or unreachable database delays a deploy; it does not get a good release marked bad.

Migrations are applied by the server at boot, each in its own transaction. One that has shipped is never edited: the server keeps each one's checksum and refuses to boot on a changed file, and [`migrations.lock.json`](../../apps/console/migrations.lock.json) fails the tests first. A new migration is a new file and a new line in that lock. The member database's migration checks (`npm run check:migration-safety`) do not read this folder. Because a rollback runs older code against the newer schema, a migration must leave the schema usable by the release before it: add, never rename or drop in the same release.

To take a release back by hand, re-run the Console deploy run that published the one you want. To make the machine try a failed release again: `sudo /opt/console/node/bin/node /opt/console/bin/console-release-run.mjs --forget-bad` on the machine.

`/healthz` answers 200 with the release while the database is reachable and 503 when it is not, so it is the route for an uptime check. `/livez` only says the process is answering; the updater uses it to restart a console that has gone silent for three minutes.

## Rebuilding the machine

Two scripts, both safe to run again. The first runs in Cloud Shell, because cloud sessions have no Google Cloud login. The second runs on the machine.

1. **The project and the machine:** [`scripts/gcp/console-bootstrap.sh`](../../scripts/gcp/console-bootstrap.sh). Its header lists everything it makes. With `--infisical-org-id <uuid>` it also makes the account Infisical's sync acts as.
2. **The software on the machine:** [`scripts/gcp/console-machine.sh`](../../scripts/gcp/console-machine.sh). From Cloud Shell, as one line:

   ```bash
   gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet --command='rm -rf /tmp/frapp && mkdir /tmp/frapp && curl -fsSL https://codeload.github.com/frapplive/Frapp/tar.gz/refs/heads/main | tar -xz -C /tmp/frapp --strip-components=1 --wildcards "*/scripts/gcp" && sudo bash /tmp/frapp/scripts/gcp/console-machine.sh'
   ```

   It installs Caddy, one pinned Node, the user `console`, the hardened service and the updater, then fetches whatever release is published. It ends with the machine's state and how many things it changed, which is 0 on a machine already set up.

The machine takes SSH only through Identity-Aware Proxy, with OS Login; port 22 does not answer from the internet. Run the machine script again after a change under [`scripts/gcp/console/`](../../scripts/gcp/console/) or to the Node version in the script. A change to the console's own code needs no visit.

CI runs the machine script for real on a clean Ubuntu 24.04 (the `console-machine` job, [`console-machine-check.sh`](../../scripts/ci/console-machine-check.sh)): a blank machine to a serving console, a second run that changes nothing, a broken release rolled back by the machine, and the agent door closed to an unlisted address.

## Secrets

The console needs two values, and neither is in the repository or on the machine's disk. The server reads both from the console project's Secret Manager at boot, with the machine's own identity ([`src/secrets.ts`](../../apps/console/src/secrets.ts)).

| Name | What it is |
| ---- | ---------- |
| `DATABASE_URL` | The Supabase database's session pooler connection string. The pooler, because the machine has no IPv6 and the direct host is IPv6-only on Supabase's free plan |
| `SUPABASE_PUBLISHABLE_KEY` | The Supabase project's publishable key, which its sign-in endpoints ask for. Not the service key |

Both live in the console's own Infisical project, environment Production, and a GCP Secret Manager sync copies them to `frapp-console` (owner's pick, 2026-12-04; set up that day). Change a value in Infisical, never in Secret Manager, as for every other app secret ([`SECRETS_MANAGEMENT.md`](../internal/environment/SECRETS_MANAGEMENT.md)). The console reads a changed value at its next restart. `ANTHROPIC_API_KEY` is never set on this machine.

The connection to the database is encrypted. How is decided in the server alone: a `sslmode` in the stored URL is dropped before it reaches the driver, which would otherwise let it replace the server's setting. It is also verified against Supabase's certificate authority only when a release carries `supabase-ca.crt` beside `server.mjs`; no release does yet, and until one does the server reports the database as not verified.

## Choices recorded here

- **No web framework and no client JavaScript.** The server is Node's own `http` module and the pages are HTML the server writes, with one stylesheet. An empty console needs nothing more, the build is one bundled file plus static assets, and there is no client bundle to keep in step. The pages carry a plain placeholder style until the console's own look, picked on the concept canvas on 2026-12-02, is built with the pages.
- **Live updates will be the server's own WebSocket stream**, not Supabase Realtime, when the first live panel is built. The allowlist is enforced in one place, the server, and Realtime would add a second door (Supabase's API, with its own row level security to keep right) for the same data.
- **A pinned Node from nodejs.org, not a distribution package.** The machine runs the exact version the script names, checked against its published SHA-256, and CI installs the same one.
- **One machine, a free Supabase project** (owner, 2026-12-04; costs and the options ruled out are on the epic).

## Running it locally

```bash
npm run build -w frapp-console
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
SUPABASE_PUBLISHABLE_KEY=anything \
CONSOLE_PUBLIC_URL=http://localhost:8080 \
node apps/console/dist/server.mjs
```

That serves the sign-in page against the local Supabase database; a real sign-in needs the console's Supabase project, whose redirect list names only `https://console.frapp.live`. `npm run test -w frapp-console` runs the suite against an in-process Postgres, with Supabase and GitHub stood in for.

The console clears ended sessions from its database every hour. That is also what touches the database when nobody is signed in, which matters because Supabase pauses a free project that sees no activity for a week.

## Not built yet

Tracked on [#6610](https://github.com/frapplive/Frapp/issues/6610) and the epic: the uptime alert, the nightly database dump and its restore test, the Agents and Hub pages, and the agent door itself.
