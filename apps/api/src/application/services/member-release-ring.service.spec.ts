import type { ChapterAuditLogService } from './chapter-audit-log.service';
import type { MemberService } from './member.service';
import { MemberReleaseRingService } from './member-release-ring.service';
import type { ReleaseRingService } from './release-ring.service';
import { NotAllowedError } from '#domain/errors/domain-error';

const ASK = { memberId: 'm1', chapterId: 'c1', actorUserId: 'officer-1' };

function setup(current: 'beta' | 'stable') {
  const rings = {
    ringOf: jest.fn(() => Promise.resolve({ ring: current })),
    setRingOf: jest.fn(() => Promise.resolve()),
  };
  const members = {
    memberInProfileReach: jest.fn(() =>
      Promise.resolve({ id: 'm1', user_id: 'u1' }),
    ),
  };
  const auditLog = { record: jest.fn(() => Promise.resolve()) };
  const service = new MemberReleaseRingService(
    rings as unknown as ReleaseRingService,
    members as unknown as MemberService,
    auditLog as unknown as ChapterAuditLogService,
  );
  return { service, rings, members, auditLog };
}

describe('MemberReleaseRingService', () => {
  it("sets the member's ring and logs who changed it", async () => {
    const { service, rings, auditLog } = setup('stable');
    await expect(service.set(ASK, 'beta')).resolves.toEqual({ ring: 'beta' });
    expect(rings.setRingOf).toHaveBeenCalledWith('u1', 'beta', 'officer-1');
    expect(auditLog.record).toHaveBeenCalledWith({
      chapterId: 'c1',
      actorUserId: 'officer-1',
      action: 'member_release_ring_set',
      targetType: 'member',
      targetId: 'm1',
      diff: { app_version: { from: 'stable', to: 'beta' }, user_id: 'u1' },
    });
  });

  it('logs nothing when the ring is the one they have', async () => {
    const { service, auditLog } = setup('beta');
    await service.set(ASK, 'beta');
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('neither reads nor writes the ring of a member out of reach', async () => {
    const { service, rings, members } = setup('stable');
    members.memberInProfileReach.mockRejectedValue(new NotAllowedError());
    await expect(service.get(ASK)).rejects.toThrow(NotAllowedError);
    await expect(service.set(ASK, 'beta')).rejects.toThrow(NotAllowedError);
    expect(rings.ringOf).not.toHaveBeenCalled();
    expect(rings.setRingOf).not.toHaveBeenCalled();
  });
});
