import type { AiConnection } from '#domain/entities/ai-connection.entity';
import { SupabaseAiConnectionRepository } from './supabase-ai-connection.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_A,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `ai_connections` (#8039). `findById` spans chapters on
 * purpose: the app's token names the row, and the row says the chapter.
 * `clientIdsOf` is one member's own, and answers only which apps.
 */

const CLIENT_A = 'c0000000-0000-4000-8000-00000000000a';
const CLIENT_B = 'c0000000-0000-4000-8000-00000000000b';
const ID_A = '0a000000-0000-4000-8000-000000008039';
const ID_B = '0b000000-0000-4000-8000-000000008039';

const row = (id: string, client_id: string) => ({
  id,
  user_id: USER_SHARED,
  client_id,
  app: 'claude',
  created_at: '2026-12-29T00:00:00.000Z',
  last_used_at: null,
});

describe('SupabaseAiConnectionRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseAiConnectionRepository;
  const byId = (id: string) =>
    harness.rows('ai_connections').find((entry) => entry.id === id);

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        ai_connections: [inA(row(ID_A, CLIENT_A)), inB(row(ID_B, CLIENT_B))],
      },
      // One member connects one client once, to one chapter.
      collisionExempt: { ai_connections: ['client_id'] },
    });
    repo = new SupabaseAiConnectionRepository(harness.client);
  });

  it('findById answers with the row the token names, and its chapter', async () => {
    expect((await repo.findById(ID_A))?.chapter_id).toBe(CHAPTER_A);
    expect((await repo.findById(ID_B))?.chapter_id).toBe(CHAPTER_B);
    expect(await repo.findById(USER_A)).toBeNull();
  });

  it("clientIdsOf reads one member's own", async () => {
    expect((await repo.clientIdsOf(USER_SHARED)).sort()).toEqual([
      CLIENT_A,
      CLIENT_B,
    ]);
    expect(await repo.clientIdsOf(USER_A)).toEqual([]);
    expect(harness.ops[0].filters.map((f) => f.column)).toEqual(['user_id']);
  });

  it('connect writes the chapter and member given', async () => {
    const saved = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.connect({
        chapter_id: CHAPTER_B,
        user_id: USER_A,
        client_id: CLIENT_A,
        app: 'chatgpt',
      }),
    );
    expect(saved).toMatchObject({ chapter_id: CHAPTER_B, user_id: USER_A });
  });

  it('findByClient reads the member it is asked about', async () => {
    expect((await repo.findByClient(USER_SHARED, CLIENT_A))?.id).toBe(ID_A);
    expect(await repo.findByClient(USER_A, CLIENT_A)).toBeNull();
  });

  it('putBack undoes one connect, and nothing done since', async () => {
    const was = byId(ID_A) as unknown as AiConnection;
    const now = await repo.connect({ ...was, chapter_id: CHAPTER_B });
    expect(byId(ID_A)).toBeUndefined();
    await repo.putBack(was, now);
    expect(byId(ID_A)).toEqual(was);
    // A later connect has taken its place.
    const later = await repo.connect({ ...was, chapter_id: CHAPTER_B });
    await repo.putBack(was, now);
    expect(byId(later.id)).toBeDefined();
    expect(byId(ID_A)).toBeUndefined();
  });

  it('markUsed and remove touch only that connection', async () => {
    const mine = byId(ID_A) as unknown as AiConnection;
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.markUsed(mine, '2026-12-29T01:00:00.000Z'),
    );
    expect(byId(ID_A)?.last_used_at).toBe('2026-12-29T01:00:00.000Z');
    expect(byId(ID_B)?.last_used_at).toBeNull();

    await harness.expectTenantScoped(CHAPTER_A, () => repo.remove(mine));
    expect(byId(ID_A)).toBeUndefined();
    expect(byId(ID_B)).toBeDefined();
  });
});
