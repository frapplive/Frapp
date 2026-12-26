import {
  ScheduledJobsService,
  recordingSilentNotification,
} from './scheduled-jobs.service';
import type { SilentLiveRecordingRow } from '#domain/repositories/scheduled-jobs.repository.interface';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  withScope: jest.fn((fn: (scope: unknown) => void) =>
    fn({ setTag: jest.fn(), setExtra: jest.fn(), setLevel: jest.fn() }),
  ),
}));

/**
 * The sweep that tells a member their recording phone went silent (#8045):
 * a row in `meeting_live_recordings` with no beat for three minutes, which a
 * stop would have taken away. The fake repository below keeps rows the way
 * the table does (a beat sets `seen_at` and clears `told_paused_at`, a stop
 * deletes the row), so each case walks the phone's own calls.
 */
describe('ScheduledJobsService.sweepSilentRecordings', () => {
  type Row = {
    meeting_id: string;
    chapter_id: string;
    user_id: string;
    seen_at: string;
    told_paused_at: string | null;
    watched: boolean;
    status: 'draft' | 'posted';
  };
  let rows: Row[];
  let notifyUser: jest.Mock;
  let findByUserAndChapter: jest.Mock;
  let service: ScheduledJobsService;

  const at = (minute: number) =>
    new Date(Date.UTC(2026, 11, 16, 18, minute, 0));
  const beat = (meetingId: string, minute: number) => {
    const row = rows.find((r) => r.meeting_id === meetingId)!;
    row.seen_at = at(minute).toISOString();
    row.told_paused_at = null;
  };

  beforeEach(() => {
    rows = [
      {
        meeting_id: 'meeting-1',
        chapter_id: 'chap-1',
        user_id: 'user-1',
        seen_at: at(0).toISOString(),
        told_paused_at: null,
        watched: true,
        status: 'draft',
      },
    ];
    findByUserAndChapter = jest.fn().mockResolvedValue({ id: 'member-1' });
    notifyUser = jest.fn().mockResolvedValue('notification-1');
    const repository = {
      findSilentLiveRecordings: jest.fn(
        async (
          seenBefore: string,
          seenAfter: string,
        ): Promise<SilentLiveRecordingRow[]> =>
          rows
            .filter(
              (row) =>
                row.seen_at < seenBefore &&
                row.seen_at > seenAfter &&
                row.watched &&
                row.told_paused_at === null &&
                row.status === 'draft',
            )
            .map((row) => ({
              meeting_id: row.meeting_id,
              chapter_id: row.chapter_id,
              user_id: row.user_id,
              seen_at: row.seen_at,
              event_id: 'event-1',
              event_name: 'Chapter meeting',
            })),
      ),
      claimSilentLiveRecording: jest.fn(
        async (
          claim: Pick<
            SilentLiveRecordingRow,
            'meeting_id' | 'user_id' | 'seen_at'
          >,
          now: string,
        ) => {
          const row = rows.find(
            (r) =>
              r.meeting_id === claim.meeting_id &&
              r.user_id === claim.user_id &&
              r.seen_at === claim.seen_at &&
              r.told_paused_at === null,
          );
          if (!row) return false;
          row.told_paused_at = now;
          return true;
        },
      ),
    };
    service = new ScheduledJobsService(
      repository as never,
      {} as never,
      { notifyUser } as never,
      {} as never,
      {} as never,
      { findByUserAndChapter } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  it('tells nobody while the phone beats', async () => {
    beat('meeting-1', 2);
    await expect(service.sweepSilentRecordings(at(4))).resolves.toEqual({
      told: 0,
    });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('tells the recorder once when the beats stop, opening the event', async () => {
    await expect(service.sweepSilentRecordings(at(4))).resolves.toEqual({
      told: 1,
    });
    await expect(service.sweepSilentRecordings(at(5))).resolves.toEqual({
      told: 0,
    });
    expect(notifyUser).toHaveBeenCalledTimes(1);
    expect(notifyUser).toHaveBeenCalledWith('user-1', 'chap-1', {
      priority: 'NORMAL',
      category: 'admin',
      data: { target: { screen: 'events', eventId: 'event-1' } },
      title: 'Recording may have stopped',
      body: 'Frapp stopped hearing from your recording of Chapter meeting. Open it to check.',
    });
  });

  it('never tells a recording that was stopped (its row is gone)', async () => {
    rows = [];
    await expect(service.sweepSilentRecordings(at(10))).resolves.toEqual({
      told: 0,
    });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('never tells minutes already posted', async () => {
    rows[0].status = 'posted';
    await expect(service.sweepSilentRecordings(at(10))).resolves.toEqual({
      told: 0,
    });
  });

  it('tells again after the phone came back and went silent again', async () => {
    await service.sweepSilentRecordings(at(4));
    beat('meeting-1', 5);
    await expect(service.sweepSilentRecordings(at(6))).resolves.toEqual({
      told: 0,
    });
    await expect(service.sweepSilentRecordings(at(9))).resolves.toEqual({
      told: 1,
    });
    expect(notifyUser).toHaveBeenCalledTimes(2);
  });

  it('a beat between the read and the claim wins: nothing is sent', async () => {
    const original = (
      service as unknown as {
        repository: { claimSilentLiveRecording: jest.Mock };
      }
    ).repository.claimSilentLiveRecording;
    original.mockImplementationOnce(async () => {
      beat('meeting-1', 4);
      return false;
    });
    await expect(service.sweepSilentRecordings(at(4))).resolves.toEqual({
      told: 0,
    });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('one failed push does not stop the rest', async () => {
    rows.push({ ...rows[0], meeting_id: 'meeting-2', user_id: 'user-2' });
    notifyUser.mockRejectedValueOnce(new Error('push down'));
    await expect(service.sweepSilentRecordings(at(4))).resolves.toEqual({
      told: 1,
    });
    expect(notifyUser).toHaveBeenCalledTimes(2);
  });

  it('minutes with no event open on their own', () => {
    expect(
      recordingSilentNotification({
        meeting_id: 'meeting-9',
        event_id: null,
        event_name: '  ',
      }),
    ).toMatchObject({
      data: { target: { screen: 'events', meetingId: 'meeting-9' } },
      body: 'Frapp stopped hearing from your recording of your meeting. Open it to check.',
    });
  });

  it('tells no unwatched recording: Android, or one paused', async () => {
    rows[0].watched = false;
    await expect(service.sweepSilentRecordings(at(10))).resolves.toEqual({
      told: 0,
    });
  });

  it('tells nothing of a silence older than fifteen minutes (a row left behind)', async () => {
    await expect(service.sweepSilentRecordings(at(20))).resolves.toEqual({
      told: 0,
    });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('tells nobody removed from the chapter', async () => {
    findByUserAndChapter.mockResolvedValue(null);
    await expect(service.sweepSilentRecordings(at(4))).resolves.toEqual({
      told: 0,
    });
    expect(findByUserAndChapter).toHaveBeenCalledWith('user-1', 'chap-1');
    // And the row stays unclaimed, should they be back.
    expect(rows[0].told_paused_at).toBeNull();
  });
});
