import type { FrappSupabaseClient } from '../database.types';
import { runWithSharedReads } from '../request-reads';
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
