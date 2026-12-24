import { isProductionSupabaseUrl } from '@repo/validation';

/**
 * Which deployment this process is, for the request-edge settings that differ
 * per host: the browser origins CORS admits (`cors.options.ts`) and the proxy
 * hop count Express trusts (`bootstrap.ts`). It also decides which desktop
 * releases bucket this API serves (`DesktopUpdateModule`): a change to what
 * counts as production here changes whose installers a deployment hands out.
 *
 * Keyed on `NODE_ENV`, which the deployed API's environment sets (Infisical,
 * synced to the service): `production`. Read back from the deployed process:
 * the `environment` its `frapp-api` spans carry in Sentry is `NODE_ENV`
 * (`sentry-options.ts`), checked 2026-09-30 (#2507).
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
export type DeploymentEnvironment = 'production' | 'local';

export function deploymentEnvironment(
  env: { NODE_ENV?: string; SUPABASE_URL?: string } = process.env,
): DeploymentEnvironment {
  const nodeEnv = env.NODE_ENV?.trim();
  if (nodeEnv === 'production') return 'production';
  if (env.SUPABASE_URL && isProductionSupabaseUrl(env.SUPABASE_URL)) {
    return 'production';
  }
  return 'local';
}
