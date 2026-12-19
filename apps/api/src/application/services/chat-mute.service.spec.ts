import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CHAT_MUTE_REFUSALS, ChatMuteService } from './chat-mute.service';
import { CHAT_TIMEOUT_NOTIFICATION_CATEGORY } from './chat-timeout.service';
import type { IChatMuteRepository } from '#domain/repositories/chat-mute.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { ChatMute } from '#domain/entities/chat-mute.entity';
import type { Member } from '#domain/entities/member.entity';
import type { ChannelAccessService } from './channel-access.service';
import type { RbacService } from './rbac.service';
import type { ChapterAuditLogService } from './chapter-audit-log.service';
import type { NotificationService } from './notification.service';
import {
  CHAPTER_ID,
  MEMBER,
  USER,
  tieredChapterMembers,
  tieredRankContext,
} from '#test/helpers/tiered-chapter.fixture';

const CHANNEL_ID = '0c000000-0000-4000-8000-000000000001';

/** Chat mutes (#6334, spec/behavior/chat/README.md § Mutes). */
describe('ChatMuteService', () => {
  let members: Member[];
  let mutes: ChatMute[];
  let channel: { id: string; name: string; type: string };
  let muteRepo: jest.Mocked<IChatMuteRepository>;
  let channelAccess: { assertChannelAccess: jest.Mock; canRead: jest.Mock };
  let memberReads: boolean;
  let auditLog: { record: jest.Mock };
  let notifications: { notifyUser: jest.Mock };
  let service: ChatMuteService;

  const byId = (id: string) => members.find((m) => m.id === id) ?? null;

  beforeEach(() => {
    members = tieredChapterMembers();
    mutes = [];
    channel = { id: CHANNEL_ID, name: 'general', type: 'PUBLIC' };
    muteRepo = {
      findApplying: jest.fn(
        async (_c: string, channelId: string, memberId: string) =>
          mutes.find(
            (m) =>
              (m.channel_id === channelId || m.channel_id === null) &&
              m.member_id === memberId,
          ) ?? null,
      ),
      listForMember: jest.fn(async (_c: string, memberId: string) =>
        mutes.filter((m) => m.member_id === memberId),
      ),
      upsert: jest.fn(async (input) => {
        const before = mutes.find(
          (m) =>
            m.channel_id === input.channelId && m.member_id === input.memberId,
        );
        const row: ChatMute = {
          id: before?.id ?? `mute-${mutes.length + 1}`,
          channel_id: input.channelId,
          member_id: input.memberId,
          chapter_id: input.chapterId,
          reason: input.reason,
          muted_by: input.mutedBy,
          created_at: before?.created_at ?? '2026-11-30T00:00:00.000Z',
        };
        mutes = [...mutes.filter((m) => m !== before), row];
        return { mute: row, created: !before };
      }),
      delete: jest.fn(
        async (_c: string, channelId: string | null, memberId: string) => {
          const before = mutes.length;
          mutes = mutes.filter(
            (m) => !(m.channel_id === channelId && m.member_id === memberId),
          );
          return mutes.length < before;
        },
      ),
    };
    const memberRepo = {
      findById: jest.fn(async (id: string) => byId(id)),
      findByUserAndChapter: jest.fn(
        async (userId: string) =>
          members.find((m) => m.user_id === userId) ?? null,
      ),
    };
    memberReads = true;
    channelAccess = {
      assertChannelAccess: jest.fn(async () => channel),
      canRead: jest.fn(async () => memberReads),
    };
    auditLog = { record: jest.fn() };
    notifications = { notifyUser: jest.fn() };
    const users = {
      findDisplayIdentitiesByIds: jest.fn(async () => [
        { id: USER.vicePresident, display_name: 'Moiz Steenhuis' },
      ]),
    } as unknown as IUserRepository;
    const rbac = {
      getRankContext: jest.fn(async (_chapter: string, userId: string) =>
        tieredRankContext(userId),
      ),
    };
    service = new ChatMuteService(
      muteRepo,
      memberRepo as unknown as IMemberRepository,
      users,
      channelAccess as unknown as ChannelAccessService,
      rbac as unknown as RbacService,
      auditLog as unknown as ChapterAuditLogService,
      notifications as unknown as NotificationService,
    );
  });

  const mute = (memberId: string, actor: string = USER.vicePresident) =>
    service.mute({
      chapterId: CHAPTER_ID,
      memberId,
      channelId: CHANNEL_ID,
      actorUserId: actor,
    });

  describe('the rank rule (a timeout’s)', () => {
    it('refuses yourself, the President and anyone at or above you', async () => {
      await expect(mute(MEMBER.vicePresident)).rejects.toThrow(
        new ForbiddenException(CHAT_MUTE_REFUSALS.self),
      );
      await expect(mute(MEMBER.president)).rejects.toThrow(
        new ForbiddenException(CHAT_MUTE_REFUSALS.wildcard),
      );
      await expect(mute(MEMBER.vicePresident, USER.riskChair)).rejects.toThrow(
        new ForbiddenException(CHAT_MUTE_REFUSALS.outOfReach),
      );
      expect(muteRepo.upsert).not.toHaveBeenCalled();
    });
  });

  it('mutes a member ranked below, logs it, and tells them', async () => {
    const result = await mute(MEMBER.brother, USER.vicePresident);

    expect(result).toEqual({
      member_id: MEMBER.brother,
      channel_id: CHANNEL_ID,
      muted: true,
      reason: null,
    });
    // No reason since #8299; this clears one an older mute left.
    expect(muteRepo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ reason: null }),
    );
    expect(channelAccess.canRead).toHaveBeenCalledWith(
      CHANNEL_ID,
      CHAPTER_ID,
      byId(MEMBER.brother)!.user_id,
    );
    expect(channelAccess.assertChannelAccess).toHaveBeenCalledWith(
      CHANNEL_ID,
      CHAPTER_ID,
      USER.vicePresident,
      'read',
    );
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'member_muted',
        targetId: MEMBER.brother,
        diff: {
          user_id: byId(MEMBER.brother)!.user_id,
          channel_id: CHANNEL_ID,
          channel: '#general',
        },
      }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      byId(MEMBER.brother)!.user_id,
      CHAPTER_ID,
      expect.objectContaining({
        title: 'Muted in #general',
        body: 'Moiz Steenhuis muted you in #general.',
        category: CHAT_TIMEOUT_NOTIFICATION_CATEGORY,
      }),
    );
  });

  it('muting where they already are logs and pushes nothing new', async () => {
    await mute(MEMBER.brother);
    auditLog.record.mockClear();
    notifications.notifyUser.mockClear();

    await mute(MEMBER.brother, USER.vicePresident);

    expect(auditLog.record).not.toHaveBeenCalled();
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });

  it('refuses a DM', async () => {
    channel = { ...channel, type: 'DM' };
    await expect(mute(MEMBER.brother)).rejects.toThrow(BadRequestException);
  });

  it('refuses muting a member who can’t read the channel, and unmutes them silently', async () => {
    memberReads = false;
    await expect(mute(MEMBER.brother)).rejects.toThrow(
      new BadRequestException(CHAT_MUTE_REFUSALS.cantRead),
    );

    mutes = [
      {
        id: 'mute-1',
        channel_id: CHANNEL_ID,
        member_id: MEMBER.brother,
        chapter_id: CHAPTER_ID,
        reason: null,
        muted_by: USER.vicePresident,
        created_at: '2026-11-30T00:00:00.000Z',
      },
    ];
    await service.unmute({
      chapterId: CHAPTER_ID,
      memberId: MEMBER.brother,
      channelId: CHANNEL_ID,
      actorUserId: USER.vicePresident,
    });
    expect(mutes).toEqual([]);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'member_unmuted' }),
    );
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });

  it('refuses a member of another chapter as not found', async () => {
    members = members.map((m) =>
      m.id === MEMBER.brother ? { ...m, chapter_id: 'elsewhere' } : m,
    );
    await expect(mute(MEMBER.brother)).rejects.toThrow(NotFoundException);
  });

  it('unmutes under the same rule, logging and telling only when there was a mute', async () => {
    const unmute = (actor: string = USER.vicePresident) =>
      service.unmute({
        chapterId: CHAPTER_ID,
        memberId: MEMBER.brother,
        channelId: CHANNEL_ID,
        actorUserId: actor,
      });

    await expect(unmute()).resolves.toMatchObject({ muted: false });
    expect(auditLog.record).not.toHaveBeenCalled();

    await mute(MEMBER.brother);
    auditLog.record.mockClear();
    notifications.notifyUser.mockClear();
    await unmute();

    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'member_unmuted' }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      expect.any(String),
      CHAPTER_ID,
      expect.objectContaining({ title: 'Unmuted in #general' }),
    );
    expect(mutes).toEqual([]);
  });

  it('refuses an unmute from someone who couldn’t have muted them', async () => {
    mutes = [
      {
        id: 'mute-1',
        channel_id: CHANNEL_ID,
        member_id: MEMBER.vicePresident,
        chapter_id: CHAPTER_ID,
        reason: null,
        muted_by: USER.president,
        created_at: '2026-11-30T00:00:00.000Z',
      },
    ];
    await expect(
      service.unmute({
        chapterId: CHAPTER_ID,
        memberId: MEMBER.vicePresident,
        channelId: CHANNEL_ID,
        actorUserId: USER.riskChair,
      }),
    ).rejects.toThrow(new ForbiddenException(CHAT_MUTE_REFUSALS.outOfReach));
    expect(muteRepo.delete).not.toHaveBeenCalled();
  });

  // Every channel (#6334): no channel to read, so no read checks; the push
  // and Logs say "every channel".
  it('mutes and unmutes a member in every channel', async () => {
    const result = await service.mute({
      chapterId: CHAPTER_ID,
      memberId: MEMBER.brother,
      channelId: null,
      actorUserId: USER.vicePresident,
    });
    expect(result).toEqual({
      member_id: MEMBER.brother,
      channel_id: null,
      muted: true,
      reason: null,
    });
    expect(channelAccess.assertChannelAccess).not.toHaveBeenCalled();
    expect(channelAccess.canRead).not.toHaveBeenCalled();
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'member_muted',
        diff: {
          user_id: byId(MEMBER.brother)!.user_id,
          channel_id: null,
          channel: 'every channel',
        },
      }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      byId(MEMBER.brother)!.user_id,
      CHAPTER_ID,
      expect.objectContaining({ title: 'Muted in every channel' }),
    );

    notifications.notifyUser.mockClear();
    await service.unmute({
      chapterId: CHAPTER_ID,
      memberId: MEMBER.brother,
      channelId: null,
      actorUserId: USER.vicePresident,
    });
    expect(mutes).toEqual([]);
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      expect.any(String),
      CHAPTER_ID,
      expect.objectContaining({ title: 'Unmuted everywhere' }),
    );
  });

  it('holds the rank rule for a mute in every channel too', async () => {
    await expect(
      service.mute({
        chapterId: CHAPTER_ID,
        memberId: MEMBER.vicePresident,
        channelId: null,
        actorUserId: USER.riskChair,
      }),
    ).rejects.toThrow(new ForbiddenException(CHAT_MUTE_REFUSALS.outOfReach));
  });

  it('reads the caller’s own mutes', async () => {
    await mute(MEMBER.brother, USER.vicePresident);
    await expect(
      service.mine(CHAPTER_ID, byId(MEMBER.brother)!.user_id),
    ).resolves.toEqual([{ channel_id: CHANNEL_ID, reason: null }]);
    await expect(service.mine(CHAPTER_ID, 'nobody')).resolves.toEqual([]);
  });

  it('serves no mutes to a `*` holder, who posts through one', async () => {
    // A mute left from before they held `*` (a transfer of the presidency).
    mutes = [
      {
        id: 'mute-old',
        channel_id: CHANNEL_ID,
        member_id: MEMBER.president,
        chapter_id: CHAPTER_ID,
        reason: null,
        muted_by: MEMBER.vicePresident,
        created_at: '2026-11-30T00:00:00.000Z',
      },
    ];
    await expect(service.mine(CHAPTER_ID, USER.president)).resolves.toEqual([]);
  });
});
