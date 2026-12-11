import {
  countedTrip,
  countTrips,
  currentTrips,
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
        calls: [],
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
