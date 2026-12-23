import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import { SystemPermissions } from '#domain/constants/permissions';
import { Event } from '#domain/entities/event.entity';
import type { EventType } from '#domain/entities/event-type.entity';
import { EventSeriesService } from './event-series.service';
import {
  baseEvent,
  createEventServiceFixture,
  type EventServiceFixture,
} from '#test/helpers/event-service.fixture';

describe('EventService', () => {
  let service: EventServiceFixture['service'];
  let mockEventRepo: EventServiceFixture['mockEventRepo'];
  let mockMemberRepo: EventServiceFixture['mockMemberRepo'];
  let mockRbacService: EventServiceFixture['mockRbacService'];
  let mockEventTypeRepo: EventServiceFixture['mockEventTypeRepo'];
  let mockScreenRepo: EventServiceFixture['mockScreenRepo'];
  let mockChatService: EventServiceFixture['mockChatService'];
  let mockNotificationService: EventServiceFixture['mockNotificationService'];

  beforeEach(async () => {
    ({
      service,
      mockEventRepo,
      mockMemberRepo,
      mockRbacService,
      mockEventTypeRepo,
      mockScreenRepo,
      mockChatService,
      mockNotificationService,
    } = await createEventServiceFixture());
  });

  // #7000: the event read says who takes attendance and decides excuses,
  // from the rule the routes refuse by, so no client copies it.
  describe('organizerPowers', () => {
    const member = { user_id: 'creator-1', role_ids: [] };
    const asCreator = { ...baseEvent, created_by: 'creator-1' };

    it('lets an officer who can edit events do both', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      await expect(
        service.organizerPowers(baseEvent, 'ch-1', 'officer-1'),
      ).resolves.toEqual({
        can_take_attendance: true,
        can_decide_excuses: true,
      });
    });

    it('lets the creator take a no-points event, without reading the holders', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        service.organizerPowers(
          { ...asCreator, point_value: 0 },
          'ch-1',
          'creator-1',
        ),
      ).resolves.toEqual({
        can_take_attendance: true,
        can_decide_excuses: true,
      });
      expect(
        mockRbacService.findUserIdsWithAnyPermissions,
      ).not.toHaveBeenCalled();
    });

    it('keeps the creator off a points event while an officer can take it', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        service.organizerPowers(asCreator, 'ch-1', 'creator-1'),
      ).resolves.toEqual({
        can_take_attendance: false,
        can_decide_excuses: true,
      });
    });

    it('lets the creator take a points event when nobody can edit events (Paul, 2026-12-02)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbacService.findUserIdsWithAnyPermissions.mockResolvedValue([]);
      await expect(
        service.organizerPowers(asCreator, 'ch-1', 'creator-1'),
      ).resolves.toEqual({
        can_take_attendance: true,
        can_decide_excuses: true,
      });
    });

    // #8758: a mark at one of these is an hour of study, so it is held to the
    // same rule as points.
    describe('an event whose type counts study hours', () => {
      const studyEvent = {
        ...asCreator,
        point_value: 0,
        event_type_id: 'type-study',
      };
      beforeEach(() => {
        mockEventTypeRepo.findById.mockImplementation(
          async (id: string, chapterId: string) =>
            ({
              id,
              chapter_id: chapterId,
              name: 'Study',
              counts_study_hours: true,
            }) as EventType,
        );
      });

      it('keeps its creator from taking it, points or none', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
        await expect(
          service.organizerPowers(studyEvent, 'ch-1', 'creator-1'),
        ).resolves.toEqual({
          can_take_attendance: false,
          can_decide_excuses: true,
        });
      });

      it('is its creator’s like any other while the chapter has Hours off', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
        await expect(
          service.organizerPowers(studyEvent, 'ch-1', 'creator-1', {
            hours: false,
          }),
        ).resolves.toEqual({
          can_take_attendance: true,
          can_decide_excuses: true,
        });
      });

      it('lets whoever manages study hours take it, and decides no excuses', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          user_id: 'chair-1',
          role_ids: [],
        });
        mockRbacService.memberHasAnyPermission.mockImplementation(
          async (_chapterId: string, _userId: string, wanted: string[]) =>
            wanted.includes(SystemPermissions.STUDY_HOURS_MANAGE),
        );
        await expect(
          service.organizerPowers(studyEvent, 'ch-1', 'chair-1'),
        ).resolves.toEqual({
          can_take_attendance: true,
          can_decide_excuses: false,
        });
      });
    });

    it('gives anyone else neither', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({
        user_id: 'member-1',
        role_ids: [],
      });
      await expect(
        service.organizerPowers(asCreator, 'ch-1', 'member-1'),
      ).resolves.toEqual({
        can_take_attendance: false,
        can_decide_excuses: false,
      });
    });

    it('answers no to both rather than failing the event read when a lookup fails', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      mockRbacService.memberHasAnyPermission.mockRejectedValue(
        new Error('timeout'),
      );
      await expect(
        service.organizerPowers(baseEvent, 'ch-1', 'officer-1'),
      ).resolves.toEqual({
        can_take_attendance: false,
        can_decide_excuses: false,
      });
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'event-organizer-powers-read' }),
      );
      report.mockRestore();
    });

    it('takes no attendance on a calendar-only event, even for an officer', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      await expect(
        service.organizerPowers(
          { ...baseEvent, calendar_only: true },
          'ch-1',
          'officer-1',
        ),
      ).resolves.toEqual({
        can_take_attendance: false,
        can_decide_excuses: true,
      });
    });
  });

  // #4808: the reads tell web when a check-in without the code is refused.
  describe('checkInNeedsCode', () => {
    // baseEvent: 18:00–19:00 UTC, check-in opens 10 minutes before.
    const during = new Date('2026-02-26T18:30:00.000Z');
    const liveScreen = {
      event_id: 'evt-1',
      reported_by: 'officer-1',
      chapter_id: 'ch-1',
      lat: null,
      lng: null,
      accuracy_m: null,
      located_at: null,
      shown_at: during.toISOString(),
      expires_at: '2026-02-26T19:15:00.000Z',
    };

    it('says the code is needed while a screen is live, and not before', async () => {
      await expect(
        service.checkInNeedsCode(baseEvent, 'user-1', during),
      ).resolves.toBe(false);
      mockScreenRepo.findLive.mockResolvedValue([liveScreen]);
      await expect(
        service.checkInNeedsCode(baseEvent, 'user-1', during),
      ).resolves.toBe(true);
      expect(mockScreenRepo.findLive).toHaveBeenLastCalledWith(
        'evt-1',
        'ch-1',
        during.toISOString(),
      );
    });

    it('says no to the officer whose own screen is live (2026-11-17)', async () => {
      mockScreenRepo.findLive.mockResolvedValue([liveScreen]);
      await expect(
        service.checkInNeedsCode(baseEvent, 'officer-1', during),
      ).resolves.toBe(false);
      // Another officer who isn't hosting still needs the code.
      await expect(
        service.checkInNeedsCode(baseEvent, 'officer-2', during),
      ).resolves.toBe(true);
    });

    it('reads no screens outside the check-in window', async () => {
      mockScreenRepo.findLive.mockResolvedValue([liveScreen]);
      for (const at of [
        '2026-02-26T17:40:00.000Z', // before it opens
        '2026-02-27T12:00:00.000Z', // the next day
      ]) {
        await expect(
          service.checkInNeedsCode(baseEvent, 'user-1', new Date(at)),
        ).resolves.toBe(false);
      }
      expect(mockScreenRepo.findLive).not.toHaveBeenCalled();
    });

    it('says no, and reports it, when the screens cannot be read', async () => {
      mockScreenRepo.findLive.mockRejectedValue(new Error('db down'));
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.checkInNeedsCode(baseEvent, 'user-1', during),
      ).resolves.toBe(false);
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'event-check-in-screen-read' }),
      );
      reported.mockRestore();
    });
  });

  it('should find event by id', async () => {
    mockEventRepo.findById.mockResolvedValue(baseEvent);

    const result = await service.findById('evt-1', 'ch-1');

    expect(mockEventRepo.findById).toHaveBeenCalledWith('evt-1', 'ch-1');
    expect(result).toEqual(baseEvent);
  });

  it('should throw NotFoundException when event not found', async () => {
    mockEventRepo.findById.mockResolvedValue(null);

    await expect(service.findById('evt-1', 'ch-1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.findById('evt-1', 'ch-1')).rejects.toThrow(
      'Event not found',
    );
  });

  it('should list events by chapter', async () => {
    mockEventRepo.findByChapter.mockResolvedValue([baseEvent]);

    const result = await service.findByChapter('ch-1');

    // No window: the events list reads the whole calendar, as before.
    expect(mockEventRepo.findByChapter).toHaveBeenCalledWith('ch-1', undefined);
    expect(result).toEqual([baseEvent]);
  });

  // Role-targeted read visibility (#1463): a role-targeted event is invisible
  // to a viewer without an intersecting role. No `viewerId` (internal callers
  // like `update`/`delete`) must skip filtering entirely — those routes are
  // already gated on a stronger management permission.
  describe('role-targeted read visibility', () => {
    const targetedEvent: Event = {
      ...baseEvent,
      id: 'evt-targeted',
      required_role_ids: ['role-officer'],
      others_invited: false,
    };

    describe('visibleToAll', () => {
      const viewer = (permissions: string[], role_ids: string[] = []) => ({
        permissions: new Set(permissions),
        role_ids,
        user_id: null,
      });

      it('keeps an event only when every viewer could read it, by the list’s rule', async () => {
        mockEventRepo.findByIds.mockResolvedValue([baseEvent, targetedEvent]);
        const ids = [baseEvent.id, targetedEvent.id, 'evt-gone'];

        // An officer by role and a holder of `events:update` both read the
        // targeted event; a plain member does not.
        await expect(
          service.visibleToAll(ids, 'ch-1', [
            viewer([], ['role-officer']),
            viewer(['events:update']),
            viewer(['*']),
          ]),
        ).resolves.toEqual(new Set([baseEvent.id, targetedEvent.id]));
        await expect(
          service.visibleToAll(ids, 'ch-1', [
            viewer([], ['role-officer']),
            viewer(['members:view'], ['role-member']),
          ]),
        ).resolves.toEqual(new Set([baseEvent.id]));
        // One read however many viewers, scoped to the chapter.
        expect(mockEventRepo.findByIds).toHaveBeenLastCalledWith(ids, 'ch-1');
        expect(mockRbacService.memberHasAnyPermission).not.toHaveBeenCalled();
      });

      it('reads nothing for no ids', async () => {
        await expect(service.visibleToAll([], 'ch-1', [])).resolves.toEqual(
          new Set(),
        );
        expect(mockEventRepo.findByIds).not.toHaveBeenCalled();
      });
    });

    describe('visibleToEach (#7974)', () => {
      it('says which events each viewer could read, from one read', async () => {
        mockEventRepo.findByIds.mockResolvedValue([baseEvent, targetedEvent]);
        const viewer = (user_id: string, role_ids: string[]) => ({
          permissions: new Set<string>(),
          role_ids,
          user_id,
        });
        const seen = await service.visibleToEach(
          [baseEvent.id, targetedEvent.id, targetedEvent.id],
          'ch-1',
          [viewer('officer', ['role-officer']), viewer('member', [])],
        );
        expect(seen).toEqual(
          new Map([
            ['officer', new Set([baseEvent.id, targetedEvent.id])],
            ['member', new Set([baseEvent.id])],
          ]),
        );
        expect(mockEventRepo.findByIds).toHaveBeenCalledTimes(1);
        expect(mockEventRepo.findByIds).toHaveBeenCalledWith(
          [baseEvent.id, targetedEvent.id],
          'ch-1',
        );
      });
    });

    describe('activityReads', () => {
      const WINDOWS = {
        invited: {
          endsAfter: '2026-11-10T00:00:00.000Z',
          startsBefore: '2026-11-25T00:00:00.000Z',
        },
        made: { endsAfter: '2026-11-11T00:00:00.000Z', limit: 200 },
        ended: null,
      };
      const attendanceOn = (eventId: string) => ({
        id: `att-${eventId}`,
        event_id: eventId,
        user_id: 'user-1',
        status: 'PRESENT',
        check_in_time: '2026-11-11T18:00:00.000Z',
      });
      const readsOf = (events: (typeof baseEvent)[]) => ({
        invited: events,
        made: events,
        ended: events,
        alumni_role_id: 'role-alumni',
        attendance: events.map((event) => attendanceOn(event.id)),
      });

      it('reads once, as the caller, on the windows asked', async () => {
        mockEventRepo.readActivityEvents.mockResolvedValue(
          readsOf([baseEvent]) as never,
        );

        const result = await service.activityReads('ch-1', 'user-1', WINDOWS);

        expect(mockEventRepo.readActivityEvents).toHaveBeenCalledTimes(1);
        expect(mockEventRepo.readActivityEvents).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
          WINDOWS,
        );
        expect(result).toEqual(readsOf([baseEvent]));
      });

      it('drops an event that leaves the caller out from every list, and their attendance on it: making it grants no read of it', async () => {
        mockEventRepo.readActivityEvents.mockResolvedValue(
          readsOf([baseEvent, targetedEvent]) as never,
        );
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-member'],
        });

        const result = await service.activityReads('ch-1', 'user-1', WINDOWS);

        expect(result.invited).toEqual([baseEvent]);
        expect(result.made).toEqual([baseEvent]);
        expect(result.ended).toEqual([baseEvent]);
        expect(result.attendance.map((row) => row.event_id)).toEqual([
          baseEvent.id,
        ]);
        expect(result.alumni_role_id).toBe('role-alumni');
      });

      it('keeps it for a caller holding events:update', async () => {
        mockEventRepo.readActivityEvents.mockResolvedValue(
          readsOf([targetedEvent]) as never,
        );
        mockRbacService.memberHasAnyPermission.mockResolvedValue(true);

        const result = await service.activityReads('ch-1', 'user-1', WINDOWS);

        expect(result.made).toEqual([targetedEvent]);
        expect(result.attendance).toHaveLength(1);
      });
    });

    describe('findByChapter', () => {
      it('omits nothing when no viewerId is supplied (internal callers)', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([
          baseEvent,
          targetedEvent,
        ]);

        const result = await service.findByChapter('ch-1');

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(result).toEqual([baseEvent, targetedEvent]);
      });

      it('drops a role-targeted event for a viewer without a matching role', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([
          baseEvent,
          targetedEvent,
        ]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-member'],
        });

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([baseEvent]);
      });

      it('keeps a role-targeted event for a viewer with a matching role', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([targetedEvent]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-officer'],
        });

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([targetedEvent]);
      });

      it('drops a role-targeted event when the viewer is not a chapter member', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([targetedEvent]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([]);
      });

      // Attendance by role: "required for officers, optional for everyone
      // else" names a role without hiding the event from anyone.
      it('keeps an event required for one role when everyone else is invited', async () => {
        const mixed: Event = {
          ...baseEvent,
          id: 'evt-mixed',
          required_role_ids: ['role-officer'],
          others_invited: true,
        };
        mockEventRepo.findByChapter.mockResolvedValue([mixed]);

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([mixed]);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });

      it('drops an event for a viewer whose only role is not invited', async () => {
        const excluding: Event = {
          ...baseEvent,
          id: 'evt-excluding',
          excluded_role_ids: ['role-new-member'],
        };
        mockEventRepo.findByChapter.mockResolvedValue([baseEvent, excluding]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-new-member'],
        });

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([baseEvent]);
      });

      it('treats an empty required_role_ids array as untargeted', async () => {
        const emptyArrayEvent: Event = {
          ...baseEvent,
          id: 'evt-empty',
          required_role_ids: [],
        };
        mockEventRepo.findByChapter.mockResolvedValue([emptyArrayEvent]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: [],
        });

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([emptyArrayEvent]);
      });

      it('keeps a role-targeted event for a viewer holding events:update, regardless of role', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([targetedEvent]);
        mockRbacService.memberHasAnyPermission.mockResolvedValue(true);

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([targetedEvent]);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(mockRbacService.memberHasAnyPermission).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
          expect.arrayContaining(['events:update']),
        );
      });

      it('skips the permission and member lookups when nothing is role-targeted', async () => {
        mockEventRepo.findByChapter.mockResolvedValue([baseEvent]);

        const result = await service.findByChapter('ch-1', 'user-1');

        expect(result).toEqual([baseEvent]);
        expect(mockRbacService.memberHasAnyPermission).not.toHaveBeenCalled();
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });
    });

    describe('findById', () => {
      it('returns the event when no viewerId is supplied (internal callers)', async () => {
        mockEventRepo.findById.mockResolvedValue(targetedEvent);

        const result = await service.findById('evt-targeted', 'ch-1');

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(result).toEqual(targetedEvent);
      });

      it('404s a role-targeted event for a viewer without a matching role', async () => {
        mockEventRepo.findById.mockResolvedValue(targetedEvent);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-member'],
        });

        await expect(
          service.findById('evt-targeted', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundException);
      });

      it('returns a role-targeted event for a viewer with a matching role', async () => {
        mockEventRepo.findById.mockResolvedValue(targetedEvent);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          role_ids: ['role-officer'],
        });

        const result = await service.findById('evt-targeted', 'ch-1', 'user-1');

        expect(result).toEqual(targetedEvent);
      });

      it('returns an untargeted event to any viewer without a member lookup', async () => {
        mockEventRepo.findById.mockResolvedValue(baseEvent);

        const result = await service.findById('evt-1', 'ch-1', 'user-1');

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(result).toEqual(baseEvent);
      });

      it('treats an empty required_role_ids array as untargeted', async () => {
        const emptyArrayEvent: Event = {
          ...baseEvent,
          id: 'evt-empty',
          required_role_ids: [],
        };
        mockEventRepo.findById.mockResolvedValue(emptyArrayEvent);

        const result = await service.findById('evt-empty', 'ch-1', 'user-1');

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(result).toEqual(emptyArrayEvent);
      });

      it('returns a role-targeted event for a viewer holding events:update, regardless of role', async () => {
        mockEventRepo.findById.mockResolvedValue(targetedEvent);
        mockRbacService.memberHasAnyPermission.mockResolvedValue(true);

        const result = await service.findById('evt-targeted', 'ch-1', 'user-1');

        expect(result).toEqual(targetedEvent);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });
    });
  });

  describe('create with an idempotency key (#3984)', () => {
    const KEY = '22222222-2222-4222-8222-222222222222';
    const keyedCreate = (extra: Record<string, unknown> = {}) =>
      service.create({
        chapter_id: 'ch-1',
        name: 'Chapter Meeting',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
        created_by: 'user-officer',
        client_message_id: KEY,
        channel_id: 'channel-1',
        ...extra,
      });

    beforeEach(() => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
    });

    it('writes the key on the event it makes', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);

      await keyedCreate();

      expect(mockEventRepo.findByClientMessageId).toHaveBeenCalledWith(
        'ch-1',
        KEY,
      );
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ client_message_id: KEY }),
      );
    });

    it('answers a repeat with the event it made, writing nothing and running no listener', async () => {
      const made = {
        ...baseEvent,
        created_by: 'user-officer',
        client_message_id: KEY,
      };
      mockEventRepo.findByClientMessageId.mockResolvedValue(made);
      const heard: string[] = [];
      service.onCreated(async (_chapterId, event) => {
        heard.push(event.id);
      });

      // No card again: the stored event may limit its audience by now, and
      // the repeat may name another channel (#1463), so `card_posted` is absent.
      await expect(keyedCreate()).resolves.toEqual(made);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      expect(heard).toEqual([]);
    });

    it('refuses a key on an event someone else made with a 409', async () => {
      mockEventRepo.findByClientMessageId.mockResolvedValue({
        ...baseEvent,
        created_by: 'someone-else',
        client_message_id: KEY,
      });

      await expect(keyedCreate()).rejects.toThrow(ConflictException);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it('answers the loser of a race for one key with the winner', async () => {
      const made = {
        ...baseEvent,
        id: 'event-winner',
        created_by: 'user-officer',
        client_message_id: KEY,
      };
      mockEventRepo.findByClientMessageId
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(made);
      mockEventRepo.create.mockRejectedValue(
        new CreateKeyTakenError('events', 'ch-1', KEY),
      );

      await expect(keyedCreate()).resolves.toEqual(made);
    });
  });

  it('tells its created-listeners, and a failing one never fails the create (#5790)', async () => {
    mockEventRepo.create.mockResolvedValue(baseEvent);
    mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
    const heard: string[] = [];
    service.onCreated(async () => {
      throw new Error('listener down');
    });
    service.onCreated(async (chapterId, event) => {
      heard.push(`${chapterId}:${event.id}`);
    });
    const result = await service.create({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      created_by: 'user-officer',
    });
    expect(result).toEqual(baseEvent);
    expect(heard).toEqual([`ch-1:${baseEvent.id}`]);
  });

  it('should create an event with valid times', async () => {
    mockEventRepo.create.mockResolvedValue(baseEvent);
    // An officer (`events:update`): the spec's default of 10 points applies.
    mockRbacService.memberHasAnyPermission.mockResolvedValue(true);

    const result = await service.create({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      created_by: 'user-officer',
    });

    expect(mockEventRepo.create).toHaveBeenCalledWith({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      agenda: [],
      attachments: [],
      description: null,
      location: null,
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      // No timing sent: a timed event, as before #6098.
      timing: 'timed',
      start_date: null,
      end_date: null,
      is_tentative: false,
      calendar_only: false,
      point_value: 10,
      is_mandatory: false,
      recurrence_rule: null,
      parent_event_id: null,
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: null,
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: [],
      // No tier picked: nothing to keep live.
      attendance_picks: null,
      // Omitted, stored null: read with the older meaning on every read.
      others_invited: null,
      notes: null,
      check_in_zone: null,
      check_in_zone_name: null,
      // Omitted: the ten-minute default (#3703).
      check_in_opens_minutes: 10,
      // No type picked.
      event_type_id: null,
      created_by: 'user-officer',
    });
    expect(mockRbacService.memberHasAnyPermission).toHaveBeenCalledWith(
      'ch-1',
      'user-officer',
      ['events:update'],
    );
    expect(result).toEqual(baseEvent);
  });

  // #3709: any member with `events:create` makes an event, but making anyone
  // required and attaching points stay with `events:update` holders.
  describe('people one by one (#6304)', () => {
    const create = (extra: Record<string, unknown> = {}) =>
      service.create({
        chapter_id: 'ch-1',
        name: 'Cabinet',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
        created_by: 'user-officer',
        ...extra,
      });

    beforeEach(() => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-a', role_ids: [] },
        { user_id: 'user-b', role_ids: [] },
      ]);
    });

    it('stores the people lists an officer sends', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      await create({
        required_user_ids: ['user-a'],
        excluded_user_ids: ['user-b'],
      });
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          required_user_ids: ['user-a'],
          optional_user_ids: [],
          excluded_user_ids: ['user-b'],
        }),
      );
    });

    it('refuses someone who is not a member of the chapter', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      await expect(
        create({ optional_user_ids: ['user-stranger'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it('lowers a required person to optional for a member who cannot require', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(false);
      await create({ required_user_ids: ['user-a'] });
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          required_user_ids: [],
          optional_user_ids: ['user-a'],
        }),
      );
    });

    it('moves a person on a partial update, and lets a departed one stay', async () => {
      // The event names user-gone (left the chapter since) and user-a.
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        required_user_ids: ['user-a', 'user-gone'],
        optional_user_ids: [],
        excluded_user_ids: [],
      });
      mockEventRepo.update.mockResolvedValue(baseEvent);

      await service.update('evt-1', 'ch-1', { excluded_user_ids: ['user-a'] });

      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({
          required_user_ids: ['user-gone'],
          optional_user_ids: [],
          excluded_user_ids: ['user-a'],
        }),
      );
    });

    it('refuses a newly named non-member on update', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        required_user_ids: [],
        optional_user_ids: [],
        excluded_user_ids: [],
      });
      await expect(
        service.update('evt-1', 'ch-1', {
          optional_user_ids: ['user-stranger'],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('refuses Required people on an event on the calendar only', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        calendar_only: true,
      });
      await expect(
        service.update('evt-1', 'ch-1', { required_user_ids: ['user-a'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('posts an event that leaves a person out as its record mention (#8279)', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      mockEventRepo.create.mockResolvedValue({
        ...baseEvent,
        excluded_user_ids: ['user-b'],
      });
      await expect(
        create({
          excluded_user_ids: ['user-b'],
          channel_id: 'chan-1',
          client_message_id: 'msg-1',
        }),
      ).resolves.toMatchObject({ card_posted: true });
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      expect(mockChatService.sendRecordMention).toHaveBeenCalledWith(
        expect.objectContaining({ record: { kind: 'event', id: 'evt-1' } }),
      );
    });
  });

  describe('an edit that leaves people out (#8279)', () => {
    beforeEach(() => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-a', role_ids: [] },
        { user_id: 'user-b', role_ids: [] },
      ]);
      mockEventRepo.findById.mockResolvedValue(baseEvent);
    });

    it('makes the event’s posted cards private', async () => {
      mockEventRepo.update.mockResolvedValue({
        ...baseEvent,
        excluded_user_ids: ['user-b'],
      });
      await service.update('evt-1', 'ch-1', { excluded_user_ids: ['user-b'] });
      expect(mockChatService.privatizeEventCards).toHaveBeenCalledWith('ch-1', [
        'evt-1',
      ]);
    });

    it('leaves the cards of an event that still invites everyone', async () => {
      mockEventRepo.update.mockResolvedValue({
        ...baseEvent,
        required_user_ids: ['user-a'],
      });
      await service.update('evt-1', 'ch-1', { required_user_ids: ['user-a'] });
      expect(mockChatService.privatizeEventCards).not.toHaveBeenCalled();
    });

    it('reads nothing more for an edit that names nobody', async () => {
      mockEventRepo.update.mockResolvedValue({ ...baseEvent, name: 'Renamed' });
      await service.update('evt-1', 'ch-1', { name: 'Renamed' });
      expect(mockChatService.privatizeEventCards).not.toHaveBeenCalled();
    });

    describe('across a series', () => {
      const head = {
        ...baseEvent,
        id: 'head-1',
        recurrence_rule: 'FREQ=WEEKLY',
        others_invited: false,
        required_role_ids: ['role-exec'],
      };
      beforeEach(() => {
        mockEventRepo.findById.mockResolvedValue(head);
        jest
          .spyOn(
            (service as unknown as { series: EventSeriesService }).series,
            'updateSeries',
          )
          .mockResolvedValue(head);
      });

      it('judges a meeting the edit replaced with its series', async () => {
        mockEventRepo.findChildren
          .mockResolvedValueOnce([
            { ...head, id: 'old-2', parent_event_id: 'head-1' },
          ])
          .mockResolvedValueOnce([
            { ...head, id: 'new-2', parent_event_id: 'head-1' },
          ]);
        await service.update(
          'head-1',
          'ch-1',
          { others_invited: false },
          'series',
          'user-officer',
        );
        expect(mockChatService.privatizeEventCards).toHaveBeenCalledWith(
          'ch-1',
          ['head-1', 'new-2', 'old-2'],
        );
      });

      it('keeps the edit when its meetings can’t be read back', async () => {
        mockEventRepo.findChildren
          .mockResolvedValueOnce([])
          .mockRejectedValueOnce(new Error('db down'));
        await expect(
          service.update(
            'head-1',
            'ch-1',
            { others_invited: false },
            'series',
            'user-officer',
          ),
        ).resolves.toEqual(head);
        expect(mockChatService.privatizeEventCards).toHaveBeenCalledWith(
          'ch-1',
          ['head-1'],
        );
      });
    });

    it('keeps the edit when the cards can’t be changed', async () => {
      const limited = { ...baseEvent, excluded_user_ids: ['user-b'] };
      mockEventRepo.update.mockResolvedValue(limited);
      mockChatService.privatizeEventCards.mockRejectedValueOnce(
        new Error('db down'),
      );
      await expect(
        service.update('evt-1', 'ch-1', { excluded_user_ids: ['user-b'] }),
      ).resolves.toEqual(limited);
    });
  });

  describe('invite (#8279)', () => {
    const limited = {
      ...baseEvent,
      others_invited: false,
      required_role_ids: ['role-exec'],
      optional_user_ids: ['user-a'],
      excluded_user_ids: ['user-b'],
    };

    beforeEach(() => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-a', role_ids: [] },
        { user_id: 'user-b', role_ids: [] },
        { user_id: 'user-c', role_ids: [] },
      ]);
      mockEventRepo.findById.mockResolvedValue(limited);
      mockEventRepo.update.mockImplementation(
        async (_id: string, _chapter: string, data: Partial<Event>) => ({
          ...limited,
          ...data,
        }),
      );
    });

    it('names them optional, taking them off the other lists', async () => {
      await service.invite(
        'evt-1',
        'ch-1',
        'user-officer',
        ['user-b', 'user-c'],
        'optional',
      );
      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({
          required_user_ids: [],
          optional_user_ids: ['user-a', 'user-b', 'user-c'],
          excluded_user_ids: [],
        }),
      );
    });

    it('names them required, out of the optional list', async () => {
      await service.invite(
        'evt-1',
        'ch-1',
        'user-officer',
        ['user-a'],
        'required',
      );
      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({
          required_user_ids: ['user-a'],
          optional_user_ids: [],
          excluded_user_ids: ['user-b'],
        }),
      );
    });

    it('tells only the members it newly names', async () => {
      await service.invite(
        'evt-1',
        'ch-1',
        'user-officer',
        ['user-a', 'user-c'],
        'optional',
      );
      expect(mockNotificationService.notifyMembers).toHaveBeenCalledWith(
        'ch-1',
        ['user-c'],
        expect.objectContaining({ category: 'events' }),
      );
    });

    it('is a 404 for an event the caller can’t see, writing nothing', async () => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(false);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({ role_ids: [] });
      await expect(
        service.invite('evt-1', 'ch-1', 'user-other', ['user-c'], 'optional'),
      ).rejects.toThrow(NotFoundException);
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('says what the caller may invite as', async () => {
      await expect(
        service.inviteRights(limited, 'ch-1', 'user-officer', ['user-c']),
      ).resolves.toEqual({ optional: true, required: true });
      mockRbacService.memberHasAnyPermission.mockResolvedValue(false);
      await expect(
        service.inviteRights(limited, 'ch-1', 'user-other', ['user-c']),
      ).resolves.toEqual({ optional: false, required: false });
    });
  });

  describe('a member who cannot edit events', () => {
    const create = (extra: Record<string, unknown> = {}) =>
      service.create({
        chapter_id: 'ch-1',
        name: 'Study night',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
        created_by: 'user-member',
        ...extra,
      });

    beforeEach(() => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockRbacService.memberHasAnyPermission.mockResolvedValue(false);
    });

    it('creates an optional event that carries no points', async () => {
      await create({ point_value: 10, is_mandatory: false });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          point_value: 0,
          is_mandatory: false,
          created_by: 'user-member',
        }),
      );
    });

    it('stores no points when none are sent either', async () => {
      await create();

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ point_value: 0 }),
      );
    });

    it('may still set roles optional or not invited', async () => {
      await create({
        optional_role_ids: ['role-seniors'],
        excluded_role_ids: ['role-new'],
      });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          optional_role_ids: ['role-seniors'],
          excluded_role_ids: ['role-new'],
        }),
      );
    });

    // Lowered, not refused (#3709): app builds already installed copy a
    // type's "required for everyone" into the form, and a refusal would leave
    // the member retrying a save that can never succeed.
    it('stores an event required for everyone as optional for everyone', async () => {
      await create({ is_mandatory: true });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          is_mandatory: false,
          required_role_ids: null,
          others_invited: true,
          point_value: 0,
        }),
      );
    });

    it('keeps a role it made required invited, as optional, and nobody else', async () => {
      // An older build's "required for officers": `others_invited` omitted,
      // which reads as "only the listed roles" while a role is required.
      await create({
        required_role_ids: ['role-officers'],
        optional_role_ids: ['role-seniors'],
      });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          is_mandatory: false,
          required_role_ids: null,
          optional_role_ids: ['role-seniors', 'role-officers'],
          // Written out: a null with no required role left would read as
          // "everyone" and open the event to the whole chapter.
          others_invited: false,
        }),
      );
    });

    it('keeps everyone else invited when the request said so', async () => {
      await create({
        required_role_ids: ['role-officers'],
        others_invited: true,
      });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          required_role_ids: null,
          optional_role_ids: ['role-officers'],
          others_invited: true,
        }),
      );
    });

    it('treats a create with no maker as a member', async () => {
      await service.create({
        chapter_id: 'ch-1',
        name: 'Study night',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
        point_value: 25,
      });

      expect(mockRbacService.memberHasAnyPermission).not.toHaveBeenCalled();
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ point_value: 0 }),
      );
    });
  });

  it('lets an events:update holder make an event required with points', async () => {
    mockEventRepo.create.mockResolvedValue(baseEvent);
    mockRbacService.memberHasAnyPermission.mockResolvedValue(true);

    await service.create({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      created_by: 'user-officer',
      point_value: 25,
      is_mandatory: true,
      required_role_ids: ['role-officers'],
    });

    expect(mockEventRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        point_value: 25,
        is_mandatory: true,
        required_role_ids: ['role-officers'],
      }),
    );
  });

  it('records who made the event (#3897)', async () => {
    mockEventRepo.create.mockResolvedValue(baseEvent);

    await service.create({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      created_by: 'user-maker',
    });

    expect(mockEventRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ created_by: 'user-maker' }),
    );
  });

  it("stores the event's own check-in lead", async () => {
    mockEventRepo.create.mockResolvedValue(baseEvent);

    await service.create({
      chapter_id: 'ch-1',
      name: 'Chapter Meeting',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      check_in_opens_minutes: 0,
    });

    expect(mockEventRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ check_in_opens_minutes: 0 }),
    );
  });

  // The check-in geofence is opt-in per event (#994), and these cases pin the
  // wire semantics documented in `spec/behavior/events.md`.
  describe('check-in zone', () => {
    const triangle = [
      { lat: 0, lng: 0 },
      { lat: 1, lng: 0 },
      { lat: 0, lng: 1 },
    ];

    it('stores a polygon supplied on create', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter Meeting',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
        check_in_zone: triangle,
        check_in_zone_name: 'Great Hall',
      });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          check_in_zone: triangle,
          check_in_zone_name: 'Great Hall',
        }),
      );
    });

    it('rejects a polygon that cannot enclose anything', async () => {
      // 400 from the service rather than a 500 surfacing from the table's
      // shape CHECK constraint.
      await expect(
        service.create({
          chapter_id: 'ch-1',
          name: 'Chapter Meeting',
          start_time: baseEvent.start_time,
          end_time: baseEvent.end_time,
          check_in_zone: [{ lat: 0, lng: 0 }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it('clears the zone when update sends an empty array', async () => {
      // Same "empty array clears" rule `required_role_ids` already documents.
      mockEventRepo.update.mockResolvedValue(baseEvent);

      await service.update('evt-1', 'ch-1', { check_in_zone: [] });

      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({ check_in_zone: null }),
      );
    });

    it('leaves an existing zone untouched when update omits it', async () => {
      mockEventRepo.update.mockResolvedValue(baseEvent);

      await service.update('evt-1', 'ch-1', { name: 'Renamed' });

      const patch = mockEventRepo.update.mock.calls[0][2] as Record<
        string,
        unknown
      >;
      expect('check_in_zone' in patch).toBe(false);
    });
  });

  it('should reject invalid date range on create', async () => {
    await expect(
      service.create({
        chapter_id: 'ch-1',
        name: 'Invalid Event',
        start_time: '2026-02-26T19:00:00.000Z',
        end_time: '2026-02-26T18:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  describe('dates, tentative and on the calendar only (#6098)', () => {
    beforeEach(() => {
      mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
    });

    it('stores a calendar-only event with no points and nobody required', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);

      await service.create(
        {
          chapter_id: 'ch-1',
          name: 'First day of classes',
          timing: 'all_day',
          start_date: '2027-01-11',
          calendar_only: true,
          point_value: 10,
          is_mandatory: true,
          created_by: 'user-officer',
        },
        'America/New_York',
      );

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          timing: 'all_day',
          start_date: '2027-01-11',
          end_date: '2027-01-11',
          start_time: '2027-01-11T05:00:00.000Z',
          end_time: '2027-01-12T05:00:00.000Z',
          calendar_only: true,
          point_value: 0,
          is_mandatory: false,
        }),
      );
    });

    it('refuses a Required role on a calendar-only event', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          name: 'Deadline',
          timing: 'all_day',
          start_date: '2027-01-12',
          calendar_only: true,
          required_role_ids: ['role-rush'],
          created_by: 'user-officer',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a repeating dated event, on create and when a rule is added', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          name: 'Study day',
          timing: 'all_day',
          start_date: '2027-01-11',
          recurrence_rule: 'WEEKLY',
          created_by: 'user-officer',
        }),
      ).rejects.toThrow('A repeating event needs a time');

      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        timing: 'all_day',
        start_date: '2027-01-11',
        end_date: '2027-01-11',
      });
      await expect(
        service.update('evt-1', 'ch-1', { recurrence_rule: 'WEEKLY' }),
      ).rejects.toThrow('A repeating event needs a time');
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('refuses calendar-only on one meeting of a series', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        parent_event_id: 'head-1',
      });

      await expect(
        service.update('evt-1', 'ch-1', { calendar_only: true }),
      ).rejects.toThrow('for all upcoming events');
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('zeroes points sent to an event already on the calendar only', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        calendar_only: true,
        point_value: 0,
      });
      mockEventRepo.update.mockResolvedValue(baseEvent);

      await service.update('evt-1', 'ch-1', {
        point_value: 15,
        is_mandatory: true,
      });

      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({ point_value: 0, is_mandatory: false }),
      );
    });

    it('refuses a chat card for a dated event', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          name: 'Bids out',
          timing: 'all_day',
          start_date: '2027-02-05',
          channel_id: 'chan-1',
          client_message_id: 'msg-1',
          created_by: 'user-officer',
        }),
      ).rejects.toThrow('cannot post a chat card');
    });
  });

  it('should validate updated times on update', async () => {
    mockEventRepo.findById.mockResolvedValue(baseEvent);
    mockEventRepo.update.mockResolvedValue({
      ...baseEvent,
      end_time: '2026-02-26T20:00:00.000Z',
    });

    const result = await service.update('evt-1', 'ch-1', {
      end_time: '2026-02-26T20:00:00.000Z',
    });

    expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
      end_time: '2026-02-26T20:00:00.000Z',
    });
    expect(result.end_time).toBe('2026-02-26T20:00:00.000Z');
  });

  it('should reject invalid updated times on update', async () => {
    mockEventRepo.findById.mockResolvedValue(baseEvent);

    await expect(
      service.update('evt-1', 'ch-1', {
        end_time: '2026-02-26T17:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should delete event', async () => {
    mockEventRepo.delete.mockResolvedValue();

    await service.delete('evt-1', 'ch-1');

    expect(mockEventRepo.delete).toHaveBeenCalledWith('evt-1', 'ch-1');
  });

  // Event types (#3730): the type rides on the row, and only the chapter's
  // own types are accepted.
  describe('event type', () => {
    const schedule = {
      chapter_id: 'ch-1',
      name: 'Chapter meeting',
      start_time: '2027-02-26T18:00:00.000Z',
      end_time: '2027-02-26T19:00:00.000Z',
    };

    it('stores the type a create names', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      await service.create({ ...schedule, event_type_id: 'type-1' });
      expect(mockEventTypeRepo.findById).toHaveBeenCalledWith('type-1', 'ch-1');
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ event_type_id: 'type-1' }),
      );
    });

    it('stores no type when a create names none', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      await service.create(schedule);
      expect(mockEventTypeRepo.findById).not.toHaveBeenCalled();
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ event_type_id: null }),
      );
    });

    it("refuses another chapter's type before writing", async () => {
      mockEventTypeRepo.findById.mockResolvedValueOnce(null);
      await expect(
        service.create({ ...schedule, event_type_id: 'type-other' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it("refuses another chapter's type on an update", async () => {
      mockEventTypeRepo.findById.mockResolvedValueOnce(null);
      await expect(
        service.update('evt-1', 'ch-1', { event_type_id: 'type-other' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('copies the type onto every occurrence of a series', async () => {
      mockEventRepo.create.mockResolvedValue({
        ...baseEvent,
        start_time: schedule.start_time,
        end_time: schedule.end_time,
        recurrence_rule: 'WEEKLY',
        event_type_id: 'type-1',
      });
      await service.create({
        ...schedule,
        recurrence_rule: 'WEEKLY',
        event_type_id: 'type-1',
      });
      const rows = mockEventRepo.createMany.mock.calls[0][0];
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.event_type_id === 'type-1')).toBe(true);
    });
  });
});
