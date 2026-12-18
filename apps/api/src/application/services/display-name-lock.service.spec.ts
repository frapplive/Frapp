import { DisplayNameLockService } from './display-name-lock.service';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { RbacService } from './rbac.service';
import type { ChapterAuditLogService } from './chapter-audit-log.service';

describe('DisplayNameLockService (#5801, #8209)', () => {
  const findByUser = jest.fn();
  const getEffectivePermissions = jest.fn();
  const record = jest.fn();
  const service = new DisplayNameLockService(
    { findByUser } as unknown as IMemberRepository,
    { getEffectivePermissions } as unknown as RbacService,
    { record } as unknown as ChapterAuditLogService,
  );

  const membership = (chapter_id: string, has_completed_onboarding = true) => ({
    id: `m-${chapter_id}`,
    user_id: 'u-1',
    chapter_id,
    has_completed_onboarding,
    created_at: '2026-11-01T00:00:00Z',
  });
  const confirmed = {
    id: 'u-1',
    name_confirmed_at: '2026-12-17T12:00:00Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getEffectivePermissions.mockResolvedValue([]);
  });

  it('locks a member once they confirmed their real name', async () => {
    findByUser.mockResolvedValue([membership('ch-1')]);
    await expect(service.isLocked(confirmed)).resolves.toBe(true);
  });

  it('leaves a new, unconfirmed member open while they name themselves', async () => {
    const now = new Date('2026-12-18T00:00:00Z');
    findByUser.mockResolvedValue([
      { ...membership('ch-1', false), created_at: '2026-12-17T12:00:00Z' },
    ]);
    await expect(
      service.isLocked({ id: 'u-1', name_confirmed_at: null }, now),
    ).resolves.toBe(false);
  });

  it('locks a settled member who has not confirmed yet', async () => {
    const now = new Date('2026-12-18T00:00:00Z');
    findByUser.mockResolvedValue([membership('ch-1')]);
    await expect(service.isLocked({ id: 'u-1' }, now)).resolves.toBe(true);
    // Never finished the welcome, but joined over a day ago.
    findByUser.mockResolvedValue([membership('ch-1', false)]);
    await expect(
      service.isLocked({ id: 'u-1', name_confirmed_at: null }, now),
    ).resolves.toBe(true);
  });

  it('exempts a member holding roles:manage there, the wildcard included', async () => {
    findByUser.mockResolvedValue([membership('ch-1')]);
    getEffectivePermissions.mockResolvedValue(['roles:manage']);
    await expect(service.isLocked(confirmed)).resolves.toBe(false);
    getEffectivePermissions.mockResolvedValue(['*']);
    await expect(service.isLocked(confirmed)).resolves.toBe(false);
  });

  it('never locks a member of two chapters, whom no officer may correct', async () => {
    findByUser.mockResolvedValue([membership('ch-1'), membership('ch-2')]);
    await expect(service.isLocked(confirmed)).resolves.toBe(false);
    expect(getEffectivePermissions).not.toHaveBeenCalled();
  });

  it('records a rename in every chapter the member is in', async () => {
    findByUser.mockResolvedValue([
      membership('ch-1'),
      membership('ch-2', false),
    ]);
    await service.recordRename(
      { id: 'u-1', email: 'ethan@example.com' },
      'Ethan Smith',
      'Paul',
    );
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalledWith({
      chapterId: 'ch-1',
      actorUserId: 'u-1',
      action: 'member_renamed',
      targetType: 'member',
      targetId: 'm-ch-1',
      diff: { display_name: { from: 'Ethan Smith', to: 'Paul' } },
    });
  });

  it("doesn't record a first name replacing the sign-in stand-in", async () => {
    findByUser.mockResolvedValue([membership('ch-1', false)]);
    for (const from of ['', 'Member', 'ethan']) {
      await service.recordRename(
        { id: 'u-1', email: 'ethan@example.com' },
        from,
        'Ethan Smith',
      );
    }
    expect(record).not.toHaveBeenCalled();
  });
});
