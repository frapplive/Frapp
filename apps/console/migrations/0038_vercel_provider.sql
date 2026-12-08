-- Vercel joins the providers connected from Health (#7401, src/connections.ts).
--
-- The owner pastes a Vercel token on Health, as for Sentry and PostHog, and the
-- speed reader (src/speed.ts) reads web speed with it before Infisical's
-- VERCEL_READ_TOKEN. Only a value is added to the check, so the release before
-- still boots on this schema: it never reads a 'vercel' row.
alter table console.provider_keys drop constraint provider_keys_provider_check;
alter table console.provider_keys add constraint provider_keys_provider_check check (provider in ('sentry', 'posthog', 'vercel'));
