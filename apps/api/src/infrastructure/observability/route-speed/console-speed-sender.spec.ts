import {
  ConsoleSpeedSender,
  expiryOf,
  IdentityTokens,
  MOST_MINUTES_HELD,
  type SpeedReport,
} from './console-speed-sender';
import { RouteSpeedRecorder, type RequestSample } from './route-speed-recorder';

const MINUTE = Date.UTC(2026, 11, 13, 20, 0);

function sample(at: number): RequestSample {
  return {
    at,
    route: 'GET /v1/bootstrap',
    status: 200,
    totalMs: 40,
    waitMs: 0,
    checksMs: 10,
    dbMs: 20,
    codeMs: 10,
    dbCalls: 2,
    authCalls: 0,
    storageCalls: 0,
    otherCalls: 0,
    heldHits: 0,
    heldMisses: 1,
    app: 'mobile',
    version: '0.17.0',
    hidden: false,
  };
}

function jwt(payload: object): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'RS256' })}.${part(payload)}.sig`;
}

function setup(answers: (number | Error)[]) {
  const recorder = new RouteSpeedRecorder(MINUTE - 3_600_000);
  let now = MINUTE;
  const posts: { url: string; init: RequestInit }[] = [];
  const fetchImpl = jest.fn(async (url: string, init: RequestInit) => {
    posts.push({ url, init });
    const answer = answers.shift() ?? 200;
    if (answer instanceof Error) throw answer;
    return new Response(null, { status: answer });
  }) as unknown as typeof fetch;
  const sender = new ConsoleSpeedSender(recorder, {
    env: 'production',
    revision: 'frapp-api-00042-abc',
    tokens: { get: async () => 'id-token' },
    fetchImpl,
    now: () => now,
  });
  return {
    recorder,
    sender,
    posts,
    advance: (ms: number) => {
      now += ms;
    },
    body: (i: number) =>
      JSON.parse(posts[i].init.body as string) as SpeedReport,
  };
}

describe('ConsoleSpeedSender (#7512)', () => {
  it('posts the closed minutes with the identity token and clears them', async () => {
    const t = setup([200]);
    t.recorder.record(sample(MINUTE + 1_000));
    t.recorder.record(sample(MINUTE + 61_000));
    t.advance(62_000);
    await expect(t.sender.flush()).resolves.toEqual({ sent: 1 });
    expect(t.posts[0].url).toBe('https://console.frapp.live/ingest/api-speed');
    expect(
      (t.posts[0].init.headers as Record<string, string>).Authorization,
    ).toBe('Bearer id-token');
    expect(t.posts[0].init.redirect).toBe('error');
    const report = t.body(0);
    expect(report).toMatchObject({
      v: 1,
      env: 'production',
      revision: 'frapp-api-00042-abc',
      instance: t.sender.instance,
    });
    expect(report.minutes.map((m) => m.at)).toEqual([
      '2026-12-13T20:00:00.000Z',
    ]);
    expect(t.sender.waiting).toBe(0);
  });

  it("keeps a failed post's minutes and sends them with the next", async () => {
    const t = setup([503, new Error('socket hang up'), 200]);
    t.recorder.record(sample(MINUTE + 1_000));
    t.advance(60_000);
    await expect(t.sender.flush()).resolves.toEqual({
      failed: 'console answered 503',
      held: 1,
      dropped: 0,
    });
    t.recorder.record(sample(MINUTE + 61_000));
    t.advance(60_000);
    await expect(t.sender.flush()).resolves.toEqual({
      failed: 'socket hang up',
      held: 2,
      dropped: 0,
    });
    t.advance(60_000);
    await expect(t.sender.flush()).resolves.toEqual({ sent: 2 });
    expect(t.body(2).minutes).toHaveLength(2);
  });

  it(`holds at most ${MOST_MINUTES_HELD} minutes, dropping the oldest`, async () => {
    const t = setup(Array.from({ length: 40 }, () => 500));
    for (let i = 0; i < MOST_MINUTES_HELD + 4; i += 1) {
      t.recorder.record(sample(MINUTE + i * 60_000 + 1_000));
      t.advance(60_000);
      await t.sender.flush();
    }
    expect(t.sender.waiting).toBe(MOST_MINUTES_HELD);
  });

  it('sends nothing when there is nothing, and the open minute only when stopping', async () => {
    const t = setup([200]);
    await expect(t.sender.flush()).resolves.toEqual({ sent: 0 });
    t.recorder.record(sample(MINUTE + 1_000));
    await expect(t.sender.flush()).resolves.toEqual({ sent: 0 });
    await expect(t.sender.flush(true)).resolves.toEqual({ sent: 1 });
    expect(t.posts).toHaveLength(1);
  });

  it('never throws when the token cannot be had', async () => {
    const recorder = new RouteSpeedRecorder();
    recorder.record(sample(MINUTE));
    const sender = new ConsoleSpeedSender(recorder, {
      env: 'production',
      revision: 'r',
      tokens: {
        get: () =>
          Promise.reject(
            new Error('metadata server answered 404 for an identity token'),
          ),
      },
      now: () => MINUTE + 60_000,
    });
    await expect(sender.flush()).resolves.toMatchObject({
      failed: 'metadata server answered 404 for an identity token',
    });
  });
});

describe('IdentityTokens', () => {
  it('asks the metadata server for a full token for the console, and keeps it until near its expiry', async () => {
    let now = 1_000_000;
    const token = jwt({
      exp: Math.floor(now / 1000) + 3600,
      email: 'frapp-api-runtime@x.iam.gserviceaccount.com',
    });
    const fetchImpl = jest.fn(
      async () => new Response(token),
    ) as unknown as typeof fetch;
    const tokens = new IdentityTokens(
      'https://console.frapp.live',
      fetchImpl,
      () => now,
    );
    await expect(tokens.get()).resolves.toBe(token);
    await tokens.get();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as unknown as jest.Mock).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=https%3A%2F%2Fconsole.frapp.live&format=full',
    );
    expect((init.headers as Record<string, string>)['Metadata-Flavor']).toBe(
      'Google',
    );
    now += 56 * 60_000;
    await tokens.get();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reads a token's expiry, or none from a token that is not one", () => {
    expect(expiryOf(jwt({ exp: 10 }))).toBe(10_000);
    expect(expiryOf('nope')).toBeNull();
    expect(expiryOf('a.%%%.c')).toBeNull();
  });
});
