import type { LakeChapterWeek, LakeState } from '#domain/entities';
import { rowsIn, rowsWritten } from '#test/helpers/written-rows';
import {
  pseudonymizeChapterId,
  pseudonymizeUserId,
} from '../../infrastructure/observability/pseudonyms';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { LakeStateService } from './lake-state.service';

// The real one under the spy: it is what makes the job's row say `failed`.
jest.mock('../../infrastructure/observability/report-caught-failure', () => {
  const real = jest.requireActual<{
    reportCaughtFailure: typeof reportCaughtFailure;
  }>('../../infrastructure/observability/report-caught-failure');
  return { reportCaughtFailure: jest.fn(real.reportCaughtFailure) };
});

const RECORDED = {
  recording_off: false as const,
  free_place: true,
  name: 'Made-Up Chapter, 1st of its Name',
  started_on: '2026-09-01',
  recorded_since: '2026-12-01',
  kind: 'chapter' as const,
  plan: 'active' as const,
  card_on_file: false,
  founding_number: 3,
  members: 24,
  officers: 5,
  never_returned: 4,
  can_notify: 15,
  last_joined_on: '2026-12-20',
  invites_unused: 2,
  oldest_invite_days: 16,
  first_invite_on: '2026-09-02',
  tenth_member_on: '2026-09-09',
  five_writing_on: null,
  first_event_on: null,
};
const STATE: LakeState = {
  chapters: [
    { id: 'chapter-on', ...RECORDED },
    { id: 'chapter-off', recording_off: true, free_place: false },
  ],
  deleted: ['user-gone'],
};
const ANY = { times: 9, people: 3, still_in: 2, most_by_one: 6 };
const VOTE = { times: 1, people: 1, still_in: 1, most_by_one: 1 };
const WEEKS: LakeChapterWeek[] = [
  {
    chapter_id: 'chapter-on',
    week: '2026-12-21',
    kinds: { any: ANY, vote: VOTE },
  },
];

describe('LakeStateService', () => {
  const lake = { readState: jest.fn(), readWeeks: jest.fn() };
  const rules = { findOff: jest.fn(), findUserIds: jest.fn() };
  const service = new LakeStateService(lake, rules);
  const night = () => rowsWritten(() => service.handleLakeState());
  /** The rows of the night itself, without the one every job leaves. */
  const kept = async () => (await night()).filter((row) => row.kind !== 'job');
  const saved = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date('2026-12-24T08:22:00.040Z') });
    process.env.ANALYTICS_HMAC_SALT = 'lake-state-spec-salt';
    process.env.TEAM_ACCOUNT_EMAILS = 'one@example.com';
    rules.findUserIds.mockResolvedValue(new Set(['user-team']));
    lake.readState.mockResolvedValue(STATE);
    lake.readWeeks.mockResolvedValue(WEEKS);
  });
  afterEach(() => {
    process.env = { ...saved };
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('writes the deleted, the chapters, their weeks, and last how many rows there are', async () => {
    const on = pseudonymizeChapterId('chapter-on');
    const off = pseudonymizeChapterId('chapter-off');
    const gone = pseudonymizeUserId('user-gone');
    const rows = await kept();
    expect(
      rows.map(({ facts, ...row }) => ({
        ...row,
        facts: facts && JSON.parse(facts),
      })),
    ).toEqual(
      [
        {
          id: `forget:2026-12-24:${gone}`,
          kind: 'forget',
          name: 'account',
          person: gone,
        },
        {
          id: `state:2026-12-24:${on}`,
          kind: 'state',
          name: 'chapter',
          chapter: on,
          facts: RECORDED,
        },
        {
          id: `state:2026-12-24:${off}`,
          kind: 'state',
          name: 'chapter',
          chapter: off,
          facts: { recording_off: true, free_place: false },
        },
        {
          id: `state:2026-12-24:${on}:2026-12-21`,
          kind: 'state',
          name: 'chapter-week',
          chapter: on,
          facts: {
            week: '2026-12-21',
            kinds: [
              { kind: 'any', ...ANY },
              { kind: 'vote', ...VOTE },
            ],
          },
        },
        {
          id: 'state:2026-12-24:whole',
          kind: 'state',
          name: 'night',
          facts: { rows: 3, team_left_out: true },
        },
      ].map((row) => ({
        facts: undefined,
        ...row,
        at: '2026-12-24T08:22:00.040Z',
      })),
    );
    expect(JSON.stringify(rows)).not.toMatch(
      /chapter-on|chapter-off|user-gone/,
    );
    expect(lake.readState).toHaveBeenCalledWith(['user-team']);
    expect(lake.readWeeks).toHaveBeenCalledWith('2026-10-29', ['user-team']);
  });

  it('gives a later run of the night the same ids, so the lake keeps one of each', async () => {
    const first = await kept();
    jest.setSystemTime(new Date('2026-12-24T10:22:00Z'));
    expect((await kept()).map((row) => row.id)).toEqual(
      first.map((row) => row.id),
    );
  });

  it('says so when no account is known to be the team’s', async () => {
    rules.findUserIds.mockResolvedValue(new Set());
    const last = (await kept()).at(-1);
    expect(last?.facts).toBe('{"rows":3,"team_left_out":false}');
    expect(lake.readState).toHaveBeenCalledWith([]);
    expect(lake.readWeeks).toHaveBeenCalledWith('2026-10-29', []);
  });

  it.each([
    [
      'the database does not answer',
      () => lake.readState.mockRejectedValue(new Error('down')),
    ],
    [
      'the team cannot be read',
      () => rules.findUserIds.mockRejectedValue(new Error('down')),
    ],
    ['nothing has a code', () => delete process.env.ANALYTICS_HMAC_SALT],
  ])('writes nothing, and says it failed, when %s', async (_why, breaks) => {
    breaks();
    expect(await night()).toMatchObject([
      { name: 'handle-lake-state', outcome: 'failed' },
    ]);
    expect(reportCaughtFailure).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        level: 'error',
        site: 'cron:handle-lake-state',
      }),
    );
  });

  it('has the deleted forgotten all the same when the weeks cannot be counted, and says it failed', async () => {
    lake.readWeeks.mockRejectedValue(new Error('canceling statement'));
    expect(await night()).toMatchObject([
      { kind: 'forget', person: pseudonymizeUserId('user-gone') },
      { name: 'handle-lake-state', outcome: 'failed' },
    ]);
  });

  it('writes a row only once stdout took the one before, and stops at one it refused', async () => {
    const waiting: ((error?: Error) => void)[] = [];
    const names: string[] = [];
    jest
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk, _encoding, taken) => {
        names.push(...rowsIn(chunk).map((row) => row.name));
        if (taken) waiting.push(taken);
        return false;
      });
    const settled = () => jest.advanceTimersByTimeAsync(1000);
    const run = service.handleLakeState();
    await settled();
    expect(names).toEqual(['account']);
    waiting.shift()?.();
    await settled();
    expect(names).toEqual(['account', 'chapter']);
    waiting.shift()?.(new Error('EPIPE'));
    await run;
    expect(names).toEqual(['account', 'chapter', 'handle-lake-state']);
    expect(reportCaughtFailure).toHaveBeenCalledTimes(1);
  });
});
