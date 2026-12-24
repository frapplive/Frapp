import type { SemesterArchive } from '#domain/entities/semester-archive.entity';
import type { StudySession } from '#domain/entities/study.entity';
import type {
  StudyHourRequirement,
  StudyHoursEntry,
} from '#domain/entities/study-hour-requirement.entity';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import type {
  IStudyHoursRepository,
  StudyWindow,
} from '#domain/repositories/study.repository.interface';
import { memberFixture } from '#test/helpers/entity-fixtures';
import { BASE_ROLE, chapterInclusions } from '#test/helpers/inclusions.fixture';
import { inclusionCases } from '#test/helpers/inclusion-cases.fixture';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { owedWords, StudyHoursService } from './study-hours.service';

const CHAPTER = 'chapter-1';
const NEW_YORK = 'America/New_York';

/** Tuesday 2026-12-22, 1 PM in New York: the week of Sunday the 20th. */
const NOW = new Date('2026-12-22T18:00:00Z');
const THIS_WEEK = '2026-12-20';
const LAST_WEEK = '2026-12-13';

const PEOPLE = {
  casey: 'Casey Alder',
  devon: 'Devon Birch',
  ellis: 'Ellis Cedar',
  host: 'Harper Dale',
} as const;

const reader = (now: Date = NOW, timeZone: string = NEW_YORK) => ({
  now,
  timeZone,
});

/**
 * The hours repository over rows held here, reading a window as the RPCs do:
 * from its first instant up to, not including, its last. What counts is the
 * SQL's to say (`scripts/pglite/tiers/study-hours.mjs`), so every entry here
 * counts.
 */
class HoursTable implements IStudyHoursRepository {
  rows: StudyHoursEntry[] = [];
  owed: StudyHourRequirement[] = [];

  /** `minutes` of study at `startsAt`, marked by the host unless alone. */
  studied(
    userId: string,
    startsAt: string,
    minutes: number,
    more: Partial<StudyHoursEntry> = {},
  ): void {
    this.rows.push({
      kind: 'hosted',
      id: `mark-${this.rows.length + 1}`,
      user_id: userId,
      event_id: `event-${startsAt}`,
      name: 'Study hall',
      location: 'Library',
      starts_at: startsAt,
      ends_at: null,
      minutes,
      marked_by: 'host',
      removable: false,
      ...more,
    });
  }

  owes(userId: string, row: Partial<StudyHourRequirement> = {}): void {
    this.owed.push({
      id: `owed-${this.owed.length + 1}`,
      chapter_id: CHAPTER,
      user_id: userId,
      minutes: 180,
      kind: 'weekly',
      starts_on: '2026-11-29',
      due_on: null,
      ends_on: null,
      set_by: 'host',
      created_at: '2026-11-30T12:00:00Z',
      updated_at: '2026-11-30T12:00:00Z',
      ...row,
    });
  }

  private in(window: StudyWindow, userIds?: readonly string[]) {
    return this.rows
      .filter(({ user_id }) => !userIds || userIds.includes(user_id))
      .filter(({ starts_at }) => {
        const at = Date.parse(starts_at);
        return (
          (!window.from || at >= window.from.getTime()) &&
          (!window.to || at < window.to.getTime())
        );
      })
      .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  }

  entries = jest.fn(
    (_chapterId: string, window: StudyWindow, userIds?: readonly string[]) =>
      Promise.resolve(this.in(window, userIds)),
  );

  totals = jest.fn((_chapterId: string, window: StudyWindow) => {
    const found = this.in(window);
    return Promise.resolve({
      hosted_sessions: new Set(found.flatMap((e) => e.event_id ?? [])).size,
      members: [...new Set(found.map((e) => e.user_id))].map((user_id) => {
        const own = found.filter((e) => e.user_id === user_id);
        return {
          user_id,
          sessions: own.length,
          minutes: own.reduce((all, e) => all + e.minutes, 0),
        };
      }),
    });
  });

  requirements = jest.fn(
    (_chapterId: string, filter: { userId?: string; week?: string }) =>
      Promise.resolve(
        this.owed
          .filter((row) => !filter.userId || row.user_id === filter.userId)
          .filter(
            ({ starts_on, ends_on, due_on }) =>
              !filter.week ||
              (starts_on <= filter.week &&
                (!ends_on || ends_on > filter.week) &&
                (!due_on || due_on >= filter.week)),
          )
          .sort((a, b) => b.starts_on.localeCompare(a.starts_on)),
      ),
  );

  setRequirements = jest.fn(
    (_chapterId: string, set: { userIds: readonly string[] }) =>
      Promise.resolve([...set.userIds]),
  );

  endRequirement = jest.fn(() => Promise.resolve(true));
}

const archive = (
  overrides: Partial<SemesterArchive> = {},
): SemesterArchive => ({
  id: 'spring',
  chapter_id: CHAPTER,
  label: 'Spring 2026',
  start_date: '2026-01-10',
  end_date: '2026-05-20',
  created_at: '2026-05-21T00:00:00Z',
  ...overrides,
});

