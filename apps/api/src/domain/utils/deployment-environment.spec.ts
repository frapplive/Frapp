import { PRODUCTION_SUPABASE_PROJECT_REF } from '@repo/validation';
import {
  deploymentEnvironment,
  movedToProduction,
} from './deployment-environment';

const PRODUCTION_SUPABASE_URL = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`;
const STAGING_SUPABASE_URL = 'https://hnoyzpidbmizhbqaiity.supabase.co';

describe('deploymentEnvironment', () => {
  it.each([
    ['production', 'production'],
    ['staging', 'staging'],
    [' production ', 'production'],
    ['development', 'local'],
    ['test', 'local'],
    ['', 'local'],
    [undefined, 'local'],
    // Case matters: Render sets these exact strings, and a near-miss is not
    // production.
    ['Production', 'local'],
  ])('reads NODE_ENV %p as %s', (nodeEnv, expected) => {
    expect(
      deploymentEnvironment({
        NODE_ENV: nodeEnv,
        SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toBe(expected);
  });

  // A misset NODE_ENV on frapp-api-prod must not hand production a laptop's
  // hop count and switch its tripwire off (#2972).
  it.each([undefined, '', 'development', 'Production', 'staging'])(
    'is production for the production database whatever NODE_ENV (%p) says',
    (nodeEnv) => {
      expect(
        deploymentEnvironment({
          NODE_ENV: nodeEnv,
          SUPABASE_URL: PRODUCTION_SUPABASE_URL,
        }),
      ).toBe('production');
    },
  );

  it('keeps staging on the staging database', () => {
    expect(
      deploymentEnvironment({
        NODE_ENV: 'staging',
        SUPABASE_URL: STAGING_SUPABASE_URL,
      }),
    ).toBe('staging');
  });

  it('reads this process when given nothing', () => {
    // Jest runs with NODE_ENV=test and no production database.
    expect(deploymentEnvironment()).toBe('local');
  });
});

describe('movedToProduction', () => {
  const staging = { NODE_ENV: 'staging', SUPABASE_URL: STAGING_SUPABASE_URL };

  it('is on for staging with MOVED_TO_PRODUCTION=true', () => {
    expect(movedToProduction({ ...staging, MOVED_TO_PRODUCTION: 'true' })).toBe(
      true,
    );
    expect(
      movedToProduction({ ...staging, MOVED_TO_PRODUCTION: ' true ' }),
    ).toBe(true);
  });

  it.each([undefined, '', 'false', 'TRUE', '1', 'yes'])(
    'is off for staging with MOVED_TO_PRODUCTION=%p',
    (value) => {
      expect(
        movedToProduction({ ...staging, MOVED_TO_PRODUCTION: value }),
      ).toBe(false);
    },
  );

  // A copied setting must never lock members out of the real app.
  it('is never on for production, even when set', () => {
    expect(
      movedToProduction({
        NODE_ENV: 'production',
        SUPABASE_URL: PRODUCTION_SUPABASE_URL,
        MOVED_TO_PRODUCTION: 'true',
      }),
    ).toBe(false);
    expect(
      movedToProduction({
        NODE_ENV: 'staging',
        SUPABASE_URL: PRODUCTION_SUPABASE_URL,
        MOVED_TO_PRODUCTION: 'true',
      }),
    ).toBe(false);
  });

  it('is never on for a laptop or CI', () => {
    expect(
      movedToProduction({
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        MOVED_TO_PRODUCTION: 'true',
      }),
    ).toBe(false);
  });
});
