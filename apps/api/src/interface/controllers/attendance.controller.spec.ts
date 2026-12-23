import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from '../../application/services/attendance.service';
import { AttendanceMarkService } from '../../application/services/attendance-mark.service';
import { CheckInDto, UpdateAttendanceDto } from '../dtos/attendance.dto';
import {
  PERMISSIONS_ANY_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

const MODULES = { hours: true };

describe('AttendanceController', () => {
  let controller: AttendanceController;
  let attendanceService: jest.Mocked<
    Pick<
      AttendanceService,
      | 'checkIn'
      | 'getAttendanceFor'
      | 'updateStatus'
      | 'markAutoAbsent'
      | 'mintCheckInToken'
      | 'getMyAttendance'
    >
  >;

  let marks: jest.Mocked<
    Pick<AttendanceMarkService, 'getRoster' | 'setMark' | 'markAllHere'>
  >;

  beforeEach(async () => {
    marks = {
      getRoster: jest.fn(),
      setMark: jest.fn(),
      markAllHere: jest.fn(),
    };
    attendanceService = {
      checkIn: jest.fn(),
      getAttendanceFor: jest.fn(),
      updateStatus: jest.fn(),
      markAutoAbsent: jest.fn(),
      mintCheckInToken: jest.fn(),
      getMyAttendance: jest.fn(),
    };

    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [AttendanceController],
      providers: [
        {
          provide: AttendanceService,
          useValue: attendanceService,
        },
        { provide: AttendanceMarkService, useValue: marks },
      ],
    }).compile();

    controller = module.get<AttendanceController>(AttendanceController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('checkIn', () => {
    it('should call attendanceService.checkIn with correct parameters', async () => {
      const eventId = 'event-1';
      const userId = 'user-1';
      const chapterId = 'chapter-1';
      const dto: CheckInDto = {};
      const expectedResult = { success: true };

      attendanceService.checkIn.mockResolvedValue(expectedResult as any);

      const result = await controller.checkIn(eventId, userId, chapterId, dto);

      expect(attendanceService.checkIn).toHaveBeenCalledWith(
        eventId,
        userId,
        chapterId,
        {
          token: undefined,
          manualCode: undefined,
          lat: undefined,
          lng: undefined,
        },
      );
      expect(result).toEqual(expectedResult);
    });

    it('forwards the scanner payload instead of discarding the DTO', async () => {
      // The defect this slice fixes: the controller used to `void dto;`, so a
      // scanned token and the member's coordinates never reached the service.
      const dto: CheckInDto = {
        token: 'signed-token',
        manualCode: '4KQ-88',
        lat: 42.7298,
        lng: -73.678,
      };
      attendanceService.checkIn.mockResolvedValue({ ok: true } as any);

      await controller.checkIn('event-1', 'user-1', 'chapter-1', dto);

      expect(attendanceService.checkIn).toHaveBeenCalledWith(
        'event-1',
        'user-1',
        'chapter-1',
        {
          token: 'signed-token',
          manualCode: '4KQ-88',
          lat: 42.7298,
          lng: -73.678,
        },
      );
    });
  });

  describe('mintCheckInToken', () => {
    it('should call attendanceService.mintCheckInToken with correct parameters', async () => {
      const expectedResult = { token: 't', manualCode: '4KQ-88' };
      attendanceService.mintCheckInToken.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.mintCheckInToken('event-1', 'chapter-1');

      expect(attendanceService.mintCheckInToken).toHaveBeenCalledWith(
        'event-1',
        'chapter-1',
      );
      expect(result).toEqual(expectedResult);
    });

    // The mint route hands out what admits members to the attendance record, so
    // it must carry the same officer gate as the roster read on this controller.
    // Asserted off the route metadata rather than by exercising the guard: the
    // guard itself is covered by its own spec, and what regresses in practice is
    // someone adding a route and forgetting the decorator.
    it('is gated on events:update', () => {
      const permissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        AttendanceController.prototype.mintCheckInToken,
      ) as string[] | undefined;

      expect(permissions).toEqual([SystemPermissions.EVENTS_UPDATE]);
    });

    it('does not gate plain self check-in, which every member may do', () => {
      const permissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        AttendanceController.prototype.checkIn,
      ) as string[] | undefined;

      expect(permissions).toBeUndefined();
    });
  });

  describe('mine', () => {
    it("wraps the caller's own row", async () => {
      const row = { id: 'attendance-1' };
      attendanceService.getMyAttendance.mockResolvedValue(row as any);

      await expect(
        controller.mine('event-1', 'user-1', 'chapter-1'),
      ).resolves.toEqual({ attendance: row });
      expect(attendanceService.getMyAttendance).toHaveBeenCalledWith(
        'event-1',
        'user-1',
        'chapter-1',
      );
    });

    it('answers null, not an empty body, when there is no row', async () => {
      attendanceService.getMyAttendance.mockResolvedValue(null);

      await expect(
        controller.mine('event-1', 'user-1', 'chapter-1'),
      ).resolves.toEqual({ attendance: null });
    });

    // Its own row needs no events:update, but it carries the members:view
    // gate GET /v1/events/:id does, so it answers no one that route refuses.
    it('is gated on members:view, as GET /v1/events/:id is', () => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          AttendanceController.prototype.mine,
        ),
      ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    });
  });

  describe('list', () => {
    it('reads the attendance as the caller may see it', async () => {
      const eventId = 'event-1';
      const chapterId = 'chapter-1';
      const expectedResult = [{ id: 'attendance-1' }];

      attendanceService.getAttendanceFor.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.list(eventId, chapterId, 'user-1');

      expect(attendanceService.getAttendanceFor).toHaveBeenCalledWith(
        eventId,
        chapterId,
        'user-1',
      );
      expect(result).toEqual(expectedResult);
    });

    // Who came (#6068): the read takes either permission, and every write on
    // the controller that changed a mark by `events:update` still does.
    it('reads for events:update or events:view_attendance, and writes for events:update only', () => {
      const proto = AttendanceController.prototype;
      expect(Reflect.getMetadata(PERMISSIONS_ANY_KEY, proto.list)).toEqual([
        SystemPermissions.EVENTS_UPDATE,
        SystemPermissions.EVENTS_VIEW_ATTENDANCE,
      ]);
      for (const write of [
        proto.updateStatus,
        proto.markByHand,
        proto.rollCallCheckIn,
        proto.undoRollCallCheckIn,
        proto.markAutoAbsent,
      ]) {
        expect(Reflect.getMetadata(PERMISSIONS_KEY, write)).toEqual([
          SystemPermissions.EVENTS_UPDATE,
        ]);
        expect(Reflect.getMetadata(PERMISSIONS_ANY_KEY, write)).toBeUndefined();
      }
    });
  });

  describe('updateStatus', () => {
    it('should call attendanceService.updateStatus with correct parameters', async () => {
      const eventId = 'event-1';
      const userId = 'user-1';
      const chapterId = 'chapter-1';
      const adminId = 'admin-1';
      const dto: UpdateAttendanceDto = {
        status: 'PRESENT',
        excuse_reason: 'Sick',
      };
      const expectedResult = { id: 'attendance-1' };

      attendanceService.updateStatus.mockResolvedValue(expectedResult as any);

      const result = await controller.updateStatus(
        eventId,
        userId,
        chapterId,
        adminId,
        dto,
      );

      expect(attendanceService.updateStatus).toHaveBeenCalledWith(
        eventId,
        userId,
        chapterId,
        dto.status,
        dto.excuse_reason,
        adminId,
      );
      expect(result).toEqual(expectedResult);
    });

    it('should fallback excuse_reason to null if not provided', async () => {
      const eventId = 'event-1';
      const userId = 'user-1';
      const chapterId = 'chapter-1';
      const adminId = 'admin-1';
      const dto: UpdateAttendanceDto = {
        status: 'PRESENT',
      };
      const expectedResult = { id: 'attendance-1' };

      attendanceService.updateStatus.mockResolvedValue(expectedResult as any);

      const result = await controller.updateStatus(
        eventId,
        userId,
        chapterId,
        adminId,
        dto,
      );

      expect(attendanceService.updateStatus).toHaveBeenCalledWith(
        eventId,
        userId,
        chapterId,
        dto.status,
        null,
        adminId,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('markAutoAbsent', () => {
    it('should call attendanceService.markAutoAbsent with correct parameters', async () => {
      const eventId = 'event-1';
      const chapterId = 'chapter-1';
      const expectedResult = { marked: 5 };

      attendanceService.markAutoAbsent.mockResolvedValue(expectedResult);

      const result = await controller.markAutoAbsent(eventId, chapterId);

      expect(attendanceService.markAutoAbsent).toHaveBeenCalledWith(
        eventId,
        chapterId,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('take attendance (#6449)', () => {
    it("reads the organizer's list for the caller", async () => {
      const roster = { event_id: 'event-1', rows: [] };
      marks.getRoster.mockResolvedValue(roster as any);

      await expect(
        controller.roster('event-1', 'chapter-1', 'user-1', MODULES),
      ).resolves.toBe(roster);
      expect(marks.getRoster).toHaveBeenCalledWith(
        'event-1',
        'chapter-1',
        'user-1',
        MODULES,
      );
    });

    it('passes a mark, and a clear, with who is marking', async () => {
      marks.setMark.mockResolvedValue({ user_id: 'member-1' } as any);

      const mark = (dto: { status: 'LATE' | null; study_minutes?: number }) =>
        controller.setMark(
          'event-1',
          'member-1',
          'chapter-1',
          'user-1',
          dto,
          MODULES,
        );
      await mark({ status: 'LATE', study_minutes: 45 });
      await mark({ status: null });

      expect(marks.setMark.mock.calls).toEqual([
        ['event-1', 'chapter-1', 'member-1', 'LATE', 'user-1', 45, MODULES],
        [
          'event-1',
          'chapter-1',
          'member-1',
          null,
          'user-1',
          undefined,
          MODULES,
        ],
      ]);
    });

    it('passes the list for mark all here', async () => {
      const result = { marked: ['a'], already_marked: 0, not_invited: 0 };
      marks.markAllHere.mockResolvedValue(result);

      await expect(
        controller.markAllHere(
          'event-1',
          'chapter-1',
          'user-1',
          { user_ids: ['a'] },
          MODULES,
        ),
      ).resolves.toBe(result);
      expect(marks.markAllHere).toHaveBeenCalledWith(
        'event-1',
        'chapter-1',
        ['a'],
        'user-1',
        MODULES,
      );
    });

    // The organizer is whoever made the event or holds events:update, which
    // a route permission can't say, so the service decides it. What the
    // routes must still carry is the gate every event read has; one of them
    // gaining events:update would lock the event's own creator out again.
    it.each(['roster', 'setMark', 'markAllHere'] as const)(
      '%s is gated on members:view, not events:update',
      (handler) => {
        expect(
          Reflect.getMetadata(
            PERMISSIONS_KEY,
            AttendanceController.prototype[handler],
          ),
        ).toEqual([SystemPermissions.MEMBERS_VIEW]);
      },
    );
  });
});
