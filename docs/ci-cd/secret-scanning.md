# Secret scanning (gitleaks)

How secrets are kept out of Git, and what to do when the scan flags something.
The old text is in Git history at `89bcc2a`.

## How it works

`scripts/scan-secrets.mjs` runs one pinned gitleaks with one config (`.gitleaks.toml`) in three places:

| Where | Scans | If it is skipped or gitleaks is missing |
| ----- | ----- | --------------------------------------- |
| `.githooks/pre-commit`, on `git commit` | Staged changes | Only warns. `--no-verify` skips it |
| `npm run ci:local-gate` | The branch's commits | Only warns |
| CI job `ci-scripts-tests` | Every commit in the pull request, queue entry or push | Fails. This is the required check |

GitHub's own secret scanning and push protection are available, because the repository is public again. Whether to add them, or switch to them, has not been decided ([ADR-17](../../spec/architecture/adr/adr-17.md)).

## Setup

`npm install` turns the hook on by pointing `core.hooksPath` at `.githooks/`, which replaces any hooks you had in `.git/hooks`. To undo it: `git config --unset core.hooksPath`. A cloud session turns it on again at every start.

gitleaks downloads itself on first use. To get it ahead of time: `bash scripts/install-gitleaks.sh`.

To run a scan by hand:

```bash
npm run check:secrets                                    # full history, every ref
node scripts/scan-secrets.mjs --staged                   # what the hook runs
node scripts/scan-secrets.mjs --base <sha> --head <sha>  # a commit range
```

### The audit is only as complete as the clone's refs

`npm run check:secrets` refuses to run on a clone that is missing commits, because it would pass after reading part of the history. If it refuses:

```bash
git remote set-branches origin '*'          # a --single-branch clone needs this first
git fetch --unshallow 2>/dev/null || true   # only needed for a shallow clone
git fetch --prune origin '+refs/heads/*:refs/remotes/origin/*' '+refs/pull/*/head:refs/remotes/pr/*'
```

- `git rev-parse --is-shallow-repository` saying `false` doesn't prove the clone is complete. A `--single-branch` clone, or one not fetched lately, says `false` too.
- The pull request refs matter. A secret pushed to a closed pull request is still on GitHub, and a plain `git clone` never fetches it.
- If GitHub can't be reached, the scan only warns. That run doesn't count as an audit.
- Don't add `--log-opts` to a full scan. It replaces gitleaks' defaults, which already include `--all`, and silently covers less.
- Don't compare gitleaks' commit count with `git rev-list --count --all`. gitleaks skips merges, so they never match.

## When gitleaks flags something

The finding is printed with the value hidden.

**A real secret:**

1. **Rotate it.** Treat anything committed as leaked, even after a force-push. Steps: [`SECRETS_MANAGEMENT.md` § Secret Exposed](../internal/environment/SECRETS_MANAGEMENT.md#secret-exposed).
2. Take it out of the diff. CI scans each commit, so deleting it in a later commit doesn't clear the check.

**A false positive,** with the narrowest fix that works:

1. An inline `gitleaks:allow` comment on the line.
2. An entry for that exact value in `.gitleaks.toml` under `[allowlist]`. A broad path hides real leaks.
3. For several old findings in history, `.gitleaks-baseline.json`, which every scan reads.

Never write a flagged value into a doc or an issue. Name its prefix and where it is.

**Making the baseline again.** It holds five accepted false positives, each tied to one commit, file and rule. Do this only from a clone with every ref (above), or entries are lost and `npm run check:secrets` fails for everyone.

```bash
mv .gitleaks-baseline.json .gitleaks-baseline.json.bak
.cache/gitleaks/gitleaks git --no-banner --redact -c .gitleaks.toml \
  --report-format json --report-path .gitleaks-baseline.json --exit-code 0
```

Move the old file away first, and don't pass `--baseline-path`: with the old baseline in place, every finding is filtered out and the new file is an empty list. Compare the result with the `.bak`, then delete the `.bak`. Keep the other flags as they are, because they must match the scan's.

## Audit history

The last full audit was on 2026-08-15 ([#851](https://github.com/pdcarlson/Frapp/issues/851)). It covered every branch and pull request ref, and the web and landing browser bundles. It found no real secret and nothing to rotate. The five findings were false positives and are in the baseline.

To run it again:

1. Fetch every ref (above), then `npm run check:secrets`.
2. Build `apps/web` and `apps/landing`, and run `.cache/gitleaks/gitleaks dir` on each app's `.next/static`.
3. Search the same folders for the **names** of server-only variables, such as `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ANALYTICS_HMAC_SALT`, `SUPABASE_DB_PASSWORD`, `SUPABASE_ACCESS_TOKEN` and `SENTRY_AUTH_TOKEN`. The name check is the one that counts: a build with placeholder values can't show a real secret.
4. For the phone app, check that every `EXPO_PUBLIC_*` name read in its source or set in `eas.json` is meant to be public.
5. Write the date and result here.

## Required check / branch protection

The scan is a step of `ci-scripts-tests`, which is in the required list, `scripts/ci/lib/required-checks.mjs`. The old name, `secret-scan`, is still in the list and always skips ([#8810](https://github.com/frapplive/Frapp/issues/8810)). That list takes effect only when an admin applies it by hand, which a session never does. How to read what is live: [`github-branch-protection-runbook.md`](../ops/github-branch-protection-runbook.md#required-status-checks).

## Bumping the pinned version

Change `GITLEAKS_VERSION` in `scripts/install-gitleaks.sh`, then run that script. The hook, the local gate and CI all read it.
