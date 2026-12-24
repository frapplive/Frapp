import { SupabaseUserRepository } from './supabase-user.repository';
import { SupabaseQueryError } from '../supabase-query-error';
import { runWithSharedReads } from '../request-reads';
import type { FrappSupabaseClient } from '../database.types';
import { ID_CHUNK_SIZE } from '#domain/utils/chunk-ids';
import {
  USER_A,
  USER_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * `users` is global: identity exists before and across chapters, so there is
 * no tenant predicate to prove. What a caller relies on instead is that the
 * batched reads return exactly the ids they are handed — the ids come from a
 * chapter's own rows, which is what scopes them — and that a chapter-sized id
 * list is chunked rather than sent as one `in (...)` that 414s.
 */

const userRow = (id: string, name: string) => ({
  id,
  display_name: name,
  email: `${name.toLowerCase()}@x.dev`,
  avatar_url: null,
});

describe('SupabaseUserRepository — batched reads', () => {
  it('return only the requested users', async () => {
    const harness = createTenantHarness({
      tables: {
        users: [userRow(USER_A, 'Ann'), userRow(USER_B, 'Bob')],
      },
      untenantedTables: ['users'],
    });
    const repo = new SupabaseUserRepository(harness.client);

    const identities = await repo.findDisplayIdentitiesByIds([USER_B]);
    const contacts = await repo.findContactsByIds([USER_B]);

    expect(identities.map((u) => u.id)).toEqual([USER_B]);
    expect(contacts).toEqual([
      expect.objectContaining({ id: USER_B, email: 'bob@x.dev' }),
    ]);
  });

  it('read only the birthdays their members share, never the year (#4959)', async () => {
    const harness = createTenantHarness({
      tables: {
        users: [
          {
            ...userRow(USER_A, 'Ann'),
            birthday_month: 3,
            birthday_day: 4,
            birthday_year: 2004,
            birthday_visibility: 'chapter',
          },
          {
            ...userRow(USER_B, 'Bob'),
            birthday_month: 5,
            birthday_day: 6,
            birthday_year: null,
            birthday_visibility: 'nobody',
          },
        ],
      },
      untenantedTables: ['users'],
    });
    const repo = new SupabaseUserRepository(harness.client);

    const birthdays = await repo.findSharedBirthdaysByIds([USER_A, USER_B]);

    expect(birthdays).toEqual([
      {
        id: USER_A,
        display_name: 'Ann',
        avatar_url: null,
        birthday_month: 3,
        birthday_day: 4,
      },
    ]);
  });

  /** A client whose `users` reads answer each chunk with its own ids. */
  const chunkClient = (failOnChunk?: number) => {
    const selects: string[] = [];
    const chunks: string[][] = [];
    const from = jest.fn(() => {
      const chain: Record<string, jest.Mock> = {};
      chain.select = jest.fn((columns: string) => {
        selects.push(columns);
        return chain;
      });
      chain.in = jest.fn((_column: string, chunk: string[]) => {
        chunks.push(chunk);
        if (chunks.length === failOnChunk) {
          return Promise.resolve({
            data: null,
            error: { code: '57014', message: 'canceling statement' },
          });
        }
        return Promise.resolve({
          data: chunk.map((id) => userRow(id, id)),
          error: null,
        });
      });
      return chain;
    });
    return {
      client: { from } as unknown as FrappSupabaseClient,
      from,
      selects,
      chunks,
    };
  };

  const ids = Array.from({ length: ID_CHUNK_SIZE + 23 }, (_, i) => `u-${i}`);

  describe.each([
    ['findDisplayIdentitiesByIds', 'id, display_name, avatar_url'],
    [
      'findContactsByIds',
      'id, display_name, email, contact_email, contact_emails',
    ],
  ] as const)('%s', (method, columns) => {
    it('reads a chapter-sized id list in chunks and keeps every row', async () => {
      // One `in (...)` holding a whole chapter overflows the request line and
      // returns 414 (`domain/utils/chunk-ids`).
      const { client, chunks, selects } = chunkClient();

      const rows = await new SupabaseUserRepository(client)[method](ids);

      expect(rows.map((r) => r.id)).toEqual(ids);
      expect(chunks.map((c) => c.length)).toEqual([ID_CHUNK_SIZE, 23]);
      expect(selects).toEqual([columns, columns]);
    });

    it('fails the read when any chunk fails, rather than dropping it', async () => {
      // A dropped chunk would render as members with blank names and no error.
      const { client } = chunkClient(2);

      await expect(
        new SupabaseUserRepository(client)[method](ids),
      ).rejects.toBeInstanceOf(SupabaseQueryError);
    });

    it('does not query for an empty id list', async () => {
      const { client, from } = chunkClient();

      await expect(
        new SupabaseUserRepository(client)[method]([]),
      ).resolves.toEqual([]);
      expect(from).not.toHaveBeenCalled();
    });
  });

  it('shares findDisplayIdentitiesByIds within a shared-read scope regardless of order or duplicates', async () => {
    const { client, from } = chunkClient();
    const repo = new SupabaseUserRepository(client);

    await runWithSharedReads(async () => {
      const [first, second] = await Promise.all([
        repo.findDisplayIdentitiesByIds([USER_B, USER_A]),
        repo.findDisplayIdentitiesByIds([USER_A, USER_B, USER_A]),
      ]);
      const third = await repo.findDisplayIdentitiesByIds([USER_A, USER_B]);
      expect(first.map((u) => u.id).sort()).toEqual([USER_A, USER_B].sort());
      expect(second).toEqual(first);
      expect(third).toEqual(first);
      expect(second).not.toBe(first);
    });
    expect(from).toHaveBeenCalledTimes(1);

    // Outside a scope each call still queries.
    await repo.findDisplayIdentitiesByIds([USER_A, USER_B]);
    expect(from).toHaveBeenCalledTimes(2);
  });
});

describe("SupabaseUserRepository — What's new compare-and-set (#4043)", () => {
  const row = (version: string | null, deletedAt: string | null = null) => ({
    ...userRow(USER_A, 'Ann'),
    whats_new_seen_version: version,
    deleted_at: deletedAt,
  });
  const repoWith = (r: ReturnType<typeof row>) => {
    const harness = createTenantHarness({
      tables: { users: [r] },
      untenantedTables: ['users'],
    });
    return new SupabaseUserRepository(harness.client);
  };

  it('writes while the row still holds the expected version, null included', async () => {
    await expect(
      repoWith(row(null)).compareAndSetWhatsNewSeen(
        USER_A,
        null,
        '2026-11-10#1',
      ),
    ).resolves.toBe(true);
    await expect(
      repoWith(row('2026-11-09#3')).compareAndSetWhatsNewSeen(
        USER_A,
        '2026-11-09#3',
        '2026-11-10#1',
      ),
    ).resolves.toBe(true);
  });

  it('refuses once the row has moved on, or is a tombstone', async () => {
    await expect(
      repoWith(row('2026-11-10#6')).compareAndSetWhatsNewSeen(
        USER_A,
        '2026-11-09#3',
        '2026-11-10#5',
      ),
    ).resolves.toBe(false);
    await expect(
      repoWith(row('2026-11-10#6')).compareAndSetWhatsNewSeen(
        USER_A,
        null,
        '2026-11-10#5',
      ),
    ).resolves.toBe(false);
    await expect(
      repoWith(row(null, '2026-11-01T00:00:00Z')).compareAndSetWhatsNewSeen(
        USER_A,
        null,
        '2026-11-10#5',
      ),
    ).resolves.toBe(false);
  });
});

describe('SupabaseUserRepository — the front door, once per person (#6560)', () => {
  const row = (seenAt: string | null, deletedAt: string | null = null) => ({
    ...userRow(USER_A, 'Ann'),
    front_door_seen_at: seenAt,
    deleted_at: deletedAt,
  });
  const repoWith = (r: ReturnType<typeof row>) => {
    const harness = createTenantHarness({
      tables: { users: [r] },
      untenantedTables: ['users'],
    });
    return new SupabaseUserRepository(harness.client);
  };

  it('sets it the first time, on the account', async () => {
    const seen = await repoWith(row(null)).markFrontDoorSeen(USER_A);
    expect(typeof seen).toBe('string');
    expect(Number.isNaN(Date.parse(seen as string))).toBe(false);
  });

  it('never moves it: another device, or a second chapter, answers the first time', async () => {
    const repo = repoWith(row('2026-11-20T10:00:00.000Z'));
    await expect(repo.markFrontDoorSeen(USER_A)).resolves.toBe(
      '2026-11-20T10:00:00.000Z',
    );
    await expect(repo.markFrontDoorSeen(USER_A)).resolves.toBe(
      '2026-11-20T10:00:00.000Z',
    );
  });

  it('answers null for a tombstone', async () => {
    await expect(
      repoWith(row(null, '2026-11-01T00:00:00Z')).markFrontDoorSeen(USER_A),
    ).resolves.toBeNull();
  });
});

describe('SupabaseUserRepository — officer profile correction (#4484)', () => {
  const repoWithRpc = (data: unknown, error: unknown = null) => {
    const rpc = jest.fn().mockResolvedValue({ data, error });
    const repo = new SupabaseUserRepository({
      rpc,
    } as unknown as FrappSupabaseClient);
    return { repo, rpc };
  };

  it('sets only the flags of the fields it was given, and a null year still clears it', async () => {
    const { repo, rpc } = repoWithRpc('written');
    await expect(
      repo.correctSingleChapterProfile(USER_A, 'chapter-1', {
        graduation_year: null,
      }),
    ).resolves.toBe('written');
    expect(rpc).toHaveBeenCalledWith('correct_single_chapter_user_profile', {
      p_user_id: USER_A,
      p_chapter_id: 'chapter-1',
      p_set_display_name: false,
      p_display_name: null,
      p_set_graduation_year: true,
      p_graduation_year: null,
    });
  });

  it('passes a name through and returns what the function answered', async () => {
    const { repo, rpc } = repoWithRpc('other_chapter');
    await expect(
      repo.correctSingleChapterProfile(USER_A, 'chapter-1', {
        display_name: 'John Smith',
      }),
    ).resolves.toBe('other_chapter');
    expect(rpc).toHaveBeenCalledWith(
      'correct_single_chapter_user_profile',
      expect.objectContaining({
        p_set_display_name: true,
        p_display_name: 'John Smith',
        p_set_graduation_year: false,
      }),
    );
  });

  it('throws the query error when the call fails', async () => {
    const { repo } = repoWithRpc(null, { message: 'boom', code: '42883' });
    await expect(
      repo.correctSingleChapterProfile(USER_A, 'chapter-1', {
        display_name: 'X',
      }),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });
});
