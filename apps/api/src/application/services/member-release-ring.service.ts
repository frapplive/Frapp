import { Injectable } from '@nestjs/common';
import type { ReleaseRing } from '#domain/entities/release-ring.entity';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { MemberService, type ProfileEditRefusal } from './member.service';
import { ReleaseRingService } from './release-ring.service';

const REFUSALS: Readonly<Record<ProfileEditRefusal, string>> = {
  self: "You can't change which build of the app you get yourself.",
  'out-of-reach':
    'You can only change this for members ranked below you or at your own rank.',
  'in-another-chapter':
    "This member is also in another chapter, so which build of the app they get can't be changed from here.",
};

type Ask = { memberId: string; chapterId: string; actorUserId: string };

/** An officer reads and sets one member's release ring (#7336). */
@Injectable()
export class MemberReleaseRingService {
  constructor(
    private readonly rings: ReleaseRingService,
    private readonly members: MemberService,
    private readonly auditLog: ChapterAuditLogService,
  ) {}

  async get(ask: Ask): Promise<{ ring: ReleaseRing }> {
    return this.rings.ringOf((await this.memberOf(ask)).user_id);
  }

  async set(ask: Ask, ring: ReleaseRing): Promise<{ ring: ReleaseRing }> {
    const member = await this.memberOf(ask);
    const { ring: from } = await this.rings.ringOf(member.user_id);
    await this.rings.setRingOf(member.user_id, ring, ask.actorUserId);
    if (from !== ring) {
      await this.auditLog.record({
        chapterId: ask.chapterId,
        actorUserId: ask.actorUserId,
        action: 'member_release_ring_set',
        targetType: 'member',
        targetId: member.id,
        diff: { app_version: { from, to: ring }, user_id: member.user_id },
      });
    }
    return { ring };
  }

  private memberOf(ask: Ask) {
    return this.members.memberInProfileReach(
      ask.memberId,
      ask.chapterId,
      ask.actorUserId,
      REFUSALS,
    );
  }
}
