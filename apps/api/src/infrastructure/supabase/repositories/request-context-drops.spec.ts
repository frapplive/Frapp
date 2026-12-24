import type { FrappSupabaseClient } from '../database.types';
import { forgetRequestContext } from '../request-context-cache';
import { SupabaseChapterRepository } from './supabase-chapter.repository';
import { SupabaseMemberRepository } from './supabase-member.repository';
import { SupabaseRoleRepository } from './supabase-role.repository';
import { SupabaseSemesterArchiveRepository } from './supabase-semester-archive.repository';
import { SupabaseUserRepository } from './supabase-user.repository';

jest.mock('../request-context-cache', () => ({
  forgetRequestContext: jest.fn(),
}));

const CHAPTER = 'chapter-1';
const ROW = { id: 'row-1', chapter_id: CHAPTER, stripped_member_ids: [] };

/**
 * Answers every query and RPC with `ROW`, whatever the chain, and says no
 * chapter was used, since only an unused one is deleted.
 */
function fakeSupabase(): FrappSupabaseClient {
  const answer = () => Promise.resolve({ data: ROW, error: null });
  const chain: Record<string, unknown> = {};
  for (const method of [
    'select',
    'insert',
    'update',
    'delete',
    'eq',
    'is',
    'in',
    'order',
    'limit',
  ]) {
    chain[method] = () => chain;
  }
  chain.single = answer;
  chain.maybeSingle = answer;
  chain.then = (
    resolve: (value: unknown) => unknown,
    reject: (reason: unknown) => unknown,
  ) => answer().then(resolve, reject);
  return {
    from: () => chain,
    rpc: (name: string) =>
      name === 'chapter_was_used'
        ? Promise.resolve({ data: false, error: null })
        : answer(),
  } as unknown as FrappSupabaseClient;
}

/**
 * Every write that changes what `get_request_context` answers drops the
 * chapter's held contexts on this instance (#7465), which is what lets the
 * specs say a removal or a role change reaches this instance's reads at once.
 * Only the drop is checked: what a method does with the answer after it is
 * each repository's own spec.
 */
describe('writes that drop the held request context (#7465)', () => {
  const supabase = fakeSupabase();
  const members = new SupabaseMemberRepository(supabase);
  const roles = new SupabaseRoleRepository(supabase);
  const chapters = new SupabaseChapterRepository(supabase);
  const users = new SupabaseUserRepository(supabase);
  const archives = new SupabaseSemesterArchiveRepository(supabase);
  const forget = forgetRequestContext as jest.Mock;

  const cases: [string, () => Promise<unknown>, string | undefined][] = [
    [
      'a membership added',
      () => members.create({ chapter_id: CHAPTER, user_id: 'u' }),
      CHAPTER,
    ],
    ['a membership changed', () => members.update('m', {}), CHAPTER],
    ['onboarding completed', () => members.completeOnboarding('m'), CHAPTER],
    ['roles set', () => members.setRoleIds(CHAPTER, 'm', [], []), CHAPTER],
    [
      'a role self-assigned',
      () => members.setSelfAssignedRole(CHAPTER, 'm', 'r', true),
      CHAPTER,
    ],
    ['a membership removed', () => members.delete('m'), undefined],
    [
      'the presidency transferred',
      () => members.transferPresidencyAtomic(CHAPTER, 'a', 'b', 'r'),
      CHAPTER,
    ],
    [
      'the presidency claimed',
      () => members.claimPresidencyAtomic(CHAPTER, 'a', 'r', 'p'),
      CHAPTER,
    ],
    ['a role edited', () => roles.update('r', {}), CHAPTER],
    ['roles reordered', () => roles.reorder(CHAPTER, [], []), CHAPTER],
    ['a role deleted', () => roles.delete(CHAPTER, 'r'), CHAPTER],
    ['the chapter changed', () => chapters.update(CHAPTER, {}), CHAPTER],
    ['the chapter deleted', () => chapters.deleteUnopened(CHAPTER), CHAPTER],
    [
      'a subscription webhook applied',
      () =>
        chapters.applySubscriptionWebhook(
          CHAPTER,
          '2026-12-09T00:00:00.000Z',
          {},
        ),
      CHAPTER,
    ],
    [
      'a semester rolled over',
      () =>
        archives.createWithPromotion({
          chapterId: CHAPTER,
          label: 'Fall',
          startDate: '2026-08-01',
          endDate: '2026-12-31',
          newMemberRoleId: 'n',
          memberRoleId: 'm',
        }),
      CHAPTER,
    ],
    ['an account deleted', () => users.anonymize('u'), undefined],
  ];

  it.each(cases)('%s', async (_name, write, scope) => {
    forget.mockClear();
    // What happens after the drop doesn't matter here.
    await write().catch(() => undefined);
    expect(forget).toHaveBeenCalledTimes(1);
    expect(forget.mock.calls[0]).toEqual(scope === undefined ? [] : [scope]);
  });
});