describe('StudyHoursService', () => {
  let table: HoursTable;
  let archives: SemesterArchive[];
  let inChapter: string[];
  let active: StudySession | null;
  let notifyUser: jest.Mock;
  /** Who holds something other than Actives alone. */
  let holds: Record<string, string[]>;
  let inclusions: ReturnType<typeof chapterInclusions>;
  let service: StudyHoursService;

  beforeEach(() => {
    table = new HoursTable();
    archives = [];
    inChapter = Object.keys(PEOPLE);
    active = null;
    holds = {};
    inclusions = chapterInclusions();
    notifyUser = jest.fn().mockResolvedValue(undefined);
    const member = (user_id: string) =>
      memberFixture({
        id: `member-${user_id}`,
        user_id,
        chapter_id: CHAPTER,
        role_ids: holds[user_id] ?? [BASE_ROLE.actives],
      });
    service = new StudyHoursService(
      table,
      {
        findActiveByUserAndChapter: () => Promise.resolve(active),
      } as never,
      {
        findByChapter: () => Promise.resolve(archives),
        findLatestByChapter: () =>
          Promise.resolve(
            [...archives].sort((a, b) =>
              b.end_date.localeCompare(a.end_date),
            )[0] ?? null,
          ),
      } as never,
      {
        findByChapter: (_chapterId: string, userIds?: readonly string[]) =>
          Promise.resolve(
            inChapter
              .filter((id) => !userIds || userIds.includes(id))
              .map(member),
          ),
        findByUserAndChapter: (userId: string) =>
          Promise.resolve(inChapter.includes(userId) ? member(userId) : null),
      } as never,
      {
        findDisplayIdentitiesByIds: (ids: string[]) =>
          Promise.resolve(
            ids.map((id) => ({
              id,
              display_name: PEOPLE[id as keyof typeof PEOPLE] ?? 'Someone Else',
              avatar_url: null,
            })),
          ),
      } as never,
      { notifyUser } as never,
      { inclusions: () => Promise.resolve(inclusions) } as never,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('the member’s own page', () => {
    it('counts this week toward weekly hours, and the rest only toward the semester', async () => {
      table.owes('casey');
      table.studied('casey', '2026-12-21T23:00:00Z', 75);
      table.studied('casey', '2026-12-20T20:00:00Z', 45, {
        kind: 'alone',
        event_id: null,
        name: null,
        location: null,
        marked_by: null,
      });
      table.studied('casey', '2026-12-16T23:00:00Z', 120);
      table.studied('devon', '2026-12-21T23:00:00Z', 60);

      const mine = await service.mine(CHAPTER, 'casey', reader());

      expect(mine).toMatchObject({
        week_start: THIS_WEEK,
        week_minutes: 120,
        semester_minutes: 240,
        owed: {
          kind: 'weekly',
          minutes: 180,
          due_on: null,
          done_minutes: 120,
        },
      });
      expect(
        mine.sessions.map(({ kind, name, minutes, marked_by_name }) => ({
          kind,
          name,
          minutes,
          marked_by_name,
        })),
      ).toEqual([
        {
          kind: 'hosted',
          name: 'Study hall',
          minutes: 75,
          marked_by_name: 'Harper Dale',
        },
        { kind: 'alone', name: null, minutes: 45, marked_by_name: null },
        {
          kind: 'hosted',
          name: 'Study hall',
          minutes: 120,
          marked_by_name: 'Harper Dale',
        },
      ]);
    });

    it('is empty, not an error, for someone who owes and did nothing', async () => {
      await expect(service.mine(CHAPTER, 'casey', reader())).resolves.toEqual({
        week_start: THIS_WEEK,
        week_minutes: 0,
        semester_minutes: 0,
        owed: null,
        can_start: true,
        running: null,
        sessions: [],
      });
    });

    it('says alumni can’t start a timer, which the timer would refuse', async () => {
      holds.casey = [BASE_ROLE.alumni];
      await expect(
        service.mine(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({ can_start: false });
    });

    it('says which sessions can be taken off', async () => {
      const alone = { kind: 'alone', event_id: null, marked_by: null } as const;
      table.studied('casey', '2026-12-21T23:00:00Z', 75);
      table.studied('casey', '2026-12-20T20:00:00Z', 45, {
        ...alone,
        removable: true,
      });
      // The old timer paid points for this one.
      table.studied('casey', '2026-12-01T20:00:00Z', 30, alone);

      const { sessions } = await service.mine(CHAPTER, 'casey', reader());

      expect(
        sessions.map(({ minutes, removable }) => [minutes, removable]),
      ).toEqual([
        [75, false],
        [45, true],
        [30, false],
      ]);
    });

    it('shows the timer while it runs, and not once its three hours are up', async () => {
      active = {
        id: 'session-1',
        start_time: '2026-12-22T15:00:01Z',
      } as StudySession;
      await expect(
        service.mine(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({
        running: { id: 'session-1', started_at: '2026-12-22T15:00:01Z' },
      });

      active = { ...active, start_time: '2026-12-22T15:00:00Z' };
      await expect(
        service.mine(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({ running: null });
    });

    describe('one amount by a date', () => {
      /** Set on Thursday the 10th: it counts from that week's Sunday. */
      const once = {
        kind: 'once',
        minutes: 600,
        starts_on: '2026-12-06',
        due_on: '2026-12-23',
      } as const;

      it('counts from the week it was set, over the weeks since', async () => {
        table.owes('casey', once);
        table.studied('casey', '2026-12-05T20:00:00Z', 100); // the Saturday before
        table.studied('casey', '2026-12-07T20:00:00Z', 60);
        table.studied('casey', '2026-12-16T20:00:00Z', 90);
        table.studied('casey', '2026-12-21T20:00:00Z', 30);

        const summary = await service.summary(CHAPTER, 'casey', reader());

        expect(summary).toMatchObject({
          week_minutes: 30,
          semester_minutes: 280,
          owed: {
            kind: 'once',
            minutes: 600,
            due_on: '2026-12-23',
            done_minutes: 180,
          },
        });
      });

      it('counts all of its due day and nothing after', async () => {
        table.owes('casey', once);
        // Wednesday the 23rd in New York ends at 05:00 UTC on the 24th.
        table.studied('casey', '2026-12-24T04:59:00Z', 60);
        table.studied('casey', '2026-12-24T05:00:00Z', 120);

        const summary = await service.summary(
          CHAPTER,
          'casey',
          reader(new Date('2026-12-24T18:00:00Z')),
        );

        expect(summary.owed?.done_minutes).toBe(60);
        expect(summary.week_minutes).toBe(180);
      });

      it('is owed no more once its week is past', async () => {
        table.owes('casey', once);

        await expect(
          service.summary(
            CHAPTER,
            'casey',
            reader(new Date('2026-12-27T18:00:00Z')),
          ),
        ).resolves.toMatchObject({ owed: null });
      });

      it('counts from the week it was set though a semester ended since', async () => {
        archives = [archive({ id: 'fall', end_date: '2026-12-15' })];
        table.owes('casey', once);
        table.studied('casey', '2026-12-08T20:00:00Z', 120);
        table.studied('casey', '2026-12-21T20:00:00Z', 60);

        await expect(
          service.summary(CHAPTER, 'casey', reader()),
        ).resolves.toMatchObject({
          semester_minutes: 60,
          owed: { done_minutes: 180 },
        });
      });
    });

    it('counts the whole week toward weekly hours when a semester began inside it', async () => {
      archives = [archive({ id: 'fall', end_date: '2026-12-21' })];
      table.owes('casey');
      table.studied('casey', '2026-12-20T20:00:00Z', 60);
      table.studied('casey', '2026-12-22T15:00:00Z', 45);

      const mine = await service.mine(CHAPTER, 'casey', reader());

      expect(mine).toMatchObject({
        week_minutes: 105,
        semester_minutes: 45,
        owed: { done_minutes: 105 },
      });
      expect(mine.sessions).toHaveLength(1);
    });
  });

  describe('where a week begins and ends', () => {
    /** Two hours at `at`, and how many land in the week a reader is in. */
    const minutesThisWeek = async (at: string, now: string, zone: string) => {
      table.rows = [];
      table.studied('casey', at, 120);
      const { week_start, week_minutes } = await service.summary(
        CHAPTER,
        'casey',
        reader(new Date(now), zone),
      );
      return `${week_start}: ${week_minutes}`;
    };

    it('puts Saturday evening in the week it ends, west of UTC', async () => {
      // Saturday the 19th, 9 PM in Los Angeles: already Sunday in UTC.
      const evening = '2026-12-20T05:00:00Z';
      const later = '2026-12-20T06:00:00Z';
      await expect(
        minutesThisWeek(evening, later, 'America/Los_Angeles'),
      ).resolves.toBe('2026-12-13: 120');
      await expect(
        minutesThisWeek(evening, '2026-12-20T18:00:00Z', 'America/Los_Angeles'),
      ).resolves.toBe('2026-12-20: 0');
    });

    it('puts Sunday morning in the week it begins, east of UTC', async () => {
      // Sunday the 20th, 9 AM in Tokyo: midnight in UTC. 8 AM is Saturday there.
      const morning = '2026-12-19T23:00:00Z';
      const later = '2026-12-20T01:00:00Z';
      await expect(minutesThisWeek(morning, later, 'Asia/Tokyo')).resolves.toBe(
        '2026-12-20: 120',
      );
      await expect(minutesThisWeek(morning, later, 'UTC')).resolves.toBe(
        '2026-12-20: 0',
      );
    });

    it('keeps the last hour of the week the clocks go back', async () => {
      // New York's clocks go back on Sunday 2026-11-01, so that week ends at
      // 05:00 UTC on the 8th, not the 04:00 it began at.
      const lastHour = '2026-11-08T04:30:00Z';
      table.owes('casey', { starts_on: '2026-10-25' });
      table.studied('casey', lastHour, 60);
      table.studied('casey', '2026-11-01T04:00:00Z', 30); // its first minute
      table.studied('casey', '2026-11-01T03:59:00Z', 15); // the week before

      const [that, next] = await Promise.all([
        service.week(CHAPTER, '2026-11-01', reader()),
        service.week(CHAPTER, '2026-11-08', reader()),
      ]);

      expect(that.members[0].owed.done_minutes).toBe(90);
      expect(next.members[0].owed.done_minutes).toBe(0);
    });
  });

  describe('who owes hours in a week', () => {
    it('lists only those who owe, by name, each with what counted', async () => {
      table.owes('ellis', { minutes: 120 });
      table.owes('casey');
      table.studied('casey', '2026-12-21T23:00:00Z', 60);
      table.studied('casey', '2026-12-16T23:00:00Z', 90);
      table.studied('devon', '2026-12-21T23:00:00Z', 60);

      const week = await service.week(CHAPTER, undefined, reader());

      expect(week.week_start).toBe(THIS_WEEK);
      expect(
        week.members.map(({ display_name, owed, sessions }) => ({
          display_name,
          owes: owed.minutes,
          done: owed.done_minutes,
          sessions: sessions.length,
        })),
      ).toEqual([
        { display_name: 'Casey Alder', owes: 180, done: 60, sessions: 1 },
        { display_name: 'Ellis Cedar', owes: 120, done: 0, sessions: 0 },
      ]);
    });

    it('keeps what was owed then when the amount has changed since', async () => {
      table.owes('casey', { minutes: 120, ends_on: THIS_WEEK });
      table.owes('casey', { minutes: 240, starts_on: THIS_WEEK });
      table.studied('casey', '2026-12-16T23:00:00Z', 120);

      const [past, now] = await Promise.all([
        service.week(CHAPTER, LAST_WEEK, reader()),
        service.week(CHAPTER, THIS_WEEK, reader()),
      ]);

      expect(past.members).toHaveLength(1);
      expect(past.members[0].owed).toMatchObject({
        minutes: 120,
        done_minutes: 120,
      });
      expect(now.members).toHaveLength(1);
      expect(now.members[0].owed).toMatchObject({
        minutes: 240,
        done_minutes: 0,
      });
    });

    it('still lists someone taken off this week, in the weeks before', async () => {
      table.owes('casey', { ends_on: THIS_WEEK });

      await expect(service.week(CHAPTER, THIS_WEEK, reader())).resolves.toEqual(
        { week_start: THIS_WEEK, members: [] },
      );
      await expect(
        service.week(CHAPTER, LAST_WEEK, reader()),
      ).resolves.toMatchObject({ members: [{ user_id: 'casey' }] });
    });

    it('leaves out someone who has left the chapter', async () => {
      table.owes('casey');
      table.owes('devon');
      inChapter = ['devon', 'host'];

      const week = await service.week(CHAPTER, undefined, reader());

      expect(week.members.map(({ user_id }) => user_id)).toEqual(['devon']);
    });

    it('leaves out alumni, who keep no study hours', async () => {
      table.owes('casey');
      table.owes('devon');
      holds.casey = [BASE_ROLE.alumni];

      const week = await service.week(CHAPTER, undefined, reader());

      expect(week.members.map(({ user_id }) => user_id)).toEqual(['devon']);
      await expect(
        service.summary(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({ owed: null });
    });

    it('shows a one-time amount’s progress as it stood in the week shown', async () => {
      table.owes('casey', {
        kind: 'once',
        minutes: 600,
        starts_on: '2026-12-06',
        due_on: '2026-12-31',
      });
      table.studied('casey', '2026-12-07T20:00:00Z', 60);
      table.studied('casey', '2026-12-16T20:00:00Z', 90);
      table.studied('casey', '2026-12-21T20:00:00Z', 30);

      const done = async (week: string) =>
        (await service.week(CHAPTER, week, reader())).members[0]?.owed
          .done_minutes;

      await expect(done('2026-12-06')).resolves.toBe(60);
      await expect(done('2026-12-13')).resolves.toBe(150);
      await expect(done('2026-12-20')).resolves.toBe(180);
    });

    it.each(['2026-12-21', '2026-02-30', 'this-week'])(
      'refuses %s, which is not a week',
      async (week) => {
        await expect(service.week(CHAPTER, week, reader())).rejects.toThrow(
          new InvalidInputError('A week starts on a Sunday.'),
        );
      },
    );
  });

  describe('a semester', () => {
    beforeEach(() => {
      archives = [
        archive({
          id: 'fall-25',
          label: 'Fall 2025',
          start_date: '2025-08-20',
          end_date: '2025-12-19',
        }),
        archive(),
      ];
      table.studied('casey', '2026-05-20T23:30:00Z', 60); // spring's last day
      table.studied('devon', '2026-05-21T00:00:00Z', 45); // the day after
      table.studied('casey', '2026-12-01T20:00:00Z', 30);
      table.studied('devon', '2026-12-01T20:00:00Z', 30);
      table.studied('host', '2025-10-01T20:00:00Z', 200);
    });

    it('running now is everyone since the last one ended, most time first', async () => {
      const semester = await service.semester(CHAPTER, undefined, reader());

      expect(semester).toMatchObject({
        id: null,
        label: null,
        hosted_sessions: 2,
        people: 2,
        minutes: 105,
        past: [
          { id: 'spring', label: 'Spring 2026' },
          { id: 'fall-25', label: 'Fall 2025' },
        ],
      });
      expect(
        semester.members.map(({ display_name, sessions, minutes }) => [
          display_name,
          sessions,
          minutes,
        ]),
      ).toEqual([
        ['Devon Birch', 2, 75],
        ['Casey Alder', 1, 30],
        ['Ellis Cedar', 0, 0],
        ['Harper Dale', 0, 0],
      ]);
    });

    it('past counts its own days, the last one whole', async () => {
      const semester = await service.semester(CHAPTER, 'spring', reader());

      expect(semester).toMatchObject({
        id: 'spring',
        label: 'Spring 2026',
        people: 1,
        minutes: 60,
      });
    });

    it('keeps someone who has left but studied in it', async () => {
      inChapter = ['devon', 'ellis'];

      const now = await service.semester(CHAPTER, undefined, reader());
      expect(now.members.map(({ user_id }) => user_id)).toEqual([
        'devon',
        'casey',
        'ellis',
      ]);
      // Harper left too, and has nothing in this one.
    });

    it('lists alumni only with study in it', async () => {
      holds.devon = [BASE_ROLE.alumni];
      holds.ellis = [BASE_ROLE.alumni];

      const now = await service.semester(CHAPTER, undefined, reader());

      expect(now.members.map(({ user_id }) => user_id)).toEqual([
        'devon',
        'casey',
        'host',
      ]);
    });

    it('asks where the reader’s days begin', async () => {
      const at = reader(NOW, 'Asia/Tokyo');
      await service.semester(CHAPTER, undefined, at);
      await service.semester(CHAPTER, 'spring', at);

      expect(
        table.totals.mock.calls.map(([, window]) => window.timeZone),
      ).toEqual(['Asia/Tokyo', 'Asia/Tokyo']);
    });

    it('is not found when it is another chapter’s, or no semester at all', async () => {
      await expect(
        service.semester(CHAPTER, 'elsewhere', reader()),
      ).rejects.toThrow(new NotFoundError('Semester not found'));
      expect(table.totals).not.toHaveBeenCalled();
    });

    it('is everything there is when the chapter has archived none', async () => {
      archives = [];
      await expect(
        service.semester(CHAPTER, undefined, reader()),
      ).resolves.toMatchObject({ minutes: 365, past: [] });
    });
  });

  describe('one member, week by week', () => {
    const weeks = async (now = NOW) =>
      (
        await service.person(CHAPTER, 'casey', undefined, reader(now))
      ).weeks.map(
        ({ week_start, minutes, owed }) =>
          `${week_start}: ${minutes} of ${owed?.minutes ?? 'none'}`,
      );

    it('has each week they studied or owed, newest first, with what they owed then', async () => {
      table.owes('casey', {
        minutes: 120,
        starts_on: '2026-11-29',
        ends_on: LAST_WEEK,
      });
      table.owes('casey', { minutes: 240, starts_on: LAST_WEEK });
      table.studied('casey', '2026-11-18T20:00:00Z', 90); // before owing any
      table.studied('casey', '2026-12-02T20:00:00Z', 60);
      table.studied('casey', '2026-12-16T20:00:00Z', 240);

      await expect(weeks()).resolves.toEqual([
        '2026-12-20: 0 of 240',
        '2026-12-13: 240 of 240',
        '2026-12-06: 0 of 120',
        '2026-11-29: 60 of 120',
        '2026-11-15: 90 of none',
      ]);
    });

    it('stops at the week a one-time amount was due', async () => {
      table.owes('casey', {
        kind: 'once',
        minutes: 300,
        starts_on: '2026-11-29',
        due_on: '2026-12-08',
      });
      table.studied('casey', '2026-12-02T20:00:00Z', 60);
      table.studied('casey', '2026-12-07T20:00:00Z', 90);

      const person = await service.person(
        CHAPTER,
        'casey',
        undefined,
        reader(),
      );

      expect(person.owed).toBeNull();
      expect(
        person.weeks.map(({ week_start, minutes, owed }) => [
          week_start,
          minutes,
          owed?.done_minutes,
        ]),
      ).toEqual([
        ['2026-12-06', 90, 150],
        ['2026-11-29', 60, 60],
      ]);
    });

    it('owes nothing from the week they were taken off, and what they owed before stays', async () => {
      table.owes('casey', { starts_on: LAST_WEEK, ends_on: THIS_WEEK });
      table.studied('casey', '2026-12-21T20:00:00Z', 60);

      const person = await service.person(
        CHAPTER,
        'casey',
        undefined,
        reader(),
      );

      expect(person.owed).toBeNull();
      await expect(weeks()).resolves.toEqual([
        '2026-12-20: 60 of none',
        '2026-12-13: 0 of 180',
      ]);
      await expect(
        service.summary(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({ week_minutes: 60, owed: null });
    });

    it('begins at this semester’s first week', async () => {
      // It began on Wednesday the 9th.
      archives = [archive({ id: 'fall', end_date: '2026-12-08' })];
      table.owes('casey', { starts_on: '2026-10-04' });
      table.studied('casey', '2026-11-18T20:00:00Z', 90);
      table.studied('casey', '2026-12-10T20:00:00Z', 180);

      await expect(weeks()).resolves.toEqual([
        '2026-12-20: 0 of 180',
        '2026-12-13: 0 of 180',
        '2026-12-06: 180 of 180',
      ]);
    });

    it('says the same of a week as the week’s own list, when a semester began inside it', async () => {
      // The semester ended on Tuesday the 8th; Monday's three hours are that
      // week's all the same.
      archives = [archive({ id: 'fall', end_date: '2026-12-08' })];
      table.owes('casey');
      table.studied('casey', '2026-12-07T20:00:00Z', 180);

      const week = await service.week(CHAPTER, '2026-12-06', reader());
      const person = await service.person(
        CHAPTER,
        'casey',
        undefined,
        reader(),
      );

      expect(week.members[0].owed.done_minutes).toBe(180);
      expect(
        person.weeks.find(({ week_start }) => week_start === '2026-12-06')?.owed
          ?.done_minutes,
      ).toBe(180);
    });

    it('counts a one-time amount from the week it was set, though it came due in a later semester', async () => {
      archives = [archive({ id: 'fall', end_date: '2026-12-08' })];
      table.owes('casey', {
        kind: 'once',
        minutes: 300,
        starts_on: '2026-11-29',
        due_on: '2026-12-15',
      });
      table.studied('casey', '2026-12-02T20:00:00Z', 120);
      table.studied('casey', '2026-12-14T20:00:00Z', 180);

      const week = await service.week(CHAPTER, LAST_WEEK, reader());
      const person = await service.person(
        CHAPTER,
        'casey',
        undefined,
        reader(),
      );

      expect(week.members[0].owed.done_minutes).toBe(300);
      expect(
        person.weeks.find(({ week_start }) => week_start === LAST_WEEK)?.owed
          ?.done_minutes,
      ).toBe(300);
    });

    describe('in a past semester', () => {
      beforeEach(() => {
        archives = [archive()];
        table.owes('casey', {
          minutes: 120,
          starts_on: '2026-05-03',
          ends_on: '2026-09-06',
        });
        table.owes('casey', { minutes: 240, starts_on: LAST_WEEK });
        table.studied('casey', '2026-02-10T20:00:00Z', 90);
        table.studied('casey', '2026-05-12T20:00:00Z', 60);
        table.studied('casey', '2026-12-16T20:00:00Z', 45);
      });

      it('has that semester’s weeks, and what they owe now', async () => {
        const person = await service.person(
          CHAPTER,
          'casey',
          'spring',
          reader(),
        );

        expect(
          person.weeks.map(({ week_start, minutes, owed }) => [
            week_start,
            minutes,
            owed?.minutes ?? null,
          ]),
        ).toEqual([
          ['2026-05-17', 0, 120],
          ['2026-05-10', 60, 120],
          ['2026-05-03', 0, 120],
          ['2026-02-08', 90, null],
        ]);
        expect(person).toMatchObject({ can_owe: true, owed: { minutes: 240 } });
      });

      it('opens someone who has left, whom its list still names', async () => {
        inChapter = ['devon'];

        const person = await service.person(
          CHAPTER,
          'casey',
          'spring',
          reader(),
        );

        expect(person).toMatchObject({
          display_name: 'Casey Alder',
          can_owe: false,
          owed: null,
        });
        expect(
          person.weeks.map(({ minutes, owed }) => [minutes, owed]),
        ).toEqual([
          [60, null],
          [90, null],
        ]);
      });

      it('is not found when there is no such semester', async () => {
        await expect(
          service.person(CHAPTER, 'casey', 'elsewhere', reader()),
        ).rejects.toThrow(new NotFoundError('Semester not found'));
      });
    });

    it('owes nothing as an alumnus, and hours can’t be set', async () => {
      holds.casey = [BASE_ROLE.alumni];
      table.owes('casey');
      table.studied('casey', '2026-12-16T20:00:00Z', 45);

      await expect(
        service.person(CHAPTER, 'casey', undefined, reader()),
      ).resolves.toMatchObject({
        can_owe: false,
        owed: null,
        weeks: [{ minutes: 45, owed: null }],
      });
    });

    it('is not found for someone who isn’t in the chapter', async () => {
      inChapter = ['devon'];

      await expect(
        service.person(CHAPTER, 'casey', undefined, reader()),
      ).rejects.toThrow(new NotFoundError('Member not found'));
    });
  });

  describe('setting hours', () => {
    const set = (
      input: Partial<Parameters<StudyHoursService['setRequirements']>[1]> = {},
      setBy = 'host',
      at = reader(),
    ) =>
      service.setRequirements(
        CHAPTER,
        {
          user_ids: ['casey', 'devon'],
          minutes: 180,
          kind: 'weekly',
          ...input,
        },
        setBy,
        at,
      );

    it('holds from this week where the setter is, and tells each member', async () => {
      await expect(set()).resolves.toEqual({ changed: 2 });

      expect(table.setRequirements).toHaveBeenCalledWith(CHAPTER, {
        userIds: ['casey', 'devon'],
        minutes: 180,
        kind: 'weekly',
        dueOn: null,
        week: THIS_WEEK,
        today: '2026-12-22',
        setBy: 'host',
      });
      expect(notifyUser.mock.calls.map(([userId]) => userId as string)).toEqual(
        ['casey', 'devon'],
      );
      expect(notifyUser).toHaveBeenCalledWith(
        'casey',
        CHAPTER,
        expect.objectContaining({
          title: 'Study hours',
          body: '3 hours every week',
          data: { target: { screen: 'service', view: 'study' } },
        }),
      );
    });

    it('names the week by the setter’s own day', async () => {
      // Sunday the 27th in Tokyo while it is still Saturday in New York.
      const at = new Date('2026-12-26T20:00:00Z');
      await set({}, 'host', reader(at, 'Asia/Tokyo'));
      await set({}, 'host', reader(at, NEW_YORK));

      expect(
        table.setRequirements.mock.calls.map(
          ([, given]) => (given as { week?: string }).week,
        ),
      ).toEqual(['2026-12-27', '2026-12-20']);
    });

    it('tells only those whose hours changed, and never the setter', async () => {
      table.setRequirements.mockResolvedValue(['devon', 'host']);

      await expect(
        set({ user_ids: ['casey', 'devon', 'host'] }),
      ).resolves.toEqual({ changed: 2 });
      expect(notifyUser.mock.calls.map(([userId]) => userId as string)).toEqual(
        ['devon'],
      );
    });

    it('says the amount and the day of a one-time amount', async () => {
      await set({ kind: 'once', minutes: 300, due_on: '2027-01-31' });

      expect(table.setRequirements).toHaveBeenCalledWith(
        CHAPTER,
        expect.objectContaining({ kind: 'once', dueOn: '2027-01-31' }),
      );
      expect(notifyUser).toHaveBeenCalledWith(
        'casey',
        CHAPTER,
        expect.objectContaining({ body: '5 hours by Sunday, January 31' }),
      );
    });

    it('drops a day sent with weekly hours', async () => {
      await set({ due_on: '2027-01-31' });

      expect(table.setRequirements).toHaveBeenCalledWith(
        CHAPTER,
        expect.objectContaining({ kind: 'weekly', dueOn: null }),
      );
      expect(notifyUser).toHaveBeenCalledWith(
        'casey',
        CHAPTER,
        expect.objectContaining({ body: '3 hours every week' }),
      );
    });

    it('sets a member named twice once', async () => {
      await set({ user_ids: ['casey', 'casey'] });

      expect(table.setRequirements).toHaveBeenCalledWith(
        CHAPTER,
        expect.objectContaining({ userIds: ['casey'] }),
      );
    });

    it('keeps the hours, and tells the rest, when one push fails', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      notifyUser.mockImplementation((userId: string) =>
        userId === 'casey'
          ? Promise.reject(new Error('push is down'))
          : Promise.resolve(),
      );

      await expect(set()).resolves.toEqual({ changed: 2 });
      expect(notifyUser).toHaveBeenCalledTimes(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'study-hours-set-notify' }),
      );
    });

    describe('takes a one-time amount due from today to a year from now', () => {
      it.each([
        ['2026-12-22', 'today'],
        ['2027-12-23', 'a year from now'],
      ])('%s is %s', async (due_on) => {
        await expect(set({ kind: 'once', due_on })).resolves.toEqual({
          changed: 2,
        });
      });

      it.each([
        ['2026-12-21', 'Pick a day from today to a year from now.'],
        ['2027-12-24', 'Pick a day from today to a year from now.'],
        ['2027-02-30', 'Pick the day the hours are due.'],
        [null, 'Pick the day the hours are due.'],
        [undefined, 'Pick the day the hours are due.'],
      ])('%s is refused', async (due_on, message) => {
        await expect(set({ kind: 'once', due_on })).rejects.toThrow(
          new InvalidInputError(message),
        );
        expect(table.setRequirements).not.toHaveBeenCalled();
      });

      it('reads today where the setter is', async () => {
        // 11 PM on the 21st in Los Angeles, and the 22nd in UTC.
        const at = new Date('2026-12-22T07:00:00Z');
        await expect(
          set(
            { kind: 'once', due_on: '2026-12-21' },
            'host',
            reader(at, 'America/Los_Angeles'),
          ),
        ).resolves.toEqual({ changed: 2 });
        await expect(
          set(
            { kind: 'once', due_on: '2026-12-21' },
            'host',
            reader(at, 'UTC'),
          ),
        ).rejects.toThrow(InvalidInputError);
      });
    });

    it.each([0, -60, 1.5, 30_001])('refuses %d minutes', async (minutes) => {
      await expect(set({ minutes })).rejects.toThrow(
        new InvalidInputError('Set between 1 minute and 500 hours.'),
      );
      expect(table.setRequirements).not.toHaveBeenCalled();
    });

    it('sets nobody’s when someone picked has left the chapter', async () => {
      inChapter = ['casey', 'host'];

      await expect(set()).rejects.toThrow(
        new InvalidInputError('Someone picked is no longer in the chapter.'),
      );
      expect(table.setRequirements).not.toHaveBeenCalled();
      expect(notifyUser).not.toHaveBeenCalled();
    });
  });

  it('sets nobody’s when someone picked is left out of study hours', async () => {
    holds.devon = [BASE_ROLE.alumni];

    await expect(
      service.setRequirements(
        CHAPTER,
        { user_ids: ['casey', 'devon'], minutes: 180, kind: 'weekly' },
        'host',
        reader(),
      ),
    ).rejects.toThrow(
      new InvalidInputError("Someone picked isn't included in study hours."),
    );
    expect(table.setRequirements).not.toHaveBeenCalled();
  });

  // The Study hours switch on a role (#8816), read as the member and as the
  // officer who runs study hours. Casey holds what each case says and owes a
  // goal set before; the others are actives.
  describe('who study hours are for', () => {
    it.each(inclusionCases('study_hours'))('$who', async (given) => {
      const { included } = given;
      inclusions = new RoleInclusions(given.roles);
      holds.casey = given.roleIds;
      table.owes('casey');
      table.owes('devon');

      const mine = await service.mine(CHAPTER, 'casey', reader());
      expect(mine.can_start).toBe(included);
      expect(mine.owed !== null).toBe(included);
      const week = await service.week(CHAPTER, undefined, reader());
      expect(week.members.map(({ user_id }) => user_id)).toEqual(
        included ? ['casey', 'devon'] : ['devon'],
      );
      const semester = await service.semester(CHAPTER, undefined, reader());
      expect(semester.members.some(({ user_id }) => user_id === 'casey')).toBe(
        included,
      );
      await expect(
        service.person(CHAPTER, 'casey', undefined, reader()),
      ).resolves.toMatchObject({ can_owe: included });
      const set = service.setRequirements(
        CHAPTER,
        { user_ids: ['casey'], minutes: 180, kind: 'weekly' },
        'host',
        reader(),
      );
      if (included) await expect(set).resolves.toBeDefined();
      else await expect(set).rejects.toThrow(InvalidInputError);
    });

    it('keeps the hours someone left out studied before', async () => {
      holds.casey = [BASE_ROLE.alumni];
      table.studied('casey', '2026-12-16T20:00:00Z', 45);

      await expect(
        service.mine(CHAPTER, 'casey', reader()),
      ).resolves.toMatchObject({ semester_minutes: 45, owed: null });
      const semester = await service.semester(CHAPTER, undefined, reader());
      expect(semester.members).toContainEqual(
        expect.objectContaining({ user_id: 'casey', minutes: 45 }),
      );
    });
  });

  describe('taking a member off', () => {
    it('ends it from this week, and tells no one', async () => {
      await service.endRequirement(CHAPTER, 'casey', reader());

      expect(table.endRequirement).toHaveBeenCalledWith(
        CHAPTER,
        'casey',
        THIS_WEEK,
      );
      expect(notifyUser).not.toHaveBeenCalled();
    });

    it('is not found for someone who owes nothing', async () => {
      table.endRequirement.mockResolvedValue(false);

      await expect(
        service.endRequirement(CHAPTER, 'casey', reader()),
      ).rejects.toThrow(new NotFoundError('They owe no study hours.'));
    });
  });

  describe('the week’s recap', () => {
    it('adds up the member’s own minutes in the stretch asked for', async () => {
      table.studied('casey', '2026-12-13T05:00:00Z', 60); // its first instant
      table.studied('casey', '2026-12-20T05:00:00Z', 90); // the next one's
      table.studied('devon', '2026-12-16T05:00:00Z', 45);

      await expect(
        service.minutesIn(CHAPTER, 'casey', {
          from: new Date('2026-12-13T05:00:00Z'),
          to: new Date('2026-12-20T05:00:00Z'),
          timeZone: NEW_YORK,
        }),
      ).resolves.toBe(60);
    });
  });

  describe('owedWords', () => {
    it.each([
      [180, '3 hours every week'],
      [60, '1 hour every week'],
      [90, '1 hour 30 minutes every week'],
      [1, '1 minute every week'],
      [121, '2 hours 1 minute every week'],
    ])('%d minutes a week', (minutes, words) => {
      expect(owedWords({ minutes, kind: 'weekly', due_on: null })).toBe(words);
    });
  });
});
