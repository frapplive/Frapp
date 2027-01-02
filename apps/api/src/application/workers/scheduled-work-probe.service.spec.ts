import { ScheduledWorkProbe } from './scheduled-work-probe.service';
import type {
  IScheduledWorkRepository,
  ScheduledWorkKey,
} from '#domain/repositories/scheduled-work.repository.interface';
import { currentCorpusFingerprint } from '#domain/utils/corpus-ranking';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');

function build(due: ScheduledWorkKey[] | Error) {
  const findDue = jest.fn(() =>
    due instanceof Error
      ? Promise.reject(due)
      : Promise.resolve(new Set<ScheduledWorkKey>(due)),
  );
  const repo: IScheduledWorkRepository = { findDue };
  const probe = new ScheduledWorkProbe(repo);
  return { probe, findDue };
}

describe('ScheduledWorkProbe (#6061 step 5)', () => {
  it('answers every job firing in one tick from one read', async () => {
    const { probe, findDue } = build(['chat_reminders']);

    const answers = await Promise.all([
      probe.isDue('chat_reminders', NOW),
      probe.isDue('chat_timeouts', NOW),
      probe.isDue('link_titles', NOW + 900),
    ]);

    expect(answers).toEqual([true, false, false]);
    expect(findDue).toHaveBeenCalledTimes(1);
  });

  it('passes each job read’s own inputs: the link title sweep’s window, the sign-in keep, the corpus fingerprint', async () => {
    const { probe, findDue } = build([]);

    await probe.isDue('link_titles', NOW);

    expect(findDue).toHaveBeenCalledWith({
      now: new Date(NOW),
      linkTitleSince: new Date('2026-11-06T12:00:00.000Z'),
      linkTitleRetryBefore: new Date('2026-12-06T11:00:00.000Z'),
      googleCalendarStatesBefore: new Date('2026-12-05T12:00:00.000Z'),
      corpusFingerprint: currentCorpusFingerprint(),
    });
  });

  it('reads again on the next minute’s tick', async () => {
    const { probe, findDue } = build([]);

    await probe.isDue('chat_timeouts', NOW);
    await probe.isDue('chat_timeouts', NOW + 60_000);

    expect(findDue).toHaveBeenCalledTimes(2);
  });

  it('reads again when the clock goes backwards rather than trusting an answer from its future', async () => {
    const { probe, findDue } = build([]);

    await probe.isDue('chat_timeouts', NOW);
    await probe.isDue('chat_timeouts', NOW - 1);

    expect(findDue).toHaveBeenCalledTimes(2);
  });

  it('says everything is due when the read fails, so no job is skipped on a failed probe', async () => {
    const { probe } = build(new Error('connection reset'));

    await expect(probe.isDue('google_calendar', NOW)).resolves.toBe(true);
    await expect(probe.isDue('corpus_index', NOW)).resolves.toBe(true);
  });

  it('tells work it found from work it only assumes, on the same read', async () => {
    const { probe, findDue } = build(['google_drive_folders']);
    await expect(probe.foundDue('google_drive_folders', NOW)).resolves.toBe(
      true,
    );
    await expect(probe.foundDue('google_drive_links', NOW)).resolves.toBe(
      false,
    );
    expect(findDue).toHaveBeenCalledTimes(1);

    const failed = build(new Error('connection reset')).probe;
    await expect(failed.isDue('google_drive_folders', NOW)).resolves.toBe(true);
    await expect(failed.foundDue('google_drive_folders', NOW)).resolves.toBe(
      false,
    );
  });
});
