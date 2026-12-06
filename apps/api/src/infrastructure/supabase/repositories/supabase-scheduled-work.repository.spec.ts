import { SupabaseScheduledWorkRepository } from './supabase-scheduled-work.repository';
import { SupabaseQueryError } from '../supabase-query-error';
import { createTenantHarness } from '#test/helpers/tenant-scope.harness';

/**
 * `scheduled_work_due` (#6061) reads across every chapter on purpose: it
 * answers the every-minute jobs, which sweep every chapter, and it returns
 * only job names, never a row. So it takes no chapter, and what this spec
 * pins is that it touches no table directly and hands the function each
 * input. The function's SQL runs in `scripts/pglite/tiers/scheduled-work-due.mjs`.
 */

const QUERY = {
  now: new Date('2026-12-06T12:00:00.000Z'),
  linkTitleSince: new Date('2026-11-06T12:00:00.000Z'),
  linkTitleRetryBefore: new Date('2026-12-06T11:00:00.000Z'),
  linkTitleMaxAttempts: 3,
  googleCalendarStatesBefore: new Date('2026-12-05T12:00:00.000Z'),
  corpusFingerprint: 'model.1536.p2',
};

function build(result: { data?: unknown; error?: unknown }) {
  const harness = createTenantHarness({
    tables: {},
    rpc: { scheduled_work_due: result },
  });
  return { harness, repo: new SupabaseScheduledWorkRepository(harness.client) };
}

describe('SupabaseScheduledWorkRepository (#6061)', () => {
  it('sends each input to scheduled_work_due, reads no table, and answers the jobs it names', async () => {
    const { harness, repo } = build({
      data: ['chat_reminders', 'discord_imports'],
    });

    await expect(repo.findDue(QUERY)).resolves.toEqual(
      new Set(['chat_reminders', 'discord_imports']),
    );
    expect(harness.ops).toEqual([]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'scheduled_work_due',
        args: {
          p_now: '2026-12-06T12:00:00.000Z',
          p_link_title_since: '2026-11-06T12:00:00.000Z',
          p_link_title_retry_before: '2026-12-06T11:00:00.000Z',
          p_link_title_max_attempts: 3,
          p_google_calendar_states_before: '2026-12-05T12:00:00.000Z',
          p_corpus_fingerprint: 'model.1536.p2',
        },
      },
    ]);
  });

  it('drops a name this API has no job for', async () => {
    const { repo } = build({ data: ['chat_timeouts', 'retired_job'] });

    await expect(repo.findDue(QUERY)).resolves.toEqual(
      new Set(['chat_timeouts']),
    );
  });

  it('throws on a failed read, which the probe answers as everything due', async () => {
    const { repo } = build({ error: { message: 'boom', code: '42883' } });

    await expect(repo.findDue(QUERY)).rejects.toBeInstanceOf(
      SupabaseQueryError,
    );
  });
});
