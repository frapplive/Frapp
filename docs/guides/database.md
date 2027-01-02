# Database & Supabase

What to know before you change the schema or the chapter directory.
The old text is in Git history at `89bcc2a`.

- Create, write and apply a migration: [`CONTRIBUTING.md` § Database Migrations](../../CONTRIBUTING.md#database-migrations).
- The code a new table needs: [`api-development` § Database changes](../../.claude/skills/api-development/SKILL.md#database-changes).
- The tables: [`spec/architecture/README.md` § 5](../../spec/architecture/README.md#5-data-model-supabase-postgres). A migration that changes a table or relationship described there updates it in the same change.

## 2. Schema location

Apply one new migration with `npm run supabase -- db push --local`. `npm run supabase -- db reset` is for a full rebuild: it drops your local data, runs every migration, then `supabase/seed.sql`.

After a reset the chapter directory holds the rows the migrations load, not your local CSV. To load a CSV you changed, run `bash scripts/local-dev-setup.sh --quick`, or `bash scripts/cloud-sandbox-up.sh` in a sandbox.

### Reference data: the chapter directory

`chapter_directory` is what onboarding searches to fill in a new chapter. Its source is `supabase/seed/chapter_directory.csv`, which is generated from Wikipedia. Don't edit the CSV by hand.

To change it:

1. When a school can't be found by its common name, add the name in `scripts/chapter-directory/school-names.mjs`. An organization's nickname goes in `ORG_ALIASES` in `scripts/chapter-directory/build-from-wikipedia.mjs`.
2. Rebuild: `npm run build:chapter-directory`. It needs `en.wikipedia.org`; behind a proxy, set `NODE_USE_ENV_PROXY=1`. Add `-- --cached` to fetch only the pages you don't have.
3. Check: `npm run check:chapter-directory-seed`.
4. Ship it as a new migration, the only way it reaches production: `npm run migration:new -- <name>`, then put the output of `node scripts/load-chapter-directory.mjs --migration` in the file, under its opening comment.

Don't break these in the loader:

- It updates rows in place and never deletes and re-inserts. `chapters.directory_id` is set to null when its row is deleted, so a reload that replaced rows would unlink every chapter, with no error.
- It touches only rows whose `source` is `seed` or `wikipedia`. One it owns that leaves the CSV is deleted, or marked `retired` when a chapter links to it.
- Every color is `#RRGGBB`. A bad one doesn't fail: the accent engine uses the [default seed](../../spec/ui/design-system/accent-engine.md#3-default-seed), and the chapter gets a wrong color that looks right.
- The CSV's color is only the fallback. `ORG_PROFILES` in `@repo/org-archetypes` wins for an organization it lists.

## 3. Conventions

- Changing the default roles in `apps/api/src/domain/constants/permissions.ts` changes only chapters created afterwards. To give a permission to existing chapters, write a migration that updates their roles.
- Writes to several tables that must all succeed or all fail go in one `plpgsql` function, called with `supabase.rpc(...)` from a repository.
- Never edit a migration that is on `main`. Hosted databases already ran it and will skip the change. Write a new one.
- A migration that changes rows of a table and then alters it runs `set constraints all immediate;` in between when the table has a deferred trigger (`members`, `roles` and `chapter_document_folders` do). Without it Postgres refuses with "pending trigger events", and only on a database with rows in it, so CI stays green.
- A new function in `public` sets `search_path = public, pg_temp`. A `security definer` one also revokes EXECUTE from `public`, `anon` and `authenticated`, then grants `service_role`. Revoking from `public` alone is not enough, because Supabase grants each client role directly (why, and the accepted exceptions: `frapp-internal/security/database-policies.mdx` § Who may call a SECURITY DEFINER function).

## 5. RLS and security

A new table enables RLS and gets no policy. That looks unfinished and is not: with no policy nothing but the API can read it, and the API's key bypasses RLS. So no policy protects an API query, and every one filters on `chapter_id` itself.

Add a policy only when a client is meant to read the table directly, as chat does. Never add a permissive one to make a read work. The model, and the query that lists the API-only tables: `frapp-internal/security/database-rules.mdx`.
