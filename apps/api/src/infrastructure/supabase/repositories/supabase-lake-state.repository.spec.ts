import { createTenantHarness } from '#test/helpers/tenant-scope.harness';
import { SupabaseQueryError } from '../supabase-query-error';
import { SupabaseLakeStateRepository } from './supabase-lake-state.repository';

/** Both functions read every chapter on purpose, so neither names one. */
describe('SupabaseLakeStateRepository', () => {
  const state = { chapters: [], deleted: ['user-1'] };
  const answering = (answer: { data?: unknown; error?: unknown }) => {
    const { client, rpcCalls } = createTenantHarness({
      tables: {},
      rpc: { lake_state: answer, chapter_weeks: answer },
    });
    return { rpcCalls, lake: new SupabaseLakeStateRepository(client) };
  };

  it('asks each function without the team', async () => {
    const { lake, rpcCalls } = answering({ data: state });
    expect(await lake.readState(['team-1'])).toEqual(state);
    expect(await lake.readWeeks('2026-10-29', ['team-1'])).toEqual(state);
    expect(rpcCalls).toEqual([
      { fn: 'lake_state', args: { p_team: ['team-1'] } },
      {
        fn: 'chapter_weeks',
        args: { p_from: '2026-10-29', p_team: ['team-1'] },
      },
    ]);
  });

  it.each([
    [
      'lake_state',
      (lake: SupabaseLakeStateRepository) => lake.readState(['team-1']),
    ],
    [
      'chapter_weeks',
      (lake: SupabaseLakeStateRepository) =>
        lake.readWeeks('2026-10-29', ['team-1']),
    ],
  ])('throws when %s answers null or fails', async (fn, read) => {
    await expect(read(answering({ data: null }).lake)).rejects.toThrow(
      `${fn} answered nothing`,
    );
    const failed = answering({ error: { message: 'down', code: '57014' } });
    await expect(read(failed.lake)).rejects.toThrow(SupabaseQueryError);
  });
});
