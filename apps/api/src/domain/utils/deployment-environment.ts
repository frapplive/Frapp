import { isProductionSupabaseUrl } from '@repo/validation';

/**
 * Which deployment this process is, for the request-edge settings that differ
 * per host: the browser origins CORS admits (`cors.options.ts`) and the proxy
 * hop count Express trusts (`bootstrap.ts`). It also decides which desktop
 * releases bucket this API serves (`DesktopUpdateModule`): a change to what
 * counts as production here changes whose installers a deployment hands out.
 *
 * Keyed on `NODE_ENV`, which each deployed API's environment sets (Infisical,
 * synced to the service): `production` in production and `staging` in
 * staging. Those two values were read back from the deployed processes: the
 * `frapp-api` spans in Sentry carry exactly those two `environment` values, and
 * that field is `NODE_ENV` (`sentry-options.ts`), checked 2026-09-30 (#2507).
 *
 * A process whose `SUPABASE_URL` is the production project is production
 * whatever `NODE_ENV` says. That is the fence the API already uses for
 * production (`env.validation.ts`), and it keeps a misset `NODE_ENV` on
 * `frapp-api-prod` from quietly giving it a laptop's settings: the
 * over-trusting hop count that #2972 fixed, and no tripwire to report it.
 *
 * Anything else (`development`, `test`, unset) is a laptop, a CI runner or the
 * e2e suite. That default is the safe direction for CORS, which then admits
 * only the local dev ports.
 */
export type DeploymentEnvironment = 'production' | 'staging' | 'local';

export function deploymentEnvironment(
  env: { NODE_ENV?: string; SUPABASE_URL?: string } = process.env,
): DeploymentEnvironment {
  const nodeEnv = env.NODE_ENV?.trim();
  if (nodeEnv === 'production') return 'production';
  if (env.SUPABASE_URL && isProductionSupabaseUrl(env.SUPABASE_URL)) {
    return 'production';
  }
  if (nodeEnv === 'staging') return 'staging';
  return 'local';
}

/** The switch {@link movedToProduction} reads. */
export const MOVED_TO_PRODUCTION_ENV = 'MOVED_TO_PRODUCTION';

/**
 * Whether this deployment is staging after its chapter moved to production
 * (#7334, `docs/ops/database/chapter-move.md` § Locking staging). One switch,
 * `MOVED_TO_PRODUCTION=true` in staging's Infisical, does three things:
 * Frapp Staging and the staging web and desktop show a full-screen "Frapp has
 * moved" notice (`GET /v1/client-policy` answers `moved`), every scheduled
 * job skips its tick (`ReportedCron`), and no push is sent
 * (`ExpoPushProvider`).
 *
 * Only staging can be moved: the same value on production, a laptop or CI is
 * ignored, so a copied setting can never lock members out of the real app.
 * Only the exact string `true` counts. Read per call, but a running process
 * sees only the environment it started with, so the API is redeployed after
 * the switch changes.
 */
export function movedToProduction(
  env: {
    NODE_ENV?: string;
    SUPABASE_URL?: string;
    [MOVED_TO_PRODUCTION_ENV]?: string;
  } = process.env,
): boolean {
  return (
    deploymentEnvironment(env) === 'staging' &&
    env[MOVED_TO_PRODUCTION_ENV]?.trim() === 'true'
  );
}
