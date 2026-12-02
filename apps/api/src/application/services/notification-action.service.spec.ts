import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type { Notification } from '#domain/entities/notification.entity';
import type { IServiceEntryRepository } from '#domain/repositories/service-entry.repository.interface';
import type { IEventExcuseRepository } from '#domain/repositories/event-excuse.repository.interface';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import type { ServiceEntry } from '#domain/entities/service-entry.entity';
import type { EventExcuse } from '#domain/entities/event-excuse.entity';
import type { EventAttendance } from '#domain/entities/event-attendance.entity';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { Member } from '#domain/entities/member.entity';
import type { NotificationService } from './notification.service';
import { NotificationActionService } from './notification-action.service';

const row = (id: string, data: Record<string, unknown>): Notification => ({
  id,
  chapter_id: 'ch-1',
  user_id: 'officer-1',
  title: 'title',
  body: 'body',
  data,
  read_at: null,
  created_at: '2026-12-02T10:00:00.000Z',
});

const hoursRow = (id: string, entryId: string, userId = 'member-1') =>
  row(id, {
    target: { screen: 'activity', view: 'hours', entryId },
    action: { type: 'service_hours', entryId, userId },
  });

const excuseRow = (id: string, eventId: string, userId: string) =>
  row(id, {
    target: { screen: 'events', eventId },
    excuseUserId: userId,
    chapterId: 'ch-1',
  });

const entry = (id: string, fields: Partial<ServiceEntry>) =>
  ({
    id,
    chapter_id: 'ch-1',
    status: 'PENDING',
    reviewed_by: null,
    ...fields,
  }) as ServiceEntry;

const excuse = (
  userId: string,
  fields: Partial<EventExcuse>,
  eventId = 'ev-1',
) =>
  ({
    event_id: eventId,
    user_id: userId,
    status: 'PENDING',
    decided_by: null,
    ...fields,
  }) as EventExcuse;

