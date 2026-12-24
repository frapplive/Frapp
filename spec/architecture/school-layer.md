# School layer: data model and permissions

**Status: Partly built; the rest proposed, pending Paul.** § 2.1 and § 2.2 are built for [#5929](https://github.com/frapplive/Frapp/issues/5929), § 2.3, § 5.3 and the non-explicit council keys of § 5.1 for [#5933](https://github.com/frapplive/Frapp/issues/5933), and § 2.4 in full with § 2.5's identity, interest, registration and merge tables for [#5974](https://github.com/frapplive/Frapp/issues/5974), scheduled under [#5833](https://github.com/frapplive/Frapp/issues/5833) (dated note below). _(Until 2026-11-24 it named a minimal § 2.4 for #5929, and before that #5929 alone; until 2026-11-23 this line read: nothing here is built, and nothing is scheduled: recruitment sits behind the beta, and no build issues are filed until Paul sets a date.)_ Paul made the recruitment calls on 2026-11-11, recorded in [#4218 § Decisions for Paul](https://github.com/pdcarlson/Frapp/pull/4218); [§ 8](#8-open-questions-for-paul) lists what they settle here and what is still open. Asked by Winston (`whewitt-frapp`), 2026-11-11, for [#4192](https://github.com/pdcarlson/Frapp/issues/4192). Until Paul accepts it, the specs listed in [§ 9](#9-specs-this-would-change) describe the system, and this doc changes none of them.

_(Updated 2026-11-23, [#5929](https://github.com/frapplive/Frapp/issues/5929); Winston, `gampheadband`.)_ **Scheduled and partly built.** Paul approved the IFC recruitment work on 2026-11-23, due 2027-01-11; the plan and record are on [#5833](https://github.com/frapplive/Frapp/issues/5833). **§ 2.1 and § 2.2 are built** in the PR that closes #5929 (`20261124182353_school_layer_schools_and_membership.sql`), with the school-email code, `SchoolGuard` (§ 4.2), § 4.1's posture for these tables, the § 4.3 tests that apply to them, a minimal `school_chapters` (§ 2.4) and an optional onboarding step. Everything else here is still a proposal pending Paul, and so are the open questions in § 8. Two calls Winston made for that build are recorded where they apply, each as "Winston, 2026-11-23": default school slugs (§ 2.1) and the minimal `school_chapters` (§ 2.4). A third, no seeded email domains, was changed by Paul on 2026-12-23: the domains come from a list in the repo (§ 2.1, #8915).

_Corrected 2026-11-23 (#5924):_ Paul approved the recruitment build on 2026-11-23, tracked in [#5833](https://github.com/frapplive/Frapp/issues/5833), so this is no longer unscheduled. The first slice is built: `rush_stages`, `rush_candidates.closed_reason` and `rush:read_notes` from [§ 2.5](#25-pnms-and-interest), plus the tags, notes and ratings tables the recruitment doc needed (migration `20261124065057_rush_pipeline.sql`; behavior in [`rush.md` § Pipeline](../behavior/rush.md#pipeline)). The migration is the source of truth for their columns and constraints. Everything else here is still proposed, and the sentence above stands for it.

_(Updated 2026-11-24, [#5933](https://github.com/frapplive/Frapp/issues/5933); Winston, `gampheadband`.)_ **§ 2.3 and § 5.3 are built, and the non-explicit council keys of § 5.1** (`20261124203152_councils.sql`), under [#5833](https://github.com/frapplive/Frapp/issues/5833): a council is a `chapters` row of kind `council`, a verified school member starts one, its type's role pack is seeded and every title renames. What differs from the text below is noted where it applies, each as "#5933". Affiliations (§ 2.4's `council_chapters`), the master list, eligibility, the explicit-grant keys and their page are not built.

_(Updated 2026-11-24, [#5974](https://github.com/frapplive/Frapp/issues/5974); Winston, `gampheadband`.)_ **§ 2.4 is built in full, and § 2.5's identity, interest, registration and merge tables** (`20261124223705_school_layer_affiliations_and_pnms.sql`): a chapter officer confirms the school, the chapter and the council agree on membership, the council's Chapters module lists its chapters on web and the phone, PNMs are one record per verified school email, and the merge queue and the logged phone reveal are enforced on the API. The council's master list has its screens, and shows every chapter a PNM picked, since 2026-12-22 (#8788). What differs from the text below is noted where it applies, each as "#5974". The council's own form, push-up events (`pnm_recruitment_events`), eligibility and the explicit-grant keys are not built.

GitHub hides `whewitt-frapp`'s issues and PRs since 2026-11-11, including #4192, #4218 and this doc's first PR, #4222. The visible record is [#5833](https://github.com/frapplive/Frapp/issues/5833), and #4218 is reopened as [#5834](https://github.com/frapplive/Frapp/pull/5834) (2026-11-21, Winston as `gampheadband`).

This doc is one part of #4192's design. It covers the tables, [addresses and tenant context](#addresses-and-tenant-context), isolation, permission scopes and the migration of existing chapters. These parts are decided elsewhere, and this doc defers to them:

- **The screens.**
- **Legal and compliance:** [`school-layer-compliance-draft.md`](https://github.com/pdcarlson/Frapp/pull/4271) (PR #4271), a draft for counsel. Its fixes to this doc are folded into § 3.
- **Campus spaces:** [`campus-spaces.md`](https://github.com/pdcarlson/Frapp/pull/4276) (PR #4276). Its tables are listed in [§ 2.7](#27-what-campus-spaces-add).
- **Council types:** [`council-types.md`](https://github.com/pdcarlson/Frapp/pull/4264) (PR #4264). It checks the design against Panhellenic, NPHC, MGC and other councils; its requests to this doc are folded in below.
- **The IFC recruitment module:** pipeline stages, form fields, bids, the master-list rules and screens. It is [`spec/behavior/ifc-recruitment.md`](https://github.com/pdcarlson/Frapp/pull/4218) (PR #4218), and this doc stores what that one specifies: where the two touch, the recruitment doc owns behavior and this one owns tables, keys and isolation.

The concept this builds on is [#4192 § Concept](https://github.com/pdcarlson/Frapp/issues/4192#issuecomment-6804509311), with Winston's answers in [#4192 § answers](https://github.com/pdcarlson/Frapp/issues/4192#issuecomment-6804810927).

**How to read the claims.**

- **Today's code and schema** was read at `main` `88c2b85` (2026-11-11), and each claim cites the file. Counts such as "52 tables" are what a read found at that commit, not totals anything keeps current.
- **Law** comes from search excerpts the hub relayed. It is unverified and it is not legal advice ([§ 6](#6-risks)).
- **"Derived"** marks a statement reasoned from the code rather than run.

## Contents

- [Addresses and tenant context](#addresses-and-tenant-context)

1. [Decisions this design makes](#1-decisions-this-design-makes)
2. [Tables](#2-tables)
3. [Eligibility and GPA](#3-eligibility-and-gpa)
4. [Isolation](#4-isolation)
5. [Permission scopes and council roles](#5-permission-scopes-and-council-roles)
6. [Risks](#6-risks)
7. [Migrating existing chapters](#7-migrating-existing-chapters)
8. [Open questions for Paul](#8-open-questions-for-paul)
9. [Specs this would change](#9-specs-this-would-change)

## Addresses and tenant context

How a page names its chapter, council or school, and how a request carries that to the API. A **tenant** is a chapter or a council. A school is not one. The API half is built ([#5918](https://github.com/frapplive/Frapp/issues/5918), [#5929](https://github.com/frapplive/Frapp/issues/5929)). The addresses are still proposed, pending Paul. How the apps choose and switch the active chapter today is [`multi-tenancy.md`](../behavior/multi-tenancy.md)'s, under "Changing the active chapter from a client".

**Built, on the API:**

- **Which tenant a request acts in,** and what a wrong one is told: [`multi-tenancy.md`](../behavior/multi-tenancy.md), under "Enforcement layers".
- **Kinds.** `chapters.kind` is `chapter` or `council`. A route lists the kinds it serves with `@TenantKinds(...)`. A route that lists none serves chapters only, so a chapter route refuses a council without being edited.
- **Schools.** A campus request names its school in `x-school-id`, and `SchoolGuard` checks it ([§ 4.2](#42-api-guards), rule 4).
- **Slugs.** `tenant_slugs` holds the address names of chapters and councils, `school_slugs` those of schools. The database gives each new row a default. A retired slug never goes to anyone else, so an old link or printed code can't open a different chapter. The format and the reserved words are in `packages/validation/src/tenant-slug.ts`. Nothing renames a slug yet.
- **Looking one up.** `GET /v1/chapters` lists the caller's tenants with `kind` and `slug`. `GET /v1/tenants/resolve?slug=` answers a member of that tenant, and everyone else gets the same 404, so it can't be used to learn which chapters are on Frapp. No app calls it yet.

**Not built:**

- **The addresses.** A chapter's or council's pages move to `/c/<slug>/…`, and a school's campus pages live at `/s/<school-slug>`. A chapter's address leaves its school out, so joining a school later changes no link. Today the web's paths are flat (`/events`), and a link opens in whichever chapter that browser is in.
- **One tenant per tab.** The page's address, not storage that tabs share, picks the tenant its requests name. A council officer can then keep their chapter in one tab and the council in another. Each tab keeps its own tenant's cached data and live subscriptions, and leaves the other's alone. A browser test with a tab in each tenant has to prove it. The change that builds this also rewrites the client half of `multi-tenancy.md`.
- **Where `/` goes:** the tenant the person last chose, else their only one, else a list to pick from. Someone with no chapter or council, such as a PNM, goes to their school's `/s/<school-slug>`. Only an explicit choice counts as "chose". Opening a link must not, because a phone follows that saved choice and would change chapter in the member's hand. Today the web's `/` opens Messages.
- **Unread across spaces.** `GET /v1/me/unread` returns one count per tenant the person belongs to, for the switcher.

## 1. Decisions this design makes

| #   | Decision                                                                                                                                                              | Why, in one line                                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | A council is a row in `chapters` with `kind = 'council'`                                                                                                              | It gets roles, tiers, chat, documents, the audit log and Stripe for free, and membership already keeps it out of every chapter's data. Its events are its own tables ([`council-events.md`](../behavior/council-events.md), #8909)                                             |
| D2  | Chapters link to a school and to a council through affiliation tables (`school_chapters`, `council_chapters`), never a parent column                                  | Paul's [#4068](https://github.com/pdcarlson/Frapp/issues/4068) decision 11                                                                                                                                                                                                     |
| D3  | `schools` is its own table. Its email domains are rows, and a verified domain belongs to exactly one school, unless the list in the repo gives it to several campuses | Only a unique row can stop a second "school" receiving another's students                                                                                                                                                                                                      |
| D4  | `school_members` is a person's own record at a school, apart from `members`                                                                                           | Winston, 2026-11-11: a person belongs to their school directly and stays after leaving a chapter                                                                                                                                                                               |
| D5  | One `pnms` row per person per school, and a PNM needs no Frapp account                                                                                                | One record, many chapters' interest; a QR-code form works without the app                                                                                                                                                                                                      |
| D6  | `rush_candidates` is extended (`pnm_id`, `origin`, a separate `bid_state`), not replaced                                                                              | Its API, chat commands and anonymous votes keep working, and shipped cards can't undo a new bid state. _Changed in #7674 by pdcarlson, 2026-12-22:_ those votes are gone; the chapter votes on bids instead ([`rush.md` § Voting on bids](../behavior/rush.md#voting-on-bids)) |
| D7  | Only a PNM's own action, or their council registration, links a PNM to a chapter                                                                                      | A chapter can't make itself "interested" in someone and read their record                                                                                                                                                                                                      |
| D8  | Raw GPA lives in a restricted, encrypted table. Only security-definer functions reach it, and each one logs the read in the same transaction                          | Winston chose to store GPA "with extra care". Whether to store it at all is Paul's call ([§ 3.1](#31-the-call-for-paul))                                                                                                                                                       |
| D9  | The GPA keys are **explicit-grant only**: `*` doesn't satisfy them, and `roles:manage` can't grant them                                                               | Otherwise every council's admin, and anyone who can edit roles, reads GPAs                                                                                                                                                                                                     |

### Why a council is a kind of chapter (D1)

Winston's words: a council "literally follows the same structure, just different role names". The real schema bears that out.

- **The tenant table already carries everything a council needs.**
  - About 52 tables take a `chapter_id` foreign key to `chapters`, from `roles` and `role_tiers` to `chat_channels`, `events`, `chapter_documents`, `chapter_audit_log`, `invites` and `notifications`.
  - Stripe sits on the tenant row too: `stripe_customer_id` and `subscription_status` (`00000000000000_initial_schema.sql`). So Winston's "someone on the IFC pays" fits the existing billing model. Paul decided a free pilot for our IFC, priced later ([§ 8](#8-open-questions-for-paul)).
- **#4071's tiers apply unchanged.**
  - `role_tiers`, `roles.tier_id` and `roles.permission_overrides` key on `chapter_id` (`20261111140000_role_tiers.sql`), and the database keeps `roles.permissions` true.
  - `PermissionsGuard` reads that one column, filtered to the active tenant (`apps/api/src/interface/guards/permissions.guard.ts`).
  - A council's role editor is the same page with council keys in it.
- **Membership keeps a council out of a chapter's data.** A council officer is a `members` row in the council tenant only. `ChapterGuard` checks membership in the tenant a request names (`apps/api/src/interface/guards/chapter.guard.ts`), so a council officer naming a chapter is refused with `403 chapter.context.invalid`. RLS agrees: `realtime_can_read_chapter_scope` checks membership by tenant id (`20260827190000_secdef_search_path_pg_temp.sql`).
- **Membership alone doesn't keep chapter routes away from a council's own tenant.** Without a kind check, a council officer naming _their council_ on `/v1/points` would be served points for the council.
  - The kind check closes that: a route serves only the kinds it declares, chapters by default, and a wrong kind gets the same `403 chapter.context.invalid` ([§ Addresses and tenant context](#addresses-and-tenant-context)).
  - Kind comes from `chapters.kind`, never from `org_archetype`.
  - This doc relies on that check rather than adding its own (corrected 2026-11-11; an earlier draft claimed membership alone was enough).
- **It matches decision 11.** A council is a peer tenant that a chapter affiliates with, not a parent that reads it. The one exception is the officers a chapter matches to the council's jobs ([`council-officers.md`](../behavior/council-officers.md)).

**The separate-table option, and why not.** A separate `councils` table, with `council_members`, `council_roles` and council chat, events and documents, keeps the data further apart. But it rebuilds roles, tiers, overrides, rank rules, presidency transfer, the audit log, chat and billing a second time, and every later fix would land twice. The separation it buys already exists: a council and a chapter are different tenants, and the kind check holds the routes apart.

**What the kind costs.**

- **Every query that pages all of `chapters` must say which kinds it means.** These include:
  - the scheduled sweeps in `supabase-scheduled-jobs.repository.ts`;
  - `findChaptersWithStalePalette`;
  - the chapter-directory claim flow (`chapters.directory_id`);
  - every chapter count.

  Each gets a kind filter, or a recorded reason for not having one, in its existing tenant-scope spec.

- **`GET /v1/chapters`** (`ChapterController.listForCurrentUser`, the switcher's list) returns councils too, with `kind`.
- **New councils start `active` and `on_us`**, like a chapter in its free period, so nothing is blocked and no route needs `@FreeTier` for a council ([`billing.md` § What a chapter pays](../behavior/billing.md#what-a-chapter-pays)). _(Corrected 2026-12-23: this said a council starts `incomplete`.)_

## 2. Tables

**House posture for every new table:** RLS on with **no policies**, reached by the API through the service-role client. This is the posture every chapter table has (`00000000000000_initial_schema.sql`: "RLS enabled with no permissive policies = default deny").

The API reaches Postgres only through supabase-js over PostgREST: `@supabase/supabase-js` is its only database dependency, and `supabase/config.toml` exposes `schemas = ["public"]`. So two things this design needs are written as security-definer functions in `public`:

- reaching a schema PostgREST doesn't expose ([§ 3.2](#32-storage));
- doing two writes in one transaction ([§ 2.5](#25-pnms-and-interest)).

Each such function has `execute` revoked from `public`, `anon` and `authenticated` and granted to `service_role` only, with `search_path` pinned as in `20260827190000_secdef_search_path_pg_temp.sql`.

### 2.1 Schools

```sql
create table schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,            -- "Example State University"
  short_name  text not null,            -- "ESU" (example)
  aliases     text[] not null default '{}',   -- seeded from chapter_directory's school aliases
  status      text not null default 'unverified'
              check (status in ('unverified', 'verified', 'suspended')),
  created_by  uuid references users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- The school's URL slug lives in the school_slugs registry, renamed by staff only.

create table school_email_domains (
  id                 uuid primary key default gen_random_uuid(),
  school_id          uuid not null references schools(id) on delete cascade,
  domain             text not null,
  include_subdomains boolean not null default false,  -- student.example.edu under example.edu
  shared             boolean not null default false,  -- the list gives it to several schools
  status             text not null default 'proposed'
                     check (status in ('proposed', 'verified', 'rejected')),
  verified_via       text check (verified_via in ('edu_match', 'staff')),
  verified_by        uuid references users(id) on delete set null,
  verified_at        timestamptz,
  created_at         timestamptz not null default now(),
  constraint school_email_domains_domain_shape
    check (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
create unique index school_email_domains_verified_key
  on school_email_domains (domain) where status = 'verified' and not shared;
create unique index school_email_domains_verified_school_key
  on school_email_domains (domain, school_id) where status = 'verified';
```

**Why domains are rows.** A unique index across schools is what stops a second "school" from receiving `example.edu`'s students. A `text[]` column on `schools` can't enforce that.

**Verification states.**

- Only a **verified** domain verifies students, except at a school with none, below.
- The index is partial on `verified`, so proposing a domain reserves nothing. A squatter's unverified school can't block the real one.
- The shape check rejects a leading `@` or `.`, capitals and spaces.

**One school per address.** The unique index alone can't guarantee it, because `include_subdomains` lets one row cover others. So verifying a domain (the `verify_school_domain` function) refuses it when it equals, contains or sits under another school's verified domain whose `include_subdomains` reaches it. Example: `student.example.edu` is refused while another school holds `example.edu` with subdomains. The check runs under a lock on the table, so two verifications can't race.

**How a domain gets verified** (Paul, 2026-12-23: "Yes, use the list"; #8915).

- **The list.** `supabase/seed/school_email_domains.json` gives the directory's schools their `.edu` domains, and a migration applies it (`apply_school_email_domains`, `edu_match`), so every environment has it with no step per school. To change it, edit the file and add a migration with what `node scripts/school-email-domains.mjs` prints; a check fails when the file and the migrations disagree. It never takes a domain staff gave to another school.
- **Which school an address proves.** The closest verified domain wins, so a campus's own subdomain proves that campus and not the one above it. A graduate's host (`alumni.example.edu`) proves none. A domain several campuses share proves each, and the person says which by picking their school.
- **A school with no domain** takes any `.edu` address that is no other school's. Someone starting its council gets their code, and the Frapp team's review page names the domain: approving the council adds it (`staff`) and marks the school verified.
- A match on the list isn't proof the school owns the domain, so staff can reverse one ([§ 6](#6-risks)).

**Who creates a school.** Staff, a council's founder, or a chapter founder whose school isn't on Frapp yet. It starts `unverified`, and nothing campus-wide opens there. Who may create one is [Q4](#8-open-questions-for-paul).

**Names.** `schools.name` and `short_name` are the school's own, editable by staff. `aliases` is copied from the directory rows the school was matched from, the same aliases `search_school_names` already matches in `20261107043000_chapter_directory_search.sql`. School search can then reuse them, so founders searching "ESU" and "Example State" land on one school.

**As built (#5929, 2026-11-23).**

- **`schools.directory_university`** (unique) records the exact `chapter_directory.university` a school was seeded from, so chapter setup's Find step finds a directory row's school without fuzzy matching. The draft above had no such column.
- **Default slugs (Winston, 2026-11-23).** A school's slug is its short name when no other directory school carries that short name (`rpi`), else its full name (`arizona-state-university`: "ASU" names eight schools). A short name under 3 characters or a reserved word falls back to the full name, and a taken slug gets `-2`. The format and reserved words are the same as a chapter's. Staff rename later; no API writes `school_slugs`.
- **`search_schools`** finds a school by name, short name or alias for the onboarding step.
- **`verify_school_domain`** is built with the overlap check above. It is how staff, and approving a council, add a domain.

### 2.2 School membership

```sql
create table school_members (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references schools(id) on delete cascade,
  user_id          uuid not null references users(id) on delete cascade,
  status           text not null
                   check (status in ('pnm', 'member', 'alum')),
  verified_via     text not null check (verified_via in ('email_code', 'sso', 'staff')),
  verified_email   text,                  -- the school address the code went to
  verified_at      timestamptz not null,
  directory_visibility text not null default 'hidden'
                   check (directory_visibility in ('hidden', 'officers', 'school')),
  left_at          timestamptz,           -- transferred out; the row stays for history
  created_at       timestamptz not null default now(),
  unique (school_id, user_id)
);
create unique index school_members_verified_email_key
  on school_members (school_id, verified_email) where verified_email is not null;
```

**A row exists only once a person with a Frapp account has proved they're at the school.** That means a one-time code sent to an address on a verified domain (at a school with none, any `.edu` address that is no other school's), or SSO later. A chapter membership never creates one. If it did, any chapter founder could enrol a roster in a school of their choosing.

**Statuses** (there is no `staff` status, see below):

| From            | To              | When                                                                                                                           |
| --------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| (none)          | `pnm`           | A person with an account verifies through an interest form or council registration                                             |
| (none)          | `member`        | A person verifies their school email any other way, for example on joining a chapter at the school                             |
| `pnm`           | `member`        | They join any chapter or council at the school                                                                                 |
| `member`        | `member`        | They leave a chapter. **The row stays**: leaving deletes a `members` row, and nothing here references `members` (Winston's D4) |
| `member`, `pnm` | `alum`          | Graduation, by hand or from class year once there's a field for it                                                             |
| any             | (`left_at` set) | They transfer out. The row is kept for history and grants nothing                                                              |

**Frapp staff aren't school members.** They're a platform identity that `SchoolGuard` admits at every school, as the campus-spaces doc has it. `verified_via = 'staff'` still means a staff member verified someone by hand.

**A PNM without an account is not a school member.** `user_id` is required, so a form submitter with no account exists only as a `pnms` row ([§ 2.5](#25-pnms-and-interest)). When they make an account and verify the same school email, the API creates their `school_members` row with status `pnm` and sets `pnms.user_id`.

**Leaving a chapter.** There's no self-serve "Leave chapter" today. When it's built, it deletes the `members` row and leaves `school_members` alone. Someone with no other tenant then lands on their school's page ([§ Addresses and tenant context](#addresses-and-tenant-context)).

**Directory visibility** is off by default (`hidden`). What other chapters can see of a visible member is a phase 5 decision.

**Account deletion.** `anonymize_user` tombstones the `users` row in place, so `on delete cascade` never fires (its latest definition, `20261111180000_document_pins_and_stars.sql`, says so). The function must delete the person's `school_members` rows explicitly ([§ 3.5](#35-retention-and-deletion)). _(Built 2026-11-23, #5929, as the trigger `users_drop_school_rows` on `users.deleted_at` instead: see As built below.)_

**As built (#5929, 2026-11-23).**

- **The code** is sign-in's pattern: six digits emailed to the address and typed on the screen that asked, good for 10 minutes and once, with 5 wrong tries. The codes live in `school_email_verifications`, which stores a salted hash, never the code, and an unkeyed hash of the IP, with IPv6 addresses reduced to their `/64` so a campus handing out IPv6 by SLAAC shares one count per `/64`, the same as a campus behind one IPv4 address (it keeps the raw address out, but isn't anonymous). Rows older than a day are deleted when the next code is asked for; nothing deletes them on a schedule. Only the account's newest code is checked, a code whose email didn't go out is deleted, the domain is read after the last `@`, and the per-address ceiling and "one address, one account" compare the mailbox with any `+tag` folded (`school_email_key`). Two service-role functions own it: `start_school_email_verification` counts the ceilings per address, per IP and per account under advisory locks, and `confirm_school_email_verification` checks the code and writes the `school_members` row in the same transaction. The limits are in [`spec/behavior/README.md` § School-email codes](../behavior/README.md#school-email-codes).
- **The onboarding step writes status `member`**: it is the table's "any other way" row. A row that exists with `pnm` or `alum` keeps that status when the person proves the address again, and `left_at` clears.
- **Account deletion** is a trigger, `users_drop_school_rows` on `users.deleted_at`, rather than a statement in `anonymize_user`, as the other per-person tables added since November do. It deletes the person's `school_members` and code rows whichever path writes the tombstone, and no later redefinition of `anonymize_user` can drop it.
- **Routes:** `GET /v1/schools?q=`, `GET /v1/schools/mine`, `POST /v1/schools/:id/verification` and `…/verification/confirm`, all auth only. `GET /v1/school` is the first `SchoolGuard` route.
- _(Added 2026-12-16, #7767.)_ `GET /v1/schools/mine/chapters`, auth only, lists the live chapters at the caller's school for the no-chapter page: the school of a live `school_members` row, else the one the caller's Auth-verified email proves (`school_ids_for_email`), never a suspended one. A chapter counts with an active `school_chapters` link there, or by its directory row's `university` matching the school's `directory_university` unless an officer declined or ended that link (with none live since) or it is active at another school (§ 2.4). Id, name, directory letters and member count only, most members first, at most 10; never a synthetic chapter or a council.

### 2.3 Councils

```sql
alter table chapters
  add column kind text not null default 'chapter'
    check (kind in ('chapter', 'council')),
  add column council_type text
    check (council_type in ('ifc', 'panhellenic', 'nphc', 'mgc', 'other')),
  add column council_verified_at timestamptz,
  add column council_verified_by uuid references users(id) on delete set null,
  add column recruitment_model text
    check (recruitment_model in ('open_bidding', 'formal', 'none')),
  add constraint chapters_council_fields_kind check (
    (kind = 'council') = (council_type is not null)
    and (kind = 'council') = (recruitment_model is not null)
    and (kind = 'council' or council_verified_at is null)
    and (council_type is null
      or (council_type = 'ifc'            and recruitment_model in ('open_bidding', 'none'))
      or (council_type = 'panhellenic'    and recruitment_model in ('formal', 'none'))
      or (council_type in ('nphc', 'mgc') and recruitment_model = 'none')
      or (council_type = 'other'          and recruitment_model in ('open_bidding', 'none')))
  ) not valid;
alter table chapters validate constraint chapters_council_fields_kind;
```

**Writing the constraint.** It's added `not valid` and then validated, so the long lock is only the validation scan. `npm run check:migration-safety` doesn't judge this: it checks filenames, versions and the promotion and rollback ledgers, not DDL. The advisory Squawk job does judge it (`.squawk.toml`).

_(Built 2026-11-24, #5933, with three differences from the sketch above.)_ **The council's school is a column, `council_school_id`** (`references schools on delete restrict`): the sketch had no column for it, and `school_chapters` is an affiliation an officer confirms (§ 2.4), which a council's own school isn't. **The constraint also ties `org_archetype = 'council'` and the school to the kind**, so a chapter can't take the council archetype and a council can't take a chapter's. **One council of a type per school is a partial unique index** (`chapters_one_council_per_type`), not a check in a creation function, so two founders racing each other can't both win; the API answers the loser `409 council.type_taken`.

**The only kinds are `chapter` and `council`.** A school's Greek life office is not a tenant: its staff hold a role on the council ([§ 5.2](#52-school-level-roles)).

**The archetype is not the council type.**

- `chapters.org_archetype` already uses `ifc` to mean _an IFC member fraternity_: it's the default in `20260523120000_chapter_customization.sql`, and `packages/org-archetypes/src/index.ts` defines it.
- A council row's `org_archetype` is `council`, a marker only. Its **council profile** comes from `council_type`. Profiles are code data beside the chapter archetypes (`COUNCIL_PROFILES`, keyed by type), never a branch on a name. Each sets the module map, role pack, allowed recruitment models and link offers ([`council-types.md`](https://github.com/pdcarlson/Frapp/pull/4264) (PR #4264) § Council profiles).
- **Link offers are an explicit map,** not `Archetype.council`: `ifc` → `ifc`, `colony`; `panhellenic` → `npc`, `colony`; `nphc` → `nphc`; `mgc` → `mgc`, `nphc`; `other` → any archetype. A council can still accept any chapter that asks ([§ 2.4](#24-affiliations)).

**The recruitment model** decides whether a council handles PNMs at all.

- `open_bidding` is the IFC flow. `formal` adds Panhellenic rounds and matching. `none` means no master list, no PNM records and no Recruitment area.
- The check constraint above pins what each type allows: IFC `open_bidding` or `none`, Panhellenic `formal` or `none`, NPHC and MGC `none` only, `other` `none` or `open_bidding`. The profile sets the default.
- **A switch to `none` is refused while a season is open.** After it, the deletion, retention, season-close and export routes keep serving the council's existing data until its last PNM record is gone.
- **Every other `council-recruitment` route checks the model** beside the `@TenantKinds` check. A module map can't lock anything (below), so the model check is on the API.
- **An `nphc`-archetype chapter never pushes anything up and never has a public form,** whatever its council's model. `record_pnm_interest` and every push-up function refuse such a chapter.

**Keeping archetype and kind apart.** The code doesn't do this on its own, so the build must:

- **Hide the council archetype from chapter founders.** Every client builds its archetype list from `Object.values(ARCHETYPES)`: the web wizard (`chapter-wizard.tsx`), web Settings (`settings-org-tab.tsx`) and mobile create-chapter (`create-chapter.tsx`). Those lists filter `council` out, and council creation picks it for you.
- **Refuse archetype changes that cross kinds.** `ChapterOnboardingDto.org_archetype` is a bare `@IsString()` and refuses `council` on a chapter and any chapter archetype on a council. `PatchChapterConfigDto.org_archetype` takes only an `ARCHETYPES` key, so the config PATCH refuses `council` too (#4394, 2026-12-07).

**Modules don't keep a council away from chapter features. Route kinds do.**

- `enabled_modules` is deep-merged on every config patch, and `isModuleEnabled` reads a missing key as on (`packages/validation/src/index.ts`).
- So a module map can't lock anything. What keeps points, dues, study hours, backwork, tasks and rush away from a council is the default: those routes serve the `chapter` kind only.
- The council profile's module map just decides what the council's nav shows. Polls serve the council kind too.
- The new `council-recruitment` module key gets an explicit `false` in every chapter archetype. Its routes serve `council` only, so a chapter can't reach them whatever its map says.

**Councils start unverified** ([§ 5.3](#53-creating-a-council-picking-a-role-renaming-titles)). An unverified council can set itself up and propose links, but it sees no chapter or PNM data until the conditions below hold. Grade import and FERPA releases also wait for `council_verified_at`.

**`chapters.university`** is `not null` and gets the council's school name. [§ 7](#7-migrating-existing-chapters) step 6 covers its future.

**One council of a type per school, except `other`**, checked in the creation function. A second IFC at the same school is refused; a school may have several `other` councils. A dispute over which group is "the" IFC goes to staff, or later to the school's office.

### 2.4 Affiliations

```sql
create table school_chapters (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  chapter_id  uuid not null references chapters(id) on delete cascade,  -- either kind
  is_primary  boolean not null default true,
  status      text not null default 'proposed'
              check (status in ('proposed', 'active', 'declined', 'ended')),
  proposed_by uuid references users(id) on delete set null,
  confirmed_by uuid references users(id) on delete set null,   -- an officer of the chapter
  confirmed_at timestamptz,
  ended_at    timestamptz,
  created_at  timestamptz not null default now()
);
create unique index school_chapters_one_primary
  on school_chapters (chapter_id) where is_primary and status = 'active';
create unique index school_chapters_live_pair
  on school_chapters (school_id, chapter_id) where status in ('proposed', 'active');

create table council_chapters (
  id            uuid primary key default gen_random_uuid(),
  council_id    uuid not null references chapters(id) on delete cascade,
  chapter_id    uuid not null references chapters(id) on delete cascade,
  status        text not null default 'proposed'
                check (status in ('proposed', 'accepted', 'declined', 'suspended', 'ended')),
  proposed_by_side text not null check (proposed_by_side in ('council', 'chapter')),
  proposed_by   uuid references users(id) on delete set null,
  decided_by    uuid references users(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create unique index council_chapters_live_pair
  on council_chapters (council_id, chapter_id) where status in ('proposed', 'accepted', 'suspended');
```

**Why the school link is an affiliation.** Two reasons:

- Decision 11: a chapter links up "through an affiliation, never a parent column".
- City-wide chapters exist. Such a chapter has one primary school, which is where its campus link and its councils live, and can hold a second active link.

**A chapter joins a school only when one of its officers confirms.** Every path into a school starts at `proposed`: the migration, a founder's pick at creation, or a council's invitation. A holder of `chapter-config:manage` in that chapter moves it to `active`. Nothing creates an `active` row directly. A founder is that officer, so the school they pick in set-up is proposed and confirmed in one go (2026-12-23, #8875). It joins no council: it lets the school's councils find the chapter, and has the chapter's interest form take only the school's addresses once the school has a verified email domain.

**A council's school link is written by the creation function.** The council row, its primary `school_chapters` row (`active`, because the founder verified at that school), its tiers and its roles are all written in one transaction by `create_council`.

- **Why one function.** `ChapterService.create` today issues separate inserts, chapter first, so no trigger on the chapter insert could see the affiliation.
- **The rule it enforces:** the function writes a council only with its school. A later attempt to end a council's only primary affiliation is refused.

**`council_chapters` needs both sides to agree**: one proposes, the other accepts or declines.

- **Who proposes.** Either side: the council needs `council:chapters_manage`, and the chapter needs `chapter-config:manage`. The other side accepts or declines.
- **What the function checks** (`set_council_chapter_status`, under a lock on both tenant rows):
  - `council_id` is a council;
  - `chapter_id` is a chapter;
  - the two share an active `school_chapters` row for the same school.
- **Asking takes a school email** _(Paul, 2026-12-23, #8916)._ An officer who asks their council to take the chapter in first confirms their own address at that school, with the same code as [§ 2.2](#22-school-membership) (`POST /v1/chapter/affiliations/councils` answers 409 until they have). The council's officers who can answer see that address, their name and their office, while the person is still in the chapter. Answering an invite needs no school email, and neither does anything in chapter setup.
- **Suspending and ending.** Only the council can suspend a link, for example over standing. Either side can end it.
- **A council sees nothing of a chapter until the link is `accepted`.** "Nothing" means no interest, no announcement path, and no listing beyond what the chapter's public school listing shows.

**Telling the other side** _(built, #8916)_. Every officer who can answer an invite or a request gets a notification and an email when it is made, and again 3 and 10 days on while it waits. It also stays in their Needs you ([`activity.md` § Needs you](../behavior/activity.md#needs-you)) until someone answers; it never expires.

- Whoever asked hears the answer, either way. Cancelling tells nobody.
- An invite from a council that isn't approved yet waits, and goes out when the council is approved.
- What is owed sits on the link's own row (`notice_due_at` and the columns beside it), set by a trigger, so a link that changes owes only what its new state calls for. The API sends right after the step, and a sweep every 10 minutes sends what is still due.
- One home: `apps/api/src/application/services/affiliation/` holds linking a school, confirming a school email, invites, requests and their notices.

**A chapter may sit in more than one council**, for example a Panhellenic chapter at a campus that also has a multicultural council. Each council still sees only its own registrations ([§ 2.5](#25-pnms-and-interest)).

**No school is required to start a chapter.** Winston set that requirement aside. A chapter with no affiliation works as today, and adding one later changes no chapter data and, since a chapter's address doesn't name its school, no chapter URL.

_(Built in full 2026-11-24, #5974.)_ `school_chapters` takes `declined` and `ended` and gains `ended_at`; `council_chapters` is as drawn, plus the notice columns (#8916). `set_school_chapter_status` and `set_council_chapter_status` hold the transitions under one advisory lock per chapter (`lock_chapter_affiliations`), standing in for the lock on both tenant rows. Four differences from the text: **the council's side of the shared school is `chapters.council_school_id`** (#5933), since a council has no `school_chapters` row; **an officer naming the chapter's school confirms it in the same request** (`POST /v1/chapter/affiliations/school` proposes, then confirms as that officer), and since 2026-12-23 (#8875) the school a founder picks in set-up is confirmed the same way, so only links proposed before then still wait for an officer's Confirm or Not our school; **a second confirmed school is secondary** (`is_primary` false), and **ending a school link ends the chapter's council links at that school**. A proposer withdrawing is `ended`; a council lifting its own suspension is `accepted`. Routes: the chapter's `GET`, `POST school`, `PATCH school/:linkId`, `POST councils` and `PATCH councils/:linkId` under `/v1/chapter/affiliations` (chapter kind; `chapter-config:view` to read, `:manage` to act), and the council's `GET /v1/council/chapters` (`members:view`) and `GET …/candidates`, `POST` and `PATCH :linkId` (`council:chapters_manage`), all council kind and `@FreeTier`. A step on an existing link names it (`p_link_id`), and a link that is no longer the pair's live one is refused, so a stale page never decides a newer link. A council sees each chapter's public listing (name, archetype, school, and its text mark `mark_text`, the one a pre-sign-in invite card already shows), never its data, its `branding` or its logo. _(Text mark added 2026-12-21, #6071; whether a council may see a member chapter's logo, which sits in the private `branding` bucket, is Paul's call, #8493.)_ Both apps draw the council's Chapters from one model in `@repo/hooks` (`use-council-chapters.ts`, `council-chapter-steps.ts`): web's page at `/chapters`, and the phone's `/council-chapters`, the first row of a council's page (#8307). A row there is the chapter's mark and name, and "Suspended" with its symbol in the warning colour for a suspended member; the council's school is said once, over the list (web's header leaves it out where it is too narrow for more than its title), and each chapter's kind and school show only in Invite a chapter, whose search reads them (Paul, 2026-12-21, #8570). `GET /v1/chapters`' `school` is still always null.

**Built minimal (Winston, 2026-11-23, #5929).** `school_chapters` exists with the columns above minus `ended_at`, and `status` limited to `proposed` and `active`; the two indexes are as drawn. Chapter setup links the founder's school when its matched directory row's university has one, or when the request names a `school_id` (`ChapterOnboardingService`, best effort). At this step nothing confirmed a link yet, and `GET /v1/chapters`' `school` is still always null (`ChapterService`); filling it from an `active` link is for the PR that builds confirmation. The full § 2.4, with `declined`, `ended`, councils and `council_chapters`, extends this table.

### 2.5 PNMs and interest

The recruitment worker owns the pipeline's stages, fields and screens: Lead → Met → Engaged → Bid-ready → Bid extended → Accepted or Declined, plus Dropped, with notes, tags, a fit rating and follow-ups, all chapter-private. This section fixes only identity, links and ownership.

```sql
create table pnms (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references schools(id) on delete cascade,
  user_id           uuid references users(id) on delete set null,   -- set once they have an account
  school_email      text not null,
  email_verified_at timestamptz,           -- the one-time code on the form
  first_name        text not null,
  last_name         text not null,
  preferred_name    text,
  class_year        smallint,
  phone             text,
  phone_shared      boolean not null default false,
  merged_into_id    uuid references pnms(id) on delete cascade,   -- a merged duplicate goes with its survivor
  created_via       text not null check (created_via in ('interest_form', 'council_registration', 'council_import')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint pnms_school_email_lower check (school_email = lower(school_email))
);
create unique index pnms_school_email_key on pnms (school_id, school_email) where merged_into_id is null;

create table council_recruitment_seasons (
  council_id  uuid not null references chapters(id) on delete cascade,
  term        text not null,             -- "Spring 2027"
  opens_at    timestamptz not null,
  closes_at   timestamptz not null,
  bid_window_opens_at  timestamptz,
  bid_window_closes_at timestamptz,
  status      text not null default 'planned' check (status in ('planned', 'open', 'closed')),
  primary key (council_id, term)
);

create table pnm_council_registrations (
  id          uuid primary key default gen_random_uuid(),
  pnm_id      uuid not null references pnms(id) on delete cascade,
  council_id  uuid not null references chapters(id) on delete cascade,
  term        text not null,             -- the council's recruitment season, e.g. "Spring 2027"
  status      text not null default 'registered' check (status in ('registered', 'withdrawn', 'released')),
  created_at  timestamptz not null default now(),
  unique (pnm_id, council_id, term),
  foreign key (council_id, term) references council_recruitment_seasons (council_id, term) on delete cascade
);

create table pnm_interests (
  id          uuid primary key default gen_random_uuid(),
  pnm_id      uuid not null references pnms(id) on delete cascade,
  chapter_id  uuid not null references chapters(id) on delete cascade,
  registration_id uuid references pnm_council_registrations(id) on delete set null,
  source      text not null check (source in ('interest_form', 'council_registration', 'council_import')),
  created_at  timestamptz not null default now(),
  withdrawn_at timestamptz,
  unique (pnm_id, chapter_id)
);

alter table rush_candidates
  add column pnm_id uuid references pnms(id) on delete set null,
  add column origin text not null default 'manual' check (origin in ('manual', 'pnm')),
  add column bid_state text not null default 'none'
    check (bid_state in ('none', 'extended', 'accepted', 'declined', 'expired', 'rescinded')),
  add column bid_expires_at timestamptz,     -- null since #8823; nothing reads it
  add column bid_verdict_at_extend text,     -- the eligibility verdict when the bid went out
  add column closed_reason text;
create unique index rush_candidates_chapter_pnm_key
  on rush_candidates (chapter_id, pnm_id) where pnm_id is not null;

create table rush_stages (                   -- the chapter's own stages, each in a fixed category
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references chapters(id) on delete cascade,
  key        text not null,                  -- what rush_candidates.stage holds today
  label      text not null,
  category   text not null check (category in ('new', 'contacted', 'met', 'engaged', 'bid_ready', 'closed')),
  position   integer not null,
  hidden     boolean not null default false,
  unique (chapter_id, key)
);
```

**What the recruitment doc needs stored, and where.** That doc owns the behavior. This list is only the columns:

- **Stage categories:** `rush_stages`. `rush_candidates.stage` keeps holding the stage key, as it does today, so existing rows keep working. Automatic moves read the category, never the label.
- **Bid state:** a `bid_state` column, apart from the legacy `bid_status`. Four values are written: `none`, `extended` (bid given), `accepted` (joined) and `declined` (said no). The check still allows the older `expired` and `rescinded`. Shipped cards keep reading `bid_status`'s two values, mapped from `bid_state` (`extended` and `accepted` read as `extended`, the rest as `none`). [`rush.md` § Bids](../behavior/rush.md#bids) owns the behavior.
- **Votes:** nothing on `rush_candidates`. A vote on bids has its own tables (`rush_bid_votes`, `rush_bid_vote_*`), and a settled name's totals are on its `rush_bid_vote_names` row. _Changed in #7674 by pdcarlson, 2026-12-22:_ this asked for a `final_vote_count` column, to outlive the support vote's ballots; it was never added.
- **Notes:** the recruitment doc's notes need a chapter key, `rush:read_notes`, separate from today's `rush:notes`. #4070's backfill (`20261111010000_rush_permissions_backfill.sql`) gave `rush:notes` to every role that held the member set, New Member and Alumni included. `rush:read_notes` goes to the top two starting tiers in `STARTING_ROLE_TIERS` for new chapters (Paul, 2026-11-11, following #4068 decision 9). For existing chapters, granting it is opt-in per chapter, per #4068 decision 9.

**Identity.**

- **One PNM per school,** keyed on a verified school email, as the concept and the recruitment worker both have it.
- **Student ID** sits with the academic record ([§ 3.2](#32-storage)), never here, because a `pnms` row reaches chapters.

**Who writes a link between a PNM and a chapter (D7).** A `pnm_interests` row is written only in three ways:

1. the PNM submits that chapter's form;
2. the PNM names the chapter at council registration;
3. a council import of the PNM's own registration list names the chapter.

**An imported PNM reaches no chapter until they verify.** A council import creates `pnms` rows with `email_verified_at` null; those rows get no `pnm_interests` and no candidate until the person verifies their email and shows interest themselves. Being on a school's list isn't consent to be recruited (the recruitment doc's rule).

There is no `chapter_added` source. A chapter that adds someone by hand gets a chapter-only `rush_candidates` row with no `pnm_id`, as today. Typing a known school email never links it to an existing PNM. That's what stops a chapter attaching itself to a student who never chose it and reading their contact details and verdict.

**When a hand-added person later submits that chapter's form,** the officer is offered to link the two. The match is by email, and only against that chapter's own candidates. The officer confirms, and that's the only way a hand-added row gains a `pnm_id`.

**Interest and the chapter candidate are written together.** Function `record_pnm_interest(pnm_id, chapter_id, source)` refuses a council whose model is `none` and an `nphc`-archetype chapter, then inserts the `pnm_interests` row and creates or links the chapter's `rush_candidates` row in one transaction. It also writes the council registration when the chapter's form names a council for the term.

**The name rule covers hand-added candidates only.** Two different PNMs can share a name, so `rush_candidates_chapter_name_key` (`20260910020000_rush_candidates.sql`) is rebuilt as partial, `where origin = 'manual'`.

- **Why `origin` and not `pnm_id is null`.** `origin` never changes. A candidate created from a PNM stays `pnm` after the PNM is deleted and `pnm_id` goes null, so a deletion can't make it collide with a hand-added row and roll back.
- **A manual add still gets today's 409** when a hand-added candidate already has the name.
- **The name lookup changes, per the recruitment doc.** `SupabaseRushCandidateRepository.findByNameKey` reads with `.maybeSingle()` today, which would turn two matches into a 500. It becomes a list read: one match behaves as today, and several return `409` "Several prospects match" with their ids, so the slash command shows a picker.

**A council's master list is that council's registrations for the term,** for PNMs at the council's own school. Interest in one of its chapters doesn't add someone to a council's list unless the registration names that council. So a chapter in both the IFC and a multicultural council doesn't put an IFC registrant on the other council's list. A city-wide chapter's second school doesn't leak its students to the first school's council either, because the registration's `pnm.school_id` must equal the council's school.

**Data flows one way.** A `pnms` row holds only what every party may see: the PNM's own contact details, given for this purpose. Everything a chapter writes stays on the chapter side and has no path up (decision 11: "prospect notes and votes have no path up at all"). That includes the stage, notes, tags, rating and votes on `rush_candidates`.

**Merging duplicates** is a council officer's action (`council:recruitment_manage`) through function `merge_pnms(survivor, loser)`. It refuses when **either** row has an academic record, an eligibility verdict other than `pending`, or a release. A record must never travel to a different person, so those cases go to staff. Otherwise, in one transaction, it:

1. moves the loser's registrations and interests to the survivor, dropping any that duplicate the survivor's own (unique on `(pnm_id, council_id, term)` and `(pnm_id, chapter_id)`);
2. repoints each chapter's `rush_candidates.pnm_id` to the survivor. Where a chapter already has a candidate for the survivor, it asks that chapter to merge its two candidate rows rather than choosing for it;
3. sets `merged_into_id` on the loser.

Deleting the survivor deletes its merged rows too (`on delete cascade`), because they're the same person.

_(Built 2026-11-24, #5974.)_ `pnms`, `council_recruitment_seasons`, `pnm_council_registrations`, `pnm_interests` and `rush_candidates.pnm_id` and `origin` are as drawn; the other `rush_candidates` columns, `rush_stages` and the partial name index belong to the recruitment pipeline (#5972 and up), and `pnm_recruitment_events` to the push-up slice. What differs or is added:

- **Identity:** `upsert_verified_pnm` finds or creates the record for a verified school email on one of the school's verified domains; a later submission from the proven address refreshes the details, and an address merged into another record finds that survivor. The schools table has no alias domains yet, so "folds the school's alias domains together" waits for one.
- **`record_pnm_interest` writes no candidate yet.** It writes the interest (and the registration when a council and term are named), with every refusal above plus `not_at_school` (the chapter needs an active link to the PNM's school), `season_closed` and `not_affiliated`. The candidate comes with the form slice, which also settles who a PNM-created candidate's `created_by` is. `pnm_interests` gains `source_label` for the QR label. Since #5985 (2026-12-21) it also gains `push_up_email_due_at` and `push_up_email_attempts`: the push-up email still owed to the PNM, and the record of one that never went ([`ifc-recruitment.md`](../behavior/ifc-recruitment.md#before-the-chapters-council-link-is-accepted)).
- **The merge queue** is computed on read (`GET /v1/council/recruitment/duplicates`): the same name and phone, or the same name and class year, among the council's registrants. The "two verified emails claiming one school-supplied ID" pair waits for student IDs. `pnm_duplicate_dismissals` holds "not the same person".
- **`merge_pnms`** also refuses two records with different Frapp accounts (two people), keeps the live state where both records hold an interest or registration for the same chapter or season, keeps the survivor's own email verification, logs both sides in `pnm_merges`, and keeps a chapter's second candidate on the merged-away record (counted in its answer) rather than asking that chapter yet; that ask comes with candidates. It refuses a record, verdict or release once those tables exist.
- **`council_recruitment_seasons.pnm_retention_days`** is N, default and most 180.
- **A chapter's read** is `GET /v1/pnms/:pnmId` (`rush:view`): shared fields, and the phone only when `phone_shared`.

_(Built 2026-11-24, #5977, the form slice.)_ `submit_interest_form` creates the chapter's candidate beside the interest, in the chapter's first `new`-category stage. A PNM-created candidate has no `created_by` (`rush_candidates.created_by` is required only where `origin = 'manual'`), and `rush_candidates_chapter_name_key` is rebuilt as `rush_candidates_chapter_manual_name_key`, partial on `origin = 'manual'`. `findByNameKey` reads a list. A chapter with no school keeps no `pnms` row: its form's submissions (`interest_form_submissions`) are the match. Test 5's hand-added half holds by construction (the form never links a hand-added row), and the function tier is `scripts/pglite/tiers/interest-forms.mjs`.

**Bids going up are push events, never reads.** The recruitment doc's push-up table (bid given, said no or joined; a PNM's withdrawal) is stored as `pnm_recruitment_events` rows the chapter's or PNM's action writes in the same function call:

```sql
create table pnm_recruitment_events (
  id          bigint generated always as identity primary key,
  pnm_id      uuid not null references pnms(id) on delete cascade,
  council_id  uuid not null references chapters(id) on delete cascade,
  term        text not null,
  chapter_id  uuid references chapters(id) on delete set null,
  kind        text not null check (kind in ('bid_given', 'said_no', 'joined', 'withdrew', 'deleted')),
  at          timestamptz not null default now(),
  foreign key (council_id, term) references council_recruitment_seasons (council_id, term) on delete cascade
);
```

Nothing a chapter writes in its pipeline reaches this table except through those named actions. The council reads it subject to [§ 3.3](#33-who-sees-what).

**Cross-space unread** (`GET /v1/me/unread`, not built) adds no table here. Council chat is ordinary chat in the council tenant, so counts come from the existing per-tenant chat tables, keyed by the caller's `members` rows (indexed on `user_id`, initial schema).

### 2.6 What other council types add

From [`council-types.md`](https://github.com/pdcarlson/Frapp/pull/4264) (PR #4264), which owns the behavior.

```sql
create table council_disaffiliations (     -- pending Paul: ⚑ Q12
  id           uuid primary key default gen_random_uuid(),
  council_id   uuid not null references chapters(id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  chapter_id   uuid not null references chapters(id) on delete cascade,   -- the member's own chapter
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  published_by uuid references users(id) on delete set null,              -- a council:counselors_manage holder
  created_at   timestamptz not null default now()
);

create table council_service_totals (      -- a push-up: one total per chapter per term, never member detail
  council_id  uuid not null references chapters(id) on delete cascade,
  chapter_id  uuid not null references chapters(id) on delete cascade,
  term        text not null,
  hours_total numeric(10, 2) not null,
  pushed_at   timestamptz not null default now(),
  primary key (council_id, chapter_id, term)
);
```

- **Disaffiliation** is a Panhellenic recruitment counselor stepping back from her own chapter's recruitment. The council publishes a record. In the named member's chapter, the permission check applies it **before** the wildcard: while it's in force, that member holds no `rush:*` key there, even with `*`.
  - Chapter channels gain a recruitment-channel flag. A flagged channel's see list (#3722's see and post lists, not a permission key) excludes disaffiliated members.
  - Only holders of counselor or Executive board roles can be named, which the publishing function checks against the council's roles. The chapter can dispute a record to staff.
  - The council reads nothing from the chapter, so this fits decision 11 as written. But a council writing a chapter member's access is a security call, so it's ⚑ [Q12](#8-open-questions-for-paul), and nothing here is built until Paul decides.
- **Service totals** are a chapter → council push: one number per term, written by the chapter's own action. The council never reads `service_entries`.
- **Panhellenic `formal` tables come later,** as placeholders: `recruitment_rounds`, `round_release_figures`, `round_invitation_lists`, `pnm_round_preferences`, `pnm_round_schedule`, `preference_bid_lists`, `match_imports`, `match_results`, `chapter_season_totals` (quota and total, pushed down to each chapter) and `binding_agreements`. Everything but the PNM's own schedule is readable only with `council:matching_operate`. They're designed when Panhellenic is scheduled.

### 2.7 What campus spaces add

From [`campus-spaces.md`](https://github.com/pdcarlson/Frapp/pull/4276) (PR #4276), which owns the behavior. Listed here so the data model has one inventory:

| Change                                                                              | What it holds                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chat_channels.school_id`                                                           | A school-scoped channel (campus chat, interest channels, messages between chapters), with `chapter_id` null                                                                                                                                                                                   |
| `chat_message_reports.school_id`, `notifications.school_id`                         | Reports and notifications from campus surfaces                                                                                                                                                                                                                                                |
| `school_member_chapters(school_member_id, chapter_id, shown_on_campus, created_at)` | **A person → chapter push-up.** Written by the chapter's own events (joining, verifying a school email, the chapter's school link becoming active) and deleted when the membership or link ends. Campus rules that need someone's chapter read this, never `members`, which keeps decision 11 |
| `campus_role_holders`                                                               | Holders of a role a chapter chose to publish on campus, pushed up when the role is assigned or removed. Never a `MEMBER`, `NEW_MEMBER` or `ALUMNI` role                                                                                                                                       |

Campus posts, events and RSVPs are campus-owned tables in that doc. The keys it needs (`council:campus_post`, `council:campus_moderate`) are in [§ 5.1](#51-council-scope).

## 3. Eligibility and GPA

### 3.1 The call for Paul

Holding raw GPA is a security and legal decision, so it's Paul's (AGENTS.md § Past decisions). **Decided (Paul, 2026-11-11, [#4218 § Decisions for Paul](https://github.com/pdcarlson/Frapp/pull/4218) decision 1): option A, verdict only, for the MVP.** Option B, Winston's preference, is the later option, pending counsel's answers. The design keeps B and C written out so that moving to one is additive.

| Option                                                                                                                | What Frapp stores                                                                                                    | What it costs                                                                                                | What it buys                                                          |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **A. Verdict only** (decided for the MVP)                                                                             | `pnm_eligibility` and the release. The import function computes the verdict and discards the grades in the same call | Officers can't see why someone failed, or fix an import mistake without re-importing. No grade reports later | Frapp never holds a grade value                                       |
| **B. GPA, encrypted, purged when recruitment closes** (later, pending counsel; Winston's "store it, with extra care") | A, plus `pnm_academic_records`, purged within 30 days of the season closing, or at once on revocation                | The full storage design below, two new secrets, and a FERPA-notice rewrite                                   | Officers can review and correct records, and the store is short-lived |
| **C. GPA kept across terms**                                                                                          | B without the term purge, kept while the person is a member                                                          | Everything in B, plus long-lived records and a larger breach surface                                         | Chapter standing and grade reporting, the concept's later phase       |

**The MVP schema is option A:** `pnm_eligibility` (with `as_of` and the clauses that passed), `ferpa_releases`, the access log and `restricted.pnm_student_ids`. `restricted.pnm_academic_records` and the grade purge are **later, pending counsel**.

**Every option requires a signed release** before a grade is imported, and before any verdict other than `pending` is written or shown (`pnm_eligibility.release_id`, below). A verdict is derived from an education record, so it needs consent too. Moving from A to B later is additive: the same tables plus `pnm_academic_records`.

### 3.2 Storage

```sql
create schema restricted;            -- PostgREST doesn't expose it ([api] schemas = ["public"]); holds only encrypted values
revoke all on schema restricted from public, anon, authenticated;

-- ferpa_releases and the access log hold no grade value. They live in public (RLS on, no policies) so the
-- offsite backup carries them; the restricted schema's encrypted values are deliberately left out of it (below).

create table ferpa_releases (
  id              uuid primary key default gen_random_uuid(),
  pnm_id          uuid not null references public.pnms(id) on delete cascade,
  school_id       uuid not null references public.schools(id) on delete cascade,
  council_id      uuid not null references public.chapters(id) on delete cascade,
  term            text not null,     -- the season the release was signed in
  release_version text not null,     -- which approved text was shown; versioned in code like LEGAL_POLICY_VERSION
  release_text_sha256 text not null, -- hash of the exact text the signer saw, so a later edit can't change what was agreed
  records         text[] not null,   -- e.g. {gpa_cumulative, gpa_term, credits, enrollment}
  purpose         text not null,     -- "recruitment and membership eligibility"
  recipients      text[] not null,   -- e.g. {"Example State IFC", "Example State Office of FSL",
                                     --       "Frapp, as the council's service provider",
                                     --       "chapters you register interest with: eligibility status only"}
  signer_name     text not null,     -- typed full name
  authenticated_via text not null
    check (authenticated_via in ('fresh_school_email_code')),  -- a code sent at signing, plus the typed name and date
  signed_at       timestamptz not null,
  revoked_at      timestamptz,
  revoked_via     text,
  foreign key (council_id, term) references council_recruitment_seasons (council_id, term) on delete cascade
);

create table restricted.pnm_academic_records (     -- options B and C only: later, pending counsel
  id               uuid primary key default gen_random_uuid(),
  pnm_id           uuid not null references public.pnms(id) on delete cascade,
  council_id       uuid not null references public.chapters(id) on delete cascade,
  release_id       uuid not null references ferpa_releases(id) on delete cascade,
  term             text not null,
  student_id_hash  text,             -- HMAC of the student ID, for matching an import
  ciphertext       bytea not null,   -- AES-256-GCM of {student_id, gpa_cumulative, gpa_term, credits, enrolled}
  key_id           text not null,    -- which key encrypted it
  source           text not null check (source in ('office_import', 'council_import', 'self_report')),
  imported_by      uuid references public.users(id) on delete set null,
  imported_at      timestamptz not null default now(),
  purge_after      timestamptz not null,
  unique (pnm_id, council_id, term),
  foreign key (council_id, term) references council_recruitment_seasons (council_id, term) on delete cascade
);

create table public.pnm_eligibility (
  pnm_id       uuid not null references pnms(id) on delete cascade,
  council_id   uuid not null references chapters(id) on delete cascade,
  term         text not null,
  status       text not null default 'pending' check (status in ('pending', 'eligible', 'not_eligible')),
  release_id   uuid,                 -- the release in force; checked by the function that writes the verdict
  rule_version integer,
  as_of        date,                 -- the date of the school data the verdict came from
  clauses_passed text[],             -- which clauses of the council's rule passed; no grade values
  decided_at   timestamptz,
  overridden_by uuid references users(id) on delete set null,
  primary key (pnm_id, council_id, term),
  foreign key (council_id, term) references council_recruitment_seasons (council_id, term) on delete cascade,
  constraint pnm_eligibility_needs_release check (status = 'pending' or release_id is not null)
);
-- RLS on, no policies, on every table above.
```

**Layers, from the outside in:**

1. **No client reaches it.** `restricted` isn't exposed, `anon` and `authenticated` have no grant, RLS is on with no policies, and Realtime never publishes it. `ferpa_releases` and the access log sit in `public` with the house posture (RLS on, no policies) because they hold no grade value and must survive a restore.
   - **Backups (⚑ [Q13](#8-open-questions-for-paul)).** `scripts/db-backup.sh` dumps data only for `public`, `auth` and `supabase_migrations`, so it already leaves `restricted`'s rows out. This design keeps it that way. Raw grades live at most 30 days past a season, and a backup carrying them would outlive the purge and the revocation promises. A restore therefore loses grades still inside their window, and the council re-imports them. Releases, verdicts and the access log are in `public`, so they're backed up.
2. **Only security-definer functions read or write it, and each logs as it goes.** The functions are `import_academic_records`, `read_academic_record`, `purge_academic_records`, `record_ferpa_release`, `revoke_ferpa_release` and `delete_pnm`. Each writes its access-log row ([§ 3.4](#34-access-log)) in the same transaction, so a read whose log write fails returns nothing.
   - **Execute rights.** `execute` is granted to `service_role` only.
   - **The function rechecks scope.** It takes the acting tenant id and user id and checks them itself: the council is verified, the record belongs to that council, and a release is live. So a caller bug in the API can't widen what it returns.
3. **Encrypted in the application, not only on disk.** Supabase's disk encryption protects a stolen drive. It doesn't protect a leaked service-role key, a dump, a restored backup or a support login.
   - The API encrypts with AES-256-GCM before calling the import function and decrypts after `read_academic_record`, so the database never holds plaintext.
   - A GPA is never filtered in SQL. The council's rule ("GPA at least 2.5") is evaluated in the API at import, and only the verdict goes to `pnm_eligibility`.
   - Supabase has signalled that `pgsodium`'s column encryption is being wound down. That's derived, not checked against current docs, so it isn't the plan.
4. **One code path in the API.** An `AcademicRecordsService` with its own repository is the only caller of those functions. A dependency-cruiser rule forbids any other module importing the repository, and `check:dep-cruiser` is a required gate.

**Two new secrets, in their own Infisical path.**

- **The keys.** `ACADEMIC_RECORDS_ENCRYPTION_KEYS` is a JSON keyring by `key_id`, so rotation keeps old ciphertext readable until it's re-encrypted or purged. `ACADEMIC_RECORDS_HMAC_KEY` is for `student_id_hash`, with no rotation needed: rotating it only means re-hashing at the next import.
- **Why their own path.** Infisical syncs have no per-key filter, and every sync is configured at path `/` ([`SECRETS_MANAGEMENT.md` § 5](../../docs/internal/environment/SECRETS_MANAGEMENT.md#5-configure-secret-syncs)). A secret at `/` therefore reaches every sync, including Vercel, and every Actions job that pulls the environment.
- **So the keys live at `/academic-records`.** Only one new sync carries that path, to the API's Render service. The existing `/` syncs don't, provided they don't pull recursively. That's not checked; it's the first thing the build verifies.
- This is open question [Q1b](#8-open-questions-for-paul). The MVP needs these keys only for student IDs.

**Student ID** is the key a school's sheet arrives on (Student ID, HS GPA, College GPA, per the ICS research in #4192). **Only a school-supplied ID matches grades,** never one a PNM typed: a self-reported ID could otherwise pull another student's grades (the recruitment doc's rule).

```sql
create table restricted.pnm_student_ids (
  id          uuid primary key default gen_random_uuid(),
  pnm_id      uuid not null references public.pnms(id) on delete cascade,
  school_id   uuid not null references public.schools(id) on delete cascade,
  id_hash     text not null,          -- HMAC with ACADEMIC_RECORDS_HMAC_KEY
  ciphertext  bytea not null,         -- the ID itself, encrypted like the grades
  key_id      text not null,
  source      text not null check (source in ('school_roster', 'grade_import', 'self_reported')),
  created_at  timestamptz not null default now()
);
create unique index pnm_student_ids_school_key
  on restricted.pnm_student_ids (school_id, id_hash) where source <> 'self_reported';
```

- **`import_academic_records` matches only on rows whose `source` isn't `self_reported`,** then on verified email. A row whose ID and email point at different PNMs is dropped and reported as a count.
- **A self-reported ID feeds only the merge queue's suggestions.** The partial unique index lets two PNMs both claim one, which is itself a merge suggestion.
- The ID is stored as an HMAC for matching and encrypted for the eligibility officer to read. `pnm_academic_records.student_id_hash` copies the matched hash.

**Who supplies GPA.** The school office or the council under the school's arrangement (`office_import`, `council_import`). `self_report` is in the check only so the choice is recorded: it's [Q6](#8-open-questions-for-paul), and stays refused unless Paul allows it. Self-reported GPA isn't FERPA data, but consumer privacy law still applies.

### 3.3 Who sees what

| Data                                                  | Chapter recruiter                                     | Other chapters                                                     | Council officer                                                                                          | Council eligibility role                           | School office (a council role)                                                                |
| ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnms` shared fields (name, school email, class year) | If the PNM linked to their chapter (D7)               | No: option A for the MVP (Paul, [§ 8](#8-open-questions-for-paul)) | Yes, for registrants (`council:recruitment_view`)                                                        | Yes                                                | Yes                                                                                           |
| Phone                                                 | If `phone_shared` and linked                          | No                                                                 | Only with `council:recruitment_manage`, every view logged in `council_pnm_access_log` (Paul, 2026-11-11) | Yes                                                | No                                                                                            |
| Which chapters a PNM is interested in                 | Own chapter only                                      | No                                                                 | **Yes, from the first day** (Paul, 2026-12-22)                                                           | Same as officer                                    | Same as officer                                                                               |
| Bids                                                  | Own chapter only                                      | No                                                                 | Counts per chapter, and by name only who joined where                                                    | Same as officer                                    | Same as officer                                                                               |
| `pnm_eligibility.status`                              | Yes, for linked PNMs, when the release names chapters | No                                                                 | Yes                                                                                                      | Yes                                                | Yes                                                                                           |
| Raw GPA, credits, student ID                          | **Never**                                             | **Never**                                                          | **No, even with `*`**                                                                                    | Yes (`council:eligibility_manage`, explicit grant) | Only if granted `council:eligibility_manage`; `council:grades_import` uploads without reading |
| Chapter pipeline (stage, notes, tags, rating, votes)  | Own chapter                                           | No                                                                 | **No**                                                                                                   | **No**                                             | **No**                                                                                        |

**Why the council sees every chapter a PNM picked.** Decided by Paul, 2026-12-22 (#8788): the council's list shows every candidate with every chapter they picked, and the form each one filled out, from the first day of the season. It replaces Winston's rule of 2026-11-11 ([#4192](https://github.com/pdcarlson/Frapp/issues/4192#issuecomment-6805536573)), counts only until the season closes.

The reason for the older rule still holds: council officers are usually brothers in the chapters the council covers, so a reader learns who is talking to a rival. What answers it now:

- **Who may open the list.** `council:recruitment_view` starts with the President and the VP Recruitment only, not the whole Executive board ([§ 5.3](#53-creating-a-council-picking-a-role-renaming-titles)).
- **The PNM is told.** The form says the council sees which chapters they picked. A sign-up made under the older words doesn't go up until that person signs up again.
- **Bids stay counts.** Per chapter, how many bids and how many are out. By name, only who joined.
- **Every read is logged** in `council_pnm_access_log(id, council_id, actor_user_id, pnm_id, fields text[], at)`, in `public`, append-only by the same trigger as the grade access log. The log is for the council admin and the school office; nothing reads it back yet.

_(Built 2026-11-24, #5974; one read since 2026-12-22, #8788.)_ `GET /v1/council/recruitment/pnms?term=` (`council:recruitment_view`) answers the whole page in one trip through `council_master_list`: the season, the council's other seasons, each accepted chapter's totals, and each registrant who hasn't withdrawn with the forms they filled out, the chapters they picked and the chapters they joined. It logs one read per person before it answers. With no `term` it answers the open season, else the next planned one, else the last closed one. Only interest shown by the season's `closes_at` counts toward it. The list carries `has_phone`, never a number: `GET …/pnms/:pnmId/phone` (`council:recruitment_manage`) logs the read before it returns one.

`pnm_interests` holds what the list needs: `own_form_at` (when they filled out that chapter's own form; null when they only ticked the chapter on the council's) and `bid_state`, which a trigger on `rush_candidates` sends up. `pnm_council_registrations.form_at` and `form_label` say the same of the council's own form. So the council's read never touches `rush_candidates`. An hourly job, `advance_recruitment_seasons`, opens and closes a season on its dates.

Chapters see only a verdict, computed by the server. That's stricter than the releases the hub found: Boulder, Michigan, MSU and CMU give chapters the GPA itself. Strict is the right default for a vendor.

### 3.4 Access log

```sql
create table academic_record_access_log (
  id              bigint generated always as identity primary key,
  record_id       uuid,              -- null for an import row that matched nothing
  pnm_id          uuid,
  council_id      uuid not null,
  actor_user_id   uuid,
  actor_tenant_id uuid not null,
  action          text not null check (action in ('import', 'view', 'override', 'purge', 'revoke_purge',
                                                  'export_denied', 'grant', 'ungrant')),
  request_id      text,              -- ties to Sentry and API logs
  at              timestamptz not null default now()
);

create function refuse_access_log_change() returns trigger
  language plpgsql as $$ begin raise exception 'academic_record_access_log is append-only'; end $$;
create trigger academic_record_access_log_append_only
  before update or delete on academic_record_access_log
  for each row execute function refuse_access_log_change();
```

**Append-only is a trigger, not a policy.** `chapter_audit_log`'s `using (false)` policies (`20260523130000_audit_log.sql`) don't bind the service role, which bypasses RLS. The trigger binds everyone except a superuser running `alter table … disable trigger`, and that's on the migration record.

**Separate from `chapter_audit_log`.** Chapter officers read that log on the Logs page, and a GPA access must never show there.

**What it holds.** No grade value. Its rows have no foreign keys and outlive the record they describe, so "was this seen?" can be answered after a purge.

**Who sees it.**

- The council's admin and the school office's council role see it on a council settings page, and eligibility officers know their reads are on it.
- **The PNM sees their own.** Function `read_my_record_access(pnm_id)` returns, for the PNM's own rows only, each entry's action, date, council and the actor's role title. It's called from the PNM's own view, which the recruitment doc authenticates with the PNM's verified email, and it's how a PNM answers "who saw my grades" (the compliance draft's FERPA-rights section). Test 18 covers it.

**Export.** A council can't export GPA (`export_denied` is logged). Exporting verdicts is fine.

### 3.5 Retention and deletion

| Event                                                     | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The season closes                                         | An hourly scheduled sweep, the pattern of `ReportRetentionService` (`apps/api/src/application/services/report-retention.service.ts`), calls `purge_academic_records`. It deletes rows where `purge_after < now()`: the season's `closes_at` plus a council setting of 0 to 30 days, never more (the stricter rule, agreed with the recruitment and compliance drafts). Verdicts stay, and a `purge` row is logged per record. The same sweep deletes any answers still kept from the season's votes on bids; each name's totals stay (#7674)                                                                                                        |
| 30 days after the season closes                           | The chapter's notes, ratings, contact logs, form answers and follow-ups are deleted. Stage, bid outcome and dates stay (the recruitment doc's rule)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The season closes plus N days, for a PNM who never joined | `delete_pnm` runs for them. N is a council setting, default 180, so someone who rushes again next term keeps their history. These defaults are the recruitment doc's decision 7 for Paul                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| PNM revokes their release                                 | Revocation is immediate and prospective. `revoke_ferpa_release` deletes the record, resets the verdict to `pending` with `release_id` null, and logs `revoke_purge`. The council's eligibility officers are notified. Deleting rather than keeping is the hub's "safest default"; whether the law requires it is lawyer question 4                                                                                                                                                                                                                                                                                                                  |
| A Frapp user deletes their account                        | `anonymize_user` (called by `AccountDeletionService`) gains explicit statements, because the tombstoned `users` row fires no cascade: delete the person's `school_members` rows _(built 2026-11-23, #5929, as the trigger `users_drop_school_rows` on `users.deleted_at`, which also deletes their school-email codes)_, and call `delete_pnm` for every `pnms` row with their `user_id`. That cascades registrations, interests, eligibility, releases and records. This is the PII scrub [`data-retention.md`](../behavior/data-retention.md) requires. Each chapter keeps its own candidate row with `pnm_id` null, as it keeps candidates today |
| As built, 2026-11-24 (#5974)                              | The 180-day clock: `purge_expired_pnms`, hourly from `PnmRetentionWorkerService`. A PNM on a master list goes once every season they registered for has closed plus that season's `pnm_retention_days`, unless they showed interest after that close, which starts a fresh 180 days; a PNM on no master list goes 180 days after their last interest or update. `users_drop_school_rows` also deletes the person's `pnms` rows on account deletion; each chapter keeps its candidate, unlinked. The 30-day clock on chapter-private pipeline data belongs to the pipeline's own tables (#5972 and up)                                               |
| A PNM with no account asks for deletion                   | Staff, or the council's `council:recruitment_manage` holder, calls `delete_pnm`, with the same cascade. Whether each chapter's own candidate row must also go is ⚑ [Q9](#8-open-questions-for-paul)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A council is deleted                                      | Everything keyed to its `council_id` cascades: seasons, registrations, events, releases and academic records. The access log is kept. The school's `pnms` rows stay while another council at the school uses them; chapter candidates stay, unlinked                                                                                                                                                                                                                                                                                                                                                                                                |
| The school ends Frapp's access under a DPA                | `purge_academic_records` runs for that school's councils, logging a row per record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**The release** ([§ 3.2](#32-storage)) follows 34 CFR 99.30: signed and dated, naming the records, the purpose and the recipients. Electronic consent is acceptable if the signer is authenticated.

- **The text is legal copy, so it's Paul's** (⚑ [Q2](#8-open-questions-for-paul)). It's versioned in code so a change is reviewed.
- **It names Frapp as the council's service provider.** That's the hub's fix for the redisclosure rule (99.33); none of the school forms it found names a vendor.
- **Chapters are named as recipients of the verdict only.** When the release in force doesn't name chapters, chapters see `pending`.
- **A revoked release is kept** with `revoked_at` set, as the record of what was consented to and when. Only the grades are deleted.

## 4. Isolation

### 4.1 RLS

| Table                                                                   | RLS        | Policies                                         | Realtime |
| ----------------------------------------------------------------------- | ---------- | ------------------------------------------------ | -------- |
| `schools`, `school_email_domains`, `school_members`                     | On         | None                                             | No       |
| `school_chapters`, `council_chapters`                                   | On         | None                                             | No       |
| `pnms`, `pnm_council_registrations`, `pnm_interests`, `pnm_eligibility` | On         | None                                             | No       |
| `rush_candidates` (new column)                                          | On (today) | None (today)                                     | No       |
| `ferpa_releases`, `academic_record_access_log`                          | On         | None. The access log adds an append-only trigger | Never    |
| `restricted.*` (encrypted grades, student IDs)                          | On         | None, and no schema grant                        | Never    |

- **Council chat and events need no new RLS.** A council is a `chapters` row, so `realtime_can_read_chapter_scope(council_id)` already checks council membership.
- **RLS work starts with campus-wide channels (phase 5).** They'd need a `realtime_can_read_school_scope` over `school_members`. That's out of scope here, and recorded so it isn't assumed.

### 4.2 API guards

Each rule here builds on `ChapterGuard`'s order: it resolves the tenant from `x-chapter-id` (or the claim), checks membership, then checks the route's declared kinds. A wrong kind or a non-member gets `403 chapter.context.invalid`.

1. **Every council route declares `@TenantKinds('council')`.** Every chapter route keeps the chapter-only default. Two consequences:
   - **A chapter's `*` doesn't reach council keys.** A chapter President calling a council route with their own chapter's id is refused by the kind check before `PermissionsGuard` runs. With a council's id, they're refused as a non-member.
   - **A chapter's own `council:` strings do nothing.** A chapter role can hold any string ([`rbac.md` § Permission Model](../behavior/rbac.md#permission-model)), so a chapter could grant itself `council:recruitment_view`, but it would never reach a council route.

   A contract test fails when a route requires a `council:` key without declaring the council kind ([§ 4.3](#43-tests-that-must-exist)).

2. **Explicit-grant keys (D9).** `council:grades_import`, `council:eligibility_manage` and `council:matching_operate` are explicit-grant keys.
   - **`*` doesn't satisfy them.** `PermissionsGuard` today returns `true` on `*` before any key check (`permissions.guard.ts`), and `RbacService` does the same. Both check an `EXPLICIT_GRANT_PERMISSIONS` list first: a route requiring one of these passes only if one of the member's roles lists the key itself.
   - **Role edits can't grant them.** Role create and update, tier edits, overrides and custom-role capabilities all refuse to add or remove these keys (`400 roles.permission.explicit_grant`). They move only through the council's explicit-grant page, `PUT /v1/council/explicit-grants/:permission`, one assignment per key, so naming someone a match operator never also grants GPA access. It:
     - takes the council admin (the `PRESIDENT`-key role);
     - needs a verified council;
     - logs `grant` or `ungrant` in the access log;
     - notifies every current holder and the admin.

     So neither `*` nor `roles:manage` alone reads a GPA, and every change of who can is on the record.
3. **Reserved namespaces.** Role create and update refuse a `council:` string in a chapter tenant (`400 roles.permission.reserved`). It's belt and braces with rule 1, and it keeps keys that do nothing out of a chapter's role editor.
4. **Cross-tenant reads only through endpoints built for them, each scoped by a join, never by an id alone.**
   - **A chapter reading its PNMs.** The route serves the chapter kind. It reads `pnms` and `pnm_eligibility` only for a PNM with a `pnm_interests` row for the active chapter, or one linked through the active chapter's `rush_candidates.pnm_id`. Any other id returns **404**, not 403, because PNM ids are guessable and a 403 confirms the id exists ([`multi-tenancy.md`](../behavior/multi-tenancy.md) § 403 vs 404).
   - **A council reading its master list.** The route serves the council kind and needs `council:recruitment_view`. It reads only:
     - registrations for its own `council_id` and term;
     - from PNMs at its own school;
     - with interests limited to its `accepted` chapters.

     It never reads `rush_candidates`. An unverified council, or one with no accepted chapter, gets an empty list.

   - **A council reaching a chapter's officers** (phase 2). This is a council write that delivers into each accepted chapter's notifications, for the roles the chapter has marked as council contacts. It isn't a read of the chapter.
   - **School pages.** They resolve a school through `x-school-id` and `SchoolGuard`, which checks for a live `school_members` row. They read `schools`, the school's active `school_chapters`, the public fields of those tenants, and what campus spaces owns or chapters push up: `campus_posts`, `campus_events` and their RSVPs, opted-in `school_members` rows, `school_member_chapters` and `campus_role_holders` ([§ 2.7](#27-what-campus-spaces-add)). Never `members`.

   _(Built 2026-11-23, #5929: `SchoolGuard` requires the header (`400 school.context.required` without it, since nothing chooses a school for a person), serves a live member of a school that isn't suspended, and answers anything else, including an unknown id or a chapter id, with the same `403 school.context.invalid`. It never runs beside `ChapterGuard`, which `route-access-ledger.spec.ts` checks. Frapp staff have no platform identity yet, so it admits no one else.)_

### 4.3 Tests that must exist

These extend the layers [`multi-tenancy.md` § How the invariant is tested](../behavior/multi-tenancy.md) already requires, and the header, kind and slug tests that exist (`cross-tenant-isolation.e2e-spec.ts`, "header-first chapter context").

**Route level** (`apps/api/test/cross-tenant-isolation.e2e-spec.ts`):

1. A council officer names an accepted chapter of their council on any chapter route: `403 chapter.context.invalid`, whatever their token's claim says.
2. A chapter President (`*`) names their own chapter on every council route (enumerated from route metadata): `403 chapter.context.invalid` from the kind check.
3. **Explicit-grant keys:**
   - A council admin (`*`) without an explicit grant calls `read_academic_record`'s route and is refused. Granted through the explicit-grant page, they're served. Granting `council:matching_operate` grants no eligibility key.
   - A council `roles:manage` holder who tries to add `council:eligibility_manage` to a role gets `400 roles.permission.explicit_grant`, and the role is unchanged.
4. A chapter role write containing `council:recruitment_view` gets `400 roles.permission.reserved`. This is tested on its own, apart from test 2. _(Built 2026-11-24, #5933: `rbac.service.spec.ts`, and `role-tier.service.spec.ts` for tiers. Test 2's kind half is `cross-tenant-isolation.e2e-spec.ts` 5d, on the first council route, `GET /v1/council`, with `council-route-kinds.spec.ts` holding every route that requires a council key to the council kind; the explicit-grant half waits for those keys.)_
5. **A chapter can't read a PNM it isn't linked to.**
   - Chapter A can't read a PNM linked only to chapter B: 404.
   - Chapter A hand-adds a candidate with that PNM's school email: the candidate gets no `pnm_id`, and reading the PNM is still 404.
   - Chapter A can't read chapter B's `rush_candidates` row for a PNM both are linked to: 404.
6. **A council sees only its own.**
   - Council X can't read council Y's master list, eligibility or records, at one school (IFC against Panhellenic) or two.
   - A chapter accepted in both councils doesn't put X's registrant on Y's list.
7. Council routes never return `rush_candidates`, its notes or its votes. This is asserted by enumerating the council's routes and the serialized bodies.
8. An unverified council, or one with only `proposed` links, gets empty lists and `403` on grade import.
9. A read of a GPA writes an access-log row with the actor and tenant. When the log insert is made to fail, the read returns no record.
10. A chapter's PNM response never contains a GPA, credit or student-ID field, even for a PNM with a record. This is asserted on the serialized body.
11. A verdict other than `pending` is never shown to a chapter when the release in force doesn't name chapters, or when there's no release.
12. **Revocation:** the record is gone, the verdict is `pending` with no `release_id`, and a `revoke_purge` row exists.
13. `set_council_chapter_status` refuses a link to a tenant of the wrong kind, or to a pair with no shared active school.
14. **What the council's list says:** every council route returns the chapters a PNM picked and who joined where, never a bid by name that isn't an acceptance, and never anything else of a chapter's candidate. A phone number is in no list, and a `council:recruitment_view` holder without `council:recruitment_manage` can't ask for one. _(Rewritten 2026-12-22, #8788: it tested counts only in season.)_
15. **Grades never match a self-reported ID:** an import row whose student ID matches only a `self_reported` row is dropped, and no record or verdict is written.
16. **Recruitment model:** a council whose model is `none` is refused on every `council-recruitment` route except deletion, retention, season close and export. `record_pnm_interest` refuses an `nphc`-archetype chapter inside an `open_bidding` council. A switch to `none` during an open season is refused.
17. **Bid state:** marking a bid given on a candidate whose `bid_state` is `accepted` returns 409, and the legacy `bid_status` reads `extended` for `extended` and `accepted` and `none` for the rest.
18. **A PNM's own access log:** `read_my_record_access` returns that PNM's entries and no one else's, and a PNM session can't pass another PNM's id.

**Function and migration level** (`npm run check:pglite-migrations`, which runs SQL against a real Postgres):

- **Purge:** `purge_academic_records` deletes exactly the rows past `purge_after`, and keeps the one a second short of it.
- **Account deletion:** `anonymize_user` deletes `school_members` and every `pnms` row for the user, with its cascade, and leaves the chapter's candidate row with `pnm_id` null. _(The `school_members` half is built and tested, 2026-11-23, #5929: `anonymize_user` leaves no `school_members` or code row, through the `users_drop_school_rows` trigger; `scripts/pglite/tiers/school-layer.mjs`.)_
- **Merge:** `merge_pnms` refuses when either side has a record, a non-pending verdict or a release. On success it moves interests without violating the unique indexes.
- **Append-only:** the access log refuses update and delete as the service role.
- **Domains:** `verify_school_domain` refuses an overlapping domain.
- **Names:** a hand-added duplicate name is refused, two PNM-linked candidates may share a name, and deleting a linked PNM never collides with the partial index.
- **Existing chapters:** after the school migration, no `chapters`, `members` or `roles` row changed, and every chapter is `kind = 'chapter'`.

_(2026-11-24, #5974: tests 1 and 2 for the new routes, 5's first half, 8's empty list and 14 are in `cross-tenant-isolation.e2e-spec.ts` § affiliations and PNM records; 13 and the Purge, Account deletion, Merge and Append-only cases are `scripts/pglite/tiers/school-affiliations-pnms.mjs`; 6's two councils and the colliding twins are `supabase-pnm.repository.spec.ts` and `supabase-affiliation.repository.spec.ts`. Test 5's hand-added and second halves wait for PNM-created candidates, and 7 waits for the master-list screens' routes, though no council route here reads `rush_candidates`.)_

**Repository level** (`createTenantHarness`, ledgered in `tenant-scope-coverage.spec.ts`):

- **A colliding-twin spec per new repository.** Two councils at one school (registrations, eligibility), two schools (`school_members`, `pnms`), two chapters (`pnm_interests`), each proving its filter is applied.
- **The academic-records repository gets a real spec, not a backlog entry.** It passes the acting council and asserts the function's arguments carry it.
- **Each tenant-paging sweep** gains a council twin and proves it's filtered by kind. _(2026-11-24, #5933: the weekly recap push filters to chapters, with its council twin in `supabase-chapter.repository.spec.ts`; the stale-palette sweep keeps every kind, since a council's shell reads its palette too. The birthday sweep (`findWithBirthdayChannel`) pages `chapters` with no kind filter and no council twin yet: only the chapter-only config route sets `birthday_channel_id`, so no council has one; it needs both before that setting opens to councils. The other sweeps page feature rows, not `chapters`.)_

**Shared code in a council.** One API spec runs presidency claim, invite redemption with and without a named role, and the default-invite fallback in a seeded council ([§ 5.3](#53-creating-a-council-picking-a-role-renaming-titles)). _(Not yet written, 2026-11-24, #5933: a council's create, renames and an emailed Delegate invite were run by hand against the local stack, not by a spec, and presidency claim in a council hasn't been run at all.)_

## 5. Permission scopes and council roles

### 5.1 Council scope

`PermissionScope` (`packages/validation/src/permission-registry.ts`) is `"chapter"` today, kept "so a level above the chapter can later add its own keys to this list without a second catalog". It becomes:

```ts
export type PermissionScope = "chapter" | "council";
```

New registry entries (`councilPermission(...)`) are mirrored in `SystemPermissions` (`apps/api/src/domain/constants/permissions.ts`), where `permissions.spec.ts` already fails if the two lists drift.

| Key                           | Module              | Grants                                                                                                                                                             |
| ----------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `council:chapters_manage`     | council             | Propose, accept, suspend and end member chapters                                                                                                                   |
| `council:recruitment_view`    | council-recruitment | Read the master list: PNM fields, the forms they filled out, the chapters they picked, bid counts per chapter, who joined where ([§ 3.3](#33-who-sees-what))       |
| `council:recruitment_manage`  | council-recruitment | The council's registration form, roster imports, merges, deleting a PNM on request, season dates and rules, and PNM phone numbers                                  |
| `council:grades_import`       | council-recruitment | **Explicit grant.** Upload grade files and see the import summary (counts). Reads no grade                                                                         |
| `council:eligibility_manage`  | council-recruitment | **Explicit grant.** Read GPA, credits and student ID, set the eligibility rule, override a verdict. Includes `council:grades_import`. Every read is logged         |
| `council:recruitment_reports` | council-recruitment | Export the Greek life office's reports                                                                                                                             |
| `council:campus_post`         | council             | Post to the school's campus feed. Needs a verified council                                                                                                         |
| `council:campus_moderate`     | council             | Moderate campus spaces at the council's school: hide posts and messages, act on reports. A campus ban needs a second moderator from a different chapter, or staff  |
| `council:counselors_manage`   | council-recruitment | Panhellenic: assign counselors to PNM groups, publish disaffiliation records                                                                                       |
| `council:pnm_group_view`      | council-recruitment | Panhellenic: a counselor's assigned group's names and schedules only                                                                                               |
| `council:matching_operate`    | council-recruitment | **Explicit grant.** Panhellenic: run the match and read rounds, preferences and results                                                                            |
| `council:announce`            | council             | Announcements to member chapters' council contacts                                                                                                                 |
| `council:calendar_manage`     | council             | The council calendar member chapters see: making its events, opening check-in, and reading who came by name ([`council-events.md`](../behavior/council-events.md)) |

- **`PERMISSION_MODULES` gains `council` and `council-recruitment`.** `PermissionDefinition` gains `explicitGrant: boolean`, and `EXPLICIT_GRANT_PERMISSIONS` is derived from it, so the guard and the role editor read one list.
- **The catalog filters by tenant kind.** `GET /v1/roles/permissions-catalog` returns chapter keys to a chapter. A council gets the council keys, plus the shared chapter keys a council uses: `members:view`, roles, chat, events, documents, billing and the audit log. Explicit-grant keys appear in a council's role editor read-only, with a link to the explicit-grant page. The catalog also filters by recruitment model: a `none` council's editor shows no `council-recruitment` keys.
- **`PermissionsGuard` changes in one place only:** the explicit-grant check ahead of the wildcard (§ 4.2 rule 2). Tenant kind is `ChapterGuard`'s check.
- **School-level roles:** none in this design ([§ 5.2](#52-school-level-roles)).

_(Built 2026-11-24, #5933.)_ `PermissionScope` is `"chapter" | "council"`, and the non-explicit council keys above are in the registry and `SystemPermissions`, under the `council` and `council-recruitment` groups (`PERMISSION_MODULES`; they're not `MODULE_CATALOG` keys). The catalog filters by kind and model as written; the chapter keys a council shares are `COUNCIL_SHARED_PERMISSIONS`. § 4.2 rule 3 is built: a chapter's role or tier write holding a `council:` string gets `400 roles.permission.reserved`. A contract test (`council-route-kinds.spec.ts`) fails when a route requiring a `council:` key serves any kind but `council` (§ 4.2 rule 1). **Not built yet:** the explicit-grant keys (`council:grades_import`, `council:eligibility_manage`, `council:matching_operate`), `explicitGrant` and the explicit-grant page. They join together, so no role can hold an explicit-grant key before the check that keeps `*` from satisfying it exists.

### 5.2 School-level roles

There's no school-scope key and no school tenant.

- **Greek life office staff are members of the council** with a role holding `council:grades_import` and `council:recruitment_reports`, as the recruitment doc has it. They read GPA only if the council admin grants them `council:eligibility_manage`.
- **The school-level duties** (names, domains, duplicate councils, council verification) are Frapp staff's until a school asks for more. A school tenant of its own stays possible later ([Q8](#8-open-questions-for-paul)).
- **Campus moderation is not office work.** Winston: council officers moderate school-wide spaces, with the council keys below.

### 5.3 Creating a council, picking a role, renaming titles

Winston: any IFC member can create the council, the creator picks their own role, and titles are customizable.

1. **Seed data.** `create_council` seeds a council role pack, which is data beside `STARTING_ROLE_TIERS` and `DEFAULT_SYSTEM_ROLES`: `COUNCIL_STARTING_ROLE_TIERS` and `COUNCIL_SEEDED_ROLES`, keyed by `council_type`. No code branches on a role's name. The IFC pack is below; the other types' titles, and Panhellenic's extra Recruitment counselors tier, are in [`council-types.md`](https://github.com/pdcarlson/Frapp/pull/4264) (PR #4264) § Default role titles. A council whose model is `none` has no `council-recruitment` key on any tier, `council:recruitment_view` included.
   - **Tiers:** Executive board, Officers, Delegates. Every tier carries `members:view`, the baseline every member route needs ([`rbac.md`](../behavior/rbac.md) § Role Lifecycle). The Executive board tier adds `council:announce`, `council:calendar_manage` and `council:chapters_manage`.
   - **Roles, each with the `system_key` the shared code resolves:**
     - **Council admin** (`PRESIDENT`, holding `*` as an override, as a chapter's President does);
     - President, VP Recruitment, VP Judicial, Treasurer and Secretary in Executive board;
     - **Delegate** (`MEMBER`) in Delegates.
   - **Why Delegate carries `MEMBER`.** Delegate is the floor that presidency claim walks to (`RbacService.resolveEligibleClaimants`), the invite fallback (`InviteService`) and the base access an outgoing President keeps. _(Corrected 2026-11-24, #5933: since 2026-11-21 the invite fallback is the Everyone role, in a council as in a chapter ([`rbac.md` § Default Invite Role](../behavior/rbac.md#default-invite-role)); a council's setup invites name Delegate explicitly.)_
   - **Who opens the recruitment list.** President gets `council:recruitment_view` as an override; VP Recruitment gets it and `council:recruitment_manage` (#8788, 2026-12-22; before that the whole tier could read the list). The eligibility keys come only through the explicit grant, which the creation flow offers right after setup.
   - **What a council doesn't get.** No `NEW_MEMBER` or `ALUMNI` role: semester rollover, which needs them, serves the chapter kind only. The spec in [§ 4.3](#43-tests-that-must-exist) proves claim, invite and redeem work in a council.
2. **Picking a role.** The creation flow shows the seeded titles plus "Something else", which names a new role in Executive board. The creator gets the role they picked **and** Council admin. That separates the creator's title, say VP Recruitment, from who holds the wildcard until the real President takes it, through the existing Transfer presidency flow ([`rbac.md` § Presidency Transfer](../behavior/rbac.md#presidency-transfer)).
3. **Renaming.** Every seeded role and tier renames the way a chapter's do. `system_key` makes a rename a pure relabel, so Council admin can be renamed too. Different IFCs' titles fit one structure because only `system_key` carries meaning, never a name.
4. **Who may create.**
   - The creator needs a verified `school_members` row at that school.
   - The school must have no council of that type yet.
   - The council starts **unverified**. It can propose links to chapters and set itself up (`@FreeTier` routes, § 1). It sees nothing until links are accepted, and can't import grades, collect releases or grant eligibility officers until Frapp staff approve it ([who checks a council](#who-checks-a-council)), which sets `council_verified_at`.

_(Built 2026-11-24, #5933.)_ `POST /v1/councils` (`CouncilService`) does this, through the same `ChapterService.create` a chapter's onboarding uses rather than a `create_council` function: one seeding path, so a later fix lands once. The packs are `COUNCIL_PROFILES` in `@repo/validation` (rule 1), and each also seeds an Everyone role, as a chapter's does since 2026-11-21. The founder holds Council admin and their pick; "Something else" names a new role in the Executive board, and a name matching a seeded title picks that title. The founder accepts the Terms for the council as a chapter's founder does, and starting a council counts against the same daily ceiling as starting a chapter. A council's `enabled_modules` lists every chapter module as off but chat, members, announcements, the audit log and settings (`COUNCIL_MODULES_ON`), so each client's module gates hide chapter features; the routes' kinds are what lock them. Billing: a council starts `active` and `on_us` (never charged, [`billing.md` § What a chapter pays](../behavior/billing.md#what-a-chapter-pays)), which is Q3's free pilot; if councils ever pay, the council routes it needs are marked `@FreeTier` (`CouncilController` is). Rule 4's "the school must have no council of that type yet" is the unique index (§ 2.3).

#### Who checks a council

Frapp staff do, by hand, one council at a time (Paul, 2026-12-22, which settles Q4). _(Built 2026-12-22, #8756.)_

- **Starting one** writes a `council_reviews` row in the same call and emails the Frapp team who started it, their title and school email, and the website or Instagram they gave. A mail that doesn't go out stays owed and a sweep sends it again: the team's until it goes, the founder's up to six times. A council nobody has answered is mailed to the team again every three days.
- **The link in that email** opens `/council-review`. It works for 30 days, only for someone signed in, and never for a member of that council, who can't open it or answer it. The database keeps the token's hash, never the token. A new email that goes out replaces the last one's link.
- **Approve** sets `council_verified_at` and `council_verified_by` in one transaction. After it, the form PNMs of every chapter whose link is already accepted are pushed up, then the founder is emailed; the sweep finishes either if it was cut short.
- **Ask for more** emails the founder. Their answer (the council's page, or an advisor's email) sends the team a fresh link.
- **While it waits,** the council sets itself up as usual and every member sees that it is pending. An invite it sends is held, listed there as Waiting to go out: the chapter sees the council with no invite until it is approved. A chapter that asks to join a council holding an invite for it joins.
- **In PostHog,** keyed by the council: `council-started`, `council-review-emailed` (which status, whether it went, which try), `council-review-decided` and `council-review-answered`.
- **Not built:** turning a council down.

## 6. Risks

Plainly, for Paul.

**Legal** (unverified, and not legal advice):

- **Frapp's FERPA notice would become untrue.** [`spec/behavior/legal.md`](../behavior/legal.md) § FERPA Notice, and the published `/ferpa` page, say Frapp "does not access student education records". Options B and C break that sentence. Option A arguably doesn't hold grades, but it does hold verdicts derived from them, so A needs counsel too.
- **FERPA binds schools, not Frapp.** Frapp is reached through the school's contract and the redisclosure rule. A school that finds a redisclosure can bar the recipient for five years (34 CFR 99.67, per the hub), so one bad export by one council could cost every chapter at that school.
- **The lawful path is unsettled.** It's either the school-official exception (a DPA under which the school controls retention and deletion) or written consent under 99.30. The design supports both, but which applies changes who Frapp's customer is for this data. So does whether an IFC is a student organization or a school body.
- **A verdict is a disclosure.** "Not eligible" tells a chapter something about a GPA. That's why chapters see a verdict only when the release names them.
- **State law.** CCPA/CPRA lists "education information" with no FERPA exemption, so it may reach a for-profit Frapp. SOPIPA and NY Ed Law 2-d look K-12 only. Breach-notice rules differ by state, and a GPA alone may not trigger them.
- **Schools will ask for paperwork Frapp doesn't have:** a DPA (purpose limits, no sale, subprocessor approval, deletion on request, audit rights) and the HECVAT security questionnaire. Without them, an office may refuse to send grades, and the feature falls back to option A or self-report.

**Security:**

- **An explicit-grant check missed anywhere reopens GPA to every admin.** The wildcard short-circuit lives in both `PermissionsGuard` and `RbacService`. Both must check explicit-grant keys first, and test 3 covers each.
- **A missing kind declaration** on a council route opens it to every chapter member who names their own chapter. The chapter-only default protects chapter routes. The contract test protects council routes.
- **A key compromise exposes every stored GPA.** Encryption moves the crown jewel from the database to the keyring. It must live only at its own Infisical path and reach only the API's runtime, which needs a sync split that doesn't exist yet ([§ 3.2](#32-storage)).
- **An eligibility officer can browse GPAs.** The log is a deterrent, not a wall. Narrowing that needs per-read reasons, or a view limited to the current import's mismatches, and both are product costs.
- **Security-definer functions are the new attack surface.** Each takes the actor and tenant as arguments and must recheck them itself. A function that trusts its caller turns any API bug into a GPA read.
- **The list of `.edu` domains** was matched to two open lists and read through by hand. A wrong pairing lets the wrong students verify, until the list is fixed.
- **Councils are a new tenant kind that every all-tenants sweep sees** (§ 1). A forgotten kind filter sends a council dues reminders, or counts it as a paying chapter.
- **A wrong merge** would show one student's verdict under another's name. `merge_pnms` refuses any merge that touches a verdict, record or release.

**Product:**

- **PNMs under 18.** A form submitter has no account and accepts no Terms, so nothing today stops a 17-year-old's details landing in `pnms`. The 18+ Terms (#2261) cover accounts only. Paul kept 18+ for now, so the form must ask the submitter to confirm they're 18 or older and refuse otherwise; storing no `pnms` row for a refused submission.
- **Council officers see PNM phone numbers.** `council:recruitment_manage` shows every PNM's phone to an officer who is usually a chapter brother. Paul accepted that with every view logged ([§ 8](#8-open-questions-for-paul)).
- **A council officer who is also a chapter member** holds two memberships. Once each tab names its own tenant, the client caches must stay apart ([§ Addresses and tenant context](#addresses-and-tenant-context)).
- **The email-domain gate excludes real students:** personal addresses, transfers, schools with several domains. Staff verification (`verified_via = 'staff'`) is the escape hatch, and it's manual.

## 7. Migrating existing chapters

Nothing any chapter can do changes. No `chapters`, `members` or `roles` value is written beyond the new columns' defaults.

1. **Schema.** Add `chapters.kind` (default `'chapter'`) and the council columns, plus the new tables. Step 1 backfills nothing.
2. **Propose schools from the data we have.** _(2026-11-23, #5929: schools are seeded from `chapter_directory`'s universities by the migration itself, one per distinct university, retired rows aside. Linking existing chapters to them still waits for the reviewed sheet below.)_
   - **Sources.** `chapters.university` is free text and `not null` (`00000000000000_initial_schema.sql`). `chapter_directory` held 13,327 rows with `university`, `university_short` and aliases at `88c2b85` (`20261107043100_chapter_directory_wikipedia_rows.sql`). A chapter claimed from the directory has `directory_id`.
   - **The script.** A new script (say `scripts/school-backfill.mjs`) writes a review sheet: chapter, its `university` text, the proposed school and match confidence. A chapter with `directory_id` takes its directory row's school. Any other chapter's text is matched by normalized name and alias.
   - **A person reviews the sheet.** Free text like "ESU", "Example State" and "Example State University" must land on one school, and only a person can confirm the long tail.
3. **Apply the reviewed sheet** as a data fix in `supabase/data-fixes/`, per environment.
   - It creates one `schools` row per confirmed school (`unverified`, with aliases) and one `school_chapters` row per confirmed chapter, at status **`proposed`**.
   - **Each chapter's officers confirm** in the app. Until then the chapter is exactly as it was.
   - **Unmatched chapters** get nothing.
   - **Phi Gamma Delta** is placed through the same sheet and the same confirmation. The production run is Paul's.
4. **Email domains** come from the list in the repo (§ 2.1), applied by its own migration.
5. **Members aren't enrolled automatically.** After their chapter joins a school, a member is invited to verify their school email: Winston's scenario of "an existing member whose chapter gets placed in a school". The UI worker owns the prompt.
6. **Later, in its own migration:** `chapters.university` becomes derived from the primary active `school_chapters` row where one exists. It's dropped only once nothing reads it, and that migration names its readers.

**Proving the migration.** The pglite tier in [§ 4.3](#43-tests-that-must-exist) proves no existing row changed. `check:migration-safety` checks the files and ledgers, and Squawk checks the DDL. The constraint is written `not valid` and then validated, for Squawk's sake.

## 8. Open questions for Paul

⚑ marks a raise-first item (AGENTS.md § Past decisions: security, legal or App Store copy, data deletion, pricing). Nothing on it is built until Paul says go.

**Decided by Paul, 2026-11-11** (recorded in [#4218 § Decisions for Paul](https://github.com/pdcarlson/Frapp/pull/4218); the numbers are this doc's):

- **Q1 Store GPA:** verdict only (option A) for the MVP. Storing grades waits for counsel.
- **Q3 Council billing:** free for our IFC's pilot, priced later.
- **Q5 What other chapters see:** option A (interested only) for the MVP, B next, never C by default.
- **Q10 Phone numbers:** the council sees them with `council:recruitment_manage`, and every view is logged.
- **Q11 PNMs under 18:** the 18+ Terms stay for now.
- **Retention:** 30 days after season close for chapter notes and private pipeline data, and 180 days for PNMs who never join.

**Still open:**

1. **Q1b ⚑ Secrets.** The MVP still encrypts school-supplied student IDs (`restricted.pnm_student_ids`). May `ACADEMIC_RECORDS_ENCRYPTION_KEYS` and `ACADEMIC_RECORDS_HMAC_KEY` live at their own Infisical path, `/academic-records`, with one new sync to the API's Render service only?
2. **Q2 ⚑ The FERPA notice, Privacy Policy and release text.** Paul approves the wording before any form goes live. Even a verdict makes `legal.md`'s "does not access student education records" untrue.
3. **Q4 ⚑ Who creates a school?** Who verifies a council was settled 2026-12-22: Frapp staff, by hand ([§ 5.3](#who-checks-a-council)).
4. **Q6 ⚑ Self-reported GPA:** allow it as a fallback, or refuse it? It's also lawyer question 6.
5. **Q7 Bids pushed up.** The recruitment doc sends bid events to the council (`pnm_recruitment_events`), shown as counts per chapter. Decision 11 allows a push, never a read.
6. **Q8 School office staff and approving council officers** ([§ 5.2](#52-school-level-roles)). The compliance draft's DPA clause has the school approve council officers, which a council role can't do.
   - **Proposed:** assignments of explicit-grant keys wait for a staff-verified FSL contact's confirmation, and Frapp staff confirm until one exists.
   - **The alternative:** the school gets a tenant of its own.
7. **Q9 ⚑ A PNM's deletion request and chapters' own candidate rows.** The retention decision bounds a chapter's private data at 30 days after the season. It doesn't say whether a PNM's deletion request mid-season also removes each chapter's candidate row, or leaves it with `pnm_id` null as today.
8. **Q12 ⚑ Disaffiliation reaching into a chapter** ([§ 2.6](#26-what-other-council-types-add)). This is council-types decision 3.
9. **Q13 ⚑ Restricted data in backups** ([§ 3.2](#32-storage)). Proposed: the offsite backup never carries the `restricted` schema. In the MVP that holds only student IDs, re-imported after a restore. Under a later grade store it would hold grades too.
10. **When to build.** Recruitment is behind the beta.

**Lawyer questions** (from the hub's FERPA research), for Q2 and before any grade store:

1. Which path is Frapp on: school official (DPA), the council's agent, or a recipient named in a 99.30 consent?
2. Is an IFC a student organization or a school body, for FERPA purposes?
3. Does CCPA/CPRA apply to Frapp's handling of education information?
4. After revocation, must stored GPAs be deleted, or only not used again?
5. What breach-notice window should a DPA commit to, and which states' laws apply?
6. May Frapp accept self-reported GPA, and under what notice?
7. Is "deleted within 30 days of the season closing" a defensible retention period?

## 9. Specs this would change

If Paul accepts this, the PR that builds each part rewrites these in the same change:

| Spec                                                               | What changes                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`spec/behavior/multi-tenancy.md`](../behavior/multi-tenancy.md)   | Its invariant says every query is scoped to the caller's chapter. The council master list and school pages are the named exceptions: cross-tenant reads through the joins in [§ 4.2](#42-api-guards). The new addresses rewrite its client sections |
| [`spec/behavior/rbac.md`](../behavior/rbac.md)                     | "Any string is valid" gains the reserved `council:` namespace in chapters and the explicit-grant keys. Council role packs join Role Lifecycle. If Q12 is approved, disaffiliation applies before the wildcard                                       |
| [`spec/behavior/chat/README.md`](../behavior/chat/README.md)       | School-scoped channels (`chat_channels.school_id`) and their reports, from campus spaces. The recruitment-channel flag on chapter channels, if Q12 is approved                                                                                      |
| [`spec/behavior/notifications.md`](../behavior/notifications.md)   | `notifications.school_id` for campus notifications                                                                                                                                                                                                  |
| [`spec/behavior/rush.md`](../behavior/rush.md)                     | Through the recruitment doc (PR #4218), which owns the behavior: candidates link to a PNM, the name rule covers hand-added rows, a name matching several returns 409, `bid_state` beside `bid_status`, stage categories, `rush:read_notes`          |
| [`spec/behavior/data-retention.md`](../behavior/data-retention.md) | Account deletion scrubs `school_members` and `pnms`. Academic records have the retention in [§ 3.5](#35-retention-and-deletion)                                                                                                                     |
| [`spec/behavior/legal.md`](../behavior/legal.md)                   | The FERPA notice (Q2)                                                                                                                                                                                                                               |
| [`spec/architecture/README.md`](README.md) § 5                     | The new tables join the data model                                                                                                                                                                                                                  |
