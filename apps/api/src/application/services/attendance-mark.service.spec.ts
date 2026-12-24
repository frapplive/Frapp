import { Test } from '@nestjs/testing';
import { AttendanceMarkService } from './attendance-mark.service';
import { EventExcuseService } from './event-excuse.service';
import { EventTypeService } from './event-type.service';
import { RbacService } from './rbac.service';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { EVENT_EXCUSE_REPOSITORY } from '#domain/repositories/event-excuse.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { Event } from '#domain/entities/event.entity';
import type { EventAttendance } from '#domain/entities/event-attendance.entity';
import type { EventExcuse } from '#domain/entities/event-excuse.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import {
  LEFT_OUT_OF_EVENTS,
  newEventAudience,
  olderEventAudience,
} from '#test/helpers/event-audience.fixture';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const NAMES: Record<string, string> = {
  organizer: 'Elias Brandt',
  chair: 'Caleb Rhodes',
  officer: 'Tess Vaughn',
  ben: 'Ben Carver',
  devin: 'Devin Okafor',
  marcus: 'Marcus Hale',
  alum: 'Old Alum',
};

async function refusal(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { getResponse(): unknown }).getResponse();
  }
  throw new Error('expected a refusal');
}

describe('AttendanceMarkService', () => {
  let service: AttendanceMarkService;
  let attendanceRepo: {
    findByEvent: jest.Mock;
    setMarkAtomic: jest.Mock;
    markHereAtomic: jest.Mock;
  };
  let eventRepo: { findById: jest.Mock };
  let memberRepo: { findByUserAndChapter: jest.Mock; findByChapter: jest.Mock };
  let excuseRepo: { findByEvent: jest.Mock; findByEventAndUser: jest.Mock };
  let userRepo: { findDisplayIdentitiesByIds: jest.Mock };
  let rbac: {
    memberHasAnyPermission: jest.Mock;
    findUserIdsWithAnyPermissions: jest.Mock;
  };
  let excuses: { notifyDecision: jest.Mock };
  let eventTypes: { countsStudyHours: jest.Mock };

  /** An event that started `startedMinutesAgo` ago and runs an hour. */
  const eventStarted = (
    startedMinutesAgo: number,
    over: Partial<Event> = {},
  ): Event => {
    const start = new Date(Date.now() - startedMinutesAgo * MINUTE);
    return {
      id: 'evt-1',
      chapter_id: 'ch-1',
      name: 'Chapter meeting',
      description: null,
      location: null,
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + HOUR).toISOString(),
      timing: 'timed',
      start_date: null,
      end_date: null,
      is_tentative: false,
      calendar_only: false,
      point_value: 10,
      is_mandatory: true,
      recurrence_rule: null,
      parent_event_id: null,
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: null,
      others_invited: true,
      attendance_picks: null,
      notes: null,
      check_in_zone: null,
      check_in_zone_name: null,
      check_in_opens_minutes: 10,
      event_type_id: null,
      agenda: [],
      agenda_revision: 0,
      attachments: [],
      created_by: 'organizer',
      created_at: '2026-11-01T00:00:00.000Z',
      ...over,
    };
  };

  const attendance = (
    over: Partial<EventAttendance> = {},
  ): EventAttendance => ({
    id: 'att-1',
    event_id: 'evt-1',
    user_id: 'ben',
    status: 'PRESENT',
    check_in_time: null,
    excuse_reason: null,
    marked_by: 'organizer',
    checked_in_by: 'organizer',
    marked_at: '2026-12-06T23:44:00.000Z',
    created_at: '2026-12-06T23:40:00.000Z',
    ...over,
  });

  const excuse = (over: Partial<EventExcuse> = {}): EventExcuse => ({
    id: 'exc-1',
    chapter_id: 'ch-1',
    event_id: 'evt-1',
    user_id: 'devin',
    reason: 'Away for a family event',
    status: 'PENDING',
    decided_by: null,
    decided_at: null,
    created_at: '2026-12-04T20:20:00.000Z',
    updated_at: '2026-12-04T20:20:00.000Z',
    ...over,
  });

  const members = (
    ...rows: Array<[userId: string, roleIds?: string[]]>
  ): Array<{ user_id: string; role_ids: string[] }> =>
    rows.map(([user_id, role_ids = ['role-member']]) => ({
      user_id,
      role_ids,
    }));

  /** Makes exactly these users `events:update` holders. */
  const officerIs = (...userIds: string[]) =>
    rbac.memberHasAnyPermission.mockImplementation(
      (_chapter: string, who: string, permissions: string[]) =>
        Promise.resolve(
          userIds.includes(who) &&
            permissions.includes(SystemPermissions.EVENTS_UPDATE),
        ),
    );

  /** A plain member's own event: stored worth nothing (#3709). */
  const chairsEvent = (over: Partial<Event> = {}): Event =>
    eventStarted(5, {
      created_by: 'chair',
      point_value: 0,
      is_mandatory: false,
      ...over,
    });

  beforeEach(async () => {
    attendanceRepo = {
      findByEvent: jest.fn().mockResolvedValue([]),
      setMarkAtomic: jest.fn().mockResolvedValue({
        changed: true,
        attendance: attendance(),
        excuse_approved: false,
      }),
      markHereAtomic: jest
        .fn()
        .mockImplementation((mark: { userIds: string[] }) =>
          Promise.resolve([...mark.userIds]),
        ),
    };
    // Check-in opened 10 minutes before the start; the event is 5 minutes in.
    eventRepo = { findById: jest.fn().mockResolvedValue(eventStarted(5)) };
    memberRepo = {
      findByChapter: jest
        .fn()
        .mockResolvedValue(
          members(['organizer'], ['officer'], ['ben'], ['devin'], ['marcus']),
        ),
      findByUserAndChapter: jest
        .fn()
        .mockImplementation((userId: string) =>
          Promise.resolve({ user_id: userId, role_ids: ['role-member'] }),
        ),
    };
    excuseRepo = {
      findByEvent: jest.fn().mockResolvedValue([]),
      findByEventAndUser: jest.fn().mockResolvedValue(null),
    };
    userRepo = {
      findDisplayIdentitiesByIds: jest
        .fn()
        .mockImplementation((ids: string[]) =>
          Promise.resolve(
            ids.map((id) => ({
              id,
              display_name: NAMES[id] ?? id,
              avatar_url: null,
            })),
          ),
        ),
    };
    rbac = {
      memberHasAnyPermission: jest.fn().mockResolvedValue(false),
      // The chapter has officers who can take any event's attendance.
      findUserIdsWithAnyPermissions: jest.fn().mockResolvedValue(['organizer']),
    };
    // The organizer made the event and holds events:update, as whoever makes
    // a chapter meeting worth points does.
    officerIs('organizer');
    excuses = { notifyDecision: jest.fn().mockResolvedValue(undefined) };
    // Only an event of the Study type counts study hours.
    eventTypes = {
      countsStudyHours: jest
        .fn()
        .mockImplementation((typeId: string | null | undefined) =>
          Promise.resolve(typeId === 'type-study'),
        ),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttendanceMarkService,
        { provide: ATTENDANCE_REPOSITORY, useValue: attendanceRepo },
        { provide: EVENT_REPOSITORY, useValue: eventRepo },
        { provide: MEMBER_REPOSITORY, useValue: memberRepo },
        { provide: EVENT_EXCUSE_REPOSITORY, useValue: excuseRepo },
        { provide: USER_REPOSITORY, useValue: userRepo },
        { provide: RbacService, useValue: rbac },
        { provide: EventExcuseService, useValue: excuses },
        { provide: EventTypeService, useValue: eventTypes },
      ],
    }).compile();
    service = module.get(AttendanceMarkService);
  });

  describe('who may take attendance', () => {
    it('lets the creator of an event that carries no points, who holds no events:update', async () => {
      eventRepo.findById.mockResolvedValue(chairsEvent());
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair'),
      ).resolves.toMatchObject({ user_id: 'ben', status: 'PRESENT' });
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ markedBy: 'chair', pointValue: 0 }),
      );
    });

    it.each([
      ['the list', () => service.getRoster('evt-1', 'ch-1', 'chair')],
      [
        'a mark',
        () => service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair'),
      ],
      [
        'mark all here',
        () => service.markAllHere('evt-1', 'ch-1', ['ben'], 'chair'),
      ],
    ])(
      'refuses %s to a creator without events:update once the event carries points',
      async (_what, call) => {
        // An officer gave the member's event points, or the creator made a
        // points event and has since left office: paying points out is the
        // officers' call.
        eventRepo.findById.mockResolvedValue(chairsEvent({ point_value: 10 }));
        await expect(refusal(call())).resolves.toMatchObject({
          code: 'attendance.organizer_only',
        });
        expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
        expect(attendanceRepo.markHereAtomic).not.toHaveBeenCalled();
      },
    );

    it('lets that creator take a points event when nobody in the chapter holds events:update', async () => {
      // Paul, 2026-12-02: "you never want an event with nobody able to take
      // attendance".
      eventRepo.findById.mockResolvedValue(chairsEvent({ point_value: 10 }));
      rbac.findUserIdsWithAnyPermissions.mockResolvedValue([]);

      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair'),
      ).resolves.toMatchObject({ status: 'PRESENT' });
      expect(rbac.findUserIdsWithAnyPermissions).toHaveBeenCalledWith('ch-1', [
        [SystemPermissions.EVENTS_UPDATE],
      ]);
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ markedBy: 'chair', pointValue: 10 }),
      );
    });

    it("doesn't look for officers on the usual paths: an officer's tap, or a creator's own no-points event", async () => {
      await service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer');
      eventRepo.findById.mockResolvedValue(chairsEvent());
      await service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair');
      expect(rbac.findUserIdsWithAnyPermissions).not.toHaveBeenCalled();
    });

    it("lets an events:update holder who didn't make the event", async () => {
      officerIs('officer');
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'officer'),
      ).resolves.toMatchObject({ status: 'PRESENT' });
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ markedBy: 'officer', pointValue: 10 }),
      );
    });

    it("resolves the caller's permission once per request", async () => {
      // This route is answered on every tap down a list.
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, {
          required_role_ids: ['role-member'],
          others_invited: false,
        }),
      );
      await service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer');
      expect(rbac.memberHasAnyPermission).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['the list', () => service.getRoster('evt-1', 'ch-1', 'ben')],
      [
        'a mark',
        () => service.setMark('evt-1', 'ch-1', 'devin', 'LATE', 'ben'),
      ],
      [
        'mark all here',
        () => service.markAllHere('evt-1', 'ch-1', ['devin'], 'ben'),
      ],
    ])('refuses %s to a member who is neither', async (_what, call) => {
      await expect(refusal(call())).resolves.toMatchObject({
        code: 'attendance.organizer_only',
      });
      expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
      expect(attendanceRepo.markHereAtomic).not.toHaveBeenCalled();
    });

    it('refuses a creator who has left the chapter', async () => {
      eventRepo.findById.mockResolvedValue(chairsEvent());
      memberRepo.findByUserAndChapter.mockImplementation((userId: string) =>
        Promise.resolve(
          userId === 'chair' ? null : { user_id: userId, role_ids: [] },
        ),
      );
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair'),
      ).rejects.toThrow(NotAllowedError);
    });

    it("answers 404, not 403, for an event the caller can't see", async () => {
      // Limited to a role the caller doesn't hold: the same 404 a missing
      // event gets, so nothing confirms it exists.
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, {
          created_by: 'someone-else',
          required_role_ids: ['role-exec'],
          others_invited: false,
        }),
      );
      await expect(service.getRoster('evt-1', 'ch-1', 'ben')).rejects.toThrow(
        NotFoundError,
      );
    });

    it('answers 404 for an event of another chapter', async () => {
      eventRepo.findById.mockResolvedValue(null);
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer'),
      ).rejects.toThrow(NotFoundError);
      expect(eventRepo.findById).toHaveBeenCalledWith('evt-1', 'ch-1');
    });

    it('refuses an event that takes no attendance', async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, { calendar_only: true }),
      );
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer'),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('setMark', () => {
    it("hands the write the event's points and the organizer, with a check-in time while check-in is open", async () => {
      await service.setMark('evt-1', 'ch-1', 'ben', 'LATE', 'organizer');

      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith({
        eventId: 'evt-1',
        userId: 'ben',
        chapterId: 'ch-1',
        status: 'LATE',
        markedBy: 'organizer',
        pointValue: 10,
        eventName: 'Chapter meeting',
        checkInTime: expect.any(String),
        // Check-in is open, so the sweep hasn't passed; an officer may
        // change anyone's ABSENT.
        absentWhenCleared: false,
        keepOthersAbsent: false,
        // A chapter meeting gives no study hours.
        studyMinutes: null,
      });
    });

    it('stamps no check-in time once check-in has closed: a late mark is no check-in at that hour', async () => {
      eventRepo.findById.mockResolvedValue(eventStarted(3 * 60));
      await service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer');
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ checkInTime: null }),
      );
    });

    it.each(['PRESENT', 'LATE', 'EXCUSED'] as const)(
      'refuses %s before check-in opens',
      async (status) => {
        // Before the event an excuse is approved on the excuse. An Excused
        // set ahead by hand would also turn the member's own check-in away.
        eventRepo.findById.mockResolvedValue(eventStarted(-2 * 60));
        await expect(
          refusal(service.setMark('evt-1', 'ch-1', 'ben', status, 'organizer')),
        ).resolves.toMatchObject({ code: 'attendance.mark.not_open' });
        expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
      },
    );

    it('clears a mark before check-in opens: an approved excuse can stand there', async () => {
      eventRepo.findById.mockResolvedValue(eventStarted(-2 * 60));
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: null,
        excuse_approved: false,
      });
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', null, 'organizer'),
      ).resolves.toMatchObject({ status: null });
    });

    describe('a clear after check-in has closed', () => {
      const cleared = {
        changed: true,
        attendance: null,
        excuse_approved: false,
      };

      it('leaves the absence the sweep would have written, for a member the event requires', async () => {
        // The sweep ran once at the close and skipped them for their row. It
        // won't come back, and the attendance report lists rows.
        eventRepo.findById.mockResolvedValue(eventStarted(3 * 60));
        attendanceRepo.setMarkAtomic.mockResolvedValue({
          ...cleared,
          attendance: attendance({
            status: 'ABSENT',
            marked_by: null,
            marked_at: null,
            checked_in_by: null,
          }),
        });

        await expect(
          service.setMark('evt-1', 'ch-1', 'ben', null, 'organizer'),
        ).resolves.toMatchObject({ status: 'ABSENT', marked_by: null });
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ status: null, absentWhenCleared: true }),
        );
      });

      it.each([
        ['while check-in is still open', eventStarted(5)],
        [
          "for a member the event doesn't require",
          eventStarted(3 * 60, { is_mandatory: false }),
        ],
      ])('just removes the mark %s', async (_when, event) => {
        eventRepo.findById.mockResolvedValue(event);
        attendanceRepo.setMarkAtomic.mockResolvedValue(cleared);
        await service.setMark('evt-1', 'ch-1', 'ben', null, 'organizer');
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ absentWhenCleared: false }),
        );
      });

      it('just removes it for someone who has left the chapter', async () => {
        eventRepo.findById.mockResolvedValue(eventStarted(3 * 60));
        memberRepo.findByUserAndChapter.mockResolvedValue(null);
        attendanceRepo.setMarkAtomic.mockResolvedValue(cleared);
        await service.setMark('evt-1', 'ch-1', 'gone', null, 'organizer');
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ absentWhenCleared: false }),
        );
      });
    });

    describe('an ABSENT another person set, and a creator without events:update', () => {
      const officersAbsent = attendance({
        status: 'ABSENT',
        marked_by: 'officer',
        checked_in_by: null,
      });

      it('is left standing, and the creator is told who changes it', async () => {
        // The excuse rule (`decide`): the receiver may not hold the
        // permission to reverse an officer's decision.
        eventRepo.findById.mockResolvedValue(chairsEvent());
        attendanceRepo.setMarkAtomic.mockResolvedValue({
          changed: false,
          attendance: officersAbsent,
          excuse_approved: false,
        });

        await expect(
          refusal(service.setMark('evt-1', 'ch-1', 'ben', 'EXCUSED', 'chair')),
        ).resolves.toMatchObject({ code: 'attendance.mark.absent_by_officer' });
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ keepOthersAbsent: true }),
        );
      });

      it("doesn't turn a clear that found nothing to clear into a refusal", async () => {
        eventRepo.findById.mockResolvedValue(chairsEvent());
        attendanceRepo.setMarkAtomic.mockResolvedValue({
          changed: false,
          attendance: officersAbsent,
          excuse_approved: false,
        });
        await expect(
          service.setMark('evt-1', 'ch-1', 'ben', null, 'chair'),
        ).resolves.toMatchObject({ user_id: 'ben' });
      });
    });

    it("refuses a member the event doesn't invite", async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, { excluded_user_ids: ['ben'] }),
      );
      await expect(
        refusal(
          service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer'),
        ),
      ).resolves.toMatchObject({ code: 'attendance.mark.not_invited' });
      expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
    });

    it.each(LEFT_OUT_OF_EVENTS)(
      'refuses %s on a new event for everyone (#8816)',
      async (_who, role_ids) => {
        eventRepo.findById.mockResolvedValue(
          eventStarted(5, newEventAudience()),
        );
        memberRepo.findByUserAndChapter.mockImplementation((userId: string) =>
          Promise.resolve({
            user_id: userId,
            role_ids: userId === 'ben' ? role_ids : [BASE_ROLE.actives],
          }),
        );
        await expect(
          refusal(
            service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer'),
          ),
        ).resolves.toMatchObject({ code: 'attendance.mark.not_invited' });
        expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
      },
    );

    it('refuses an alum on an event from before the switches, and someone not in the chapter', async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, olderEventAudience()),
      );
      memberRepo.findByUserAndChapter.mockImplementation((userId: string) =>
        Promise.resolve(
          userId === 'alum'
            ? { user_id: 'alum', role_ids: ['role-alumni'] }
            : userId === 'stranger'
              ? null
              : { user_id: userId, role_ids: ['role-member'] },
        ),
      );
      for (const who of ['alum', 'stranger']) {
        await expect(
          refusal(
            service.setMark('evt-1', 'ch-1', who, 'PRESENT', 'organizer'),
          ),
        ).resolves.toMatchObject({ code: 'attendance.mark.not_invited' });
      }
    });

    it('clears a mark on someone the event no longer invites', async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, { excluded_user_ids: ['ben'] }),
      );
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: null,
        excuse_approved: false,
      });

      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', null, 'organizer'),
      ).resolves.toMatchObject({
        user_id: 'ben',
        invited: false,
        status: null,
        marked_by: null,
        marked_at: null,
      });
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ status: null }),
      );
    });

    it('lets the organizer mark themselves Here: on this screen nobody checks themselves in', async () => {
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: attendance({ user_id: 'organizer' }),
        excuse_approved: false,
      });
      await expect(
        service.setMark('evt-1', 'ch-1', 'organizer', 'PRESENT', 'organizer'),
      ).resolves.toMatchObject({
        user_id: 'organizer',
        status: 'PRESENT',
        marked_by: 'organizer',
        marked_by_name: 'Elias Brandt',
      });
    });

    it("doesn't let a creator without events:update excuse themselves", async () => {
      eventRepo.findById.mockResolvedValue(chairsEvent());
      await expect(
        refusal(service.setMark('evt-1', 'ch-1', 'chair', 'EXCUSED', 'chair')),
      ).resolves.toMatchObject({ code: 'attendance.mark.own_excused' });
      expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
    });

    it('lets an events:update holder excuse themselves, as they always could', async () => {
      officerIs('officer');
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: attendance({
          user_id: 'officer',
          status: 'EXCUSED',
          marked_by: 'officer',
        }),
        excuse_approved: false,
      });
      await expect(
        service.setMark('evt-1', 'ch-1', 'officer', 'EXCUSED', 'officer'),
      ).resolves.toMatchObject({ status: 'EXCUSED' });
    });

    it('tells the member when Excused approved their waiting excuse', async () => {
      const approved = excuse({
        status: 'APPROVED',
        decided_by: 'organizer',
        decided_at: '2026-12-06T23:50:00.000Z',
      });
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: attendance({
          user_id: 'devin',
          status: 'EXCUSED',
          excuse_reason: approved.reason,
          checked_in_by: null,
        }),
        excuse_approved: true,
      });
      excuseRepo.findByEventAndUser.mockResolvedValue(approved);

      const row = await service.setMark(
        'evt-1',
        'ch-1',
        'devin',
        'EXCUSED',
        'organizer',
      );

      expect(excuses.notifyDecision).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'evt-1' }),
        'ch-1',
        approved,
        false,
      );
      expect(row.excuse).toEqual({
        status: 'APPROVED',
        reason: 'Away for a family event',
        created_at: approved.created_at,
        decided_by: 'organizer',
        decided_by_name: 'Elias Brandt',
        decided_at: '2026-12-06T23:50:00.000Z',
      });
    });

    it('sends no push for a mark that approved nothing', async () => {
      excuseRepo.findByEventAndUser.mockResolvedValue(excuse());
      await service.setMark('evt-1', 'ch-1', 'devin', 'PRESENT', 'organizer');
      expect(excuses.notifyDecision).not.toHaveBeenCalled();
    });

    it('sends no second push when Excused lands again on an excuse already approved', async () => {
      // A retry, a double tap, or an organizer re-saving: the write says it
      // approved nothing this time, and that is what the push follows.
      excuseRepo.findByEventAndUser.mockResolvedValue(
        excuse({
          status: 'APPROVED',
          decided_by: 'organizer',
          decided_at: '2026-12-06T23:50:00.000Z',
        }),
      );
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: false,
        attendance: attendance({ user_id: 'devin', status: 'EXCUSED' }),
        excuse_approved: false,
      });

      await service.setMark('evt-1', 'ch-1', 'devin', 'EXCUSED', 'organizer');
      expect(excuses.notifyDecision).not.toHaveBeenCalled();
    });

    it("answers the member's row as the list shows it: who set it and when", async () => {
      officerIs('officer');
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: attendance({
          status: 'LATE',
          marked_by: 'officer',
          marked_at: '2026-12-07T00:02:00.000Z',
        }),
        excuse_approved: false,
      });

      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'LATE', 'officer'),
      ).resolves.toEqual({
        user_id: 'ben',
        display_name: 'Ben Carver',
        avatar_url: null,
        invited: true,
        required: true,
        status: 'LATE',
        marked_by: 'officer',
        marked_by_name: 'Tess Vaughn',
        marked_at: '2026-12-07T00:02:00.000Z',
        check_in_time: null,
        study_minutes: null,
        excuse: null,
      });
    });
  });

  // #8758: a host's mark at an event of a type that counts is the proof of an
  // hour, so who may give one is held to the same rule as points.
  describe('an event that gives study hours', () => {
    /** Two hours in the library, worth no points, made by the chair. */
    const studyEvent = (over: Partial<Event> = {}): Event => {
      const event = chairsEvent({ event_type_id: 'type-study', ...over });
      return {
        ...event,
        end_time: new Date(
          Date.parse(event.start_time) + 2 * HOUR,
        ).toISOString(),
      };
    };
    /** Makes this user hold "Manage study hours" and nothing else. */
    const studyChairIs = (userId: string) =>
      rbac.memberHasAnyPermission.mockImplementation(
        (_chapter: string, who: string, permissions: string[]) =>
          Promise.resolve(
            who === userId &&
              permissions.includes(SystemPermissions.STUDY_HOURS_MANAGE),
          ),
      );

    it('gives the whole session to someone marked Here or Late', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent());
      for (const status of ['PRESENT', 'LATE'] as const) {
        await service.setMark('evt-1', 'ch-1', 'ben', status, 'organizer');
        expect(attendanceRepo.setMarkAtomic).toHaveBeenLastCalledWith(
          expect.objectContaining({ status, studyMinutes: 120 }),
        );
      }
    });

    it('gives what the host picked instead, for someone who left early', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent());
      attendanceRepo.setMarkAtomic.mockResolvedValue({
        changed: true,
        attendance: attendance({ study_minutes: 45 }),
        excuse_approved: false,
      });
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer', 45),
      ).resolves.toMatchObject({ status: 'PRESENT', study_minutes: 45 });
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ studyMinutes: 45 }),
      );
    });

    it('leaves out study time sent for an event that gives none', async () => {
      // The type may have changed under an open list, so the mark still lands.
      await service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'organizer', 60);
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'PRESENT', studyMinutes: null }),
      );
    });

    it('gives everyone marked at once the whole session', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent());
      await service.markAllHere('evt-1', 'ch-1', ['ben'], 'organizer');
      expect(attendanceRepo.markHereAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ userIds: ['ben'], studyMinutes: 120 }),
      );
    });

    it('tells the host what Here gives, and what each mark gave', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent());
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({ id: 'a1', user_id: 'ben', study_minutes: 45 }),
        attendance({ id: 'a2', user_id: 'devin', status: 'EXCUSED' }),
      ]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');

      expect(roster.study_minutes).toBe(120);
      const minutesOf = Object.fromEntries(
        roster.rows.map((row) => [row.user_id, row.study_minutes]),
      );
      expect(minutesOf).toMatchObject({ ben: 45, devin: null, marcus: null });
    });

    it.each([
      ['the list', () => service.getRoster('evt-1', 'ch-1', 'chair')],
      [
        'a mark',
        () => service.setMark('evt-1', 'ch-1', 'chair', 'PRESENT', 'chair'),
      ],
      [
        'mark all here',
        () => service.markAllHere('evt-1', 'ch-1', ['chair'], 'chair'),
      ],
    ])(
      'refuses %s to the member who made it, who could otherwise give themselves hours',
      async (_what, call) => {
        eventRepo.findById.mockResolvedValue(studyEvent());
        await expect(refusal(call())).resolves.toMatchObject({
          code: 'attendance.organizer_only',
          message: expect.stringContaining('gives study hours'),
        });
        expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
        expect(attendanceRepo.markHereAtomic).not.toHaveBeenCalled();
      },
    );

    describe('with nobody in the chapter who can edit events or manage study hours', () => {
      beforeEach(() => {
        eventRepo.findById.mockResolvedValue(studyEvent());
        rbac.findUserIdsWithAnyPermissions.mockResolvedValue([]);
      });

      it('lets that member take it, and looks for both', async () => {
        await expect(
          service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'chair'),
        ).resolves.toMatchObject({ status: 'PRESENT' });
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ userId: 'ben', studyMinutes: 120 }),
        );
        expect(rbac.findUserIdsWithAnyPermissions).toHaveBeenCalledWith(
          'ch-1',
          [
            [SystemPermissions.EVENTS_UPDATE],
            [SystemPermissions.STUDY_HOURS_MANAGE],
          ],
        );
      });

      it('marks them Here at their own session and gives them no hours', async () => {
        await service.setMark(
          'evt-1',
          'ch-1',
          'chair',
          'PRESENT',
          'chair',
          720,
        );
        expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
          expect.objectContaining({ userId: 'chair', studyMinutes: null }),
        );
      });

      it('gives everyone but them the session when all are marked at once', async () => {
        memberRepo.findByChapter.mockResolvedValue(
          members(['chair'], ['ben'], ['devin']),
        );
        await expect(
          service.markAllHere(
            'evt-1',
            'ch-1',
            ['ben', 'chair', 'devin'],
            'chair',
          ),
        ).resolves.toEqual({
          marked: ['ben', 'devin', 'chair'],
          already_marked: 0,
          not_invited: 0,
        });
        expect(
          attendanceRepo.markHereAtomic.mock.calls.map(
            ([mark]: [{ userIds: string[]; studyMinutes: number | null }]) => [
              mark.userIds,
              mark.studyMinutes,
            ],
          ),
        ).toEqual([
          [['ben', 'devin'], 120],
          [['chair'], null],
        ]);
      });
    });

    it('reads the type with the chapter’s modules, so Hours off gives none', async () => {
      const off = { hours: false };
      eventRepo.findById.mockResolvedValue(studyEvent());
      eventTypes.countsStudyHours.mockResolvedValue(false);

      const roster = await service.getRoster('evt-1', 'ch-1', 'chair', off);

      expect(roster.study_minutes).toBeNull();
      expect(eventTypes.countsStudyHours).toHaveBeenCalledWith(
        'type-study',
        'ch-1',
        off,
      );
    });

    describe('someone here only because they manage study hours', () => {
      beforeEach(() => {
        eventRepo.findById.mockResolvedValue(studyEvent());
        studyChairIs('officer');
        excuseRepo.findByEvent.mockResolvedValue([excuse()]);
        excuseRepo.findByEventAndUser.mockResolvedValue(excuse());
      });

      it('never reads why anyone asked to be excused', async () => {
        const roster = await service.getRoster('evt-1', 'ch-1', 'officer');
        expect(roster.rows.map(({ excuse: sent }) => sent)).toEqual(
          roster.rows.map(() => null),
        );
        await expect(
          service.setMark('evt-1', 'ch-1', 'devin', 'PRESENT', 'officer'),
        ).resolves.toMatchObject({ excuse: null });
      });

      it('excuses nobody', async () => {
        await expect(
          refusal(
            service.setMark('evt-1', 'ch-1', 'devin', 'EXCUSED', 'officer'),
          ),
        ).resolves.toMatchObject({ code: 'attendance.mark.excused_not_yours' });
        expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
      });
    });

    it('lets whoever manages study hours take one they did not make', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent());
      studyChairIs('officer');
      await expect(
        service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'officer'),
      ).resolves.toMatchObject({ status: 'PRESENT' });
      // Not an officer over events, so an Absent someone else set stands.
      expect(attendanceRepo.setMarkAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ studyMinutes: 120, keepOthersAbsent: true }),
      );
    });

    it('leaves one that carries points to an officer over events', async () => {
      eventRepo.findById.mockResolvedValue(studyEvent({ point_value: 10 }));
      studyChairIs('officer');
      await expect(
        refusal(service.setMark('evt-1', 'ch-1', 'ben', 'PRESENT', 'officer')),
      ).resolves.toMatchObject({
        code: 'attendance.organizer_only',
        message: expect.stringContaining('carries points') as string,
      });
      expect(attendanceRepo.setMarkAtomic).not.toHaveBeenCalled();
    });

    it('does not let them take an event that gives none', async () => {
      studyChairIs('officer');
      await expect(
        refusal(service.getRoster('evt-1', 'ch-1', 'officer')),
      ).resolves.toMatchObject({ code: 'attendance.organizer_only' });
    });

    it("answers 404 to them for a session they can't see", async () => {
      eventRepo.findById.mockResolvedValue(
        studyEvent({ required_role_ids: ['role-exec'], others_invited: false }),
      );
      studyChairIs('officer');
      await expect(
        service.getRoster('evt-1', 'ch-1', 'officer'),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('markAllHere', () => {
    it('marks the invited ones and counts the rest', async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, olderEventAudience()),
      );
      memberRepo.findByChapter.mockResolvedValue(
        members(['organizer'], ['ben'], ['devin'], ['alum', ['role-alumni']]),
      );
      // Devin was marked by someone else while the list was open.
      attendanceRepo.markHereAtomic.mockResolvedValue(['ben']);

      await expect(
        service.markAllHere(
          'evt-1',
          'ch-1',
          ['ben', 'devin', 'ben', 'alum', 'stranger'],
          'organizer',
        ),
      ).resolves.toEqual({
        marked: ['ben'],
        already_marked: 1,
        not_invited: 2,
      });

      expect(attendanceRepo.markHereAtomic).toHaveBeenCalledWith({
        eventId: 'evt-1',
        userIds: ['ben', 'devin'],
        chapterId: 'ch-1',
        markedBy: 'organizer',
        pointValue: 10,
        eventName: 'Chapter meeting',
        checkInTime: expect.any(String),
        studyMinutes: null,
      });
    });

    it('waits for check-in to open', async () => {
      eventRepo.findById.mockResolvedValue(eventStarted(-2 * 60));
      await expect(
        service.markAllHere('evt-1', 'ch-1', ['ben'], 'organizer'),
      ).rejects.toThrow(InvalidInputError);
      expect(attendanceRepo.markHereAtomic).not.toHaveBeenCalled();
    });

    it('stamps no check-in time once check-in has closed', async () => {
      // Pressed from Edit attendance the next day, it must not read as
      // everyone checking in at that hour.
      eventRepo.findById.mockResolvedValue(eventStarted(3 * 60));
      await service.markAllHere('evt-1', 'ch-1', ['ben'], 'organizer');
      expect(attendanceRepo.markHereAtomic).toHaveBeenCalledWith(
        expect.objectContaining({ checkInTime: null }),
      );
    });
  });

  describe('getRoster', () => {
    it('lists everyone the event invites, by name, with their mark and excuse', async () => {
      officerIs('officer');
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({ id: 'a1', user_id: 'marcus' }),
        attendance({
          id: 'a2',
          user_id: 'organizer',
          status: 'LATE',
          marked_by: 'officer',
          marked_at: '2026-12-07T00:02:00.000Z',
        }),
      ]);
      excuseRepo.findByEvent.mockResolvedValue([excuse()]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'officer');

      expect(roster.event_id).toBe('evt-1');
      expect(roster.closed).toBe(false);
      expect(roster.rows.map((row) => [row.display_name, row.status])).toEqual([
        ['Ben Carver', null],
        ['Devin Okafor', null],
        ['Elias Brandt', 'LATE'],
        ['Marcus Hale', 'PRESENT'],
        ['Tess Vaughn', null],
      ]);
      expect(roster.counts).toEqual({
        here: 1,
        late: 1,
        excused: 0,
        absent: 0,
        not_marked: 3,
      });
      expect(roster.rows[1].excuse).toMatchObject({
        status: 'PENDING',
        reason: 'Away for a family event',
      });
      expect(roster.rows[2]).toMatchObject({
        marked_by: 'officer',
        marked_by_name: 'Tess Vaughn',
        marked_at: '2026-12-07T00:02:00.000Z',
      });
    });

    it('counts each mark under its own heading', async () => {
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({ id: 'a1', user_id: 'marcus' }),
        attendance({ id: 'a2', user_id: 'ben', status: 'LATE' }),
        attendance({ id: 'a3', user_id: 'devin', status: 'EXCUSED' }),
        attendance({ id: 'a4', user_id: 'officer', status: 'EXCUSED' }),
      ]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');
      expect(roster.counts).toEqual({
        here: 1,
        late: 1,
        excused: 2,
        absent: 0,
        not_marked: 1,
      });
    });

    it('reads anyone left unmarked as absent once check-in has closed, but not one whose excuse still waits', async () => {
      eventRepo.findById.mockResolvedValue(eventStarted(3 * 60));
      memberRepo.findByChapter.mockResolvedValue(
        members(['organizer'], ['ben'], ['devin'], ['marcus']),
      );
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({ user_id: 'marcus' }),
      ]);
      excuseRepo.findByEvent.mockResolvedValue([excuse()]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');

      expect(roster.closed).toBe(true);
      expect(
        Object.fromEntries(roster.rows.map((r) => [r.user_id, r.status])),
      ).toEqual({
        ben: 'ABSENT',
        devin: null,
        marcus: 'PRESENT',
        organizer: 'ABSENT',
      });
      expect(roster.counts).toEqual({
        here: 1,
        late: 0,
        excused: 0,
        absent: 2,
        not_marked: 1,
      });
    });

    it('lists nobody a new event for everyone leaves out, but someone it names (#8816)', async () => {
      const [[, alumRoles], ...others] = LEFT_OUT_OF_EVENTS;
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, {
          ...newEventAudience(),
          optional_user_ids: ['guest'],
        }),
      );
      memberRepo.findByChapter.mockResolvedValue(
        members(
          ['organizer', [BASE_ROLE.actives]],
          ['ben', [BASE_ROLE.newMember]],
          ['guest', alumRoles],
          ['alum', alumRoles],
          ...others.map(([who, held]): [string, string[]] => [who, held]),
        ),
      );

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');
      expect(roster.rows.map((r) => r.user_id).sort()).toEqual([
        'ben',
        'guest',
        'organizer',
      ]);
    });

    it("leaves out an alum an older event doesn't name, and says who it holds to it", async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, {
          ...olderEventAudience(),
          is_mandatory: false,
          required_user_ids: ['ben'],
        }),
      );
      memberRepo.findByChapter.mockResolvedValue(
        members(['organizer'], ['ben'], ['alum', ['role-alumni']]),
      );

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');
      expect(roster.rows.map((r) => [r.user_id, r.required])).toEqual([
        ['ben', true],
        ['organizer', false],
      ]);
    });

    it('keeps a mark on someone no longer invited, or no longer a member, so it can be cleared', async () => {
      eventRepo.findById.mockResolvedValue(
        eventStarted(5, { excluded_user_ids: ['ben'] }),
      );
      memberRepo.findByChapter.mockResolvedValue(
        members(['organizer'], ['ben']),
      );
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({ id: 'a1', user_id: 'ben' }),
        attendance({ id: 'a2', user_id: 'gone' }),
      ]);
      // An excuse outlives its sender's membership; it is nobody's to decide.
      excuseRepo.findByEvent.mockResolvedValue([excuse({ user_id: 'gone' })]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');
      expect(
        roster.rows.map((r) => [r.user_id, r.invited, r.status, r.excuse]),
      ).toEqual([
        ['ben', false, 'PRESENT', null],
        ['organizer', true, null, null],
        ['gone', false, 'PRESENT', null],
      ]);
    });

    it("shows a member's own check-in with its time and no marker, and an older mark by when its row was made", async () => {
      attendanceRepo.findByEvent.mockResolvedValue([
        attendance({
          id: 'a1',
          user_id: 'ben',
          marked_by: null,
          checked_in_by: null,
          marked_at: null,
          check_in_time: '2026-12-06T23:52:00.000Z',
        }),
        attendance({
          id: 'a2',
          user_id: 'devin',
          status: 'EXCUSED',
          marked_by: 'officer',
          marked_at: null,
          created_at: '2026-12-06T23:41:00.000Z',
        }),
      ]);

      const roster = await service.getRoster('evt-1', 'ch-1', 'organizer');
      const rowOf = Object.fromEntries(roster.rows.map((r) => [r.user_id, r]));
      expect(rowOf.ben).toMatchObject({
        status: 'PRESENT',
        marked_by: null,
        marked_at: null,
        check_in_time: '2026-12-06T23:52:00.000Z',
      });
      expect(rowOf.devin).toMatchObject({
        status: 'EXCUSED',
        marked_by: 'officer',
        marked_at: '2026-12-06T23:41:00.000Z',
      });
    });
  });
});
