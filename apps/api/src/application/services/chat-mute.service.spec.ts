import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CHAT_MUTE_REFUSALS, ChatMuteService } from './chat-mute.service';
import { CHAT_TIMEOUT_NOTIFICATION_CATEGORY } from './chat-timeout.service';
import type { IChatChannelMuteRepository } from '#domain/repositories/chat-channel-mute.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { ChatChannelMute } from '#domain/entities/chat-channel-mute.entity';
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
  let mutes: ChatChannelMute[];
  let channel: { id: string; name: string; type: string };
  let muteRepo: jest.Mocked<IChatChannelMuteRepository>;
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
      find: jest.fn(
        async (_c: string, channelId: string, memberId: string) =>
          mutes.find(
            (m) => m.channel_id === channelId && m.member_id === memberId,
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
        const row: ChatChannelMute = {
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
        async (_c: string, channelId: string, memberId: string) => {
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

  const mute = (
    memberId: string,
    actor: string = USER.vicePresident,
    reason?: string,
  ) =>
    service.mute({
      chapterId: CHAPTER_ID,
      memberId,
      channelId: CHANNEL_ID,
      actorUserId: actor,
      reason,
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

  it('mutes a member ranked below, logs it without the reason, and tells them', async () => {
    const result = await mute(MEMBER.brother, USER.vicePresident, '  Spam  ');

    expect(result).toEqual({
      member_id: MEMBER.brother,
      channel_id: CHANNEL_ID,
      muted: true,
      reason: 'Spam',
    });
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
    expect(JSON.stringify(auditLog.record.mock.calls)).not.toContain('Spam');
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      byId(MEMBER.brother)!.user_id,
      CHAPTER_ID,
      expect.objectContaining({
        title: 'Muted in #general',
        body: 'Moiz Steenhuis muted you in #general. Reason: Spam',
        category: CHAT_TIMEOUT_NOTIFICATION_CATEGORY,
      }),
    );
  });

  it('changing the reason on a mute already there logs and pushes nothing new', async () => {
    await mute(MEMBER.brother);
    auditLog.record.mockClear();
    notifications.notifyUser.mockClear();

    await mute(MEMBER.brother, USER.vicePresident, 'Still spamming');

    expect(auditLog.record).not.toHaveBeenCalled();
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });

  it('refuses a DM, and a reason over 200 characters', async () => {
    channel = { ...channel, type: 'DM' };
    await expect(mute(MEMBER.brother)).rejects.toThrow(BadRequestException);
    channel = { ...channel, type: 'PUBLIC' };
    await expect(
      mute(MEMBER.brother, USER.vicePresident, 'x'.repeat(201)),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses muting a member who can’t read the channel, and unmutes them silently', async () => {
    memberReads = false;
    await expect(mute(MEMBER.brother)).rejects.toThrow(
      new BadRequestException(CHAT_MUTE_REFUSALS.cantRead),
    );

    mutes = [
      {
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

  it('reads the caller’s own mutes', async () => {
    await mute(MEMBER.brother, USER.vicePresident, 'Spam');
    await expect(
      service.mine(CHAPTER_ID, byId(MEMBER.brother)!.user_id),
    ).resolves.toEqual([{ channel_id: CHANNEL_ID, reason: 'Spam' }]);
    await expect(service.mine(CHAPTER_ID, 'nobody')).resolves.toEqual([]);
  });
});
