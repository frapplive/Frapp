import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { ActivityCardService } from './activity-card.service';
import type { ActivityService } from './activity.service';
import { ActivityStandingService } from './activity-standing.service';
import type { ChatService } from './chat.service';
import type { MeetingService } from './meeting.service';
import type { MemberNudgeService } from './member-nudge/member-nudge.service';
import type { RbacService } from './rbac.service';
import {
  readOncePerRequest,
  runWithRequestReads,
  sealRequestReadsForWrites,
} from '../../infrastructure/supabase/request-reads';

// Wednesday 18 November 2026, 2:00 PM in New York.
const NOW = new Date('2026-11-18T19:00:00.000Z');
const HOUR = 3_600_000;
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

function setup(
  options: { chatFails?: boolean; modules?: Record<string, boolean> } = {},
) {
  const rbac = {
    getEffectivePermissions: jest.fn().mockResolvedValue(['ai:use']),
  };
  const sources = {
    coming_up: [
      {
        id: 'event-1',
        name: 'Chapter Meeting',
        location: null,
        start_time: at(5 * HOUR),
        end_time: at(7 * HOUR),
        attendance: 'optional',
        point_value: 0,
        checked_in: null,
        snoozed_until: null,
      },
    ],
    cards: [],
    task_confirmations: [],
    hours_approvals: [{ id: 'h1', created_at: at(-HOUR) }],
  };
  const activity = {
    // As the real read does: the permissions and channel list the card hands
    // it, or its own; a failed channel read empties only the chat cards.
    cardSources: jest.fn(
      async (
        _chapterId: string,
        _userId: string,
        _modules: unknown,
        sourceOptions: {
          channels?: () => Promise<unknown>;
          permissions?: Promise<string[]>;
        },
      ) => {
        await (sourceOptions.permissions ?? rbac.getEffectivePermissions());
        const cardsRead = await (
          sourceOptions.channels ?? (() => chat.getChannels())
        )().then(
          () => true,
          () => false,
        );
        return cardsRead ? sources : { ...sources, cards: [] };
      },
    ),
  };
  const standing = {
    getStanding: jest.fn(),
    getStudyStanding: jest.fn().mockResolvedValue({
      minutes: 0,
      week_start: at(-4 * 24 * HOUR),
      goal_minutes: 600,
    }),
  };
  const chat = {
    getChannels: options.chatFails
      ? jest.fn().mockRejectedValue(new Error('down'))
      : jest.fn().mockResolvedValue([
          {
            id: 'ann',
            name: 'announcements',
            type: 'PUBLIC',
            is_read_only: true,
          },
        ]),
    getUnreadCounts: jest
      .fn()
      .mockResolvedValue([
        { channel_id: 'ann', unread_count: 2, mention_count: 0 },
      ]),
    getLatestMessages: jest.fn().mockResolvedValue([]),
  };
  const meetings = {
    listPostedSince: jest.fn().mockResolvedValue([
      {
        id: 'm1',
        event_name: 'Chapter Meeting',
        posted_at: at(-HOUR),
        posted_by: 'sec',
      },
    ]),
  };
  const nudges = {
    card: jest.fn().mockResolvedValue({ card: null, tray: [] }),
  };
  const service = new ActivityCardService(
    activity as unknown as ActivityService,
    standing as unknown as ActivityStandingService,
    chat as unknown as ChatService,
    meetings as unknown as MeetingService,
    nudges as unknown as MemberNudgeService,
    rbac as unknown as RbacService,
  );
  const run = () =>
    service.card({
      chapterId: 'chapter-1',
      userId: 'user-1',
      enabledModules: options.modules ?? null,
      timeZone: 'America/New_York',
      now: NOW,
    });
  return { run, nudges, meetings, standing, activity, chat, rbac };
}

