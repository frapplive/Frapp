import { createTenantHarness } from '#test/helpers/tenant-scope.harness';
import { SupabaseRecordingRulesRepository } from './supabase-recording-rules.repository';

/** These reads span chapters on purpose, so no table here has a tenant. */
describe('SupabaseRecordingRulesRepository', () => {
  const chapter = (id: string, off: boolean, synthetic = false) => ({
    id,
    analytics_opt_out: off,
    synthetic,
  });
  const member = (user_id: string, chapter_id: string) => ({
    id: `${user_id}:${chapter_id}`,
    user_id,
    chapter_id,
  });
  const { client } = createTenantHarness({
    untenantedTables: ['chapters', 'members', 'users'],
    tables: {
      chapters: [
        chapter('on', false),
        chapter('off-1', true),
        chapter('off-2', true),
        chapter('walk', true, true),
      ],
      members: [
        member('in-one-off', 'off-1'),
        member('in-both-off', 'off-1'),
        member('in-both-off', 'off-2'),
        member('in-off-and-on', 'off-1'),
        member('in-off-and-on', 'on'),
        member('in-on', 'on'),
        member('walker', 'walk'),
      ],
      users: [
        { id: 'team-1', email: 'one@example.com' },
        { id: 'member-1', email: 'member@example.com' },
      ],
    },
  });
  const repository = new SupabaseRecordingRulesRepository(client);

  it('leaves out a person only when every chapter they are in turned it off', async () => {
    expect([...(await repository.findOff())].sort()).toEqual([
      'in-both-off',
      'in-one-off',
      'off-1',
      'off-2',
    ]);
  });

  it('finds the team by sign-in email, and nobody without one', async () => {
    expect(
      await repository.findUserIds(['one@example.com', 'gone@example.com']),
    ).toEqual(new Set(['team-1']));
    expect(await repository.findUserIds([])).toEqual(new Set());
  });
});
