// Ask History's storage against the real database (#7363, #7364).
//
// The unit suite proves `AskHistoryService` against an in-memory store. What
// only PostgREST can answer is whether the request shapes the repository
// builds mean what the service relies on: every read keyed by the owner, the
// 90-day cutoff as a strict `>`, the empty-array filter the consent sweep
// pages with, the `contains` lookup a No runs, and the cascades that delete a
// chat when its owner leaves the chapter or deletes their account.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). The PGlite tier
// `scripts/pglite/tiers/ai-ask-history.mjs` is the CI-run proof of the
// schema: RLS with no policies, ciphertext only, the cascades.

import { randomUUID } from 'node:crypto';
import { SupabaseAskHistoryRepository } from '../../src/infrastructure/supabase/repositories/supabase-ask-history.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

const DAY = 24 * 60 * 60 * 1000;
const SEALED = 'v1.k.n.t.c';

describeIntegration('Ask History storage', () => {
  let supabase: FrappSupabaseClient;
  let repo: SupabaseAskHistoryRepository;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const me = randomUUID();
  const them = randomUUID();
  const author = randomUUID();
  const members: Record<string, string> = {};

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };
  const owner = { userId: me, chapterId };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    repo = new SupabaseAskHistoryRepository(supabase);
    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert([
          { id: chapterId, name: 'History A', university: 'Integration U' },
          {
            id: otherChapterId,
            name: 'History B',
            university: 'Integration U',
          },
        ] as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert(
          [me, them, author].map((id) => ({
            id,
            supabase_auth_id: randomUUID(),
            email: `history-${id}@example.test`,
            display_name: 'History',
          })) as never,
        )
      ).error,
    );
    for (const [user, chapter] of [
      [me, chapterId],
      [them, chapterId],
      [me, otherChapterId],
    ]) {
      const { data, error } = await supabase
        .from('members')
        .insert({ user_id: user, chapter_id: chapter } as never)
        .select('id')
        .single();
      assertOk('members', error);
      members[`${user}:${chapter}`] = (data as { id: string }).id;
    }
  });

  afterAll(async () => {
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, otherChapterId]);
    await supabase.from('users').delete().in('id', [me, them, author]);
  });

  const start = (who: string, chapter: string, now = new Date()) =>
    repo.createConversation({
      owner: { userId: who, chapterId: chapter },
      memberId: members[`${who}:${chapter}`],
      sealedTitle: SEALED,
      now,
    });

  it('keys every read by the owner and holds the cutoff strictly', async () => {
    const now = new Date();
    const mine = await start(me, chapterId, now);
    const theirs = await start(them, chapterId, now);
    expect(mine).not.toBeNull();

    const listed = await repo.listConversations(
      owner,
      new Date(now.getTime() - 90 * DAY),
    );
    expect(listed.map((row) => row.id)).toContain(mine!.id);
    expect(listed.map((row) => row.id)).not.toContain(theirs!.id);
    expect(
      await repo.findConversation(theirs!.id, owner, new Date(0)),
    ).toBeNull();
    // Opened exactly at the cutoff is gone.
    expect(await repo.findConversation(mine!.id, owner, now)).toBeNull();
    expect(
      await repo.findConversation(mine!.id, owner, new Date(now.getTime() - 1)),
    ).not.toBeNull();
    expect(await repo.deleteConversation(theirs!.id, owner)).toBe(false);
    expect(await repo.rename(theirs!.id, owner, SEALED, now)).toBe(false);
  });

  it('numbers turns in order and finds the ones that read an author', async () => {
    const chat = await start(me, chapterId);
    for (const authors of [[author], [], [author, them]]) {
      expect(
        await repo.appendTurn({
          conversation: chat!,
          sealed: SEALED,
          chatAuthorIds: authors,
          suggestionIds: [],
          now: new Date(),
        }),
      ).toBe(true);
    }
    const turns = await repo.listTurns(chat!.id);
    expect(turns.map((turn) => turn.position)).toEqual([0, 1, 2]);

    const reading = await repo.findTurnsReadingAuthor(author, 100);
    expect(reading.map((turn) => turn.position).sort()).toEqual([0, 2]);

    // The sweep's page skips the turn that read nobody.
    const page = await repo.listTurnsReadingChat(null, 1000);
    const ours = page.filter((turn) => turn.conversation_id === chat!.id);
    expect(ours).toHaveLength(2);
    expect(ours.every((turn) => turn.chapter_id === chapterId)).toBe(true);

    await repo.replaceTurn(turns[0].id, SEALED, []);
    expect(
      (await repo.findTurnsReadingAuthor(author, 100)).map((t) => t.id),
    ).toEqual([turns[2].id]);
  });

  it('refuses a turn for a chat that is gone', async () => {
    const chat = await start(me, chapterId);
    await repo.deleteConversation(chat!.id, owner);
    expect(
      await repo.appendTurn({
        conversation: chat!,
        sealed: SEALED,
        chatAuthorIds: [],
        suggestionIds: [],
        now: new Date(),
      }),
    ).toBe(false);
  });

  it('deletes by age, and by the owner across chapters', async () => {
    const old = await start(me, chapterId, new Date(Date.now() - 100 * DAY));
    const elsewhere = await start(me, otherChapterId);
    const cutoff = new Date(Date.now() - 90 * DAY);
    expect(await repo.deleteConversationsOpenedBefore(cutoff)).toBeGreaterThan(
      0,
    );
    expect(await repo.findConversation(old!.id, owner, new Date(0))).toBeNull();
    expect(await repo.deleteConversationsByUser(me)).toBeGreaterThan(0);
    expect(
      await repo.findConversation(
        elsewhere!.id,
        { userId: me, chapterId: otherChapterId },
        new Date(0),
      ),
    ).toBeNull();
  });

  it('goes with the membership when the owner leaves the chapter', async () => {
    const chat = await start(them, chapterId);
    await repo.appendTurn({
      conversation: chat!,
      sealed: SEALED,
      chatAuthorIds: [],
      suggestionIds: [],
      now: new Date(),
    });
    await supabase
      .from('members')
      .delete()
      .eq('id', members[`${them}:${chapterId}`]);
    expect(
      await repo.findConversation(
        chat!.id,
        { userId: them, chapterId },
        new Date(0),
      ),
    ).toBeNull();
    expect(await repo.listTurns(chat!.id)).toEqual([]);
    // And refuses a new chat for a membership that is gone.
    expect(await start(them, chapterId)).toBeNull();
  });
});
