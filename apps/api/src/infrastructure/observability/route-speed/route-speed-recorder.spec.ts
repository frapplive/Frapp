import {
  MOST_CALLERS,
  MOST_ROUTES,
  RouteSpeedRecorder,
  type RequestSample,
} from './route-speed-recorder';

const MINUTE = Date.UTC(2026, 11, 13, 20, 0);

function sample(overrides: Partial<RequestSample> = {}): RequestSample {
  return {
    at: MINUTE + 5_000,
    route: 'GET /v1/bootstrap',
    status: 200,
    totalMs: 40,
    waitMs: 1,
    checksMs: 10,
    dbMs: 20,
    codeMs: 10,
    dbCalls: 3,
    authCalls: 1,
    storageCalls: 0,
    otherCalls: 0,
    heldHits: 1,
    heldMisses: 0,
    app: 'web',
    version: 'abc1234',
    hidden: false,
    ...overrides,
  };
}

describe('RouteSpeedRecorder (#7512)', () => {
  it('adds up a route minute: calls by status class, times and call counts', () => {
    const recorder = new RouteSpeedRecorder(MINUTE - 3_600_000);
    recorder.record(sample());
    recorder.record(sample({ status: 304, totalMs: 2 }));
    recorder.record(sample({ status: 404 }));
    recorder.record(sample({ status: 503, hidden: true }));
    const [minute] = recorder.take(MINUTE + 60_000);
    expect(minute.at).toBe('2026-12-13T20:00:00.000Z');
    expect(minute.cold).toBe(false);
    expect(minute.routes).toHaveLength(1);
    expect(minute.routes[0]).toMatchObject({
      route: 'GET /v1/bootstrap',
      calls: [1, 1, 1, 1],
      totalMs: 122,
      checksMs: 40,
      dbMs: 80,
      dbCalls: 12,
      authCalls: 4,
      heldHits: 4,
      heldMisses: 0,
    });
    // Three answers of 40 ms in one bucket, one of 2 ms in another.
    const counted = minute.routes[0].counts.filter((_, i) => i % 2 === 1);
    expect(counted.reduce((a, b) => a + b, 0)).toBe(4);
    expect(minute.callers).toEqual([
      {
        route: 'GET /v1/bootstrap',
        app: 'web',
        version: 'abc1234',
        calls: 4,
        hidden: 1,
      },
    ]);
  });

  it('keeps the open minute until it ends, unless told to take everything', () => {
    const recorder = new RouteSpeedRecorder(MINUTE);
    recorder.record(sample());
    recorder.record(sample({ at: MINUTE + 61_000 }));
    const first = recorder.take(MINUTE + 61_500);
    expect(first.map((m) => m.at)).toEqual(['2026-12-13T20:00:00.000Z']);
    expect(first[0].cold).toBe(true);
    expect(recorder.take(MINUTE + 61_500)).toEqual([]);
    const rest = recorder.take(MINUTE + 61_500, true);
    expect(rest.map((m) => m.at)).toEqual(['2026-12-13T20:01:00.000Z']);
    expect(rest[0].cold).toBe(false);
  });

  it('sends no member, address, path or body: only the fields it names', () => {
    const recorder = new RouteSpeedRecorder(MINUTE);
    recorder.record(sample());
    const [minute] = recorder.take(MINUTE + 60_000);
    expect(Object.keys(minute).sort()).toEqual([
      'at',
      'callers',
      'cold',
      'routes',
    ]);
    expect(Object.keys(minute.routes[0]).sort()).toEqual(
      [
        'authCalls',
        'calls',
        'checksMs',
        'codeMs',
        'counts',
        'dbCalls',
        'dbMs',
        'heldHits',
        'heldMisses',
        'otherCalls',
        'route',
        'storageCalls',
        'totalMs',
        'waitMs',
      ].sort(),
    );
    expect(Object.keys(minute.callers[0]).sort()).toEqual([
      'app',
      'calls',
      'hidden',
      'route',
      'version',
    ]);
  });

  it('counts routes and callers past its limits under (other)', () => {
    const recorder = new RouteSpeedRecorder(MINUTE);
    for (let i = 0; i < MOST_ROUTES + 5; i += 1) {
      recorder.record(sample({ route: `GET /r${i}`, version: String(i) }));
    }
    const [minute] = recorder.take(MINUTE + 60_000);
    expect(minute.routes).toHaveLength(MOST_ROUTES + 1);
    const other = minute.routes.find((r) => r.route === '(other)');
    expect(other?.calls[0]).toBe(5);
    expect(minute.callers.length).toBeLessThanOrEqual(MOST_CALLERS + 1);
    const calls = minute.callers.reduce((sum, c) => sum + c.calls, 0);
    expect(calls).toBe(MOST_ROUTES + 5);
  });
});
