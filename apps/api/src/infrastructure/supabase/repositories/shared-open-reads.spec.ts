import type { FrappSupabaseClient } from '../database.types';
import { runWithSharedReads } from '../request-reads';
import { SupabaseAiConsentRepository } from './supabase-ai-consent.repository';
import { SupabaseChatChannelRepository } from './supabase-chat-channel.repository';
import { SupabaseMemberRepository } from './supabase-member.repository';

const CHAPTER = 'chapter-1';

/** Counts the tables read, answering a one-row page or a single row. */
function countingSupabase() {
  const reads: string[] = [];
  const supabase = {
    from: (table: string) => {
      reads.push(table);
      const answer = () =>
        Promise.resolve({
          data:
            table === 'members'
              ? [{ id: 'm-1', chapter_id: CHAPTER }]
              : { id: 'c-1', chapter_id: CHAPTER },
          error: null,
          count: 1,
        });
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'gt', 'order', 'limit']) {
        chain[method] = () => chain;
      }
      chain.maybeSingle = answer;
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) => answer().then(resolve, reject);
      return chain;
    },
  } as unknown as FrappSupabaseClient;
  return { supabase, reads };
}

/**
 * The channel open (#7465) runs several routes' service methods in one
 * read-only scope, and stays one request of about a dozen database calls only
 * because the rows they all read are read once there: the channel row (every
 * part's access check) and the roster (the member list and the mention
 * picker). Outside a scope each call still reads.
 */
describe("the channel open's shared reads (#7465)", () => {
  it('reads the channel row once per scope', async () => {
    const { supabase, reads } = countingSupabase();
    const channels = new SupabaseChatChannelRepository(supabase);
    await runWithSharedReads(async () => {
      await Promise.all([
        channels.findById('c-1', CHAPTER),
        channels.findById('c-1', CHAPTER),
      ]);
      await channels.findById('c-1', CHAPTER);
    });
    expect(reads).toEqual(['chat_channels']);
  });

  it('reads the roster once per scope', async () => {
    const { supabase, reads } = countingSupabase();
    const members = new SupabaseMemberRepository(supabase);
    await runWithSharedReads(async () => {
      await members.findByChapter(CHAPTER);
      await members.findByChapter(CHAPTER);
    });
    expect(reads).toEqual(['members']);
  });

  it('reads every time outside a scope', async () => {
    const { supabase, reads } = countingSupabase();
    const channels = new SupabaseChatChannelRepository(supabase);
    const members = new SupabaseMemberRepository(supabase);
    await channels.findById('c-1', CHAPTER);
    await channels.findById('c-1', CHAPTER);
    await members.findByChapter(CHAPTER);
    await members.findByChapter(CHAPTER);
    expect(reads).toEqual([
      'chat_channels',
      'chat_channels',
      'members',
      'members',
    ]);
  });
});

/**
 * Frapp Intelligence runs a round's look-ups in one scope, the check before
 * each call to the AI provider included. A switch turned off, or a No, has to
 * stop the very next one (`spec/behavior/ai.md`), so these are read each time.
 */
it('never shares the chapter’s AI switches or a member’s consent', async () => {
  const { supabase, reads } = countingSupabase();
  const consents = new SupabaseAiConsentRepository(supabase);
  const asked = () => [
    consents.findChapterSettings(CHAPTER),
    consents.findConsent('user-1', 1),
    consents.findLatestConsent('user-1'),
  ];
  await runWithSharedReads(async () => {
    await Promise.all([...asked(), ...asked()]);
    await Promise.all(asked());
  });
  expect(reads.filter((table) => table === 'chapter_ai_settings')).toHaveLength(
    3,
  );
  expect(reads.filter((table) => table === 'user_ai_consents')).toHaveLength(6);
});

it('never shares which authors said yes', async () => {
  const reads: string[] = [];
  const chain = {
    select: () => chain,
    eq: () => chain,
    in: () => Promise.resolve({ data: [{ user_id: 'user-1' }], error: null }),
  };
  const consents = new SupabaseAiConsentRepository({
    from: (table: string) => {
      reads.push(table);
      return chain;
    },
  } as unknown as FrappSupabaseClient);
  await runWithSharedReads(async () => {
    await consents.findAcceptedUserIds(['user-1'], 1);
    await consents.findAcceptedUserIds(['user-1'], 1);
  });
  expect(reads).toHaveLength(2);
});
