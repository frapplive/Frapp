# 20261223224448_interest_form_school_without_domain.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in frapp-internal/database/how-migrations-ship.mdx and
     frapp-internal/database/undo-migration.mdx; name it, don't copy it. -->

A chapter's school counts for its interest form only once it has a verified email domain (#8875).

## Promotion

- **Purpose**: replaces `interest_form_schools(uuid)`. A chapter linked to a school with no verified domain takes sign-ups from any email, as a chapter with no school does, where its form refused every address. A council's own school is unchanged.
- **Checks**: `select prosrc like '%school_email_domains%' from pg_proc where proname = 'interest_form_schools';` is `t`.
- **Promoter notes**: one function body, no rows written, no table changed. The API before it reads a school with no domains as a school, so until the API follows, such a chapter's form page still names the school while taking any email.

## Rollback

Forward migration recreating `interest_form_schools` from `20261223045600_council_interest_form.sql` (`frapp-internal/database/undo-migration.mdx`). Sign-ups taken in the meantime stay in the chapter's own list.
