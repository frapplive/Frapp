import { RouteSpeedReporter } from './route-speed-reporter';
import { routeSpeed } from './route-speed';

describe('RouteSpeedReporter (#7512)', () => {
  afterEach(() => {
    routeSpeed.stop();
    jest.restoreAllMocks();
  });

  it('records nothing and sends nothing off Cloud Run', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const reporter = new RouteSpeedReporter(null);
    reporter.onApplicationBootstrap();
    expect(routeSpeed.recording).toBe(false);
    await reporter.onApplicationShutdown();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('records on a deployed API and sends what it holds as it stops', async () => {
    const calls: string[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('http://metadata.google.internal/')) {
        return new Response('header.e30.sig');
      }
      return new Response(null, { status: 204 });
    });
    const reporter = new RouteSpeedReporter('production');
    reporter.onApplicationBootstrap();
    expect(routeSpeed.recording).toBe(true);
    routeSpeed.record({
      at: Date.now(),
      route: 'GET /health',
      status: 200,
      totalMs: 2,
      waitMs: 0,
      checksMs: 1,
      dbMs: 0,
      codeMs: 1,
      dbCalls: 0,
      authCalls: 0,
      storageCalls: 0,
      otherCalls: 0,
      heldHits: 0,
      heldMisses: 0,
      app: 'other',
      version: '',
      hidden: false,
    });
    await reporter.onApplicationShutdown();
    expect(routeSpeed.recording).toBe(false);
    expect(calls).toEqual([
      expect.stringContaining(
        '/identity?audience=https%3A%2F%2Fconsole.frapp.live&format=full',
      ),
      'https://console.frapp.live/ingest/api-speed',
    ]);
  });
});