describe('ActivityCardService', () => {
  it('hands every source to the pick, as items', async () => {
    const { run, nudges } = setup();
    await run();
    const [input] = nudges.card.mock.calls[0] as [
      { items: { kind: string }[]; tasksOn: boolean },
    ];
    expect(input.items.map((item) => item.kind).sort()).toEqual([
      'announcement_unread',
      'event_soon',
      'minutes_new',
      'officer_queue',
      'study_behind',
    ]);
    expect(input.tasksOn).toBe(true);
    expect(input).toEqual(expect.objectContaining({ aiUse: true }));
  });

  it('leaves a source out when its read fails, and still picks', async () => {
    const { run, nudges } = setup({ chatFails: true });
    await run();
    const [input] = nudges.card.mock.calls[0] as [
      { items: { kind: string }[] },
    ];
    expect(input.items.map((item) => item.kind)).not.toContain(
      'announcement_unread',
    );
    // Activity's other lists still count.
    expect(input.items.map((item) => item.kind)).toEqual(
      expect.arrayContaining(['event_soon', 'officer_queue']),
    );
  });

  it('reads nothing a module the chapter has off would own', async () => {
    const { run, nudges, meetings, standing } = setup({
      modules: { meetings: false, study: false, tasks: false },
    });
    await run();
    expect(meetings.listPostedSince).not.toHaveBeenCalled();
    expect(standing.getStudyStanding).not.toHaveBeenCalled();
    expect(standing.getStanding).not.toHaveBeenCalled();
    const [input] = nudges.card.mock.calls[0] as [{ tasksOn: boolean }];
    expect(input.tasksOn).toBe(false);
  });

  it('reads only the card lists from Activity, and the channel list and permissions once', async () => {
    const { run, activity, chat, rbac } = setup();
    await run();
    expect(activity.cardSources).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      null,
      expect.objectContaining({
        now: NOW,
        channels: expect.any(Function),
        permissions: expect.any(Promise),
      }),
    );
    expect(chat.getChannels).toHaveBeenCalledTimes(1);
    expect(rbac.getEffectivePermissions).toHaveBeenCalledTimes(1);
  });

  it('offers no AI words to a member without ai:use', async () => {
    const { run, nudges, rbac } = setup();
    rbac.getEffectivePermissions.mockResolvedValue([]);
    await run();
    expect(nudges.card.mock.calls[0][0]).toEqual(
      expect.objectContaining({ aiUse: false }),
    );
  });

  it('calls getStudyStanding instead of getStanding when study is enabled', async () => {
    const { run, standing } = setup();
    await run();
    expect(standing.getStudyStanding).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      null,
      { now: NOW },
    );
    expect(standing.getStanding).not.toHaveBeenCalled();
  });

  it('deduplicates readOncePerRequest across card fan-out in a sealed POST and resumes direct reads in nudges.card', async () => {
    const memberDbRead = jest.fn().mockResolvedValue({
      user_id: 'user-1',
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
    });
    const roleDbRead = jest
      .fn<Promise<{ id: string; permissions: string[] }[]>, []>()
      .mockResolvedValue([{ id: 'role-1', permissions: ['ai:use'] }]);
    const readMember = () =>
      readOncePerRequest('members:user-1:chapter-1', memberDbRead);
    const readRoles = () =>
      readOncePerRequest('roles:chapter-1:role-1', roleDbRead);

    const pointsService = {
      getActiveSemesterSince: jest.fn(),
      getLeaderboard: jest.fn(),
    };
    const serviceEntryService = {
      findByChapterFiltered: jest.fn(),
    };
    const studyService = {
      listSessionsStartedSince: jest.fn().mockResolvedValue([]),
    };
    const eventService = {
      findByChapter: jest.fn(),
    };
    const rbacForStanding = {
      getAlumniRoleId: jest.fn(),
    };
    const goalService = {
      goalsForMember: jest
        .fn()
        .mockResolvedValue({ points: null, service: null, study: 600 }),
    };
    const memberRepo = {
      findByUserAndChapter: jest.fn(() => readMember()),
    };
    const attendanceRepo = {
      findByUserForEvents: jest.fn(),
    };
    const excuseRepo = {
      findPendingEventIdsByUser: jest.fn(),
    };
    const realStanding = new ActivityStandingService(
      pointsService as never,
      serviceEntryService as never,
      studyService as never,
      eventService as never,
      rbacForStanding as never,
      goalService as never,
      memberRepo as never,
      attendanceRepo as never,
      excuseRepo as never,
    );

    const rbac = {
      getEffectivePermissions: jest.fn(async () => {
        await readMember();
        const roles = await readRoles();
        return roles[0].permissions;
      }),
    };
    const activity = {
      cardSources: jest.fn(async () => {
        await readMember();
        await readRoles();
        return {
          coming_up: [],
          cards: [],
          task_confirmations: [],
          hours_approvals: [],
        };
      }),
    };
    const chat = {
      getChannels: jest.fn(async () => {
        await readMember();
        await readRoles();
        return [];
      }),
      getUnreadCounts: jest.fn().mockResolvedValue([]),
      getLatestMessages: jest.fn().mockResolvedValue([]),
    };
    const meetings = {
      listPostedSince: jest.fn(async () => {
        await readMember();
        return [];
      }),
    };
    const nudges = {
      card: jest.fn(async (_input: { items: { kind: string }[] }) => {
        // Post-fan-out writes and reads must bypass the shared scope.
        await readMember();
        await readMember();
        return { card: null, tray: [] };
      }),
    };

    const service = new ActivityCardService(
      activity as unknown as ActivityService,
      realStanding,
      chat as unknown as ChatService,
      meetings as unknown as MeetingService,
      nudges as unknown as MemberNudgeService,
      rbac as unknown as RbacService,
    );

    await runWithRequestReads('POST', async () => {
      // Simulate RequestReadsInterceptor sealing the POST request store.
      sealRequestReadsForWrites();
      await service.card({
        chapterId: 'chapter-1',
        userId: 'user-1',
        enabledModules: null,
        timeZone: 'America/New_York',
        now: NOW,
      });
    });

    // 1 member read during the 5-way fan-out + 2 direct reads inside nudges.card.
    expect(memberDbRead).toHaveBeenCalledTimes(3);
    // 1 role read shared across rbac, activity.cardSources, and chat.getChannels.
    expect(roleDbRead).toHaveBeenCalledTimes(1);
    // Discarded standing queries are never executed.
    expect(pointsService.getActiveSemesterSince).not.toHaveBeenCalled();
    expect(pointsService.getLeaderboard).not.toHaveBeenCalled();
    expect(eventService.findByChapter).not.toHaveBeenCalled();
    expect(attendanceRepo.findByUserForEvents).not.toHaveBeenCalled();
    expect(excuseRepo.findPendingEventIdsByUser).not.toHaveBeenCalled();
    expect(rbacForStanding.getAlumniRoleId).not.toHaveBeenCalled();
    expect(serviceEntryService.findByChapterFiltered).not.toHaveBeenCalled();
    // Study standing still emits the study_behind item.
    const [nudgeInput] = nudges.card.mock.calls[0];
    expect(nudgeInput.items.map((item) => item.kind)).toContain('study_behind');
  });

  it('produces identical card items to the old getStanding path across normal, disabled, and failing study fixtures', async () => {
    const reportSpy = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);

    try {
      const runPair = async (fixture: {
        modules?: Record<string, boolean> | null;
        sessions?: {
          id: string;
          status: string;
          total_foreground_minutes: number;
        }[];
        studyGoal?: number | null;
        goalsFail?: boolean;
        studyFails?: boolean;
      }) => {
        const makeStanding = () =>
          new ActivityStandingService(
            {
              getActiveSemesterSince: jest.fn().mockResolvedValue(null),
              getLeaderboard: jest.fn().mockResolvedValue([]),
            } as never,
            {
              findByChapterFiltered: jest.fn().mockResolvedValue([]),
            } as never,
            {
              listSessionsStartedSince: fixture.studyFails
                ? jest.fn().mockRejectedValue(new Error('study db down'))
                : jest.fn().mockResolvedValue(fixture.sessions ?? []),
            } as never,
            {
              findByChapter: jest.fn().mockResolvedValue([]),
            } as never,
            {
              getAlumniRoleId: jest.fn().mockResolvedValue(null),
            } as never,
            {
              goalsForMember: fixture.goalsFail
                ? jest.fn().mockRejectedValue(new Error('goals db down'))
                : jest.fn().mockResolvedValue({
                    points: 40,
                    service: 600,
                    study: fixture.studyGoal ?? null,
                  }),
            } as never,
            {
              findByUserAndChapter: jest.fn().mockResolvedValue({
                user_id: 'user-1',
                chapter_id: 'chapter-1',
                role_ids: ['role-1'],
              }),
            } as never,
            {
              findByUserForEvents: jest.fn().mockResolvedValue([]),
            } as never,
            {
              findPendingEventIdsByUser: jest.fn().mockResolvedValue([]),
            } as never,
          );

        const runWith = async (standingArg: ActivityStandingService) => {
          const base = setup({
            modules: fixture.modules ?? undefined,
          });
          const service = new ActivityCardService(
            base.activity as unknown as ActivityService,
            standingArg,
            base.chat as unknown as ChatService,
            base.meetings as unknown as MeetingService,
            base.nudges as unknown as MemberNudgeService,
            base.rbac as unknown as RbacService,
          );
          await service.card({
            chapterId: 'chapter-1',
            userId: 'user-1',
            enabledModules: fixture.modules ?? null,
            timeZone: 'America/New_York',
            now: NOW,
          });
          const [nudgeInput] = base.nudges.card.mock.calls[0] as [
            { items: unknown[] },
          ];
          return nudgeInput.items;
        };

        const oldStanding = makeStanding();
        const oldPathAdapter = {
          getStudyStanding: async (
            chapterId: string,
            userId: string,
            enabledModules: Record<string, boolean> | null,
            options?: { weekStart?: Date; now?: Date },
          ) => {
            const full = await oldStanding.getStanding(
              chapterId,
              userId,
              enabledModules,
              options,
            );
            return full.study;
          },
        } as unknown as ActivityStandingService;

        const oldItems = await runWith(oldPathAdapter);
        reportSpy.mockClear();
        const newItems = await runWith(makeStanding());
        return { oldItems, newItems };
      };

      // Normal fixture: behind on weekly study goal.
      const normal = await runPair({
        sessions: [
          { id: 's1', status: 'COMPLETED', total_foreground_minutes: 60 },
        ],
        studyGoal: 600,
      });
      expect(normal.newItems).toEqual(normal.oldItems);
      expect(
        (normal.newItems as { kind: string }[]).map((item) => item.kind),
      ).toContain('study_behind');

      // Hours module off: study standing is null in both paths.
      const hoursOff = await runPair({
        modules: { hours: false },
        sessions: [],
        studyGoal: 600,
      });
      expect(hoursOff.newItems).toEqual(hoursOff.oldItems);
      expect(
        (hoursOff.newItems as { kind: string }[]).map((item) => item.kind),
      ).not.toContain('study_behind');

      // Goal read fails: degrades to goal_minutes: null in both paths.
      const goalsFail = await runPair({
        sessions: [],
        goalsFail: true,
      });
      expect(goalsFail.newItems).toEqual(goalsFail.oldItems);

      // Study read fails: both paths omit study_behind and report activity-standing:study.
      const studyFails = await runPair({
        studyGoal: 600,
        studyFails: true,
      });
      expect(studyFails.newItems).toEqual(studyFails.oldItems);
      expect(
        (studyFails.newItems as { kind: string }[]).map((item) => item.kind),
      ).not.toContain('study_behind');
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'error',
          site: 'activity-standing:study',
        }),
      );
      expect(reportSpy).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-card-standing' }),
      );
    } finally {
      reportSpy.mockRestore();
    }
  });
});
