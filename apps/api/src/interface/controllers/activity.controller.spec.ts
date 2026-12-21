import { BadRequestException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { ActivityController } from './activity.controller';
import { ActivityService } from '../../application/services/activity.service';
import { ActivityStandingService } from '../../application/services/activity-standing.service';
import { ActivityRecapService } from '../../application/services/activity-recap.service';
import { ActivityGivenService } from '../../application/services/activity-given.service';
import { ActivityLinkService } from '../../application/services/activity-link.service';
import { ActivityNeedsYouService } from '../../application/services/activity-needs-you.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SUBSCRIPTION_FREE_TIER_KEY } from '../decorators/subscription.decorator';
import { TENANT_KINDS_KEY } from '../decorators/tenant-kinds.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MarkActivityReadDto } from '../dtos/activity.dto';

describe('ActivityController', () => {
  let controller: ActivityController;
  const activityService = {
    getActivity: jest.fn(),
    markRead: jest.fn(),
    startUnread: jest.fn(),
  };
  const standingService = {
    getStanding: jest.fn(),
    listRequiredEvents: jest.fn(),
  };
  const recapService = { getRecap: jest.fn() };
  const givenService = { getGiven: jest.fn() };
  const needsYouService = { getNeedsYou: jest.fn() };
  const linkService = {
    listForChannel: jest.fn().mockResolvedValue([]),
    setState: jest.fn(),
    clearState: jest.fn(),
    setRemoved: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [ActivityController],
      providers: [
        { provide: ActivityService, useValue: activityService },
        { provide: ActivityLinkService, useValue: linkService },
        { provide: ActivityStandingService, useValue: standingService },
        { provide: ActivityRecapService, useValue: recapService },
        { provide: ActivityGivenService, useValue: givenService },
        { provide: ActivityNeedsYouService, useValue: needsYouService },
      ],
    }).compile();
    controller = module.get(ActivityController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('runs the full guard chain, in order, behind members:view', () => {
    // The read returns chapter data, so a missing guard here is a leak, and
    // each guard reads what the one before it set.
    expect(Reflect.getMetadata(GUARDS_METADATA, ActivityController)).toEqual([
      SupabaseAuthGuard,
      ChapterGuard,
      PermissionsGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ActivityController)).toEqual([
      SystemPermissions.MEMBERS_VIEW,
    ]);
  });

  it('hands the service the chapter, the caller and the chapter’s module toggles', async () => {
    const view = { needs_you_count: 0 };
    activityService.getActivity.mockResolvedValue(view);
    const enabledModules = { polls: false };

    const result = await controller.getActivity(
      'chapter-1',
      'user-1',
      enabledModules,
      {},
    );

    // The toggles are what keeps a switched-off module out of the page, so
    // they must reach the service as the guard read them, not as `null`.
    expect(activityService.getActivity).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      enabledModules,
      {
        weekStart: undefined,
        now: expect.any(Date),
        minutes: false,
        extensions: false,
      },
    );
    expect(result).toBe(view);
  });

  it('hands the service the week the client named', async () => {
    activityService.getActivity.mockResolvedValue({ needs_you_count: 0 });
    const weekStart = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

    await controller.getActivity('chapter-1', 'user-1', null, {
      week_start: weekStart.toISOString(),
    });

    expect(activityService.getActivity).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      null,
      { weekStart, now: expect.any(Date), minutes: false, extensions: false },
    );
  });

  it('does not refuse a week start from a wrong clock: the page still loads', async () => {
    // Every Activity read carries the device's own week, so a refusal here
    // would cost a phone with a wrong clock its whole list and its tab
    // badge. The service counts the default week for a start out of range.
    activityService.getActivity.mockResolvedValue({ needs_you_count: 0 });
    const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

    await controller.getActivity('chapter-1', 'user-1', null, {
      week_start: yearAgo.toISOString(),
    });

    expect(activityService.getActivity).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      null,
      {
        weekStart: yearAgo,
        now: expect.any(Date),
        minutes: false,
        extensions: false,
      },
    );
  });

  it('asks the service for the Minutes run only when the client draws it (#5949)', async () => {
    activityService.getActivity.mockResolvedValue({ needs_you_count: 0 });

    await controller.getActivity('chapter-1', 'user-1', null, {
      minutes: 'true',
      // And the requests for more time (#6096), the same way.
      extensions: 'true',
    });

    expect(activityService.getActivity).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      null,
      {
        weekStart: undefined,
        now: expect.any(Date),
        minutes: true,
        extensions: true,
      },
    );
  });

  describe('needs you (#8301)', () => {
    it('hands the service the caller, the toggles and the time', async () => {
      const view = { asks: [], reminders: [] };
      needsYouService.getNeedsYou.mockResolvedValue(view);
      const enabledModules = { polls: false };

      expect(
        await controller.getNeedsYou('chapter-1', 'user-1', enabledModules),
      ).toBe(view);
      expect(needsYouService.getNeedsYou).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        enabledModules,
        expect.any(Date),
      );
    });

    it('serves a council and the free tier, and lets both hide a row', () => {
      const { getNeedsYou, snooze, unsnooze } = ActivityController.prototype;
      for (const route of [getNeedsYou, snooze, unsnooze]) {
        expect(Reflect.getMetadata(TENANT_KINDS_KEY, route)).toEqual([
          'chapter',
          'council',
        ]);
        expect(Reflect.getMetadata(SUBSCRIPTION_FREE_TIER_KEY, route)).toBe(
          true,
        );
      }
    });
  });

  describe('given', () => {
    it('hands the service the chapter, the caller, the toggles and the week', async () => {
      const given = { open: { items: [], total: 0, overdue: 0 } };
      givenService.getGiven.mockResolvedValue(given);
      const weekStart = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const enabledModules = { tasks: true };

      const result = await controller.getGiven(
        'chapter-1',
        'user-1',
        enabledModules,
        { week_start: weekStart.toISOString() },
      );

      expect(givenService.getGiven).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        enabledModules,
        { weekStart },
      );
      expect(result).toBe(given);
    });

    it('counts from last Sunday when the client names no week', async () => {
      givenService.getGiven.mockResolvedValue({});
      await controller.getGiven('chapter-1', 'user-1', null, {});
      const { weekStart } = givenService.getGiven.mock.calls[0][3] as {
        weekStart: Date;
      };
      expect(weekStart.getUTCDay()).toBe(0);
      expect(weekStart.getUTCHours()).toBe(0);
    });

    it('refuses a week outside the standing’s bounds', async () => {
      await expect(
        controller.getGiven('chapter-1', 'user-1', null, {
          week_start: '2020-01-01T00:00:00.000Z',
        }),
      ).rejects.toThrow('week_start must be between');
      expect(givenService.getGiven).not.toHaveBeenCalled();
    });
  });

  describe('required events', () => {
    it('hands the service the chapter, the caller, the toggles and the time', async () => {
      const rows = [
        { event: { id: 'event-1' }, status: null, marked_by: null },
      ];
      standingService.listRequiredEvents.mockResolvedValue(rows);
      const enabledModules = { events: true };

      const result = await controller.listRequiredEvents(
        'chapter-1',
        'user-1',
        enabledModules,
      );

      expect(standingService.listRequiredEvents).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        enabledModules,
        expect.any(Date),
      );
      expect(result).toBe(rows);
    });
  });

  describe('standing', () => {
    it('hands the service the chapter, the caller, the toggles and the week', async () => {
      const standing = { unavailable: [] };
      standingService.getStanding.mockResolvedValue(standing);
      const weekStart = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const enabledModules = { hours: false };

      const result = await controller.getStanding(
        'chapter-1',
        'user-1',
        enabledModules,
        { week_start: weekStart.toISOString() },
      );

      expect(standingService.getStanding).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        enabledModules,
        { weekStart, now: expect.any(Date) },
      );
      expect(result).toBe(standing);
    });

    it('refuses a week start that would widen "this week"', async () => {
      const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

      await expect(
        controller.getStanding('chapter-1', 'user-1', null, {
          week_start: yearAgo.toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(standingService.getStanding).not.toHaveBeenCalled();
    });
  });

  describe('archive (retired)', () => {
    it('answers empty for the builds still in the stores', () => {
      expect(controller.getArchive()).toEqual({
        events: [],
        tasks: [],
        polls: [],
        unavailable: [],
      });
    });
  });

  describe('recap (#4983)', () => {
    it('hands the service the chapter, the caller, the toggles and the week', async () => {
      const recap = { unavailable: [] };
      recapService.getRecap.mockResolvedValue(recap);
      const weekStart = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const enabledModules = { tasks: false };

      const lastWeekStart = new Date(
        weekStart.getTime() - 167 * 60 * 60 * 1000,
      );

      const result = await controller.getRecap(
        'chapter-1',
        'user-1',
        enabledModules,
        {
          week_start: weekStart.toISOString(),
          last_week_start: lastWeekStart.toISOString(),
          first_day: '2026-11-08',
        },
      );

      expect(recapService.getRecap).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        enabledModules,
        {
          weekStart,
          lastWeekStart,
          firstDay: '2026-11-08',
          now: expect.any(Date),
        },
      );
      expect(result).toBe(recap);
    });

    it('refuses a week start that would reach past last week', async () => {
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      await expect(
        controller.getRecap('chapter-1', 'user-1', null, {
          week_start: monthAgo.toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(recapService.getRecap).not.toHaveBeenCalled();
    });
  });

  describe('links (#3897)', () => {
    const LINK = '0a000000-0000-4000-8000-000000000390';

    it('sets and clears the caller’s own state, open to any member', async () => {
      // Only the class's members:view: a member's Done or Hide needs no more.
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.setLinkState),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.clearLinkState),
      ).toBeUndefined();

      await controller.setLinkState('chapter-1', 'user-1', LINK, {
        state: 'done',
      });
      await controller.clearLinkState('chapter-1', 'user-1', LINK);

      expect(linkService.setState).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        LINK,
        'done',
      );
      expect(linkService.clearState).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        LINK,
      );
    });

    it('lists one channel’s links for the caller, open to any member (#5809)', async () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.listChannelLinks),
      ).toBeUndefined();

      await controller.listChannelLinks('chapter-1', 'user-1', {
        channel_id: 'channel-1',
      });

      expect(linkService.listForChannel).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        'channel-1',
      );
    });

    it('gates remove and restore on channels:manage', async () => {
      for (const handler of [controller.removeLink, controller.restoreLink]) {
        expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
          SystemPermissions.CHANNELS_MANAGE,
        ]);
      }

      await controller.removeLink('chapter-1', 'user-1', LINK);
      await controller.restoreLink('chapter-1', LINK);

      expect(linkService.setRemoved).toHaveBeenNthCalledWith(
        1,
        'chapter-1',
        LINK,
        'user-1',
      );
      expect(linkService.setRemoved).toHaveBeenNthCalledWith(
        2,
        'chapter-1',
        LINK,
        null,
      );
    });
  });

  describe('reads (#4173)', () => {
    const ITEM = '0a000000-0000-4000-8000-000000004173';
    const errorsOf = async (body: unknown) =>
      (await validate(plainToInstance(MarkActivityReadDto, body))).map(
        (error) => error.property,
      );

    it('records the caller’s own opens, open to any member', async () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.markRead),
      ).toBeUndefined();

      await controller.markRead('chapter-1', 'user-1', {
        items: [{ kind: 'poll', item_id: ITEM }],
      });

      expect(activityService.markRead).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        [{ kind: 'poll', item_id: ITEM }],
      );
    });

    it('begins the caller’s own dots, open to any member', async () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.startUnread),
      ).toBeUndefined();

      await controller.startUnread('chapter-1', 'user-1');

      expect(activityService.startUnread).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
      );
    });

    it('takes 1 to 100 items, each a known kind and a uuid', async () => {
      await expect(
        errorsOf({ items: [{ kind: 'link', item_id: ITEM }] }),
      ).resolves.toEqual([]);
      await expect(errorsOf({ items: [] })).resolves.toEqual(['items']);
      await expect(
        errorsOf({
          items: Array.from({ length: 101 }, () => ({
            kind: 'task',
            item_id: ITEM,
          })),
        }),
      ).resolves.toEqual(['items']);
      // A file is never unread (it is only ever the caller's own).
      await expect(
        errorsOf({ items: [{ kind: 'file', item_id: ITEM }] }),
      ).resolves.toEqual(['items']);
      await expect(
        errorsOf({ items: [{ kind: 'task', item_id: 'not-a-uuid' }] }),
      ).resolves.toEqual(['items']);
    });
  });
});
