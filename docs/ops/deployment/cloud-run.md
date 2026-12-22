# Cloud Run (API)

The API runs on Google Cloud Run ([#5228](https://github.com/frapplive/Frapp/issues/5228)). Paul decided this on 2026-11-16, which changes [ADR-24](../../../spec/architecture/adr/adr-24.md) decision 1, and it replaced Render on 2026-11-17. This page is the runbook for the Google side. What runs inside the process (its workers, sweeps and health check) is [`api-process.md`](api-process.md).

**State (2026-11-18):** both projects have run the setup script (staging's project number is `211663803311`, production's is `930610426605`). Both have Infisical's sync account, and Infisical syncs each environment into its project ([`SECRETS_MANAGEMENT.md` § Cloud Run API](../../internal/environment/SECRETS_MANAGEMENT.md#cloud-run-api-synced-to-secret-manager)). Both ran the current script again on 2026-11-16, so `frapp-api-runtime` can call Vertex AI in each project without a key file. Both ran it again on 2026-11-17, after it gained its request-log exclusion ([#5268](https://github.com/frapplive/Frapp/issues/5268)), so Google's request logs in both projects leave out the calendar feed and OAuth callback rows. Both environments deploy to Cloud Run ([§ Deploys](#deploys)), and each API host reaches its service through its load balancer ([§ Address](#address)): `api-staging.frapp.live` since 2026-11-17 00:00 UTC, `api.frapp.live` since 16:47 UTC that day ([§ Production's first deploy](#productions-first-deploy)). Render's two API services were suspended that day and deleted once Render left the repo ([#5380](https://github.com/frapplive/Frapp/pull/5380)). Both ran [`scripts/gcp/observability.sh`](../../../scripts/gcp/observability.sh) on 2026-11-18 UTC (the evening of 11-17 in New York), so each has its uptime check, the five alert policies emailing the team address, and the Secret Manager data-access log ([§ Observability](#observability)).

## Shape

| Piece | Staging | Production |
| --- | --- | --- |
| Google Cloud project (frapp.live organization) | `nonprod` | `prod` |
| Region | `us-east4` (Ashburn) | `us-east5` (Columbus) |
| Cloud Run service | `frapp-api`, 1 vCPU, 1 GiB | `frapp-api`, 1 vCPU, 1 GiB |
| Instances | instance-based billing, min 0, max 1 | instance-based billing, min 1, max 1 (the minimum is the service's, the maximum each revision's; [§ Watching a new revision](#watching-a-new-revision-and-rolling-back)) |
| Image | built on GitHub by the staging deploy, pushed to `us-east4-docker.pkg.dev/<nonprod>/frapp/api` | built from the same commit by Deploy production, pushed to `us-east5-docker.pkg.dev/<prod>/frapp/api` |
| Secrets | Infisical `staging`, synced to this project's Secret Manager | Infisical `prod`, synced to this project's Secret Manager |
| Address ([§ Address](#address)) | `api-staging.frapp.live`, through a Google load balancer, the only public path | `api.frapp.live`, through a Google load balancer, the only public path |

**Why two regions.** The API makes several database calls per request, so each environment runs next to its Supabase project. `frapp-staging` is in AWS `us-east-1` (Virginia) and `frapp-prod` is in `us-east-2` (Ohio), both read through the Supabase API on 2026-11-16. Ashburn and Columbus are the Google regions in those metros. Render ran both environments in Ohio, so there staging always paid the trip to Virginia.

**Why instance-based billing.** The API is more than a request handler. It runs every `@ReportedCron` sweep ([`api-process.md` § In-process scheduled jobs](api-process.md#in-process-scheduled-jobs)) and holds the chat push worker's Supabase Realtime subscription ([`api-process.md` § In-process chat workers](api-process.md#in-process-chat-workers)). Request-based billing throttles the CPU between requests, which would stall both.

**Why staging sleeps.** Staging runs at min 0 to keep it cheap, the same way Render's free staging slept. Cloud Run stops the instance about 15 minutes after its last request. Raising min to 1 makes staging always on, for about $45 a month more, which Paul ruled out (2026-11-26, [#6123](https://github.com/frapplive/Frapp/issues/6123)). A wake on a schedule would cost nearly the same: instance-based billing charges for the idle tail after every request, so a poke every few minutes keeps it billed all the time. So the database wakes the API only when there is work:

- **A chat message wakes it (#6123).** An `AFTER INSERT` trigger on `chat_messages` calls `wake_api()`, which sends `GET <API origin>/health` through Supabase's `pg_net`, at most once a minute. Cloud Run starts an instance for the request, and the push worker catches up on the messages that came in before it subscribed ([`api-process.md` § In-process chat workers](api-process.md#in-process-chat-workers)), so the push arrives late (a cold start, about 10 to 20 seconds) instead of never. The API writes its own origin, from `API_URL`, into the one-row `api_wake` table at boot, so nothing is set by hand ([migration page](../database/migrations/20261127184653_api_wake_chat_push_catch_up.md)). Each wake costs the instance's idle tail, about 15 minutes or 2 cents. Production runs at min 1, so there the request is one it answers awake.
- **Due work wakes it (#6188).** The database's `pg_cron` job `wake-api-if-due` runs every 5 minutes and calls `wake_api()` only when `api_work_due(now())` finds something a sweep has to send:
  - an event someone is required at, whose 30-minute reminder window opens within 5 minutes, with no reminder claim;
  - a timed task coming due, or just past due, without its claim;
  - a repeating task's next copy to make;
  - a chat reminder, a meeting-date reminder or a scheduled message that is due.

  Each check looks 5 minutes ahead, so the instance is up when the item comes due, and at most 30 minutes back, so nothing keeps it awake for good ([migration page](../database/migrations/20261127210946_wake_api_when_reminders_due.md)). A night with nothing due wakes nothing. Expect one wake per cluster of due items that falls while the instance sleeps, a few a day for one chapter, about 2 cents each. An item the sweep handles without leaving a claim behind, such as an event whose required members are all excused, keeps the instance awake until its window ends, at most about an hour.
- **The morning reminders wake it (#6213).** Some sweeps send only on an hourly tick while the member's own clock reads 09:00 to 11:59: the daily task reminders, the recruitment follow-up and stale pushes, and Sunday's weekly recap. The birthday post goes out from 09:00 on a half-hourly tick. An instance woken mid-hour stops before the next tick, so the same job also asks `api_morning_work_due(now())`. It is true only at the job's `:55` run, and only when some member whose clock reads 09:00, 10:00 or 11:00 at the coming hour has one of those pending without its claim. Their zone is the one their pushes use (`time_zone`, then `quiet_hours_tz`, then New York). The instance is up for the `:00` tick, and its idle tail covers the birthday sweep's tick too ([migration page](../database/migrations/20261202204747_wake_api_for_morning_reminders.md)). Expect one wake per zone on a morning with something to send, about 2 cents, and a 10:00 or 11:00 wake only for something still pending then (a send that failed, a follow-up set after 09:00). A morning with nothing pending wakes nothing, with two bounded exceptions where the sweep's permission check, which the database doesn't copy, sends nothing: a stale prospect whose owner can't work prospects any more (up to three wakes a day for a week), and a member without `members:view` on Sunday (one wake). Invoice reminders aren't in the check while dues is off for the beta (`BETA_OFF_MODULES`), since they send nothing then.
- **What still waits for some other wake.** The other sweeps, such as poll expiry, auto-absent, chat timeouts, prediction payouts and the push receipt sweep, run late, at the next wake; poll expiry and auto-absent look back 24 hours, and push receipts are kept a day ([`api-process.md` § In-process scheduled jobs](api-process.md#in-process-scheduled-jobs)).

**Why one copy.** Each service has max 1 until two things become safe across copies: the push worker's per-process channel cache ([#2917](https://github.com/pdcarlson/Frapp/issues/2917)) and the per-process request throttler ([#2307](https://github.com/pdcarlson/Frapp/issues/2307)). A deploy still overlaps the old and new revision for a short time. During that overlap, the sweeps rely on the multi-replica guards in [`api-process.md` § In-process scheduled jobs](api-process.md#in-process-scheduled-jobs). The channel cache's 30-second window from #2917 applies too.

## Identities

`scripts/gcp/bootstrap.sh` creates these in each project. None of them has a key.

- **`frapp-api-runtime`** is the identity the API runs as. It can read its own project's Secret Manager values, call Vertex AI in its own project, and mint tokens for `frapp-docs`. Once `desktop-downloads.sh` has run for its environment, it can also read that environment's desktop releases bucket and sign as itself, which is how it makes download links without a key (`scripts/gcp/desktop-downloads.sh`, [`desktop-releases.md`](desktop-releases.md)).
- **`frapp-docs`** is the Google Drive account chapters share folders and files with ([`integrations.md` § 7C](integrations.md#7c-google-drive), #5434). It holds no project role; the API acts as it, so it has no key.
- **`frapp-deployer`** is the identity a GitHub Actions deploy acts as. It can manage Cloud Run, push to its project's registry, list secrets, and run revisions as `frapp-api-runtime`. It holds `run.admin` because the deploy also turns off Cloud Run's invoker check, which is what makes the API public. Try narrowing it to `run.developer` once the deploy path works. Production's deployer can also read staging's registry, which it was given to copy staging's image; production builds its own since #5228, so nothing uses that grant now ([#5335](https://github.com/frapplive/Frapp/issues/5335)). It also writes its environment's desktop releases bucket (`desktop-downloads.sh`).
- **GitHub sign-in** goes through the workload identity pool `github`, provider `frapplive-frapp`. It accepts a GitHub token only when all three of these hold:
  - the repository is `frapplive/Frapp`;
  - the owner is the matching owner, checked by numeric id along with the repository, so both survive a rename;
  - the job runs in that project's GitHub environment (`staging` or `production`).

  That keeps staging's deploy out of production. The script refuses to wire a project to the other environment: staging needs "nonprod" or "staging" in the project's name or id, and production needs "prod" without either. [`gcp-bootstrap.test.mjs`](../../../scripts/ci/__tests__/gcp-bootstrap.test.mjs) pins these rules.
- **The developer console's `console-runtime@frapp-console.iam.gserviceaccount.com`** may hold one grant here, in staging only: `roles/run.viewer` on the `frapp-api` service itself, never on the project. Health › Uptime uses it to ask Cloud Run whether the revisions taking staging's traffic are ready (reading the service, and any revision serving that is not its latest ready one, which happens only in a deploy's few minutes between its new revision becoming ready and traffic moving; whether this grant covers that revision read is not yet proven, and if Google refuses it the row reads Needs access for those minutes, never down: [#7892](https://github.com/frapplive/Frapp/issues/7892)), which never sends the sleeping service a request ([developer console guide § Health](../../guides/developer-console.md), [#7183](https://github.com/frapplive/Frapp/issues/7183)). `console-bootstrap.sh` refuses any console identity with a role at project, folder or organization level here; a binding on one service is outside what that check reads, and this is the one such binding allowed. It is made by hand ([#7380](https://github.com/frapplive/Frapp/issues/7380), made 2026-12-08), and without it Health's row reads Needs access. The command:

  ```
  gcloud run services add-iam-policy-binding frapp-api --project=cs-project-6vw9f5xp --region=us-east4 \
    --member=serviceAccount:console-runtime@frapp-console.iam.gserviceaccount.com --role=roles/run.viewer
  ```

  Both API projects may also sit in the **metrics scope of `frapp-console`**, which is not a grant here. Speed › API reads the `frapp-api` service's CPU, memory, instances, requests and latency from Cloud Monitoring through it, as `console-runtime` with `roles/monitoring.viewer` on `frapp-console` alone ([#7513](https://github.com/frapplive/Frapp/issues/7513)). A metrics scope shares metrics, never logs or data, and binds no role on the monitored project, so the bootstrap check above still finds nothing. It is added by hand ([#7866](https://github.com/frapplive/Frapp/issues/7866) holds the steps), and until it is, Speed › API says Needs access for Cloud Run.
- **`infisical-<org id prefix>`** is created only with `--infisical-org-id`. It is the account Infisical Cloud's sync acts as.
  - Infisical signs in as its own `infisical-us@infisical-us.iam.gserviceaccount.com` and impersonates this account.
  - Infisical requires the account's name to end with the first two parts of the Infisical organization id. That is how it keeps one customer from impersonating another customer's account.
  - Infisical's Secret Sync setup asks for Secret Manager Admin, so this account can read, change and delete every secret in its project.
  - It also has Service Usage Viewer, which only shows which Google services are on. Infisical checks that Secret Manager is on before it lists a project for a sync, so without it the sync's project list is empty (found 2026-11-16).

## Secrets

Infisical stays the one place a value changes ([`SECRETS_MANAGEMENT.md`](../../internal/environment/SECRETS_MANAGEMENT.md)). Each environment's GCP Secret Manager sync copies its values into its own project, so the staging service can't read production's.

Cloud Run reads a secret-backed environment variable when an instance starts. So a value reaches the API only on a deploy, the deploy step pins each secret to the version that is current when it deploys. A copy that starts later, such as staging waking up, still uses the pinned version. So the rule is: change the value in Infisical, then redeploy. On staging that redeploy comes only with a merge that changes the API image ([§ Deploys](#deploys)).

Cloud Run sets `PORT` itself and rejects it as a variable, so the deploy skips that one. The container still listens on 3001, and the service declares that port.

The API reads every value from its environment. The read-at-boot path from #2506 is gone: Paul dropped it on 2026-11-16 for a sync, because Infisical's free plan can't stop a boot-time identity from reading every environment ([`SECRETS_MANAGEMENT.md` § Cloud Run API](../../internal/environment/SECRETS_MANAGEMENT.md#cloud-run-api-synced-to-secret-manager)).

**Vertex AI signs in without a key file.** On Cloud Run, `GOOGLE_VERTEX_PROJECT` alone is enough: with `GOOGLE_VERTEX_CREDENTIALS_JSON` unset, the API calls Vertex as `frapp-api-runtime`, which the setup script lets call Vertex AI in its own project (`roles/aiplatform.user`). Anywhere else, boot still refuses the project without a key. Staging's `GOOGLE_VERTEX_PROJECT` is already the nonprod project (checked in Infisical on 2026-11-16), and production's should be the prod project. Staging's key file only served Render, so with Render gone: delete `GOOGLE_VERTEX_CREDENTIALS_JSON` from Infisical `staging`, delete the key in the nonprod project (**IAM → Service accounts → Keys**), then remove `nonprod`'s exception to the key-file policy ([`google-cloud.md` § Organization policies that bite](google-cloud.md#organization-policies-that-bite)).

## Projects

Staging runs in `nonprod` (`cs-project-6vw9f5xp`) and production in `prod` (`cs-project-nyit2x59`), both in the frapp.live organization. The organization's folders, the other projects, billing and who holds which role are in [`google-cloud.md`](google-cloud.md).

## Setup, once per project

Run these in Cloud Shell, signed in as an owner of the frapp.live organization. Do staging first:

```bash
git clone https://github.com/frapplive/Frapp && cd Frapp
bash scripts/gcp/bootstrap.sh staging cs-project-6vw9f5xp
bash scripts/gcp/bootstrap.sh production cs-project-nyit2x59 --staging-project cs-project-6vw9f5xp
```

The script can be run again safely. It refuses a project that has no billing account. A first run can briefly hit "does not exist" while Google catches up on a new account. The script retries that for about a minute, and running it again finishes the job. At the end it prints the project number, region, registry, accounts and identity provider. None of these are secret, and the staging deploy step of #5228 records them in [`.github/environments.json`](../../../.github/environments.json).

**Infisical.** Run the script again with `--infisical-org-id <uuid>`, using the id from Infisical's organization settings. Then, in Infisical, add a GCP connection that uses that account, and add a GCP Secret Manager sync for each environment into its own project.

If Google refuses the grant because the principal "does not belong to a permitted customer", the organization's Domain restricted sharing policy (`iam.allowedPolicyMemberDomains`) is blocking Infisical's account. It did on 2026-11-16. The fix allows Infisical's customer ID `C03rsjmyl` in the two API projects only, on top of what the organization allows (`inheritFromParent`), rather than for the whole organization:

```bash
for p in cs-project-6vw9f5xp cs-project-nyit2x59; do gcloud services enable orgpolicy.googleapis.com --project="$p" && printf 'name: projects/%s/policies/iam.allowedPolicyMemberDomains\nspec:\n  inheritFromParent: true\n  rules:\n  - values:\n      allowedValues:\n      - is:C03rsjmyl\n' "$p" > /tmp/drs.yaml && gcloud org-policies set-policy /tmp/drs.yaml --billing-project="$p"; done
```

The org-policy service has to be on in the project a call is billed to, which Cloud Shell's default project isn't, hence the `services enable` and `--billing-project`. Wait a couple of minutes for the policy to take effect, then run the script again.

**Images.** Each registry keeps its 50 newest images and deletes older ones after 90 days. Deploy production builds the commit's image itself rather than copying staging's: the source-map check counts only maps this run's build uploaded, and production can ship a commit staging never deployed. The setup script still lets production's deployer read staging's registry, which nothing uses now ([#5335](https://github.com/frapplive/Frapp/issues/5335)).

## Observability

Paul asked on 2026-11-16 for full observability from the first day. Sentry (errors, traces) and PostHog (product events) stay as they are ([`spec/behavior/observability.md`](../../../spec/behavior/observability.md)); Google adds the rest, and the privacy rules there still hold (no email, IP, token or body in the API's own logs).

- **API logs.** Cloud Run sends stdout and stderr to Cloud Logging (**Logging → Logs Explorer**, resource *Cloud Run Revision*). The API writes one JSON record per line there, with a `severity`, so a query can filter by level or by a request-log field, for example `jsonPayload.data.statusCode>=500` or `jsonPayload.requestId="req_…"` ([§ Structured Logging](../../../spec/behavior/observability.md#structured-logging)).
- **Google's request log.** Cloud Run also logs every request it serves (`run.googleapis.com/requests`), with status, latency and size. That log holds the caller's IP address, and Google offers no way to drop only that field; Paul was told on 2026-11-16 and it is kept unless he says otherwise.
- **Audit logs.** Every deploy, traffic move and permission change is in the project's audit log (**Logging → Logs Explorer**, log name `cloudaudit.googleapis.com/activity`), on by default.
- **Retention and cost.** Logs stay 30 days in the `_Default` bucket. Ingestion is free up to 50 GiB a month per project, far above the API's volume.

**Uptime, alerts and secret reads** come from [`scripts/gcp/observability.sh`](../../../scripts/gcp/observability.sh), run once per project in Cloud Shell after the balancer exists: `bash scripts/gcp/observability.sh <staging|production> <project-id> <alert-email>`. The email is an argument because the repository is public. It makes one email channel, *Frapp alerts*, and sends every alert there. Email is the pager ([`alert-routing.md`](../alert-routing.md)). A rerun finds each piece by its display name and updates it to match the script (an uptime check on another host is replaced), so a changed threshold reaches a project by running it again. A policy renamed in the script leaves its old copy behind, to delete in **Monitoring → Alerting**.

| What | Fires when |
|---|---|
| Uptime check *Frapp API (&lt;env&gt;) /health/ready* | Runs every minute from Google's checker regions, certificate validated. Its policy, *not answering*, fires when more than one region fails. |
| *5xx burst* | More than 10 responses with a 5xx status in five minutes, held for a minute (Cloud Run's request count). |
| *container crashed* | Cloud Run's system log shows a non-zero exit, a kill by signal (an abort, a crash, SIGKILL; not the SIGTERM of a scale-down), a memory kill or a failed probe. At most one email per five minutes. |
| *memory near the limit* | A container above 85% of its 1 GiB for five minutes. |
| *error log burst* | More than 20 of the API's own log lines at ERROR or above in five minutes, held for a minute (the log-based metric `frapp_api_error_logs`). It leaves out both the request log and the API's own report of each 5xx (`jsonPayload.data.statusCode>=500`), which *5xx burst* already counts, so it sees the errors a response doesn't show, such as a failed push. |
| Secret Manager data-access audit log | Not an alert: every secret read, by the deploy or the service, lands in `cloudaudit.googleapis.com/data_access`. |

An incident closes once its condition stops being met, and the two bursts count a quiet stretch with no data as over, so the next burst emails again. A log match, or a metric that stopped reporting, closes itself after a day. Sentry's own uptime and error-spike rules ([`alert-routing.md`](../alert-routing.md)) still run; Google's add what Sentry can't see: a host that doesn't answer at all, crash loops and memory. The thresholds and the crash-log patterns are a first guess, made before any production traffic; tune them in the script if they're noisy or quiet.

## Nightly backup trigger

**State (2026-12-03): running.** Paul created the job on 2026-12-01, and a manual run of it that day started Nightly Backup run 46731498864. Its first scheduled dispatch started run 46825117157 at 06:30:07Z on 2026-12-02: all four backup jobs passed and the Sentry monitor checked in ok. The same night GitHub's own schedule started 12-01's run at 03:10Z, almost 21 hours late. The dispatch on 2026-12-03 started its run at 06:30:07Z too. On those two nights the monitor's margin dropped from 12 hours to 3 ([#6387](https://github.com/frapplive/Frapp/issues/6387) had asked for "a few nights").

Nightly Backup ([`db-backup.yml`](../../../.github/workflows/db-backup.yml)) backs up both databases and both Storage mirrors, and it runs on GitHub. GitHub's own schedule started it between 13:40Z and 18:30Z from 2026-11-14 to 11-29, 7 to 12 hours after its 06:30 `cron:`, and on 2026-11-30 not by 19:00Z, so the Sentry monitor `production-db-backup` reported the night missed (FRAPP-API-6). The backups themselves were succeeding. Paul picked Google Cloud Scheduler to start it instead (2026-11-30). One job in the **prod** project, `nightly-backup-dispatch` in `us-east4`, calls GitHub's workflow-dispatch API for `db-backup.yml` on `main` at 06:30 UTC. The workflow's `cron:` stays as the fallback, so a night whose dispatch fails still gets a late backup. The Sentry monitor's margin is 3 hours, so a night this job fails is usually reported missed at 09:30Z. A miss has other causes too, and GitHub's fallback can start a run inside the margin and hide a failed dispatch; [`alert-routing.md`](../alert-routing.md) has both.

**Set it up, or give it a new token**, in Cloud Shell as an owner:

1. Make a fine-grained GitHub token at **github.com → Settings → Developer settings → Fine-grained tokens → Generate new token**: resource owner `frapplive`, repository access *Only select repositories* → `frapplive/Frapp`, repository permission **Actions: Read and write**, nothing else. Pick the longest expiry allowed and note the date.
2. Run `bash scripts/gcp/backup-trigger.sh <prod-project-id>` and paste the token when asked. It first asks GitHub whether the token may dispatch the workflow (a dispatch on a branch that doesn't exist, so no run starts), then creates the job, or updates it when it exists. Nothing it prints or logs contains the token.
3. Prove it: `gcloud --project=<prod-project-id> scheduler jobs run nightly-backup-dispatch --location=us-east4`, then a `workflow_dispatch` run of *Nightly Backup* appears at the top of the workflow's Actions page within a minute. It is one extra backup, which is harmless.

**What the token can do.** Actions: Read and write is the narrowest permission GitHub accepts for a dispatch, and it covers every workflow in the repository. Its holder can start any workflow that has `workflow_dispatch` (Deploy production still waits for its reviewers, but the mobile rollback, in the reviewer-free `automation` environment, does not), start this one with its guard-relaxing Storage inputs, disable any workflow's schedule (backups and watchdogs included), cancel runs and delete their logs. Cloud Scheduler keeps it in the job's `Authorization` header, which anyone with `cloudscheduler.jobs.get` in the prod project can read: its owners, and anyone ever given Viewer or a Cloud Scheduler role there. Keep those roles off the prod project, or move the token behind Secret Manager first.

When the token expires, GitHub refuses the dispatch (401) and the run falls back to GitHub's late `cron:`: repeat steps 1 to 3. **Cloud Scheduler → nightly-backup-dispatch** shows each attempt's result.

## Deploys

Both environments deploy here from the shared deploy job ([`_deploy.yml`](../../../.github/workflows/_deploy.yml), step "Deploy the API to Cloud Run"), with the ids in each environment's `cloudRun` block of [`.github/environments.json`](../../../.github/environments.json). Staging deploys the API after a merge to `main` that changes something its image is built from (`scripts/ci/plan-staging-deploy.mjs`); a merge that doesn't, or a re-run of **Deploy staging** for the commit staging already serves, uploads web and landing at most and leaves the API on its pinned secret versions, and nothing forces a redeploy yet ([#5406](https://github.com/frapplive/Frapp/issues/5406); 2026-11-17: a re-run skipped the API after the Google Calendar values were set, and #5380's merge loaded them). Production when Paul dispatches **Deploy production**, after its migrations and never on a dry run or a migrations-only run. The run:

1. Builds the commit's image ("Build the API image") on the runner; a production dry run builds it as a rehearsal without uploading source maps. Then it pushes it to the project's own registry (`<region>-docker.pkg.dev/<project>/frapp/api`), tagged with the commit. Cloud Run takes it by digest.
2. Signs in as the project's `frapp-deployer` with GitHub's OIDC token, so no Google key is stored anywhere ([`scripts/ci/lib/gcp.mjs`](../../../scripts/ci/lib/gcp.mjs)). Google accepts the token only from this repository's GitHub environment of the same name, `staging` or `production`. The job's `id-token: write` would let any step ask for that token, so the steps that install or build dependencies run without the two variables it takes, and the Vercel steps' environment leaves them out.
3. Pins every secret in the project's Secret Manager to its current version, leaving out `PORT`, any secret with no enabled version, and any secret Infisical no longer holds: the sync never deletes one (deletion protection), so without this a value removed in Infisical would keep reaching the API. The log names each one left out.
4. Writes the whole service with a new revision named `frapp-api-<commit>-<suffix>`. The previous revision keeps all traffic; the new one gets the `candidate` tag. The write also sets the service's ingress to internal-and-cloud-load-balancing, so only the balancer reaches it ([§ Address](#address)).
5. Polls `candidate.<API host>/health/ready`, which the balancer sends to the tagged revision, until it reports the commit. If it never does, it drops the tag, so the failed revision answers nowhere, and the run fails with the previous revision still serving. Before the first write it checks that the candidate host resolves, and stops with nothing written if it doesn't. A service's first deploy has no previous revision, so it skips the candidate and serves the new revision at once.
6. Walks the candidate as a signed-in member and officer of the made-up deploy-walk chapter ([`deploy-walk.mjs`](../../../scripts/ci/deploy-walk.mjs), [#7640](https://github.com/frapplive/Frapp/issues/7640)): an app open, a message sent, read back and deleted, and an officer-only read allowed one way and refused the other. Any failure drops the tag and fails the run, as in step 5. [`ci-cd.md` § Deploy verification](ci-cd.md#deploy-verification) has what the walk does and how its chapter is fenced.
7. Moves all traffic to the new revision. The workflow's next step checks the API host (`API_HEALTHCHECK_URL`, from Infisical) serves the commit. Every write keeps the `known-good` tag where it is; a service with none yet gets it on the revision serving before the move.
8. Watches the new revision for ten minutes once it takes traffic, and moves traffic back by itself if it fails ([§ Watching a new revision, and rolling back](#watching-a-new-revision-and-rolling-back)).

[`deploy-cloud-run.mjs`](../../../scripts/ci/deploy-cloud-run.mjs) does steps 2 to 7, [`api-watch.mjs`](../../../scripts/ci/api-watch.mjs) step 8, from the trusted ref's copy of `scripts/ci`, like the checks. The plan, and the run's served-commit and client checks that follow, read the same API host every client calls. Every check goes through the balancer, because the service's `run.app` addresses refuse anyone else. The deploy owns the service's settings (instances, CPU, memory, account, port, secrets), so a setting changed by hand in the console is put back by the next deploy. Change it in `environments.json` or the script instead.

### Watching a new revision, and rolling back

Since [#7641](https://github.com/frapplive/Frapp/issues/7641) (Paul, 2026-12-10: a "test in prod mindset with a rollback setup", with a 10-minute watch for now), every new revision is watched once it takes traffic. If it fails, traffic goes back to the last proven revision by itself, in seconds, with no rebuild. The watch is [`api-watch.mjs`](../../../scripts/ci/api-watch.mjs), and its header has the full reasoning.

- **Where it runs.** On staging it is its own workflow, **API watch (staging)** ([`api-watch.yml`](../../../.github/workflows/api-watch.yml)), started when **Deploy staging** finishes. It holds no deploy slot, so about 40 deploys a day don't queue behind it, and it costs about 11 runner minutes per deploy that moved the API. On production it is the last step of the deploy job, so its failure is the deploy's. It adds about 10 minutes to a production deploy.
- **How long.** `watchMinutes` in each environment's `cloudRun` block of [`.github/environments.json`](../../../.github/environments.json): 10 for both. If it starts to cause problems, raise it with Paul. It may be at most 12, the most the watch's time limits hold (production's step, 20 minutes; staging's job, 25). A longer watch raises those limits in the same change.
- **What it watches.** Each minute it calls the API host itself, because one chapter's own traffic is too little for a rate to mean anything. It checks `/health/ready` serves the commit, and runs the client checks the API answers itself: CORS, and `/v1/client-policy` per platform. Two failed rounds in a row roll back. It also reads Sentry's count of issues first seen on the commit's release in `frapp-api`, in the watched environment (with `SENTRY_AUTH_TOKEN`), and any rise during the watch rolls back. Any Sentry answer it can't read is logged as `unverifiable` and never rolls back.
- **What it can't see.**
  - Member routes the probes don't call. Only real traffic that reaches Sentry covers those.
  - Reminders, pushes and nightly jobs, which run only on the live build.
  - Realtime, a wrong answer that comes back 200, and issues first seen before its first Sentry read.
  - Cloud Run's request logs, because the deployer can't read logs (`bootstrap.sh` grants it no logging role).
- **Where it rolls back to.** The revision tagged `known-good`: the newest one that finished a clean watch. A clean watch moves the tag to the revision it watched. It waits up to 5 minutes for any deploy's `candidate` check to finish first, so it doesn't invalidate the etag that deploy holds. A deploy that has read the service but not yet written it can't be seen; if the tag move lands in that gap, the deploy's first write is refused and it reads the service and writes once more. A watch cut short leaves the tag where it was. The tag has no balancer route, so it opens no public address. Before applying migrations, the deploy boots the `known-good` build on the migrated rehearsal database ([`live-api-image.mjs`](../../../scripts/ci/live-api-image.mjs)). That boot is a floor, not a proof: it checks readiness and the client checks, not every route, so a migration that breaks a member route the old build reads still passes it. The `known-good` revision also keeps the secret versions pinned when it was deployed, so a credential revoked since then reaches it when it cold-starts.
- **Never fighting anyone.** The rollback writes traffic only, with the etag from that round's read, so it is refused if anything changed the service in between. If the watched revision loses its traffic during the watch, the watch ends `moved-by-hand` (traffic went back to `known-good`) or `superseded` (any other revision took it: a newer deploy, whose revision gets its own watch, or a person). Either way it touches nothing and passes. A rollback also drops a deploy's `candidate` tag. That deploy's next write is then refused and it fails, so an unchecked revision never keeps answering on the candidate host.
- **After a rollback.** The run fails and nothing is redeployed. Staging raises *Staging API watch failed — a new build was rolled back or needs a person*, and a later clean watch closes it. Production raises *Deploy production failed* with the watch step named ([`alert-routing.md`](../alert-routing.md#automated-github-issue-alerts)). The run's summary names the revision watched, each round, the Sentry counts and why it rolled back. On production the beta ring's web app and phones were still waiting for the watch, so no member is left on an app newer than the API. The next merge deploys as usual and gets its own watch, so fix or revert the change first.
- **Known limits.**
  - A rollback moves code, not data: rows a bad build wrote stay.
  - On staging it moves the API only, so a web build that shipped with the bad API stays.
  - During the overlap of two revisions, #2917's 30-second preview window applies, as on every deploy.
- **Minimum instances are the service's.** The deploy sets `scaling.minInstanceCount` on the service and only the maximum on each revision. A service-level minimum is divided among the revisions that take traffic, so a revision kept only for its tag runs no instance and costs nothing. The first production `known-good` after this change is an older revision that still carries its own minimum of 1. It stays billed until a clean watch moves the tag past it.
- **The drill.** **API watch drill** ([`api-watch-drill.yml`](../../../.github/workflows/api-watch-drill.yml), dispatched by hand) proves the rollback on `frapp-api-drill`, a throwaway service in the staging project that no member's traffic reaches. It runs a stand-in ([`scripts/ci/drill/`](../../../scripts/ci/drill/)) with no secret and no database. It deploys a good build and a broken one (ready, then a 500 on `/v1/client-policy`), runs the real watch on each, and checks that the broken one was rolled back to the good one. It writes its bounds through the deploy's own split (`scalingFor`) at a service minimum of 1. It then checks that the broken revision, now at 0%, has no minimum of its own, and sets the service minimum back to 0. Billing itself can't be read from the job. The service takes traffic on its `run.app` address. If the organization's policy refuses that, the drill needs a balancer route, which is a `load-balancer.sh` run for Paul. It is left at zero instances, which costs nothing.

**Rolling back by hand.** [`db-rollback-playbook.md`](../db-rollback-playbook.md) owns whether to. On production, run **Roll back** with `api` ([`release-rings.md` § Going back](../../../spec/behavior/release-rings.md#going-back)): it moves the traffic and `known-good`, and takes back the apps that need the newer API. On staging, or if GitHub Actions is down, do it from Cloud Shell. A clean watch tags the build it watched, so a fault found after its watch passed is in the revision tagged `known-good`. Moving traffic away from it by hand without moving the tag leaves the next automatic rollback going back to that build. So move both in one command:

```sh
gcloud run services update-traffic frapp-api --project=<project-id> --region=<region> \
  --to-revisions=<revision>=100 --update-tags=known-good=<revision>
```

A running watch sees the change, ends `moved-by-hand` or `superseded`, and does nothing. The next deploy moves traffic to its own new revision again.

## Address

Each API host reaches its service through a global external Application Load Balancer in the same project. The balancer is set up by [`scripts/gcp/load-balancer.sh`](../../../scripts/gcp/load-balancer.sh) after the first deploy has created the service. Paul chose this on 2026-11-16 over a Cloud Run domain mapping, which Google calls a preview that isn't production-ready and doesn't offer in `us-east5`. The balancer is also where Cloud Armor, a second region or a CDN would attach. It costs about $18 a month per environment.

The script makes a static address, a serverless backend pointing at `frapp-api` that logs every request, a Google-managed certificate held in Certificate Manager, HTTPS on port 443, and a 308 redirect to HTTPS on port 80 (calendar apps fetch a `webcal://` feed over plain HTTP). It also makes a second host, `candidate.<API host>`, with its own backend pointing at the revision tagged `candidate`, which is where the deploy checks a new revision before it takes traffic. That host's certificate is a wildcard for the API host, proved by the same challenge record. It is safe to run again, and each run prints where the certificates are.

The certificate is proved by a DNS record rather than by traffic, so it is issued while the host still points at its old address, and the host moves with no gap. Two records at Squarespace, in this order:

1. The `_acme-challenge` CNAME the script prints. Adding it changes nothing else.
2. Once a rerun says `certificateState: ACTIVE`, the host's A record pointing at the balancer's address, in place of its old record. This is the cutover. Moving it back is the rollback. Before it, `curl --resolve <host>:443:<address>` reaches the balancer with the real certificate.
3. The `candidateRecord` the script prints: an A record for `candidate.<host>` at the same address. Add it, and wait for `candidateCertState: ACTIVE`, before a deploy that checks its candidate there, which is every deploy since [#5269](https://github.com/frapplive/Frapp/issues/5269).

Staging's `api-staging.frapp.live` moved on 2026-11-17 and production's `api.frapp.live` the same day. Each replaced a CNAME to Render (`frapp-api-staging.onrender.com`, `frapp-api-prod.onrender.com`), which stops being a rollback once the Render services are deleted.

### Production's first deploy

Production had no members on 2026-11-16, so Paul chose to bring it up the way staging came up rather than build a special first step. He ran it on 2026-11-17, steps 1 to 4 in one sitting (step 1 was run 44113979528). Kept as the record, and as the shape of moving a host again:

1. Dispatch **Deploy production** for `main`'s tip, which is newer than anything Render serves. The run creates the service and serves the commit on Cloud Run. Its "Verify production serves the commit" step then fails, because `api.frapp.live` still reaches Render's older build, so the run ships no web, mints no tag, and raises the P1 "Deploy production failed" alert. Its migrations have applied, as on any run. From here until step 4, Cloud Run (min 1) and Render production both run the sweeps and chat workers against the same database ([§ Why one copy](#shape)).
2. Run `bash scripts/gcp/load-balancer.sh production cs-project-nyit2x59` in Cloud Shell, from `main`, and add the `_acme-challenge` CNAME and the `candidateRecord` it prints at Squarespace. Rerun the script until both certificates read `ACTIVE`.
3. Move `api.frapp.live` to the balancer's address. Its rollback value is the CNAME Render gave it, which the Squarespace record shows before the change.
4. Suspend `frapp-api-prod` on Render (**Settings → Suspend Web Service**). It stays as the rollback, resumable, but stops running beside Cloud Run, and stops being a second way into production's data.
5. Re-run the failed deploy job (since #7341 a production deploy can't be re-run: dispatch it again with the same commit). It checks its candidate on `candidate.api.frapp.live`, moves traffic, and goes green, then ships web and the tag as usual. The success closes the alert from step 1.
6. Set `GOOGLE_VERTEX_PROJECT` in Infisical `prod` to `cs-project-nyit2x59` ([§ Identities](#identities), the Vertex AI note), then deploy again so the new revision reads it. Not before step 4: with no key file, boot refuses that value anywhere but Cloud Run, and Infisical's Render sync would hand it to Render production too.
7. Measure the chain with the probe below against `api.frapp.live`. Production's count is already 2, as staging's is.

*Done 2026-11-17:* steps 1 to 5 by Deploy production run 44113979528, step 6 (the value was already set), and step 7 at 18:22 UTC, which measured 2 with no forged entry and 3 with one.

The daily release pin (`production-release-pin.yml`) reads the API's commit from `/health`, so it failed from step 1 until step 5's tag.

**One public path.** The deploy sets the service's ingress to internal-and-cloud-load-balancing, so its `run.app` addresses, tagged or not, refuse every request from the internet that doesn't come through the balancer. Google's own services (Cloud Scheduler, Pub/Sub, Cloud Tasks) and the project's VPC can still reach `run.app`, with a shorter chain, so anything built later that calls the service from there should call the API host instead, and the uptime check ([§ Observability](#observability)) watches the API host too. With one internet path there is one `X-Forwarded-For` chain, `CLIENT_IP, LOAD_BALANCER_IP` in Google's words, so `TRUST_PROXY_HOPS` in `apps/api/src/bootstrap.ts` is 2 on both environments. The probe below measured it on 2026-11-17, on both hosts: 2 with no forged entry, 3 with one. Render's count was 3 (Cloudflare and Render's own proxies); the API no longer runs there.

**Measuring the chain.** Send one request with no `X-Forwarded-For` and one with a single forged entry, each to a path of its own, then read their `xffCount` from the service's request log. The first is what the proxies append and should equal the hop count; the second should be one more. In Cloud Shell:

```sh
curl -s -o /dev/null https://api-staging.frapp.live/v1/xff-probe-0
curl -s -o /dev/null -H 'X-Forwarded-For: 203.0.113.1' https://api-staging.frapp.live/v1/xff-probe-1
sleep 20
gcloud logging read 'resource.type="cloud_run_revision" AND "xff-probe"' --project=<project-id> --freshness=10m --format=json \
  | grep -oE 'xff-probe-[01]|xffCount[^0-9]{0,6}[0-9]+'
```

Each request's entry prints its path and its count more than once, and `gcloud` lists the newest entry first, so a second run inside the ten minutes shows up as extra pairs. Read each path with the count that follows it.

Both request logs, the balancer's and Cloud Run's, record the full URL with its query string and the caller's IP. Three routes carry a credential in the query string: the calendar feed (`/v1/calendar-feed/feed.ics`, whose token works until the member resets the link) and the Discord and Google Calendar OAuth callbacks (`code` and `state`). `scripts/gcp/bootstrap.sh` adds an exclusion, `frapp-capability-urls`, to the project's `_Default` log sink that drops those three routes' rows from both logs ([#5268](https://github.com/frapplive/Frapp/issues/5268)); the API's own request log still records them, path only. It was applied in both projects on 2026-11-17 (see the State line at the top); entries logged before then stay until the log bucket's retention ends (30 days by default). To check it: `gcloud logging sinks describe _Default --project=<project-id> --format='value(exclusions[].name)'` lists it. The exclusion covers each project's own `_Default` sink only. If the organization has an aggregated sink that routes these projects' logs to a central logging project (Google Cloud Setup can create one), that sink keeps the full URLs until it is given the same exclusion; the bootstrap doesn't manage organization-level sinks. Cloud Armor in front of the balancer is [#5270](https://github.com/frapplive/Frapp/issues/5270).
