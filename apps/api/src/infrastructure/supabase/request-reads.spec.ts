import {
  hasSharedRead,
  openSharedReads,
  readEarly,
  readCoveredRows,
  readOncePerRequest,
  readOnceShared,
  readSharedInBurst,
  requestReadsActive,
  runWithEarlyReads,
  runWithRequestReads,
  runWithSharedReads,
  sealRequestReadsForWrites,
} from './request-reads';

/**
 * The per-request read store (#3728). What it may never do is the point of
 * these cases: hand a second request the first's store (only an in-flight
 * read is shared, through `readSharedInBurst`, #3752), or answer a write's
 * handler from a read made before its write.
 */
describe('request reads', () => {
  const counting = <T>(value: T) => {
    const read = jest.fn(() => Promise.resolve(value));
    return read;
  };

  it('reads straight through outside a request', async () => {
    const read = counting({ id: 'm1' });
    await readOncePerRequest('k', read);
    await readOncePerRequest('k', read);
    expect(read).toHaveBeenCalledTimes(2);
    expect(requestReadsActive()).toBe(false);
  });

  it('shares one read within a GET, concurrent or not', async () => {
    const read = counting({ id: 'm1' });
    await runWithRequestReads('GET', async () => {
      await Promise.all([
        readOncePerRequest('k', read),
        readOncePerRequest('k', read),
      ]);
      await readOncePerRequest('k', read);
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('never shares a read between two requests', async () => {
    const read = counting({ id: 'm1' });
    await runWithRequestReads('GET', () => readOncePerRequest('k', read));
    await runWithRequestReads('GET', () => readOncePerRequest('k', read));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps distinct keys apart', async () => {
    const a = counting('a');
    const b = counting('b');
    const got = await runWithRequestReads('GET', () =>
      Promise.all([readOncePerRequest('a', a), readOncePerRequest('b', b)]),
    );
    expect(got).toEqual(['a', 'b']);
  });

  it('hands each caller its own copy', async () => {
    const read = counting({ role_ids: ['r1'] });
    await runWithRequestReads('GET', async () => {
      const first = await readOncePerRequest('k', read);
      first.role_ids.push('forged');
      const second = await readOncePerRequest('k', read);
      expect(second.role_ids).toEqual(['r1']);
    });
  });

  it('forgets a failed read, so the next caller tries again', async () => {
    const read = jest
      .fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce('ok');
    await runWithRequestReads('GET', async () => {
      await expect(readOncePerRequest('k', read)).rejects.toThrow('timeout');
      await expect(readOncePerRequest('k', read)).resolves.toBe('ok');
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('shares a write request’s reads only until its handler', async () => {
    const read = counting({ role_ids: ['r1'] });
    await runWithRequestReads('POST', async () => {
      // Guards: shared.
      await readOncePerRequest('k', read);
      await readOncePerRequest('k', read);
      expect(read).toHaveBeenCalledTimes(1);

      // Handler: every read goes to the database.
      sealRequestReadsForWrites();
      expect(requestReadsActive()).toBe(false);
      await readOncePerRequest('k', read);
      await readOncePerRequest('k', read);
    });
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('does not seal a read request at its handler', async () => {
    const read = counting('row');
    await runWithRequestReads('get', async () => {
      await readOncePerRequest('k', read);
      sealRequestReadsForWrites();
      expect(requestReadsActive()).toBe(true);
      await readOncePerRequest('k', read);
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  // Requests that arrive together may join one membership or role read, within
  // IN_FLIGHT_JOIN_WINDOW_MS of its start (#3752, Paul 2026-11-13).
  describe('readSharedInBurst', () => {
    let caseNo = 0;
    let key: string;
    beforeEach(() => {
      caseNo += 1;
      key = `burst:${caseNo}`;
    });

    const inRequest = <T>(method: string, fn: () => Promise<T>) =>
      runWithRequestReads(method, fn);

    it("joins the same key's read across requests that arrive together", async () => {
      const read = counting({ id: 'member-1' });

      const [a, b] = await Promise.all([
        inRequest('GET', () =>
          readOncePerRequest(key, () => readSharedInBurst(key, read)),
        ),
        inRequest('GET', () =>
          readOncePerRequest(key, () => readSharedInBurst(key, read)),
        ),
      ]);

      expect(read).toHaveBeenCalledTimes(1);
      expect(a).toEqual({ id: 'member-1' });
      // Each request still gets its own copy.
      expect(a).not.toBe(b);
    });

    it('reads each key on its own', async () => {
      const read = counting('row');

      await Promise.all([
        inRequest('GET', () => readSharedInBurst(key, read)),
        inRequest('GET', () => readSharedInBurst(`${key}:other`, read)),
      ]);

      expect(read).toHaveBeenCalledTimes(2);
    });

    it('shares nothing outside a request', async () => {
      const read = counting('row');

      await Promise.all([
        readSharedInBurst(key, read),
        readSharedInBurst(key, read),
      ]);

      expect(read).toHaveBeenCalledTimes(2);
    });

    it("shares nothing with a write request's guards", async () => {
      const read = counting('row');

      await Promise.all([
        inRequest('GET', () => readSharedInBurst(key, read)),
        inRequest('DELETE', () => readSharedInBurst(key, read)),
      ]);

      expect(read).toHaveBeenCalledTimes(2);
    });

    it("shares nothing with a write's handler", async () => {
      const read = counting('row');

      await Promise.all([
        inRequest('POST', async () => {
          sealRequestReadsForWrites();
          return readSharedInBurst(key, read);
        }),
        inRequest('POST', async () => {
          sealRequestReadsForWrites();
          return readSharedInBurst(key, read);
        }),
      ]);

      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  /** The scope `GET /v1/bootstrap` opens around its sections (#5755). */
  describe('shared reads', () => {
    it('reads straight through outside a scope, even in a GET', async () => {
      const read = counting({ id: 'u1' });
      await runWithRequestReads('GET', async () => {
        await readOnceShared('k', read);
        await readOnceShared('k', read);
        expect(hasSharedRead('k')).toBe(false);
      });
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('shares one read within a scope, concurrent or not', async () => {
      const read = counting({ id: 'u1' });
      await runWithSharedReads(async () => {
        await Promise.all([
          readOnceShared('k', read),
          readOnceShared('k', read),
        ]);
        await readOnceShared('k', read);
        expect(hasSharedRead('k')).toBe(true);
        expect(hasSharedRead('other')).toBe(false);
      });
      expect(read).toHaveBeenCalledTimes(1);
    });

    it('never shares a read between two scopes', async () => {
      const read = counting({ id: 'u1' });
      await runWithSharedReads(() => readOnceShared('k', read));
      await runWithSharedReads(() => readOnceShared('k', read));
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('shares one read between calls started apart, and not with another scope', async () => {
      const read = counting({ id: 'u1' });
      const shared = openSharedReads();
      const first = shared(() => readOnceShared('k', read));
      const second = shared(() => readOnceShared('k', read));
      await Promise.all([first, second]);
      await shared(() => readOnceShared('k', read));
      expect(read).toHaveBeenCalledTimes(1);

      expect(hasSharedRead('k')).toBe(false);
      await openSharedReads()(() => readOnceShared('k', read));
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('hands each caller its own copy', async () => {
      const read = counting({ ids: ['a'] });
      await runWithSharedReads(async () => {
        const first = await readOnceShared('k', read);
        first.ids.push('b');
        expect(await readOnceShared('k', read)).toEqual({ ids: ['a'] });
      });
    });

    it('forgets a failed read, so the next caller tries again', async () => {
      const read = jest
        .fn()
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce('row');
      await runWithSharedReads(async () => {
        await expect(readOnceShared('k', read)).rejects.toThrow('boom');
        expect(hasSharedRead('k')).toBe(false);
        await expect(readOnceShared('k', read)).resolves.toBe('row');
      });
    });

    it('deduplicates readOncePerRequest inside runWithSharedReads after a write store is sealed, then resumes direct reads', async () => {
      const read = counting({ role_ids: ['r1'] });
      await runWithRequestReads('POST', async () => {
        // Guards: cached in request store.
        await readOncePerRequest('k', read);
        expect(read).toHaveBeenCalledTimes(1);

        // Handler starts: request store is sealed.
        sealRequestReadsForWrites();
        expect(requestReadsActive()).toBe(false);

        // Read-only fan-out: starts a fresh shared scope (does not reuse pre-seal guard read).
        await runWithSharedReads(async () => {
          const [first, second] = await Promise.all([
            readOncePerRequest('k', read),
            readOncePerRequest('k', read),
          ]);
          first.role_ids.push('mutated');
          const third = await readOncePerRequest('k', read);
          expect(second.role_ids).toEqual(['r1']);
          expect(third.role_ids).toEqual(['r1']);
        });
        expect(read).toHaveBeenCalledTimes(2);

        // After the scope ends: writes and post-write reads go straight to the database.
        await readOncePerRequest('k', read);
        await readOncePerRequest('k', read);
      });
      expect(read).toHaveBeenCalledTimes(4);
    });

    it('deduplicates readOncePerRequest inside runWithSharedReads when no request store exists', async () => {
      const read = counting({ id: 'm1' });
      await runWithSharedReads(async () => {
        await Promise.all([
          readOncePerRequest('k', read),
          readOncePerRequest('k', read),
        ]);
        await readOncePerRequest('k', read);
      });
      expect(read).toHaveBeenCalledTimes(1);
    });

    it('never joins cross-request burst lookups from a POST shared-read scope', async () => {
      const read = counting('row');
      const key = 'burst:post-shared-scope';
      await Promise.all([
        runWithRequestReads('POST', async () => {
          sealRequestReadsForWrites();
          return runWithSharedReads(() =>
            readOncePerRequest(key, () => readSharedInBurst(key, read)),
          );
        }),
        runWithRequestReads('POST', async () => {
          sealRequestReadsForWrites();
          return runWithSharedReads(() =>
            readOncePerRequest(key, () => readSharedInBurst(key, read)),
          );
        }),
      ]);
      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  // One call started beside the session check, answering the handler's reads
  // (#7465).
  describe('early reads', () => {
    const rows = (entries: [string, unknown][]) =>
      jest.fn(() => Promise.resolve(new Map(entries)));

    it('answers the handler’s reads from what was fetched early', async () => {
      const load = rows([['channel', { id: 'c1' }]]);
      const channel = counting({ id: 'never' });
      const roles = counting(['r1']);
      const got = await runWithRequestReads('GET', () => {
        readEarly(load);
        return runWithEarlyReads(async () => [
          await readOnceShared('channel', channel),
          await readOnceShared('roles', roles),
        ]);
      });
      expect(got).toEqual([{ id: 'c1' }, ['r1']]);
      expect(channel).not.toHaveBeenCalled();
      expect(roles).toHaveBeenCalledTimes(1);
    });

    it('keeps the rows from every read outside that scope', async () => {
      const read = counting('fresh');
      await runWithRequestReads('GET', async () => {
        readEarly(rows([['k', 'early']]));
        await expect(readOnceShared('k', read)).resolves.toBe('fresh');
        await expect(
          runWithSharedReads(() => readOnceShared('k', read)),
        ).resolves.toBe('fresh');
      });
    });

    it('fetches nothing outside a request', () => {
      const load = rows([]);
      readEarly(load);
      expect(load).not.toHaveBeenCalled();
    });

    it('is an ordinary shared scope when nothing was fetched early', async () => {
      const read = counting('row');
      await runWithEarlyReads(async () => {
        await readOnceShared('k', read);
        await readOnceShared('k', read);
      });
      expect(read).toHaveBeenCalledTimes(1);
    });

    describe('rows that hang off ids', () => {
      const kept = {
        ids: ['m1', 'm2', 'm3'],
        rows: [
          { id: 1, message_id: 'm1' },
          { id: 2, message_id: 'm2' },
          { id: 3, message_id: 'm1' },
        ],
      };
      const ask = (messageIds: string[], read: () => Promise<any[]>) =>
        runWithRequestReads('GET', () => {
          readEarly(rows([['rows', kept]]));
          return runWithEarlyReads(() =>
            readCoveredRows('rows', 'message_id', messageIds, read),
          );
        });

      it('picks out the messages asked for', async () => {
        const read = counting([]);
        await expect(ask(['m1', 'm3'], read)).resolves.toEqual([
          { id: 1, message_id: 'm1' },
          { id: 3, message_id: 'm1' },
        ]);
        expect(read).not.toHaveBeenCalled();
      });

      it('reads for itself when one of them wasn’t fetched', async () => {
        const read = counting([{ id: 9, message_id: 'm9' }]);
        await expect(ask(['m1', 'm9'], read)).resolves.toEqual([
          { id: 9, message_id: 'm9' },
        ]);
      });
    });
  });
});
