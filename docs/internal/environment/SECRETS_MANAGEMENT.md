# Secrets Management with Infisical

Where the app's secrets live, how a value reaches each platform, and what to do when one changes, leaks or is rejected.
The old text is in Git history at `89bcc2a`.

Every variable, per app and environment: [`ENV_REFERENCE.md`](./ENV_REFERENCE.md). Keeping secrets out of Git: [`secret-scanning.md`](../../ci-cd/secret-scanning.md).

**Change an app secret in Infisical, never in Google Secret Manager or Vercel.** Infisical overwrites Secret Manager, and no build reads its config from Vercel. The one exception is the API while [Infisical is down](#infisical-down).

These are not in Infisical: GitHub environment secrets ([roster](../../ci-cd/agent-infra.md#github-environments-and-bootstrap-secrets)), the phone app's EAS values ([`ENV_REFERENCE.md` § apps/mobile](./ENV_REFERENCE.md#appsmobile-expo--eas)), the Google and Apple sign-in secrets (each Supabase project, Authentication → Providers), and the nightly backup's GitHub token (Cloud Scheduler).

## Key Design Principles

1. Each value is stored once per Infisical environment, under the same name in all of them. No `_STAGING` or `_PRODUCTION` suffix.
2. Framework names such as `NEXT_PUBLIC_SUPABASE_URL` are references (`${SUPABASE_URL}`). Change the original and they follow.
3. The environment slugs are `dev`, `staging` and `prod`. Infisical's screens say "Development" and "Production", but every tool takes the slug.
4. Local runs read Infisical `dev`: `npm run dev:stack`. No `.env.local` is needed ([`LOCAL_DEV.md`](./LOCAL_DEV.md)).

## A wrong or rejected value

Find which case it is, fix it there, then redeploy:

1. **Infisical holds the wrong value.** Correct it in Infisical.
2. **The provider revoked or replaced the credential.** Make a new one at the provider, then put it in Infisical.
3. **The sync failed.** Infisical is right and Secret Manager is old. Open Infisical → Integrations → Secret Syncs, and fix the sync. Don't edit Secret Manager.

Then check the sync (API values only) and redeploy. A running service keeps the old value until then: [what picks up a change, and when](#secret-rotation-policy).

If GitHub Actions can't sign in to Infisical at all, go to [the `401` section](#troubleshooting-an-infisical-injection-fails-with-401-invalid-credentials).

## Initial Setup

Already done. These are the steps to build it again.

### 1. Create Infisical Account

Sign up at https://app.infisical.com/signup and create a project named "Frapp".

### 2. Create Environments

Create one per row of [`ENV_REFERENCE.md` § Infisical Environments](./ENV_REFERENCE.md#infisical-environments), with the **slug** listed there. Check them under **Project Settings → Environments**, which shows name and slug side by side.

### 3. Add Canonical Values

Add every value in [`ENV_REFERENCE.md` § Canonical Variables](./ENV_REFERENCE.md#canonical-variables--the-complete-grid), including "API-Only Settings" and "CD Secrets (Deploy Workflows Only)". Do `staging` first, then `prod` and `dev`.

### 4. Add References

Add the rows in [`ENV_REFERENCE.md` § References](./ENV_REFERENCE.md#references--framework-specific-names). Type the reference itself, for example `${SUPABASE_URL}`. It is the same text in every environment. Some rows there are plain values, not references, and say so.

Put no `EXPO_PUBLIC_*` name in Infisical. Nothing syncs Infisical to EAS, so the phone app's build values are set in the EAS dashboard or `eas.json`. That includes `SENTRY_AUTH_TOKEN`: a release build fails without EAS's own copy.

### 5. Configure Secret Syncs

#### How a sync decides what it pushes

A sync copies every secret in one environment and path. There is no per-key filter. **Customize key names** looks like one, but it only adds a prefix or suffix. Both syncs use path `/`, so each copies its whole environment.

#### Live syncs (2 total)

As set up on 2026-11-16. If the dashboard differs, the dashboard is right: fix this table and its date.

| Name | Infisical environment | Path | Destination |
| ---- | --------------------- | ---- | ----------- |
| `gcp-api-staging` | Staging (`staging`) | `/` | Secret Manager in `cs-project-6vw9f5xp` (nonprod) |
| `gcp-api-production` | Production (`prod`) | `/` | Secret Manager in `cs-project-nyit2x59` (prod) |

To see or edit them: Infisical → Integrations → **Secret Syncs**. To make one again, first add its connection under **App Connections**, then **Add Sync** with the values above.

The developer console has its own Infisical project and its own sync into `frapp-console`: [`developer-console.md` § Secrets](../../guides/developer-console.md#secrets).

**No sync goes to Vercel, and none should be made again** (Paul, 2026-09-24 and 2026-09-28, [#834](https://github.com/pdcarlson/Frapp/issues/834)). One would copy the whole environment, database passwords included, into a frontend project. A Preview sync also fails, because it needs a Git branch and the Vercel projects are not connected to Git on purpose ([ADR-21](../../../spec/architecture/adr/adr-21.md)).

The API left Render on 2026-11-17. Removing the two old Render syncs (`render-api-production`, `render-api-staging`), the Render services, and Infisical's Render connection is Paul's open task, [#5887](https://github.com/frapplive/Frapp/issues/5887). Until it is closed, count a Render copy of every `staging` and `prod` value when a secret leaks.

#### Cloud Run API: synced to Secret Manager

- The connections are `gcp-nonprod` and `gcp-prod`. Each uses Service Account Impersonation of the account that [`scripts/gcp/bootstrap.sh`](../../../scripts/gcp/bootstrap.sh) makes with `--infisical-org-id` ([`cloud-run.md` § Setup](../../ops/deployment/cloud-run.md#setup-once-per-project)).
- Both syncs run automatically and have **secret deletion protection on**. Keep it on: a running revision is pinned to a secret's version, and deleting the secret would stop new copies of that revision from starting. So a value removed from Infisical stays in Secret Manager, and the next deploy leaves it out.
- A change reaches the API only at its next deploy, which pins the current versions ([`cloud-run.md` § Secrets](../../ops/deployment/cloud-run.md#secrets)).
- The API doesn't read Infisical when it starts, on purpose (Paul, 2026-11-16). Infisical's free plan can't limit an identity to one environment, so staging's would also read production's values. Look at it again if production gets its own Infisical project or the plan gains custom roles.

#### GitHub Actions is not a sync

A workflow reads Infisical while it runs, through the [`infisical-secrets`](../../../.github/actions/infisical-secrets/action.yml) action (`Infisical/secrets-action@v1.0.18`, universal auth, not OIDC). To list the workflows that do:

```bash
git grep -l 'actions/infisical-secrets' .github/workflows
```

- A new secret in the right Infisical environment reaches those jobs with no workflow change. The exception is the web and landing builds, which get only the keys listed for them (next section).
- Write `env-slug` as a quoted literal: `env-slug: "prod"`, not `production`, and never an expression. `scripts/check-env-slugs.mjs` can't see an expression, so it would pass without checking anything.
- Never call `Infisical/secrets-action` directly from a workflow.
- Nothing a pull request triggers may use it.

#### Staging web and landing: injected at build, not synced

Staging and production work the same way. The deploy job reads Infisical, and [`deploy-vercel.mjs`](../../../scripts/ci/deploy-vercel.mjs) gives each app only its keys in `APP_CONFIG_KEYS` ([`vercel-build-env.mjs`](../../../scripts/ci/lib/vercel-build-env.mjs)).

- A variable added in Vercel never reaches a build. Add it to Infisical and to `APP_CONFIG_KEYS`.
- A missing required key, or a `[SENSITIVE]` placeholder for a value, fails the deploy before it ships and names the key.
- `NEXT_PUBLIC_*` values are fixed when the app is built, so a change needs a new build.

#### Blast radius

If an environment's secrets may have leaked, count every copy of every value at path `/`:

- Infisical
- that environment's Secret Manager project, including its copy of the backup-bucket keys, which staging and production share
- Render, until [#5887](https://github.com/frapplive/Frapp/issues/5887) is closed

Rotate `SUPABASE_ACCESS_TOKEN` first. It works on Supabase's Management API.

#### Verifying this section against reality

This page is a copy of dashboards, so check them before relying on it:

1. **Infisical → Integrations → Secret Syncs.** Read each sync's environment, path and destination.
2. **The destination itself.** A sync that reports Failed today tells you nothing about what it delivered before it broke: check the destination, not the sync status.
3. **Vercel → project → Settings → Environment Variables.** No Infisical value should be there.

Vercel's **Rotate Variable** button changes only Vercel's copy. The old credential stays valid and no build reads the new one. Rotate at the provider, then in Infisical.

### 6. Configure GitHub

Add these as **environment** secrets (Settings → Environments → the environment → Environment secrets), never as repository secrets, which any branch can read. Each environment must admit only `main` before it gets a secret. Which environment holds what: [the roster](../../ci-cd/agent-infra.md#github-environments-and-bootstrap-secrets).

| Secret | Value |
| ------ | ----- |
| `INFISICAL_MACHINE_IDENTITY_ID` | The machine identity's **Universal Auth → Client ID** |
| `INFISICAL_CLIENT_SECRET` | Same panel → **Add Client Secret**. Shown once |

- **The first one wants the Client ID, not the ID on the identity's Details page,** whatever its name says. The wrong one gives `401 Invalid credentials`, which looks like a revoked credential.
- The same pair goes in all four environments: `automation`, `staging`, `production` and `production-backup`. A new client secret has to be updated in each.

**Optional, `staging` only:** `STAGING_SMOKE_USER_EMAIL` and `STAGING_SMOKE_USER_PASSWORD`, for `staging-conformance.yml`'s sign-in check, which reports SKIPPED without them. Use a dedicated staging-only account that belongs to **exactly one chapter**. With none, the check fails and blames a healthy sign-in hook.

Everything else a workflow needs, such as `SUPABASE_ACCESS_TOKEN`, comes from Infisical. Don't make GitHub copies.

#### Troubleshooting: an Infisical injection fails with `401 Invalid credentials`

Look at the step before it, `Verify Infisical credentials are configured`:

| That step | Means | Fix |
| --------- | ----- | --- |
| Fails and names a secret | It is missing or empty in the job's GitHub environment | Add it there, never as a repository secret |
| Passes with a whitespace warning | The pasted value has a stray space or line break | Paste both secrets into GitHub again, before you rotate anything |
| Passes cleanly | Infisical rejected the pair | Check whether it ever worked (next table) before you rotate |

`staging-conformance.yml` and `production-auth-conformance.yml` differ on purpose. A missing secret there is a warning and the job carries on, so read the warning before you decide the pair was rejected.

If the step passed cleanly, open the machine identity in Infisical:

| It shows | Means | Fix |
| -------- | ----- | --- |
| **Last Logged In** has a date, and the client secret has uses above 0 | It worked, then was revoked or expired | Add a new client secret and update `INFISICAL_CLIENT_SECRET` |
| **Last Logged In: —** and **Number of Uses: 0** | It never worked. The stored Client ID is probably the Details-page ID | Set **both** secrets again from the Universal Auth panel |

Also check that the identity is attached to the project (**Projects**, on its Details page) and that its trusted IP ranges allow GitHub's runners.

### 7. Update `.infisical.json`

It is committed and needs no edit. If the project was made again, set `workspaceId` to the new Project ID (Project Settings).

### 8. Test Local Development

```bash
npm run infisical -- login
npm run dev:stack
```

## Secret Rotation Policy

Always the provider first, then Infisical, then a deploy.

| Secret | When | How |
| ------ | ---- | --- |
| Supabase service role key | Suspected leak | Regenerate in Supabase, update Infisical |
| Stripe secret key | Suspected leak | Regenerate in Stripe, update Infisical |
| Supabase access tokens | Every 90 days | Make a new one with the scope in [`ENV_REFERENCE.md` § CD Secrets](./ENV_REFERENCE.md#cd-secrets-deploy-workflows-only), a separate one per environment, and update Infisical |
| R2 backup-bucket token | Suspected leak | Roll the scoped token in Cloudflare R2, then update `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` in Infisical `staging` and `prod`, which hold the same pair. The syncs also copy it to both projects' Secret Manager |

What picks up a change, and when:

| Where | Staging | Production |
| ----- | ------- | ---------- |
| API | The next merge that changes its image. **Re-running a deploy doesn't do it** ([#5406](https://github.com/frapplive/Frapp/issues/5406)) | Dispatch **Deploy production** |
| Web and landing | Re-run the **Deploy staging** run for `main`'s tip, or the next merge that changes either app | Dispatch **Deploy production** |
| A GitHub workflow | Its next run | Its next run |

An automatic rollback goes back to the `known-good` API revision, which still holds the secret versions from its own deploy, revoked ones included ([`cloud-run.md`](../../ops/deployment/cloud-run.md#watching-a-new-revision-and-rolling-back)).

## Emergency Procedures

### Secret Exposed

1. **Immediately** rotate it at the provider (Supabase, Stripe and so on).
2. Put the new value in Infisical. If it is a GitHub environment secret or an EAS value, update it there instead, in every environment that holds it.
3. Get it to everything that runs, then check that every service is healthy:
   - The sync copies it to Secret Manager by itself.
   - **Production:** dispatch **Deploy production**. It carries the API, web and landing.
   - **Staging API:** it needs a merge that changes the API's image. A re-run doesn't redeploy it.
   - **Staging web and landing:** re-run the **Deploy staging** run for `main`'s tip. If the tip's CI failed, there is no deploy run to re-run: if the failure was a flake, re-run that CI, then re-run the **Deploy staging** run it starts. Otherwise wait for the next green merge that changes web or landing. Until then those two keep the old value.
4. If it was committed to Git, tell the team. A force-push can take it off the branch but doesn't make it safe, because the repository is public and may already be copied. Only the rotation does that.

### Infisical Down

- Running services are unaffected, and Secret Manager keeps its copies.
- **Deploy staging** and **Deploy production** fail until it is back. So does the nightly backup.
- A change that can't wait is possible for the API only, and this is the only time it is allowed: add the new version in Secret Manager, then make a new Cloud Run revision by hand (`gcloud run services update --update-secrets`) and move traffic to it, because a running revision keeps its pinned versions. Nobody has tried these steps yet. Web and landing can't change until Infisical is back, because no build reads Vercel's values.
- When Infisical is back, put the same change in Infisical, then sync again.

## Audit

- Infisical → Audit Log shows every secret access. Look for a pattern you don't expect.
- Both syncs should report Synced. A Failed one is a real incident. `staging-conformance.yml` checks this daily. It skips a sync stuck in Pending, so look yourself after a rotation.

## Provider API token sanity checks (operations)

Before a laptop script writes to a provider, check that its token works: `GET https://api.vercel.com/v2/user` (`VERCEL_API_KEY`) or `GET https://api.supabase.com/v1/projects` (`SUPABASE_ACCESS_TOKEN`). Never put one provider's token in another's variable. A cloud session can't reach either and uses the MCP connectors ([`AGENT_CREDENTIALS.md`](./AGENT_CREDENTIALS.md)).
