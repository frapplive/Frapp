-- Frapp Staging binaries a tester can install, so the staging API can tell a
-- phone stranded on a retired runtime to update (#6487).
--
-- A staging binary takes OTA updates only while its runtime (the version plus
-- a hash of its native inputs) is the one `main` publishes for. Once native
-- code moves, a new binary is built and every older one stops getting updates,
-- with nothing telling its member. The Staging app workflow writes one row
-- here per binary a tester can install (`scripts/ci/record-staging-app-builds.mjs`),
-- and on staging `GET /v1/client-policy` blocks any build below the oldest
-- installable build of the newest runtime (`stagingFloor` in the API). The
-- table exists in production too, unread and unwritten: the store app keeps
-- its hand-set minimum.
--
-- RLS on and no policies, and no client grants: only the service role reads
-- or writes it. Additive: a new, empty table.

create table if not exists public.staging_app_builds (
  platform text not null check (platform in ('ios', 'android')),
  -- The native build number (iOS CFBundleVersion, Android versionCode),
  -- which EAS increments per build of the app, so it is unique per platform.
  build integer not null check (build > 0),
  -- expo.version, `X.Y.Z`.
  version text not null check (version ~ '^\d{1,9}\.\d{1,9}\.\d{1,9}$'),
  -- The staging runtime the binary carries: the version, a dash, twelve hex digits.
  runtime text not null check (runtime ~ '^\d{1,9}\.\d{1,9}\.\d{1,9}-[0-9a-f]{12}$'),
  -- The commit it was built from.
  sha text not null check (sha ~ '^[0-9a-f]{40}$'),
  -- When the workflow found it installable.
  installable_at timestamptz not null default now(),
  primary key (platform, build)
);

alter table public.staging_app_builds enable row level security;
revoke all on table public.staging_app_builds from anon, authenticated;

comment on table public.staging_app_builds is
  'Frapp Staging binaries a tester can install, one row per platform and build, written by the Staging app workflow. The staging API blocks builds below the oldest installable build of the newest runtime (#6487). Unused in production.';
