import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ChannelAccessService,
  ReportedMessageGrant,
} from './channel-access.service';
import type { ChatMessageReportView } from '#domain/entities/chat-moderation.entity';
import { ARCHIVED_CHANNEL_REFUSAL } from '@repo/validation';
import { RbacService } from './rbac.service';
import { ChannelCacheService } from './channel-cache.service';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  EMPTY_ACCESS_HOLDER,
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';

// What a who-can-see or who-can-post list names (#3722), and the holders
// `RbacService.getChannelAccessHolder` answers with.
const OFFICERS = 'tier:00000000-0000-4000-8000-0000000000e1';
const SECRET = 'role:00000000-0000-4000-8000-00000000c0de';
const ALUMNI = 'role:00000000-0000-4000-8000-0000000a1a11';
const holderOf = (...entries: string[]): ChannelAccessHolder => ({
  ...MEMBER_ACCESS_HOLDER,
  entries: new Set(entries),
});
const WILDCARD: ChannelAccessHolder = {
  ...MEMBER_ACCESS_HOLDER,
  wildcard: true,
};
const ALUMNUS: ChannelAccessHolder = {
  ...holderOf(ALUMNI),
  alumniEntries: new Set([ALUMNI]),
};

describe('ChannelAccessService', () => {
  let service: ChannelAccessService;
  let channelCache: ChannelCacheService;
  let mockChannelRepo: jest.Mocked<IChatChannelRepository>;
  let mockMessageRepo: jest.Mocked<IChatMessageRepository>;
  let mockMemberRepo: jest.Mocked<IMemberRepository>;
  let mockMuteRepo: { findApplying: jest.Mock };
  let mockRbac: {
    getChannelAccessHolder: jest.Mock;
    getChapterMemberAccess: jest.Mock;
  };

  const publicChannel: ChatChannel = {
    id: 'ch-public',
    chapter_id: 'chap-1',
    name: 'general',
    description: null,
    type: 'PUBLIC',
    required_permissions: null,
    who_can_see: null,
    who_can_post: null,
    member_ids: null,
    category_id: null,
    is_read_only: false,
    created_at: '2026-01-01T00:00:00.000Z',
    archived_at: null,
    default_notification_level: null,
    is_default: false,
    is_audit_log: false,
    display_locked: false,
    created_by: null,
  };

  const privateChannel: ChatChannel = {
    ...publicChannel,
    id: 'ch-private',
    type: 'PRIVATE',
    member_ids: ['member-of-private'],
  };

  const roleGatedChannel: ChatChannel = {
    ...publicChannel,
    id: 'ch-role',
    type: 'ROLE_GATED',
    who_can_see: [SECRET],
  };

  const readOnlyChannel: ChatChannel = {
    ...publicChannel,
    id: 'ch-announce',
    is_read_only: true,
    who_can_post: [OFFICERS],
  };

  // Carries real role_ids: the alumni lookup is fed from this row, and a test
  // that leaves them undefined cannot tell a correct call from a garbage one.
  const member = { id: 'm-1', role_ids: ['role-alumni'] } as Member;

  beforeEach(async () => {
    mockChannelRepo = {
      findById: jest.fn(),
      findByChapter: jest.fn(),
      findByIds: jest.fn(),
      findDm: jest.fn(),
      findPushRouting: jest.fn(),
      createDm: jest.fn(),
      findByName: jest.fn(),
      findAuditLog: jest.fn(),
      createMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      leaveGroupDm: jest.fn(),
      findRoleGates: jest.fn(),
      addPrivateChannelMember: jest.fn(),
      removePrivateChannelMember: jest.fn(),
      removeUserFromPrivateChannels: jest.fn(),
      setDefault: jest.fn(),
      reorder: jest.fn(),
    };
    mockMessageRepo = {
      findById: jest.fn(),
      findDeletedAmong: jest.fn().mockResolvedValue([]),
      findByChannel: jest.fn(),
      findPinnedByChannel: jest.fn(),
      updateIfLiveAndUnscheduled: jest.fn(),
      findImportantInChannel: jest.fn(),
      findLatestPerChannel: jest.fn(),
      countPinnedByChannel: jest.fn(),
      findPollsByChapter: jest.fn(),
      readActivityCards: jest.fn(),
      findByClientMessageId: jest.fn(),
      findAuthorAvatarPaths: jest.fn(),
      insertIdempotent: jest.fn(),
      compareAndSetFlag: jest.fn(),
      updateIfLive: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    };
    mockMemberRepo = {
      completeOnboarding: jest.fn(),
      clearChatTimeout: jest.fn(),
      findEndedChatTimeouts: jest.fn(),
      findById: jest.fn(),
      findByUser: jest.fn(),
      findByUserAndChapter: jest.fn(),
      findByChapter: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findChapterMemberIdentities: jest.fn(),
      transferPresidencyAtomic: jest.fn(),
      claimPresidencyAtomic: jest.fn(),
      setRoleIds: jest.fn(),
      setSelfAssignedRole: jest.fn(),
      countByChapter: jest.fn(),
    };
    mockRbac = {
      // Default: an active member holding nothing a list names.
      getChannelAccessHolder: jest.fn().mockResolvedValue(MEMBER_ACCESS_HOLDER),
      getChapterMemberAccess: jest.fn().mockResolvedValue([]),
    };

    // Default: nobody is muted anywhere (#6334).
    mockMuteRepo = { findApplying: jest.fn().mockResolvedValue(null) };
    channelCache = new ChannelCacheService();

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        ChannelAccessService,
        { provide: ChannelCacheService, useValue: channelCache },
        { provide: CHAT_CHANNEL_REPOSITORY, useValue: mockChannelRepo },
        { provide: CHAT_MESSAGE_REPOSITORY, useValue: mockMessageRepo },
        { provide: MEMBER_REPOSITORY, useValue: mockMemberRepo },
        { provide: RbacService, useValue: mockRbac },
        { provide: CHAT_MUTE_REPOSITORY, useValue: mockMuteRepo },
      ],
    }).compile();

    service = moduleRef.get(ChannelAccessService);
  });

  describe('assertChannelAccess', () => {
    it('throws 404 when the channel does not resolve within the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.assertChannelAccess('ch-x', 'chap-1', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('allows a chapter member to read a PUBLIC channel and returns it', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const result = await service.assertChannelAccess(
        'ch-public',
        'chap-1',
        'user-1',
      );

      expect(result).toBe(publicChannel);
      // Even a channel everyone sees reads the roles: `members:view` decides
      // every channel (#5643).
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });

    // #5643: the chat routes and `can_read_chat_channel` refuse a member
    // without `members:view`, and so does every path through here, the AI
    // catch-up (`ChatCatchUpService`) included, which no route guard covers.
    it.each([
      ['a PUBLIC channel', 'ch-public'],
      ['a DM they are in', 'ch-dm'],
    ])('refuses %s to a member without members:view', async (_label, id) => {
      mockChannelRepo.findById.mockResolvedValue(
        id === 'ch-dm'
          ? {
              ...publicChannel,
              id: 'ch-dm',
              type: 'DM',
              member_ids: ['user-1', 'user-2'],
            }
          : publicChannel,
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValue(EMPTY_ACCESS_HOLDER);

      await expect(
        service.assertChannelAccess(id, 'chap-1', 'user-1'),
      ).rejects.toThrow('You do not have access to this channel');
    });

    it('denies a non-member of the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'ghost'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows a PRIVATE channel only for a listed member', async () => {
      mockChannelRepo.findById.mockResolvedValue(privateChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      await expect(
        service.assertChannelAccess(
          'ch-private',
          'chap-1',
          'member-of-private',
        ),
      ).resolves.toBe(privateChannel);

      await expect(
        service.assertChannelAccess('ch-private', 'chap-1', 'outsider'),
      ).rejects.toThrow(ForbiddenException);
    });

    it("gates a channel on its who-can-see list, read from the caller's roles", async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGatedChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      mockRbac.getChannelAccessHolder.mockResolvedValueOnce(holderOf(SECRET));
      await expect(
        service.assertChannelAccess('ch-role', 'chap-1', 'user-1'),
      ).resolves.toBe(roleGatedChannel);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledWith(
        'chap-1',
        member,
        false,
      );

      mockRbac.getChannelAccessHolder.mockResolvedValueOnce(
        MEMBER_ACCESS_HOLDER,
      );
      await expect(
        service.assertChannelAccess('ch-role', 'chap-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it("asks for the caller's groups only when a list names a group (#4076)", async () => {
      const groupChannel: ChatChannel = {
        ...roleGatedChannel,
        who_can_see: ['group:g-floor'],
      };
      mockChannelRepo.findById.mockResolvedValue(groupChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValueOnce(
        holderOf('group:g-floor'),
      );

      await expect(
        service.assertChannelAccess('ch-role', 'chap-1', 'user-1'),
      ).resolves.toBe(groupChannel);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledWith(
        'chap-1',
        member,
        true,
      );
    });

    it('gates posting on the who-can-post list', async () => {
      mockChannelRepo.findById.mockResolvedValue(readOnlyChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      // Read is fine for any member.
      await expect(
        service.assertChannelAccess('ch-announce', 'chap-1', 'user-1', 'read'),
      ).resolves.toBe(readOnlyChannel);

      // Post is denied off the list...
      await expect(
        service.assertChannelAccess('ch-announce', 'chap-1', 'user-1', 'post'),
      ).rejects.toThrow(ForbiddenException);

      // ...and allowed on it.
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
      await expect(
        service.assertChannelAccess('ch-announce', 'chap-1', 'user-1', 'post'),
      ).resolves.toEqual(readOnlyChannel);
    });

    // #348: an archived Group DM (membership dropped to <= 1 via leave) stays
    // readable by whoever remains in `member_ids`, but is frozen for writes.
    // `canAccessChannel` itself has the unconditional (even a `*` holder
    // can't override it) version of this test — this one just confirms the
    // service wires `archived_at` through to the predicate at all.
    it('lets a remaining member keep reading an archived Group DM but denies posting', async () => {
      const archivedGroupDm: ChatChannel = {
        ...publicChannel,
        id: 'ch-archived',
        type: 'GROUP_DM',
        member_ids: ['user-1'],
        archived_at: '2026-01-02T00:00:00.000Z',
      };
      mockChannelRepo.findById.mockResolvedValue(archivedGroupDm);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      await expect(
        service.assertChannelAccess('ch-archived', 'chap-1', 'user-1', 'read'),
      ).resolves.toBe(archivedGroupDm);

      await expect(
        service.assertChannelAccess('ch-archived', 'chap-1', 'user-1', 'post'),
      ).rejects.toThrow(ForbiddenException);
    });

    // #5388: the member still reading it is told why a write was refused, so
    // a card tap from an old client doesn't read as lost access.
    it.each(['post', 'answer', 'close', 'thread'] as const)(
      'refuses a %s in an archived Group DM with the archive sentence',
      async (operation) => {
        mockChannelRepo.findById.mockResolvedValue({
          ...publicChannel,
          id: 'ch-archived',
          type: 'GROUP_DM',
          member_ids: ['user-1'],
          archived_at: '2026-01-02T00:00:00.000Z',
        });
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

        await expect(
          service.assertChannelAccess(
            'ch-archived',
            'chap-1',
            'user-1',
            operation,
          ),
        ).rejects.toThrow(ARCHIVED_CHANNEL_REFUSAL);
      },
    );

    it('keeps the generic refusal for someone who left an archived Group DM', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...publicChannel,
        id: 'ch-archived',
        type: 'GROUP_DM',
        member_ids: ['someone-else'],
        archived_at: '2026-01-02T00:00:00.000Z',
      });
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      await expect(
        service.assertChannelAccess(
          'ch-archived',
          'chap-1',
          'user-1',
          'answer',
        ),
      ).rejects.toThrow('You do not have access to this channel');
    });
  });

  describe('readersOf', () => {
    const member = (user_id: string, channel_access: ChannelAccessHolder) => ({
      user_id,
      permissions: new Set<string>(),
      top_role_rank: null,
      top_tier: null,
      top_role: null,
      channel_access,
    });

    it('answers each channel by the reader rule, from one chapter-wide resolve', async () => {
      mockRbac.getChapterMemberAccess.mockResolvedValue([
        member('president', WILDCARD),
        member('secret-holder', holderOf(SECRET)),
        member('member-of-private', MEMBER_ACCESS_HOLDER),
      ]);

      const readers = await service.readersOf('chap-1', [
        publicChannel,
        privateChannel,
        roleGatedChannel,
      ]);

      expect(readers.get('ch-public')).toEqual(
        new Set(['president', 'secret-holder', 'member-of-private']),
      );
      expect(readers.get('ch-private')).toEqual(new Set(['member-of-private']));
      expect(readers.get('ch-role')).toEqual(
        new Set(['president', 'secret-holder']),
      );
      expect(mockRbac.getChapterMemberAccess).toHaveBeenCalledTimes(1);
      expect(mockRbac.getChapterMemberAccess).toHaveBeenCalledWith(
        'chap-1',
        false,
        undefined,
      );
    });

    it('reads group memberships when a channel is opened by a group, so a committee counts its members', async () => {
      mockRbac.getChapterMemberAccess.mockImplementation(
        (_chapterId: string, withGroups: boolean) =>
          Promise.resolve([
            member(
              'committee-member',
              withGroups ? holderOf('group:g-social') : MEMBER_ACCESS_HOLDER,
            ),
            member('outsider', MEMBER_ACCESS_HOLDER),
          ]),
      );

      const readers = await service.readersOf('chap-1', [
        publicChannel,
        {
          ...roleGatedChannel,
          id: 'ch-social',
          who_can_see: ['group:g-social'],
        },
      ]);

      expect(readers.get('ch-social')).toEqual(new Set(['committee-member']));
      expect(mockRbac.getChapterMemberAccess).toHaveBeenCalledWith(
        'chap-1',
        true,
        undefined,
      );
    });

    it('reads nothing for no channels', async () => {
      await expect(service.readersOf('chap-1', [])).resolves.toEqual(new Map());
      expect(mockRbac.getChapterMemberAccess).not.toHaveBeenCalled();
    });
  });

  describe('listChannelMembers', () => {
    const access = [
      {
        user_id: 'president',
        permissions: new Set(['*']),
        top_role_rank: 0,
        top_tier: { id: 't-cabinet', name: 'Cabinet', position: 1 },
        top_role: { id: 'r-pres', name: 'President', title: 'President' },
        channel_access: WILDCARD,
      },
      {
        user_id: 'member-of-private',
        permissions: new Set<string>(),
        top_role_rank: 4,
        top_tier: null,
        top_role: { id: 'r-mem', name: 'Member', title: 'Member' },
        channel_access: MEMBER_ACCESS_HOLDER,
      },
      {
        user_id: 'secret-holder',
        permissions: new Set<string>(),
        top_role_rank: 2,
        top_tier: null,
        top_role: { id: 'r-sec', name: 'Secret', title: 'Secret' },
        channel_access: holderOf(SECRET),
      },
      {
        user_id: 'no-role',
        permissions: new Set<string>(),
        top_role_rank: null,
        top_tier: null,
        top_role: null,
        channel_access: MEMBER_ACCESS_HOLDER,
      },
    ];

    beforeEach(() => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);
      mockRbac.getChapterMemberAccess.mockResolvedValue(access);
    });

    it('lists every chapter member for a PUBLIC channel, with their rank', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      const result = await service.listChannelMembers(
        'ch-public',
        'chap-1',
        'user-1',
      );

      expect(result).toEqual([
        {
          user_id: 'president',
          role_rank: 0,
          role_id: 'r-pres',
          role_name: 'President',
          title: 'President',
          tier_id: 't-cabinet',
          tier_name: 'Cabinet',
          tier_rank: 1,
        },
        {
          user_id: 'member-of-private',
          role_rank: 4,
          role_id: 'r-mem',
          role_name: 'Member',
          title: 'Member',
          tier_id: null,
          tier_name: null,
          tier_rank: null,
        },
        {
          user_id: 'secret-holder',
          role_rank: 2,
          role_id: 'r-sec',
          role_name: 'Secret',
          title: 'Secret',
          tier_id: null,
          tier_name: null,
          tier_rank: null,
        },
        {
          user_id: 'no-role',
          role_rank: null,
          role_id: null,
          role_name: null,
          title: null,
          tier_id: null,
          tier_name: null,
          tier_rank: null,
        },
      ]);
      expect(mockRbac.getChapterMemberAccess).toHaveBeenCalledWith(
        'chap-1',
        false,
        undefined,
        true,
      );
    });

    it('lists only who its who-can-see list names, and the wildcard', async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGatedChannel);

      const result = await service.listChannelMembers(
        'ch-role',
        'chap-1',
        'user-1',
      );

      expect(result.map((entry) => entry.user_id)).toEqual([
        'president',
        'secret-holder',
      ]);
      // One chapter-wide resolve, never a lookup per listed member.
      expect(mockRbac.getChapterMemberAccess).toHaveBeenCalledTimes(1);
    });

    it('lists only `member_ids` for a PRIVATE channel, wildcard or not', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...privateChannel,
        member_ids: ['member-of-private', 'user-1'],
      });

      const result = await service.listChannelMembers(
        'ch-private',
        'chap-1',
        'user-1',
      );

      expect(result).toEqual([
        {
          user_id: 'member-of-private',
          role_rank: 4,
          role_id: 'r-mem',
          role_name: 'Member',
          title: 'Member',
          tier_id: null,
          tier_name: null,
          tier_rank: null,
        },
      ]);
    });

    it('files an Everyone holder under "Members", never under a role called Everyone (#4191)', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockRbac.getChapterMemberAccess.mockResolvedValue([
        {
          user_id: 'plain-member',
          permissions: new Set<string>(),
          top_role_rank: 4,
          top_tier: null,
          top_role: {
            id: 'r-everyone',
            name: 'Everyone',
            title: null,
            everyone: true,
          },
          channel_access: MEMBER_ACCESS_HOLDER,
        },
      ]);

      const result = await service.listChannelMembers(
        'ch-public',
        'chap-1',
        'user-1',
      );

      expect(result).toEqual([
        {
          user_id: 'plain-member',
          role_rank: 4,
          role_id: 'r-everyone',
          role_name: 'Members',
          title: null,
          tier_id: null,
          tier_name: null,
          tier_rank: null,
        },
      ]);
    });

    it('refuses a caller who cannot read the channel, before any roster read', async () => {
      mockChannelRepo.findById.mockResolvedValue(privateChannel);

      await expect(
        service.listChannelMembers('ch-private', 'chap-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockRbac.getChapterMemberAccess).not.toHaveBeenCalled();
    });

    it('answers 404 for a channel outside the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.listChannelMembers('ch-x', 'chap-1', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // Alumni have no chat rule of their own since 2026-11-30
  // (spec/behavior/alumni.md): a channel's who can see and who can post
  // decide what they read and post, as for any member.
  describe('assertChannelAccess — Alumni posting', () => {
    // The shape the seeder persists (#3722): the Alumni role on who can see,
    // and anyone who can see may post.
    const alumniChannel: ChatChannel = {
      ...publicChannel,
      id: 'ch-alumni',
      name: 'alumni',
      type: 'ROLE_GATED',
      who_can_see: [OFFICERS, ALUMNI],
    };

    // FRA-321's shape: a channel alumni can see but whose who-can-post list
    // leaves them out. Seeing it must not let them post.
    const execChannel: ChatChannel = {
      ...publicChannel,
      id: 'ch-exec',
      name: 'exec-board',
      type: 'ROLE_GATED',
      is_read_only: true,
      who_can_see: [OFFICERS, ALUMNI],
      who_can_post: [OFFICERS],
    };

    const dmChannel: ChatChannel = {
      ...publicChannel,
      id: 'ch-dm',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };

    beforeEach(() => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValue(ALUMNUS);
    });

    it('lets an alumni member read an operational PUBLIC channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'read'),
      ).resolves.toBe(publicChannel);
    });

    // A chapter's report (2026-11-30): a grad read every open channel and
    // could post in none, though the channel's settings said everyone may post.
    it('lets an alumni member post in an open PUBLIC channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(publicChannel);
    });

    it('lets an alumni member reply in a thread in an open channel (#3785)', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        service.assertChannelAccess('ch-1', 'chap-1', 'user-1', 'thread'),
      ).resolves.toBe(publicChannel);
    });

    it('lets an alumni member post in a PRIVATE channel they belong to', async () => {
      const own = { ...privateChannel, member_ids: ['user-1'] };
      mockChannelRepo.findById.mockResolvedValue(own);

      await expect(
        service.assertChannelAccess('ch-private', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(own);
    });

    it('allows an alumni member to post in the seeded #alumni channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(alumniChannel);

      await expect(
        service.assertChannelAccess('ch-alumni', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(alumniChannel);
    });

    // FRA-321: a channel alumni can see whose who-can-post list leaves them
    // out stays closed to their posts. Who can post decides.
    it('denies an alumni member posting where who can post leaves them out', async () => {
      mockChannelRepo.findById.mockResolvedValue(execChannel);

      await expect(
        service.assertChannelAccess('ch-exec', 'chap-1', 'user-1', 'post'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('still lets an alumni member read that channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(execChannel);

      await expect(
        service.assertChannelAccess('ch-exec', 'chap-1', 'user-1', 'read'),
      ).resolves.toBe(execChannel);
    });

    it('allows an alumni member to post in a DM', async () => {
      mockChannelRepo.findById.mockResolvedValue(dmChannel);

      await expect(
        service.assertChannelAccess('ch-dm', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(dmChannel);
    });

    it('does not restrict a President who also carries the Alumni role', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockRbac.getChannelAccessHolder.mockResolvedValue({
        ...ALUMNUS,
        wildcard: true,
      });

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(publicChannel);
    });

    it('leaves active members unaffected', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(publicChannel);
    });

    // Regression guard: without asserting the ARGUMENTS, the lookup can be
    // silently mis-wired (wrong chapter, wrong role ids) so every list
    // decides on the wrong roles while the suite stays green.
    it('resolves what the caller holds against their own chapter and roles', async () => {
      mockChannelRepo.findById.mockResolvedValue(readOnlyChannel);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'post'),
      ).rejects.toThrow(ForbiddenException);

      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledWith(
        'chap-1',
        member,
        false,
      );
    });

    it('lets an alumni member vote', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'vote'),
      ).resolves.toBe(publicChannel);
    });

    it('still enforces who can post on a vote', async () => {
      mockChannelRepo.findById.mockResolvedValue(readOnlyChannel);

      await expect(
        service.assertChannelAccess('ch-announce', 'chap-1', 'user-1', 'vote'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // #2311, option 1: the report row as a capability over exactly one message.
  // The grant is the one way past the channel predicate, so every edge of it is
  // pinned here, where the predicate lives.
  describe('assertMessageAccess — reported-message grant', () => {
    const OFFICER = 'user-officer';
    const dmChannel: ChatChannel = {
      ...publicChannel,
      id: 'ch-dm',
      name: 'dm-a-b',
      type: 'DM',
      member_ids: ['user-a', 'user-b'],
    };
    const reported = {
      id: 'msg-reported',
      channel_id: 'ch-dm',
      sender_id: 'user-b',
      content: 'reported text',
      is_deleted: false,
    } as ChatMessage;
    const sibling = { ...reported, id: 'msg-sibling', content: 'unreported' };
    const openReport: ChatMessageReportView = {
      id: 'report-1',
      chapter_id: 'chap-1',
      message_id: 'msg-reported',
      channel_id: 'chan-1',
      reported_content: 'reported text',
      reported_sender_id: 'user-b',
      reported_author_name: null,
      reason: 'harassment',
      details: null,
      status: 'open',
      created_at: '2026-01-01T00:00:00.000Z',
      resolved_at: null,
      resolved_by: null,
      reported_attachments: [],
    };
    const grant = () => ReportedMessageGrant.fromOpenReport(openReport);

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(dmChannel);
      mockMessageRepo.findById.mockImplementation((id: string) =>
        Promise.resolve(
          id === reported.id ? reported : id === sibling.id ? sibling : null,
        ),
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);
    });

    it('without a grant, a wildcard officer is refused the DM message', async () => {
      // The baseline the grant exists to narrow: `channels:manage` — even `*` —
      // does not reach a direct conversation.
      await expect(
        service.assertMessageAccess('msg-reported', 'chap-1', OFFICER),
      ).rejects.toThrow(ForbiddenException);
    });

    it('with a grant, admits the one message the report names', async () => {
      const message = await service.assertMessageAccess(
        'msg-reported',
        'chap-1',
        OFFICER,
        'read',
        grant(),
      );

      expect(message.id).toBe('msg-reported');
      // The channel still resolves inside the caller's chapter, and the caller
      // is still checked for membership of it.
      expect(mockChannelRepo.findById).toHaveBeenCalledWith('ch-dm', 'chap-1');
      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        OFFICER,
        'chap-1',
      );
    });

    it('refuses a sibling message in the same DM, before reading it', async () => {
      await expect(
        service.assertMessageAccess(
          'msg-sibling',
          'chap-1',
          OFFICER,
          'read',
          grant(),
        ),
      ).rejects.toThrow(ForbiddenException);
      // Decided from the grant alone: a grant pointed elsewhere cannot even
      // learn whether that message id exists.
      expect(mockMessageRepo.findById).not.toHaveBeenCalled();
    });

    it('never authorizes a post — a report grants removal, not authorship', async () => {
      await expect(
        service.assertMessageAccess(
          'msg-reported',
          'chap-1',
          OFFICER,
          'post',
          grant(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    // `assertGrantNames`: a report stands in for channel access to read or
    // remove its one message, and nothing else, before the message is read.
    it.each([
      'post',
      'thread',
      'vote',
      'close',
      'answer',
      'pin',
      'unpin',
      'flag',
      'unflag',
    ] as const)('never authorizes a %s', async (operation) => {
      await expect(
        service.assertMessageAccess(
          'msg-reported',
          'chap-1',
          OFFICER,
          operation,
          grant(),
        ),
      ).rejects.toThrow('A report does not grant write access');
      expect(mockMessageRepo.findById).not.toHaveBeenCalled();
    });

    it('authorizes the removal itself, a delete', async () => {
      const message = await service.assertMessageAccess(
        'msg-reported',
        'chap-1',
        OFFICER,
        'delete',
        grant(),
      );
      expect(message.id).toBe('msg-reported');
    });

    it('refuses a grant from another chapter', async () => {
      await expect(
        service.assertMessageAccess(
          'msg-reported',
          'chap-other',
          OFFICER,
          'read',
          grant(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('normalizes a channel outside the chapter to the same 404', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.assertMessageAccess(
          'msg-reported',
          'chap-1',
          OFFICER,
          'read',
          grant(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses a caller who is not a member of the chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.assertMessageAccess(
          'msg-reported',
          'chap-1',
          OFFICER,
          'read',
          grant(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('does not widen channel reads: the DM itself stays closed', async () => {
      // `assertChannelAccess` takes no grant at all, so every thread read
      // (`getMessages`, pins, the channel row) is decided exactly as before.
      await expect(
        service.assertChannelAccess('ch-dm', 'chap-1', OFFICER),
      ).rejects.toThrow(ForbiddenException);
    });

    describe('ReportedMessageGrant.fromOpenReport', () => {
      it.each(['reviewed', 'actioned', 'dismissed'] as const)(
        'refuses a %s report',
        (status) => {
          expect(() =>
            ReportedMessageGrant.fromOpenReport({ ...openReport, status }),
          ).toThrow(ConflictException);
        },
      );

      it('refuses a report whose message was hard-deleted', () => {
        expect(() =>
          ReportedMessageGrant.fromOpenReport({
            ...openReport,
            message_id: null,
          }),
        ).toThrow(ConflictException);
      });

      it('names the report, its chapter and its message', () => {
        expect(grant()).toMatchObject({
          reportId: 'report-1',
          chapterId: 'chap-1',
          messageId: 'msg-reported',
        });
      });
    });
  });

  describe('filterAccessibleChannelIds', () => {
    it('returns an empty set for an empty candidate list without hitting repos', async () => {
      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        [],
      );

      expect(result.size).toBe(0);
      expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('returns an empty set when the caller is not a chapter member', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'ghost',
        ['ch-public'],
      );

      expect(result.size).toBe(0);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('keeps only the channels the caller can read', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockChannelRepo.findByIds.mockResolvedValue([
        publicChannel,
        privateChannel,
        { ...publicChannel, id: 'ch-other' },
      ]);

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        ['ch-public', 'ch-private'],
      );

      expect([...result].sort()).toEqual(['ch-public']);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledTimes(1);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledWith('chap-1', [
        'ch-public',
        'ch-private',
      ]);
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
      // One role lookup for every candidate (#5643: `members:view`).
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });

    it('loads roles once when a channel with a who-can-see list is among the candidates', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockChannelRepo.findByIds.mockResolvedValue([
        publicChannel,
        roleGatedChannel,
      ]);
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(SECRET));

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        ['ch-public', 'ch-role'],
      );

      expect([...result].sort()).toEqual(['ch-public', 'ch-role']);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledTimes(1);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledWith('chap-1', [
        'ch-public',
        'ch-role',
      ]);
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });

    it('drops a wanted id the repository does not return for this chapter', async () => {
      // The chapter-scoped batch is load-bearing: `applyReadPredicate` treats
      // membership in `chap-1` as `isChapterMember` for every returned row. A
      // foreign PUBLIC channel must never come back from `findByIds`.
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockChannelRepo.findByIds.mockResolvedValue([publicChannel]);

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        ['ch-public', 'ch-foreign'],
      );

      expect([...result]).toEqual(['ch-public']);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledWith('chap-1', [
        'ch-public',
        'ch-foreign',
      ]);
    });

    it('drops an archived Group DM from the active list by default', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      const archivedGroupDm: ChatChannel = {
        ...publicChannel,
        id: 'ch-archived',
        type: 'GROUP_DM',
        member_ids: ['user-1'],
        archived_at: '2026-01-02T00:00:00.000Z',
      };
      mockChannelRepo.findByIds.mockResolvedValue([
        publicChannel,
        archivedGroupDm,
      ]);

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        ['ch-public', 'ch-archived'],
      );

      expect([...result]).toEqual(['ch-public']);
    });

    it('keeps an archived Group DM when includeArchived is set', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      const archivedGroupDm: ChatChannel = {
        ...publicChannel,
        id: 'ch-archived',
        type: 'GROUP_DM',
        member_ids: ['user-1'],
        archived_at: '2026-01-02T00:00:00.000Z',
      };
      mockChannelRepo.findByIds.mockResolvedValue([
        publicChannel,
        archivedGroupDm,
      ]);

      const result = await service.filterAccessibleChannelIds(
        'chap-1',
        'user-1',
        ['ch-public', 'ch-archived'],
        { includeArchived: true },
      );

      expect([...result].sort()).toEqual(['ch-archived', 'ch-public']);
    });
  });

  // The array-taking half, for callers that already hold the rows. Its whole
  // reason to exist is that it must not re-read the chapter's channels.
  describe('filterAccessibleChannels', () => {
    it('returns nothing for an empty array without hitting repos', async () => {
      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [],
      );

      expect(result).toEqual([]);
      expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('returns nothing when the caller is not a chapter member', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      const result = await service.filterAccessibleChannels('chap-1', 'ghost', [
        publicChannel,
      ]);

      expect(result).toEqual([]);
    });

    it('keeps only readable channels from the array it was given', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [publicChannel, privateChannel],
      );

      expect(result.map((channel) => channel.id)).toEqual(['ch-public']);
      // The point of the method: the rows came from the caller, so the
      // chapter's channel list is never re-read.
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('drops rows belonging to another chapter', async () => {
      // The caller's membership proves the *caller* is in `chap-1`; it says
      // nothing about the rows. Without the re-scope a foreign PUBLIC channel
      // would satisfy the predicate on `isChapterMember: true`.
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [
          publicChannel,
          { ...publicChannel, id: 'ch-foreign', chapter_id: 'chap-2' },
        ],
      );

      expect(result.map((channel) => channel.id)).toEqual(['ch-public']);
    });

    // #348: an archived Group DM (membership dropped to <= 1 via leave) drops
    // out of the active list, even though the caller would otherwise still
    // pass `canAccessChannel` for it.
    it('drops an archived channel from the active list', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      const archivedGroupDm: ChatChannel = {
        ...publicChannel,
        id: 'ch-archived',
        type: 'GROUP_DM',
        member_ids: ['user-1'],
        archived_at: '2026-01-02T00:00:00.000Z',
      };

      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [publicChannel, archivedGroupDm],
      );

      expect(result.map((channel) => channel.id)).toEqual(['ch-public']);
    });

    it('returns nothing without a membership lookup when every row is foreign', async () => {
      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [{ ...publicChannel, id: 'ch-foreign', chapter_id: 'chap-2' }],
      );

      expect(result).toEqual([]);
      expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('resolves roles once for a candidate with a who-can-see list', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(SECRET));

      const result = await service.filterAccessibleChannels(
        'chap-1',
        'user-1',
        [publicChannel, roleGatedChannel],
      );

      expect(result.map((channel) => channel.id).sort()).toEqual([
        'ch-public',
        'ch-role',
      ]);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });
  });

  // #704: the capability projection the client's composer state is derived
  // from — must not drift from what `assertChannelAccess` actually enforces.
  describe('withPostCapability', () => {
    beforeEach(() => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
    });

    it('returns nothing for an empty input without hitting rbac', async () => {
      const result = await service.withPostCapability('chap-1', 'user-1', []);

      expect(result).toEqual([]);
      expect(mockRbac.getChannelAccessHolder).not.toHaveBeenCalled();
    });

    it('marks an ordinary PUBLIC channel postable for an active member', async () => {
      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        publicChannel,
      ]);

      expect(result).toEqual({ ...publicChannel, can_post: true });
    });

    it('marks a channel not-postable off its who-can-post list', async () => {
      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        readOnlyChannel,
      ]);

      expect(result?.can_post).toBe(false);
    });

    it('marks it postable on the list', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        readOnlyChannel,
      ]);

      expect(result?.can_post).toBe(true);
    });

    it('marks an open channel postable for an alumni member, without leaking the raw flag', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(ALUMNUS);

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        publicChannel,
      ]);

      expect(result).toEqual({ ...publicChannel, can_post: true });
      expect(Object.keys(result ?? {})).not.toContain('alumniEntries');
    });

    it('marks a channel whose who-can-post list leaves alumni out not-postable for them', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(ALUMNUS);

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        readOnlyChannel,
      ]);

      expect(result?.can_post).toBe(false);
    });

    it('marks a channel whose lists name the Alumni role postable for an alumni member', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(ALUMNUS);
      const alumniChannel: ChatChannel = {
        ...publicChannel,
        id: 'ch-alumni',
        type: 'ROLE_GATED',
        who_can_see: [OFFICERS, ALUMNI],
      };

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        alumniChannel,
      ]);

      expect(result?.can_post).toBe(true);
    });

    it('does not restrict a President who also carries the Alumni role', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue({
        ...ALUMNUS,
        wildcard: true,
      });

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        publicChannel,
      ]);

      expect(result?.can_post).toBe(true);
    });

    it('reads the roles once for a list of DMs too (#5643)', async () => {
      const dmChannel: ChatChannel = {
        ...publicChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };

      const [view] = await service.withPostCapability('chap-1', 'user-1', [
        dmChannel,
      ]);

      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
      expect(view?.can_post).toBe(true);
    });

    it('annotates a mixed batch independently per channel, from one lookup', async () => {
      const result = await service.withPostCapability('chap-1', 'user-1', [
        publicChannel,
        readOnlyChannel,
      ]);

      expect(result.map((c) => c.can_post)).toEqual([true, false]);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });
  });

  // Chat timeouts (#6006, spec/behavior/chat/README.md § Timeouts).
  describe('assertChannelAccess — chat timeout', () => {
    const NOW = Date.parse('2026-11-25T15:00:00.000Z');
    const timedOut = {
      ...member,
      chat_timeout_until: '2026-11-25T15:40:00.000Z',
      chat_timeout_reason: 'spamming',
    } as Member;
    const dm: ChatChannel = {
      ...publicChannel,
      id: 'ch-dm',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };
    const groupDm: ChatChannel = { ...dm, id: 'ch-gdm', type: 'GROUP_DM' };

    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
      mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(timedOut);
    });
    afterEach(() => jest.useRealTimers());

    const refusal = (promise: Promise<unknown>) =>
      promise.then(
        () => null,
        (error: ForbiddenException) => ({
          status: error.getStatus(),
          body: error.getResponse(),
        }),
      );

    it.each(['post', 'thread', 'react'] as const)(
      'refuses a %s in a channel with the coded 403',
      async (operation) => {
        mockChannelRepo.findById.mockResolvedValue(publicChannel);

        await expect(
          refusal(
            service.assertChannelAccess(
              'ch-public',
              'chap-1',
              'user-1',
              operation,
            ),
          ),
        ).resolves.toEqual({
          status: 403,
          body: expect.objectContaining({ code: 'chat.timed_out' }),
        });
      },
    );

    it.each(['read', 'vote', 'answer', 'close', 'modify'] as const)(
      'still allows a %s in a channel',
      async (operation) => {
        mockChannelRepo.findById.mockResolvedValue(publicChannel);

        await expect(
          service.assertChannelAccess(
            'ch-public',
            'chap-1',
            'user-1',
            operation,
          ),
        ).resolves.toBe(publicChannel);
      },
    );

    it.each([dm, groupDm])(
      'leaves posting and reacting in a $type alone',
      async (channel) => {
        mockChannelRepo.findById.mockResolvedValue(channel);

        for (const operation of ['post', 'react'] as const) {
          await expect(
            service.assertChannelAccess(
              channel.id,
              'chap-1',
              'user-1',
              operation,
            ),
          ).resolves.toEqual(channel);
        }
      },
    );

    it('lets the member post again once the time has passed', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      jest.setSystemTime(Date.parse('2026-11-25T15:40:00.001Z'));

      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(publicChannel);
    });

    it('answers a channel the member cannot see as no access, not a timeout', async () => {
      mockChannelRepo.findById.mockResolvedValue(privateChannel);

      await expect(
        service.assertChannelAccess('ch-private', 'chap-1', 'user-1', 'post'),
      ).rejects.toThrow('You do not have access to this channel');
    });

    it('refuses a reaction on a message in a channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        id: 'msg-1',
        channel_id: 'ch-public',
      } as ChatMessage);
      mockChannelRepo.findById.mockResolvedValue(publicChannel);

      await expect(
        refusal(
          service.assertMessageAccess('msg-1', 'chap-1', 'user-1', 'react'),
        ),
      ).resolves.toMatchObject({ status: 403 });
      await expect(
        service.assertMessageAccess('msg-1', 'chap-1', 'user-1', 'read'),
      ).resolves.toMatchObject({ id: 'msg-1' });
    });
  });

  // Chat mutes (#6334, spec/behavior/chat/README.md § Mutes).
  describe('assertChannelAccess — chat mute', () => {
    const mute = {
      id: 'mute-1',
      channel_id: 'ch-public',
      member_id: member.id,
      chapter_id: 'chap-1',
      reason: null,
      muted_by: 'user-officer',
      created_at: '2026-11-30T00:00:00.000Z',
    };

    beforeEach(() => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockMuteRepo.findApplying.mockImplementation(
        async (_chapter: string, channelId: string, memberId: string) =>
          channelId === mute.channel_id && memberId === mute.member_id
            ? mute
            : null,
      );
    });

    it.each(['post', 'thread', 'react'] as const)(
      'refuses a %s in the muted channel with the coded 403',
      async (operation) => {
        await expect(
          service
            .assertChannelAccess('ch-public', 'chap-1', 'user-1', operation)
            .catch((error: ForbiddenException) => error.getResponse()),
        ).resolves.toEqual(expect.objectContaining({ code: 'chat.muted' }));
        expect(mockMuteRepo.findApplying).toHaveBeenCalledWith(
          'chap-1',
          'ch-public',
          member.id,
        );
      },
    );

    it('reads the channel without looking the mute up', async () => {
      await expect(
        service.assertChannelAccess('ch-public', 'chap-1', 'user-1', 'read'),
      ).resolves.toBe(publicChannel);
      expect(mockMuteRepo.findApplying).not.toHaveBeenCalled();
    });

    it('lets the member post in any other channel', async () => {
      const other = { ...publicChannel, id: 'ch-other' };
      mockChannelRepo.findById.mockResolvedValue(other);

      await expect(
        service.assertChannelAccess('ch-other', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(other);
    });

    it('never looks a mute up in a DM', async () => {
      const dm: ChatChannel = {
        ...publicChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findById.mockResolvedValue(dm);

      await expect(
        service.assertChannelAccess('ch-dm', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(dm);
      expect(mockMuteRepo.findApplying).not.toHaveBeenCalled();
    });
  });

  describe('assertChannelAccess — channel cache & parallel lookups', () => {
    it('hits ChannelCacheService on repeated calls and returns structuredClone copies', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...privateChannel,
        member_ids: ['user-1'],
      });
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const first = await service.assertChannelAccess(
        'ch-private',
        'chap-1',
        'user-1',
      );
      first.member_ids!.push('forged');

      const second = await service.assertChannelAccess(
        'ch-private',
        'chap-1',
        'user-1',
      );

      expect(mockChannelRepo.findById).toHaveBeenCalledTimes(1);
      expect(second.member_ids).toEqual(['user-1']);
      expect(second).not.toBe(first);
    });

    it('rejects a cross-chapter cached channel with 404 without hitting the repository', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      // Warm cache for chap-1.
      await service.assertChannelAccess('ch-public', 'chap-1', 'user-1');
      expect(mockChannelRepo.findById).toHaveBeenCalledTimes(1);

      // Request same channel ID under chap-2 -> 404, no DB lookup.
      await expect(
        service.assertChannelAccess('ch-public', 'chap-2', 'user-1'),
      ).rejects.toThrow(new NotFoundException('Channel not found'));
      expect(mockChannelRepo.findById).toHaveBeenCalledTimes(1);
    });

    it('discards a stale cache write when the epoch advances during an in-flight findById', async () => {
      let resolveChannel!: (value: ChatChannel | null) => void;
      mockChannelRepo.findById.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChannel = resolve;
          }),
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const pending = service.assertChannelAccess(
        'ch-public',
        'chap-1',
        'user-1',
      );
      // Invalidate while the first findById is still in flight.
      channelCache.invalidate('ch-public');
      resolveChannel(publicChannel);
      await pending;

      // The stale row must not have been cached, so the next call refetches.
      expect(channelCache.getChannel('ch-public')).toBeNull();
      const updatedChannel = { ...publicChannel, name: 'renamed' };
      mockChannelRepo.findById.mockResolvedValueOnce(updatedChannel);

      const second = await service.assertChannelAccess(
        'ch-public',
        'chap-1',
        'user-1',
      );
      expect(second.name).toBe('renamed');
      expect(mockChannelRepo.findById).toHaveBeenCalledTimes(2);
    });

    it('runs channelRepo.findById and memberRepo.findByUserAndChapter in parallel on cache miss', async () => {
      let resolveChannel!: (value: ChatChannel | null) => void;
      mockChannelRepo.findById.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChannel = resolve;
          }),
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);

      const pending = service.assertChannelAccess(
        'ch-public',
        'chap-1',
        'user-1',
      );

      // Member lookup must already be in flight before findById resolves.
      expect(mockChannelRepo.findById).toHaveBeenCalledTimes(1);
      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledTimes(1);

      resolveChannel(publicChannel);
      await expect(pending).resolves.toEqual(publicChannel);
    });

    it('preserves 404 before 403 error precedence when both channel and member are missing', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.assertChannelAccess('ch-missing', 'chap-1', 'user-1'),
      ).rejects.toThrow(new NotFoundException('Channel not found'));
    });
  });
});
