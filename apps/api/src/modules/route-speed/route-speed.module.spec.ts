import { routeSpeedEnv } from './route-speed.module';

describe('routeSpeedEnv (#7512)', () => {
  it('reports from a deployed API on Cloud Run only', () => {
    expect(
      routeSpeedEnv({ NODE_ENV: 'production', K_SERVICE: 'frapp-api' }),
    ).toBe('production');
    expect(routeSpeedEnv({ NODE_ENV: 'production' })).toBeNull();
    expect(
      routeSpeedEnv({ NODE_ENV: 'development', K_SERVICE: 'frapp-api' }),
    ).toBeNull();
    expect(routeSpeedEnv({})).toBeNull();
  });
});
