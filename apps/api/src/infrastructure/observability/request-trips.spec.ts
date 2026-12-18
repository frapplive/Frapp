import {
  callWallAt,
  countedTrip,
  countTrips,
  currentTrips,
  markChecksDone,
  noteHeldLookup,
  noteReadPath,
  recordTrip,
  tripAttributes,
  tripKindOf,
} from './request-trips';

describe('request trips (#7606)', () => {
  it('tells database, Auth and Storage calls apart by path', () => {
    expect(tripKindOf('/rest/v1/chapter_documents')).toBe('db');
    expect(tripKindOf('/rest/v1/rpc/get_request_context')).toBe('db');
    expect(tripKindOf('/auth/v1/user')).toBe('auth');
    expect(tripKindOf('/storage/v1/object/sign/documents/a.pdf')).toBe(
      'storage',
    );
    expect(tripKindOf('/realtime/v1/api/broadcast')).toBe('other');
  });

  it('counts the calls made inside a count, including parallel ones', async () => {
    const { result, trips } = await countTrips(async () => {
      await Promise.all([
        countedTrip('db', async () => 1),
        countedTrip('db', async () => 2),
        countedTrip('auth', async () => 3),
      ]);
      return countedTrip('storage', async () => 'done');
    });
    expect(result).toBe('done');
    expect(trips).toMatchObject({ db: 2, auth: 1, storage: 1, other: 0 });
  });

  it('counts a call that fails', async () => {
    const { trips } = await countTrips(async () => {
      await countedTrip('db', () => Promise.reject(new Error('down'))).catch(
        () => undefined,
      );
    });
    expect(trips.db).toBe(1);
  });

  it('counts nothing outside a count', async () => {
    expect(currentTrips()).toBeUndefined();
    recordTrip('db', 5);
    await expect(countedTrip('db', async () => 'ran')).resolves.toBe('ran');
    expect(currentTrips()).toBeUndefined();
  });

  it('keeps two counts apart', async () => {
    const [first, second] = await Promise.all([
      countTrips(() => countedTrip('db', async () => 1)),
      countTrips(async () => {
        await countedTrip('db', async () => 1);
        await countedTrip('db', async () => 1);
      }),
    ]);
    expect(first.trips.db).toBe(1);
    expect(second.trips.db).toBe(2);
  });

  it('puts the totals on a span under the names the recorder reads', () => {
    expect(
      tripAttributes({
        db: 3,
        dbMs: 120.6,
        auth: 1,
        storage: 2,
        other: 0,
      }),
    ).toEqual({
      'db.trips': 3,
      'db.ms': 121,
      'auth.calls': 1,
      'storage.calls': 2,
      'other.calls': 0,
    });
  });

  it('names the way a one-trip read went, when one ran', async () => {
    const { trips } = await countTrips(async () => {
      noteReadPath('b');
      await countedTrip('db', async () => 1);
    });
    expect(tripAttributes(trips)).toMatchObject({
      'resources.read_path': 'b',
      'db.trips': 1,
    });
    expect(
      tripAttributes((await countTrips(async () => undefined)).trips),
    ).not.toHaveProperty('resources.read_path');
  });
});

describe("request trips: the speed recorder's time split (#7512)", () => {
  // The recorder reads `performance.now()`. Fake timers move that clock and
  // the waits together, so these times are exact and a busy runner's late
  // timers can't fail them (#7944).
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  /** Runs `body` in a count while the fake clock moves `ms` forward. */
  async function timed<T>(ms: number, body: () => Promise<T>) {
    const run = countTrips(body);
    await jest.advanceTimersByTimeAsync(ms);
    return run;
  }

  it("counts overlapping calls' wall time once, by side of the checks", async () => {
    const { trips } = await timed(70, async () => {
      await Promise.all([
        countedTrip('db', () => wait(30)),
        countedTrip('auth', () => wait(30)),
      ]);
      markChecksDone();
      await countedTrip('db', () => wait(20));
      await countedTrip('storage', () => wait(20));
    });
    // Two 30 ms calls side by side are 30 ms of wall time, not 60.
    expect(trips.callWallMs.checks).toBe(30);
    expect(trips.callWallMs.handler).toBe(40);
    expect(trips.dbMs).toBe(50);
    expect(trips.checksDoneAt).toBeDefined();
  });

  it('splits a call that is in flight when the checks end', async () => {
    const { trips } = await timed(40, async () => {
      const slow = countedTrip('db', () => wait(40));
      await wait(15);
      markChecksDone();
      markChecksDone(); // only the first mark counts
      await slow;
    });
    expect(trips.callWallMs.checks).toBe(15);
    expect(trips.callWallMs.handler).toBe(25);
  });

  it('reads a stretch still open when asked', async () => {
    const { trips } = await timed(30, async () => {
      const open = countedTrip('db', () => wait(30));
      await wait(10);
      const live = currentTrips();
      expect(live && callWallAt(live, performance.now()).checks).toBe(10);
      await open;
    });
    expect(trips.inFlight).toBe(0);
  });

  it('counts held lookups inside a count and nothing outside one', async () => {
    noteHeldLookup(true);
    const { trips } = await countTrips(async () => {
      noteHeldLookup(true);
      noteHeldLookup(false);
      noteHeldLookup(true);
    });
    expect(trips).toMatchObject({ heldHits: 2, heldMisses: 1 });
  });

  it('keeps its count right when a call throws before it starts', async () => {
    const { trips } = await countTrips(async () => {
      expect(() =>
        countedTrip('db', () => {
          throw new Error('bad input');
        }),
      ).toThrow('bad input');
    });
    expect(trips).toMatchObject({ db: 1, inFlight: 0 });
  });
});