describe('NotificationActionService', () => {
  let serviceEntryRepo: jest.Mocked<Pick<IServiceEntryRepository, 'findByIds'>>;
  let excuseRepo: jest.Mocked<Pick<IEventExcuseRepository, 'findByEvents'>>;
  let attendanceRepo: jest.Mocked<Pick<IAttendanceRepository, 'findByEvents'>>;
  let memberRepo: jest.Mocked<Pick<IMemberRepository, 'findByChapter'>>;
  let notifications: jest.Mocked<
    Pick<NotificationService, 'listNotifications'>
  >;
  let service: NotificationActionService;

  const members = (...userIds: string[]) =>
    userIds.map((user_id) => ({ user_id }) as Member);

  beforeEach(() => {
    serviceEntryRepo = { findByIds: jest.fn().mockResolvedValue([]) };
    excuseRepo = { findByEvents: jest.fn().mockResolvedValue([]) };
    attendanceRepo = { findByEvents: jest.fn().mockResolvedValue([]) };
    memberRepo = { findByChapter: jest.fn().mockResolvedValue([]) };
    notifications = { listNotifications: jest.fn().mockResolvedValue([]) };
    service = new NotificationActionService(
      serviceEntryRepo as unknown as IServiceEntryRepository,
      excuseRepo as unknown as IEventExcuseRepository,
      attendanceRepo as unknown as IAttendanceRepository,
      memberRepo as unknown as IMemberRepository,
      notifications as unknown as NotificationService,
    );
  });

  it("lists the member's rows in the chapter, each with its action", async () => {
    const rows = [hoursRow('n-1', 'e-1'), row('n-2', {})];
    notifications.listNotifications.mockResolvedValue(rows);
    serviceEntryRepo.findByIds.mockResolvedValue([entry('e-1', {})]);

    const result = await service.list('officer-1', 'ch-1', { limit: 50 });

    expect(notifications.listNotifications).toHaveBeenCalledWith(
      'officer-1',
      'ch-1',
      { limit: 50 },
    );
    expect(result.map((r) => [r.id, r.action?.state ?? null])).toEqual([
      ['n-1', 'waiting'],
      ['n-2', null],
    ]);
  });

  it('reads nothing for a page with no row to answer', async () => {
    const rows = [row('n-1', { target: { screen: 'chat', channelId: 'c-1' } })];

    await expect(service.attach('ch-1', rows)).resolves.toEqual([
      { ...rows[0], action: null },
    ]);
    expect(serviceEntryRepo.findByIds).not.toHaveBeenCalled();
    expect(excuseRepo.findByEvents).not.toHaveBeenCalled();
    expect(attendanceRepo.findByEvents).not.toHaveBeenCalled();
  });

  it('says where each logged-hours ask stands, from one read bound to the chapter', async () => {
    serviceEntryRepo.findByIds.mockResolvedValue([
      entry('e-waiting', {}),
      entry('e-approved', { status: 'APPROVED', reviewed_by: 'officer-2' }),
      entry('e-rejected', { status: 'REJECTED', reviewed_by: 'officer-3' }),
    ]);

    const result = await service.attach('ch-1', [
      hoursRow('n-1', 'e-waiting'),
      hoursRow('n-2', 'e-approved'),
      hoursRow('n-3', 'e-rejected'),
      hoursRow('n-4', 'e-deleted'),
      // Two rows about one entry cost one id.
      hoursRow('n-5', 'e-waiting'),
    ]);

    expect(serviceEntryRepo.findByIds).toHaveBeenCalledTimes(1);
    expect(serviceEntryRepo.findByIds).toHaveBeenCalledWith('ch-1', [
      'e-waiting',
      'e-approved',
      'e-rejected',
      'e-deleted',
    ]);
    expect(result.map((r) => r.action)).toEqual([
      {
        type: 'service_hours',
        state: 'waiting',
        user_id: 'member-1',
        entry_id: 'e-waiting',
        event_id: null,
        answered_by: null,
      },
      {
        type: 'service_hours',
        state: 'approved',
        user_id: 'member-1',
        entry_id: 'e-approved',
        event_id: null,
        answered_by: 'officer-2',
      },
      {
        type: 'service_hours',
        state: 'declined',
        user_id: 'member-1',
        entry_id: 'e-rejected',
        event_id: null,
        answered_by: 'officer-3',
      },
      {
        type: 'service_hours',
        state: 'gone',
        user_id: 'member-1',
        entry_id: 'e-deleted',
        event_id: null,
        answered_by: null,
      },
      {
        type: 'service_hours',
        state: 'waiting',
        user_id: 'member-1',
        entry_id: 'e-waiting',
        event_id: null,
        answered_by: null,
      },
    ]);
  });

  it('says where each excuse stands, from one read of all their events', async () => {
    excuseRepo.findByEvents.mockResolvedValue([
      excuse('m-waiting', {}),
      excuse('m-approved', { status: 'APPROVED', decided_by: 'officer-2' }),
      excuse('m-declined', { status: 'DECLINED', decided_by: null }),
      excuse('m-waiting', {}, 'ev-2'),
    ]);
    memberRepo.findByChapter.mockResolvedValue(members('m-waiting'));

    const result = await service.attach('ch-1', [
      excuseRow('n-1', 'ev-1', 'm-waiting'),
      excuseRow('n-2', 'ev-1', 'm-approved'),
      excuseRow('n-3', 'ev-1', 'm-declined'),
      excuseRow('n-4', 'ev-1', 'm-withdrew'),
      excuseRow('n-5', 'ev-deleted', 'm-waiting'),
      excuseRow('n-6', 'ev-2', 'm-waiting'),
    ]);

    expect(excuseRepo.findByEvents.mock.calls).toEqual([
      ['ch-1', ['ev-1', 'ev-deleted', 'ev-2']],
    ]);
    // Attendance is read once, for the events with something waiting.
    expect(attendanceRepo.findByEvents.mock.calls).toEqual([
      [['ev-1', 'ev-2']],
    ]);
    expect(memberRepo.findByChapter.mock.calls).toEqual([['ch-1']]);
    expect(result.map((r) => r.action?.state)).toEqual([
      'waiting',
      'approved',
      'declined',
      'gone',
      'gone',
      'waiting',
    ]);
    expect(result[1].action).toEqual({
      type: 'excuse',
      state: 'approved',
      user_id: 'm-approved',
      entry_id: null,
      event_id: 'ev-1',
      answered_by: 'officer-2',
    });
  });

  it('reads a waiting excuse as gone while its sender is marked Here or Late at that event', async () => {
    excuseRepo.findByEvents.mockResolvedValue([
      excuse('m-here', {}),
      excuse('m-late', {}),
      excuse('m-absent', {}),
      excuse('m-none', {}),
      // Here at another event, still waiting at this one.
      excuse('m-here', {}, 'ev-2'),
    ]);
    memberRepo.findByChapter.mockResolvedValue(
      members('m-here', 'm-late', 'm-absent', 'm-none'),
    );
    attendanceRepo.findByEvents.mockResolvedValue([
      { event_id: 'ev-1', user_id: 'm-here', status: 'PRESENT' },
      { event_id: 'ev-1', user_id: 'm-late', status: 'LATE' },
      { event_id: 'ev-1', user_id: 'm-absent', status: 'ABSENT' },
    ] as EventAttendance[]);

    const result = await service.attach('ch-1', [
      excuseRow('n-1', 'ev-1', 'm-here'),
      excuseRow('n-2', 'ev-1', 'm-late'),
      excuseRow('n-3', 'ev-1', 'm-absent'),
      excuseRow('n-4', 'ev-1', 'm-none'),
      excuseRow('n-5', 'ev-2', 'm-here'),
    ]);

    expect(result.map((r) => r.action?.state)).toEqual([
      'gone',
      'gone',
      'waiting',
      'waiting',
      'waiting',
    ]);
  });

  it('reads a waiting excuse as gone once its sender has left the chapter', async () => {
    excuseRepo.findByEvents.mockResolvedValue([
      excuse('m-left', {}),
      excuse('m-here', {}),
      // A decided one keeps its answer whoever has left since.
      excuse('m-left-decided', { status: 'APPROVED', decided_by: 'officer-2' }),
    ]);
    memberRepo.findByChapter.mockResolvedValue(members('m-here'));

    const result = await service.attach('ch-1', [
      excuseRow('n-1', 'ev-1', 'm-left'),
      excuseRow('n-2', 'ev-1', 'm-here'),
      excuseRow('n-3', 'ev-1', 'm-left-decided'),
    ]);

    expect(result.map((r) => r.action?.state)).toEqual([
      'gone',
      'waiting',
      'approved',
    ]);
  });

  it('skips the roster and attendance reads when nothing waits', async () => {
    excuseRepo.findByEvents.mockResolvedValue([
      excuse('m-1', { status: 'APPROVED', decided_by: 'officer-2' }),
    ]);

    await service.attach('ch-1', [excuseRow('n-1', 'ev-1', 'm-1')]);

    expect(attendanceRepo.findByEvents).not.toHaveBeenCalled();
    expect(memberRepo.findByChapter).not.toHaveBeenCalled();
  });

  it('serves the list without actions, and reports it, when a read fails', async () => {
    const report = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    serviceEntryRepo.findByIds.mockRejectedValue(new Error('down'));
    const rows = [
      hoursRow('n-1', 'e-1'),
      row('n-2', { target: { screen: 'tasks', taskId: 't-1' } }),
    ];

    await expect(service.attach('ch-1', rows)).resolves.toEqual([
      { ...rows[0], action: null },
      { ...rows[1], action: null },
    ]);
    expect(report).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ site: 'notification-action-state' }),
    );
    report.mockRestore();
  });
});
