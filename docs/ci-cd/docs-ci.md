# Docs/spec CI checks

## What runs

- **Docs checks** (`.github/workflows/docs.yml`): the `env-slugs` job, below.
- **Links** (`.github/workflows/links.yml`): lychee, offline, over the paths that workflow lists. Markdown links and heading anchors must resolve. External URLs are never fetched.

Neither is required, so neither blocks a merge. `DOCS_CHECKS` in [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) is empty and must stay that way.

**Never add a check that requires someone to write a doc.** The one we had, `docs-spec-sync`, was satisfied fastest with filler, so it filled the docs with it. It was deleted in #1597. A check may only test a fact.

## Env slugs (`check-env-slugs.mjs`)

Every Infisical environment slug named in the scanned files must be a real one. An environment's display name and its slug are different strings, so never work out a slug from a name.

- `INFISICAL_ENV_SLUGS` in the script is the slug list, copied from **Infisical → Project Settings → Environments**. [`ENV_REFERENCE.md`](../internal/environment/ENV_REFERENCE.md) § Infisical Environments is checked against it. After a real rename, change both. Don't widen the list to silence a failure.
- It scans only `SCAN_ROOTS`, and only the syntaxes the script names. An unquoted `env-slug: prod` or anything under `.claude/`, `scripts/` or `apps/` isn't seen.
- It can't see a rename in the dashboard. That shows up as a failed deploy.

## What none of these check

- Whether a claim is true.
- Whether a path in backticks exists, in a doc or in a code comment.
- Whether a doc sits in the right place, or a copied list still matches its source.

So check a claim against whatever owns it before you act on it ([`DOCUMENTATION_CONVENTIONS.md`](../internal/DOCUMENTATION_CONVENTIONS.md#when-a-doc-turns-out-to-be-wrong)).
