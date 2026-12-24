// Jest `globalSetup` for the integration suite: decide once, before any worker
// starts, whether a live Supabase stack is reachable.
//
// Doing this here rather than in each spec is what makes a clean skip possible.
// `globalSetup` runs in the parent process before workers are forked, and the
// workers inherit `process.env`, so the answer travels to every spec as a plain
// env var that `describeIntegration` can read synchronously at module load.

import { loadLocalEnv, probeStack, STACK_ENV_FLAG } from './stack';

export default async function globalSetup(): Promise<void> {
  loadLocalEnv();
  const available = await probeStack();
  process.env[STACK_ENV_FLAG] = available ? 'up' : 'down';

  if (!available) {
    if (process.env.INTEGRATION_REQUIRE_STACK === '1') {
      const url = process.env.SUPABASE_URL || '(unset)';
      throw new Error(
        `[integration] Integration stack is required (INTEGRATION_REQUIRE_STACK=1) ` +
          `but not reachable at SUPABASE_URL=${url}.`,
      );
    }

    // Loud enough to explain an all-skipped local run, quiet enough not to look
    // like a failure. A developer who expected these to run needs to know why
    // they didn't; local runs without a stack skip cleanly, while CI starts a
    // disposable stack and sets INTEGRATION_REQUIRE_STACK=1 to require it.
    console.warn(
      '\n[integration] No local Supabase stack reachable — report query ' +
        'integration specs will be SKIPPED.\n' +
        '[integration] Bring one up with `scripts/cloud-sandbox-up.sh` (cloud ' +
        'session) or `scripts/local-dev-setup.sh` (laptop), then re-run.\n' +
        '[integration] See docs/internal/environment/CLOUD_SANDBOX.md.\n',
    );

    // A skipped spec is still imported, and some import the whole app, which
    // throws without these two (#8855). Nothing connects to them.
    process.env.SUPABASE_URL ??= 'http://127.0.0.1:1';
    process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'no-stack';
  }
}
