import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { ChannelAccessService } from './channel-access.service';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import { Logger } from '@nestjs/common';
import { GIVE_ROLE_FAILED_MESSAGE, MemberService } from './member.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { ChannelCacheService } from './channel-cache.service';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { SystemRoleKeys } from '#domain/constants/permissions';
import { CustomFieldService } from './custom-field.service';
import { RbacService } from './rbac.service';
import {
  CHAPTER_ID,
  MEMBER as TIERED_MEMBER,
  ROLE,
  USER,
  tieredChapterMembers,
  tieredChapterRoles,
  tieredRankContext,
} from '#test/helpers/tiered-chapter.fixture';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { ROLE_ASSIGN_OUT_OF_REACH_CODE } from '@repo/validation';
import {
  createAuditLogServiceMock,
  type AuditLogServiceMock,
} from '#test/helpers/audit-log.mock';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import type { Member } from '#domain/entities/member.entity';
import { ChatAttachmentService } from './chat-attachment.service';
import { RoleEmailService } from './role-email.service';
import type { User } from '#domain/entities/user.entity';
import {
  memberFixture,
  roleFixture,
  userFixture,
} from '#test/helpers/entity-fixtures';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

// Nicknames are on unless a test turns them off (#8231).
const mockChapterRepo = {
  findById: jest.fn().mockResolvedValue({ nicknames_enabled: true }),
};

describe('MemberService', () => {
  let muteRows: { listForMember: jest.Mock };
  let channelReads: { canRead: jest.Mock };
  let roleEmails: { tellNewHolder: jest.Mock };
  let chatAttachments: {
    scheduledUploadsIn: jest.Mock;
    discardCascadedUploads: jest.Mock;
  };
  let service: MemberService;
  let mockRepo: jest.Mocked<IMemberRepository>;
  let mockUserRepo: jest.Mocked<IUserRepository>;
  let mockRoleRepo: jest.Mocked<IRoleRepository>;
  let mockCustomFieldService: {
    findVisibleValuesForMember: jest.Mock;
    findFieldIdsByVisibility: jest.Mock;
    findValuesMatching: jest.Mock;
  };
  let mockRbacService: {
    getEffectivePermissions: jest.Mock;
    flagIfPresidentRemoved: jest.Mock;
    getAlumniRoleId: jest.Mock;
    getRankContext: jest.Mock;
  };
  let mockAuditLogService: AuditLogServiceMock;
  let mockStorageProvider: {
    listFiles: jest.Mock;
    deleteFiles: jest.Mock;
    getSignedDownloadUrls: jest.Mock;
  };
  let mockChannelRepo: {
    removeUserFromPrivateChannels: jest.Mock;
    removeUserFromChannelAccessLists: jest.Mock;
  };
  let mockChannelCache: { invalidate: jest.Mock };

  const mockTierRepo = {
    findByChapter: jest.fn().mockResolvedValue([]),
  };

  beforeEach(async () => {
    mockRepo = {
      completeOnboarding: jest.fn(),
      clearChatTimeout: jest.fn(),
      findEndedChatTimeouts: jest.fn(),
      findById: jest.fn(),
      findByUserAndChapter: jest.fn(),
      findByChapter: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      setRoleIds: jest.fn(),
      setSelfAssignedRole: jest.fn(),
      countByChapter: jest.fn(),
      findShownNicknames: jest.fn().mockResolvedValue(new Map()),
      delete: jest.fn(),
      // One chapter each unless a test says otherwise (#4367).
      findByUser: jest.fn().mockResolvedValue([]),
      findChapterMemberIdentities: jest.fn(),
      transferPresidencyAtomic: jest.fn(),
      claimPresidencyAtomic: jest.fn(),
    };

    mockUserRepo = {
      findById: jest.fn(),
      findByIds: jest.fn(),
      findDisplayIdentitiesByIds: jest.fn(),
      findContactsByIds: jest.fn(),
      findSharedBirthdaysByIds: jest.fn(),
      findBySupabaseAuthId: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      anonymize: jest.fn(),
      compareAndSetWhatsNewSeen: jest.fn(),
      markFrontDoorSeen: jest.fn(),
      correctSingleChapterProfile: jest.fn(),
    };

    mockRoleRepo = {
      findById: jest.fn(),
      reorder: jest.fn(),
      findByChapter: jest.fn(),
      findByIds: jest.fn(),
      findByChapterAndName: jest.fn(),
      findByChapterAndSystemKey: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createMany: jest.fn(),
    };

    mockCustomFieldService = {
      findVisibleValuesForMember: jest.fn().mockResolvedValue([]),
      findFieldIdsByVisibility: jest.fn().mockResolvedValue([]),
      findValuesMatching: jest.fn().mockResolvedValue([]),
    };
    mockRbacService = {
      getEffectivePermissions: jest.fn().mockResolvedValue([]),
      // The caller holds `*` unless a test says otherwise (#4071).
      getRankContext: jest.fn().mockResolvedValue({
        reach: {
          memberId: 'member-president',
          rank: 0,
          permissions: new Set(['*']),
          wildcard: true,
        },
        roles: [],
        tiers: [],
        positions: new Map(),
      }),
      flagIfPresidentRemoved: jest.fn().mockResolvedValue(undefined),
      // The real lookup, over the mocked role repository, so each test states
      // the chapter's Alumni role once, on `findByChapterAndSystemKey`.
      getAlumniRoleId: jest.fn(async (chapterId: string) => {
        const role = await mockRoleRepo.findByChapterAndSystemKey(
          chapterId,
          SystemRoleKeys.ALUMNI,
        );
        return role?.id ?? null;
      }),
    };
    mockAuditLogService = createAuditLogServiceMock();
    mockStorageProvider = {
      listFiles: jest.fn().mockResolvedValue([]),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
      getSignedDownloadUrls: jest.fn(async (_bucket: string, paths: string[]) =>
        Object.fromEntries(paths.map((path) => [path, `signed:${path}`])),
      ),
    };
    mockChannelRepo = {
      removeUserFromPrivateChannels: jest.fn().mockResolvedValue([]),
      removeUserFromChannelAccessLists: jest.fn().mockResolvedValue([]),
    };
    mockChannelCache = { invalidate: jest.fn() };

    muteRows = { listForMember: jest.fn().mockResolvedValue([]) };
    channelReads = { canRead: jest.fn().mockResolvedValue(true) };
    roleEmails = { tellNewHolder: jest.fn().mockResolvedValue(undefined) };
    chatAttachments = {
      scheduledUploadsIn: jest.fn().mockResolvedValue([]),
      discardCascadedUploads: jest.fn().mockResolvedValue(undefined),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MemberService,
        // Real, over the storage mock, so the read tests pin what a client
        // actually receives in `avatar_url`.
        ProfilePhotoUrlService,
        { provide: MEMBER_REPOSITORY, useValue: mockRepo },
        { provide: USER_REPOSITORY, useValue: mockUserRepo },
        { provide: ROLE_REPOSITORY, useValue: mockRoleRepo },
        { provide: ROLE_TIER_REPOSITORY, useValue: mockTierRepo },
        { provide: CustomFieldService, useValue: mockCustomFieldService },
        { provide: RbacService, useValue: mockRbacService },
        { provide: ChapterAuditLogService, useValue: mockAuditLogService },
        { provide: STORAGE_PROVIDER, useValue: mockStorageProvider },
        { provide: CHAT_CHANNEL_REPOSITORY, useValue: mockChannelRepo },
        { provide: ChannelCacheService, useValue: mockChannelCache },
        // The profile's `chat_mutes` (#6334): none unless a test says so.
        { provide: CHAT_MUTE_REPOSITORY, useValue: muteRows },
        // Which muted channels the viewer reads (#6334): all of them unless a
        // test says so.
        { provide: ChannelAccessService, useValue: channelReads },
        // The scheduled messages a removal's cascade takes (#5017).
        { provide: ChatAttachmentService, useValue: chatAttachments },
        { provide: CHAPTER_REPOSITORY, useValue: mockChapterRepo },
        { provide: RoleEmailService, useValue: roleEmails },
      ],
    }).compile();

    service = module.get(MemberService);
  });

  it('should list member profiles by chapter', async () => {
    const members = [
      memberFixture({
        chapter_id: 'chapter-1',
        role_ids: ['role-1'],
        has_completed_onboarding: true,
      }),
    ];
    const users = [
      userFixture({
        email: 'john@example.com',
        display_name: 'John Doe',
      }),
    ];
    mockRepo.findByChapter.mockResolvedValue(members);
    mockUserRepo.findByIds.mockResolvedValue(users);

    const result = await service.findByChapter('chapter-1');

    expect(mockRepo.findByChapter).toHaveBeenCalledWith('chapter-1');
    expect(mockUserRepo.findByIds).toHaveBeenCalledWith(['user-1']);
    expect(result).toEqual([
      expect.objectContaining({
        id: 'member-1',
        user_id: 'user-1',
        chapter_id: 'chapter-1',
        display_name: 'John Doe',
        email: 'john@example.com',
      }),
    ]);
  });

  it('should find member by user and chapter', async () => {
    const member = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
      has_completed_onboarding: true,
    });
    mockRepo.findByUserAndChapter.mockResolvedValue(member);

    const result = await service.findByUserAndChapter('user-1', 'chapter-1');

    expect(mockRepo.findByUserAndChapter).toHaveBeenCalledWith(
      'user-1',
      'chapter-1',
    );
    expect(result).toEqual(member);
  });

  it('should throw NotFoundError when member not found', async () => {
    mockRepo.findByUserAndChapter.mockResolvedValue(null);

    await expect(
      service.findByUserAndChapter('user-1', 'chapter-1'),
    ).rejects.toThrow(NotFoundError);
    await expect(
      service.findByUserAndChapter('user-1', 'chapter-1'),
    ).rejects.toThrow('Member not found');
  });

  // The roster projection exists so a display surface never has to pull
  // MemberProfile. Its whole point is what it leaves out, so these assert the
  // narrow lookup is the one used and the shape stays three fields wide.
  describe('birthdays (#4959)', () => {
    it('lists the shared birthdays of members, in calendar order', async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm-1', user_id: 'user-1' }),
        memberFixture({ id: 'm-2', user_id: 'user-2' }),
      ]);
      mockUserRepo.findSharedBirthdaysByIds.mockResolvedValue([
        {
          id: 'user-2',
          display_name: 'Dana Lowe',
          avatar_url: null,
          birthday_month: 11,
          birthday_day: 2,
        },
        {
          id: 'user-1',
          display_name: 'Marcus Reid',
          avatar_url: null,
          birthday_month: 3,
          birthday_day: 4,
        },
      ]);

      const result = await service.findBirthdaysByChapter('chapter-1');

      expect(mockUserRepo.findSharedBirthdaysByIds).toHaveBeenCalledWith([
        'user-1',
        'user-2',
      ]);
      expect(result.map((b) => b.id)).toEqual(['user-1', 'user-2']);
    });

    it('reads nothing for a chapter without members', async () => {
      mockRepo.findByChapter.mockResolvedValue([]);

      await expect(
        service.findBirthdaysByChapter('chapter-1'),
      ).resolves.toEqual([]);
      expect(mockUserRepo.findSharedBirthdaysByIds).not.toHaveBeenCalled();
    });

    it('puts a birthday on a profile only when its member shares it', async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm-1', user_id: 'user-1' }),
        memberFixture({ id: 'm-2', user_id: 'user-2' }),
      ]);
      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({
          id: 'user-1',
          birthday_month: 3,
          birthday_day: 4,
          birthday_year: 2004,
          birthday_visibility: 'chapter',
        }),
        userFixture({
          id: 'user-2',
          birthday_month: 5,
          birthday_day: 6,
          birthday_visibility: 'nobody',
        }),
      ]);

      const result = await service.findByChapter('chapter-1');

      const byUser = new Map(result.map((m) => [m.user_id, m]));
      expect(byUser.get('user-1')).toEqual(
        expect.objectContaining({ birthday_month: 3, birthday_day: 4 }),
      );
      expect(byUser.get('user-1')).not.toHaveProperty('birthday_year');
      expect(byUser.get('user-2')).toEqual(
        expect.objectContaining({ birthday_month: null, birthday_day: null }),
      );
    });
  });

  describe('nicknames (#8231)', () => {
    const me = ['chapter-1', 'member-1'] as const;

    beforeEach(() => {
      mockRepo.findByChapter.mockResolvedValue([]);
    });

    afterEach(() => {
      mockChapterRepo.findById.mockResolvedValue({ nicknames_enabled: true });
    });

    it("refuses another member's real name, not the caller's own", async () => {
      mockRepo.findByChapter.mockResolvedValue([
        { id: 'member-1', user_id: 'user-1' },
        { id: 'member-2', user_id: 'user-2' },
      ] as never);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-2', display_name: 'Chris Lee', avatar_url: null },
      ]);
      await expect(service.setOwnNickname(...me, 'chris-lee')).rejects.toThrow(
        InvalidInputError,
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
      // Only the others are read: the caller's own name is theirs to use.
      expect(mockUserRepo.findDisplayIdentitiesByIds).toHaveBeenCalledWith([
        'user-2',
      ]);
    });

    it('puts the shown nickname on a profile', async () => {
      mockRepo.findByUserAndChapter.mockResolvedValue({
        ...memberFixture({ chapter_id: 'chapter-1' }),
        nickname: 'Jordo',
      });
      mockUserRepo.findById.mockResolvedValue(
        userFixture({ display_name: 'Jordan Reyes' }),
      );
      await expect(
        service.findProfileByUserId('user-1', 'chapter-1', 'viewer-1'),
      ).resolves.toMatchObject({
        nickname: 'Jordo',
        display_name: 'Jordan Reyes',
      });
      mockChapterRepo.findById.mockResolvedValue({ nicknames_enabled: false });
      await expect(
        service.findProfileByUserId('user-1', 'chapter-1', 'viewer-1'),
      ).resolves.toMatchObject({ nickname: null });
    });

    it('saves a tidied nickname', async () => {
      mockRepo.update.mockResolvedValue({} as never);
      await expect(service.setOwnNickname(...me, '  Jordo  ')).resolves.toEqual(
        {
          nickname: 'Jordo',
          enabled: true,
        },
      );
      expect(mockRepo.update).toHaveBeenCalledWith('member-1', {
        nickname: 'Jordo',
      });
    });

    it('clears it for a blank or null nickname', async () => {
      mockRepo.update.mockResolvedValue({} as never);
      await expect(service.setOwnNickname(...me, '   ')).resolves.toEqual({
        nickname: null,
        enabled: true,
      });
      await service.setOwnNickname(...me, null);
      expect(mockRepo.update).toHaveBeenLastCalledWith('member-1', {
        nickname: null,
      });
    });

    it('refuses a link or a nickname over the limit', async () => {
      await expect(
        service.setOwnNickname(...me, 'see frapp.live'),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        service.setOwnNickname(...me, 'x'.repeat(33)),
      ).rejects.toThrow(InvalidInputError);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('refuses while the chapter has nicknames off', async () => {
      mockChapterRepo.findById.mockResolvedValue({ nicknames_enabled: false });
      await expect(service.setOwnNickname(...me, 'Jordo')).rejects.toThrow(
        NotAllowedError,
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('reads the saved nickname and the switch', async () => {
      mockRepo.findById.mockResolvedValue({ nickname: 'Jordo' } as never);
      mockChapterRepo.findById.mockResolvedValue({ nicknames_enabled: false });
      await expect(service.ownNickname(...me)).resolves.toEqual({
        nickname: 'Jordo',
        enabled: false,
      });
    });

    it('fails, rather than reading as off, when the chapter cannot be read', async () => {
      mockRepo.findById.mockResolvedValue({ nickname: 'Jordo' } as never);
      mockChapterRepo.findById.mockRejectedValue(new Error('read failed'));
      await expect(service.ownNickname(...me)).rejects.toThrow('read failed');
      await expect(service.setOwnNickname(...me, 'Jordo')).rejects.toThrow(
        'read failed',
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('carries shown nicknames on the roster', async () => {
      mockRoleRepo.findByChapter.mockResolvedValue([]);
      mockRepo.findByChapter.mockResolvedValue([
        { id: 'm1', user_id: 'user-1', role_ids: [], nickname: ' Jordo ' },
      ] as never);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Jordan Reyes', avatar_url: null },
      ]);
      const [entry] = await service.findRosterByChapter('chapter-1');
      expect(entry).toMatchObject({
        display_name: 'Jordan Reyes',
        nickname: 'Jordo',
      });
      // From the membership rows already read: no read of its own (#5755).
      expect(mockRepo.findShownNicknames).not.toHaveBeenCalled();
    });

    it('shows real names while the chapter has them off, or its read fails', async () => {
      mockRoleRepo.findByChapter.mockResolvedValue([]);
      mockRepo.findByChapter.mockResolvedValue([
        { id: 'm1', user_id: 'user-1', role_ids: [], nickname: 'Jordo' },
      ] as never);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Jordan Reyes', avatar_url: null },
      ]);
      mockChapterRepo.findById.mockResolvedValue({ nicknames_enabled: false });
      expect((await service.findRosterByChapter('chapter-1'))[0]).toMatchObject(
        { nickname: null },
      );
      mockChapterRepo.findById.mockRejectedValue(new Error('db down'));
      expect((await service.findRosterByChapter('chapter-1'))[0]).toMatchObject(
        { nickname: null },
      );
    });
  });

  describe('findRosterByChapter', () => {
    const memberRow = (userId: string, id = `member-${userId}`) =>
      memberFixture({
        id,
        user_id: userId,
        chapter_id: 'chapter-1',
        role_ids: ['role-1'],
        has_completed_onboarding: true,
      });

    beforeEach(() => {
      mockRoleRepo.findByChapter.mockResolvedValue([]);
    });

    it('returns one display-only entry per member', async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberRow('user-1'),
        memberRow('user-2'),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
        {
          id: 'user-2',
          display_name: 'Dana Lowe',
          avatar_url: 'chapters/chapter-1/profiles/user-2/a.png',
        },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result).toEqual([
        {
          user_id: 'user-1',
          display_name: 'Marcus Reid',
          nickname: null,
          avatar_url: null,
          role_color: null,
          title: null,
        },
        {
          user_id: 'user-2',
          display_name: 'Dana Lowe',
          nickname: null,
          avatar_url: 'signed:chapters/chapter-1/profiles/user-2/a.png',
          role_color: null,
          title: null,
        },
      ]);
    });

    it("signs each member's own uploaded photo and drops a path into someone else's folder (#732)", async () => {
      const own = 'chapters/chapter-1/profiles/user-1/p.jpg';
      mockRepo.findByChapter.mockResolvedValue([
        memberRow('user-1'),
        memberRow('user-2'),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: own },
        { id: 'user-2', display_name: 'Dana Lowe', avatar_url: own },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result.map((entry) => entry.avatar_url)).toEqual([
        `signed:${own}`,
        null,
      ]);
      expect(mockStorageProvider.getSignedDownloadUrls).toHaveBeenCalledTimes(
        1,
      );
    });

    it("paints the highest-ranked role's color, tier before display_order", async () => {
      // Staging, 2026-11-20: an untiered "First Floor" at display_order 0
      // colored the President's name.
      mockRepo.findByChapter.mockResolvedValue([
        memberFixture({
          user_id: 'user-1',
          chapter_id: 'chapter-1',
          role_ids: ['role-floor', 'role-pres'],
        }),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);
      mockRoleRepo.findByChapter.mockResolvedValue([
        roleFixture({
          id: 'role-floor',
          name: 'First Floor',
          color: '#5CC8F0',
          display_order: 0,
          tier_id: null,
        }),
        roleFixture({
          id: 'role-pres',
          name: 'President',
          color: '#F2994A',
          display_order: 1,
          tier_id: 'tier-cabinet',
        }),
      ]);
      mockTierRepo.findByChapter.mockResolvedValueOnce([
        { id: 'tier-cabinet', position: 1 },
      ]);

      const [entry] = await service.findRosterByChapter('chapter-1');

      expect(entry.role_color).toBe('#F2994A');
    });

    it('reads through the narrow projection, never the full user row', async () => {
      mockRepo.findByChapter.mockResolvedValue([memberRow('user-1')]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);

      await service.findRosterByChapter('chapter-1');

      expect(mockUserRepo.findDisplayIdentitiesByIds).toHaveBeenCalledWith([
        'user-1',
      ]);
      // Guards the reason this method exists: `findByIds` selects '*'.
      expect(mockUserRepo.findByIds).not.toHaveBeenCalled();
    });

    it('de-duplicates user ids before the lookup', async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberRow('user-1', 'member-a'),
        memberRow('user-1', 'member-b'),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(mockUserRepo.findDisplayIdentitiesByIds).toHaveBeenCalledWith([
        'user-1',
      ]);
      expect(result).toHaveLength(1);
    });

    it('skips a member whose user row is missing instead of throwing', async () => {
      // findByChapter throws NotFoundError here; the roster must not, or one
      // orphaned membership row takes the whole chat surface down.
      mockRepo.findByChapter.mockResolvedValue([
        memberRow('user-1'),
        memberRow('user-ghost'),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result).toEqual([
        {
          user_id: 'user-1',
          display_name: 'Marcus Reid',
          nickname: null,
          avatar_url: null,
          role_color: null,
          title: null,
        },
      ]);
    });

    it('returns an empty roster without a user lookup for an empty chapter', async () => {
      mockRepo.findByChapter.mockResolvedValue([]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result).toEqual([]);
      expect(mockUserRepo.findDisplayIdentitiesByIds).not.toHaveBeenCalled();
    });

    it('passes an empty display_name through for the client to treat as unresolved', async () => {
      // users.display_name is NOT NULL DEFAULT '', so '' is the real
      // "no name set" case. The server does not invent a placeholder.
      mockRepo.findByChapter.mockResolvedValue([memberRow('user-1')]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: '', avatar_url: null },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result).toEqual([
        {
          user_id: 'user-1',
          display_name: '',
          nickname: null,
          avatar_url: null,
          role_color: null,
          title: null,
        },
      ]);
    });
    it('paints every name plain instead of failing when the roles read fails (#3485)', async () => {
      mockRepo.findByChapter.mockResolvedValue([memberRow('user-1')]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);
      mockRoleRepo.findByChapter.mockRejectedValue(new Error('timeout'));

      const result = await service.findRosterByChapter('chapter-1');

      expect(result).toEqual([
        {
          user_id: 'user-1',
          display_name: 'Marcus Reid',
          nickname: null,
          avatar_url: null,
          role_color: null,
          title: null,
        },
      ]);
    });

    it("colors each entry with the member's highest-ranked palette role (#3485)", async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberFixture({
          id: 'member-1',
          user_id: 'user-1',
          chapter_id: 'chapter-1',
          role_ids: ['role-member', 'role-treasurer'],
        }),
        memberFixture({
          id: 'member-2',
          user_id: 'user-2',
          chapter_id: 'chapter-1',
          role_ids: ['role-member', 'role-legacy'],
        }),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
        { id: 'user-2', display_name: 'Dana Lowe', avatar_url: null },
      ]);
      mockRoleRepo.findByChapter.mockResolvedValue([
        roleFixture({
          id: 'role-treasurer',
          color: '#6FD08C',
          display_order: 2,
        }),
        roleFixture({ id: 'role-member', color: null, display_order: 5 }),
        // An off-palette value (the old President seed) paints nothing.
        roleFixture({ id: 'role-legacy', color: '#FFD700', display_order: 1 }),
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(mockRoleRepo.findByChapter).toHaveBeenCalledWith('chapter-1');
      expect(result.map((entry) => entry.role_color)).toEqual([
        '#6FD08C',
        null,
      ]);
    });

    it('names each member by their highest-ranked office, never by a tag outside the tiers or Everyone (#6449, #7635)', async () => {
      mockRepo.findByChapter.mockResolvedValue([
        memberFixture({
          id: 'member-1',
          user_id: 'user-1',
          chapter_id: 'chapter-1',
          // Stored uppercase: `role_ids` is not foreign-keyed.
          role_ids: ['role-floor', 'ROLE-EVENTS', 'role-everyone'],
        }),
        memberFixture({
          id: 'member-2',
          user_id: 'user-2',
          chapter_id: 'chapter-1',
          role_ids: ['role-everyone'],
        }),
        memberFixture({
          id: 'member-3',
          user_id: 'user-3',
          chapter_id: 'chapter-1',
          role_ids: [],
        }),
        // #7635: a tag outside the tiers and a role members pick themselves
        // are no title.
        memberFixture({
          id: 'member-4',
          user_id: 'user-4',
          chapter_id: 'chapter-1',
          role_ids: ['role-floor', 'role-gym', 'role-everyone'],
        }),
      ]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
        { id: 'user-2', display_name: 'Dana Lowe', avatar_url: null },
        { id: 'user-3', display_name: 'Sam Ortiz', avatar_url: null },
        { id: 'user-4', display_name: 'Rae Quinn', avatar_url: null },
      ]);
      mockRoleRepo.findByChapter.mockResolvedValue([
        roleFixture({
          id: 'role-floor',
          name: 'First Floor',
          display_order: 0,
          tier_id: null,
        }),
        roleFixture({
          id: 'role-events',
          name: 'Events Chair',
          display_order: 4,
          tier_id: 'tier-cabinet',
        }),
        roleFixture({
          id: 'role-gym',
          name: 'Gym',
          display_order: 1,
          tier_id: 'tier-cabinet',
          self_assignable: true,
        }),
        roleFixture({
          id: 'role-everyone',
          name: 'Everyone',
          display_order: 9,
          tier_id: null,
          is_system: true,
          system_key: 'EVERYONE',
        }),
      ]);
      mockTierRepo.findByChapter.mockResolvedValueOnce([
        { id: 'tier-cabinet', position: 1 },
      ]);

      const result = await service.findRosterByChapter('chapter-1');

      expect(result.map((entry) => entry.title)).toEqual([
        'Events Chair',
        null,
        null,
        null,
      ]);
    });

    it('leaves every title null instead of failing when the roles read fails (#6449)', async () => {
      mockRepo.findByChapter.mockResolvedValue([memberRow('user-1')]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Marcus Reid', avatar_url: null },
      ]);
      mockRoleRepo.findByChapter.mockRejectedValue(new Error('timeout'));

      const [entry] = await service.findRosterByChapter('chapter-1');

      expect(entry.title).toBeNull();
    });
  });

  describe('updateRoles', () => {
    const existingMember = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
      has_completed_onboarding: true,
    });
    const presidentRole = roleFixture({
      id: 'role-president',
      chapter_id: 'chapter-1',
      name: 'President',
      permissions: ['*'],
      is_system: true,
      display_order: 1,
      color: '#FFD700',
    });
    const memberRole = roleFixture({
      chapter_id: 'chapter-1',
      name: 'Member',
      permissions: ['members:view'],
      is_system: true,
      display_order: 5,
    });
    const customRole = roleFixture({
      id: 'role-2',
      chapter_id: 'chapter-1',
      name: 'Social Chair',
      permissions: ['events:create'],
      display_order: 8,
    });

    it('updates non-President roles for an ordinary member', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([
        presidentRole,
        memberRole,
        customRole,
      ]);
      const updated = { ...existingMember, role_ids: ['role-1', 'role-2'] };
      mockRepo.setRoleIds.mockResolvedValue(updated);

      const result = await service.updateRoles(
        'member-1',
        ['role-1', 'role-2'],
        'chapter-1',
        'user-actor',
      );

      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        'member-1',
        expect.any(Array),
        ['role-1', 'role-2'],
      );
      expect(result).toEqual(updated);
      // A role with an email tells whoever it goes to (#6598).
      expect(roleEmails.tellNewHolder).toHaveBeenCalledWith(
        'chapter-1',
        existingMember.user_id,
        existingMember.role_ids,
        ['role-1', 'role-2'],
      );
    });

    // #4830: a role delete committing between the reads and the write must
    // not have its id written back, so the write compares against what was
    // read and refuses when the row moved.
    it('writes against the role_ids it read, and answers 409 when the row moved', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([
        presidentRole,
        memberRole,
        customRole,
      ]);
      mockRepo.setRoleIds.mockResolvedValue(null);

      await expect(
        service.updateRoles(
          'member-1',
          ['role-1', 'role-2'],
          'chapter-1',
          'user-actor',
        ),
      ).rejects.toThrow(ConflictError);
      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        'chapter-1',
        'member-1',
        ['role-1'],
        ['role-1', 'role-2'],
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('answers 404 when the member was removed while the save was out', async () => {
      mockRepo.findById
        .mockResolvedValueOnce(existingMember)
        .mockResolvedValueOnce(null);
      mockRoleRepo.findByChapter.mockResolvedValue([memberRole, customRole]);
      mockRepo.setRoleIds.mockResolvedValue(null);

      await expect(
        service.updateRoles('member-1', ['role-1'], 'chapter-1', 'user-actor'),
      ).rejects.toThrow(NotFoundError);
    });

    describe('the Everyone role and the base roles (2026-11-21)', () => {
      const everyone = roleFixture({
        id: 'role-everyone',
        chapter_id: 'chapter-1',
        name: 'Everyone',
        system_key: 'EVERYONE',
        permissions: ['members:view'],
        is_system: true,
        display_order: 5,
      });
      const alumni = roleFixture({
        id: 'role-alumni',
        chapter_id: 'chapter-1',
        name: 'Alumni',
        system_key: 'ALUMNI',
        permissions: ['members:view'],
        is_system: true,
        display_order: 7,
      });
      const actives = roleFixture({
        id: 'role-actives',
        chapter_id: 'chapter-1',
        name: 'Actives',
        system_key: 'MEMBER',
        permissions: ['members:view'],
        is_system: true,
        display_order: 6,
      });
      const roles = [presidentRole, everyone, actives, alumni, customRole];
      const save = async (held: string[], requested: string[]) => {
        mockRepo.findById.mockResolvedValue({
          ...existingMember,
          role_ids: held,
        });
        mockRoleRepo.findByChapter.mockResolvedValue(roles);
        mockRepo.setRoleIds.mockImplementation(
          (_chapterId: string, _id: string, _held: string[], ids: string[]) =>
            Promise.resolve({ ...existingMember, role_ids: ids }),
        );
        await service.updateRoles(
          'member-1',
          requested,
          'chapter-1',
          'user-actor',
        );
        const ids = mockRepo.setRoleIds.mock.calls.at(-1)?.[3];
        return ids && { role_ids: ids };
      };

      it('keeps it when a save leaves it off, as a shipped build may', async () => {
        await expect(save(['role-everyone'], ['role-2'])).resolves.toEqual({
          role_ids: ['role-2', 'role-everyone'],
        });
      });

      it('swaps the base role: an active made Alumni stops being an active', async () => {
        await expect(
          save(
            ['role-actives', 'role-everyone'],
            ['role-actives', 'role-everyone', 'role-alumni'],
          ),
        ).resolves.toEqual({ role_ids: ['role-alumni', 'role-everyone'] });
      });

      it('leaves a member with no base role on Everyone alone', async () => {
        await expect(save(['role-2'], [])).resolves.toEqual({
          role_ids: ['role-everyone'],
        });
      });

      it('refuses two base roles neither of which the save adds', async () => {
        await expect(
          save(
            ['role-actives', 'role-alumni', 'role-everyone'],
            ['role-actives', 'role-alumni'],
          ),
        ).rejects.toMatchObject({
          body: expect.objectContaining({ code: 'role.base_conflict' }),
        });
      });
    });

    it('throws when member is not found', async () => {
      mockRepo.findById.mockResolvedValue(null);

      await expect(
        service.updateRoles('member-x', ['role-1'], 'chapter-1', 'user-actor'),
      ).rejects.toThrow(NotFoundError);
    });

    it('throws when member belongs to a different chapter', async () => {
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        chapter_id: 'chapter-other',
      });

      await expect(
        service.updateRoles('member-1', ['role-1'], 'chapter-1', 'user-actor'),
      ).rejects.toThrow(NotAllowedError);
    });

    it('rejects role IDs that do not belong to the chapter', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([presidentRole, memberRole]);

      await expect(
        service.updateRoles(
          'member-1',
          ['role-1', 'role-from-other-chapter'],
          'chapter-1',
          'user-actor',
        ),
      ).rejects.toThrow(InvalidInputError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it('blocks adding the President role through the generic endpoint', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([presidentRole, memberRole]);

      await expect(
        service.updateRoles(
          'member-1',
          ['role-1', 'role-president'],
          'chapter-1',
          'user-actor',
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it('blocks removing the President role through the generic endpoint', async () => {
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        role_ids: ['role-president', 'role-1'],
      });
      mockRoleRepo.findByChapter.mockResolvedValue([presidentRole, memberRole]);

      await expect(
        service.updateRoles('member-1', ['role-1'], 'chapter-1', 'user-actor'),
      ).rejects.toThrow(NotAllowedError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it('allows keeping the President role unchanged while editing other roles', async () => {
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        role_ids: ['role-president', 'role-1'],
      });
      mockRoleRepo.findByChapter.mockResolvedValue([
        presidentRole,
        memberRole,
        customRole,
      ]);
      const updated = {
        ...existingMember,
        role_ids: ['role-president', 'role-2'],
      };
      mockRepo.setRoleIds.mockResolvedValue(updated);

      const result = await service.updateRoles(
        'member-1',
        ['role-president', 'role-2'],
        'chapter-1',
        'user-actor',
      );

      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        'member-1',
        expect.any(Array),
        ['role-president', 'role-2'],
      );
      expect(result).toEqual(updated);
    });

    it('tolerates a stale live-role id the member already holds', async () => {
      // Deleting a live role leaves its id on member rows (spec Edge Cases);
      // echoing it back must not fail the save.
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        role_ids: ['role-1', 'role-deleted'],
      });
      mockRoleRepo.findByChapter.mockResolvedValue([presidentRole, memberRole]);
      const updated = {
        ...existingMember,
        role_ids: ['role-1', 'role-deleted'],
      };
      mockRepo.setRoleIds.mockResolvedValue(updated);

      await service.updateRoles(
        'member-1',
        ['role-1', 'role-deleted'],
        'chapter-1',
        'user-actor',
      );

      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        'member-1',
        expect.any(Array),
        ['role-1', 'role-deleted'],
      );
    });

    it('compares wildcard roles as sets: duplicates neither bypass nor false-403', async () => {
      // (a) A duplicated held president id must not mask adding a second
      // wildcard role, and (b) a duplicate in a no-op payload must not read
      // as a presidency change.
      const legacyWildcardRole = roleFixture({
        id: 'role-legacy-star',
        chapter_id: 'chapter-1',
        name: 'Legacy Star',
        permissions: ['*'],
        display_order: 9,
      });
      mockRoleRepo.findByChapter.mockResolvedValue([
        presidentRole,
        memberRole,
        legacyWildcardRole,
      ]);

      // (a) held [legacy, legacy]; payload [legacy, president] — lengths
      // match, but the SET gains the president role → must be blocked.
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        role_ids: ['role-legacy-star', 'role-legacy-star'],
      });
      await expect(
        service.updateRoles(
          'member-1',
          ['role-legacy-star', 'role-president'],
          'chapter-1',
          'user-actor',
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();

      // (b) held [president]; payload [president, president, member role] —
      // the wildcard SET is unchanged → allowed.
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        role_ids: ['role-president'],
      });
      const updated = {
        ...existingMember,
        role_ids: ['role-president', 'role-president', 'role-1'],
      };
      mockRepo.setRoleIds.mockResolvedValue(updated);

      await service.updateRoles(
        'member-1',
        ['role-president', 'role-president', 'role-1'],
        'chapter-1',
        'user-actor',
      );
      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        'member-1',
        expect.any(Array),
        // `rolesAfterSave` drops the duplicate.
        ['role-president', 'role-1'],
      );
    });

    it('blocks assigning a non-system role that carries the wildcard', async () => {
      // A legacy `*` role minted before wildcard writes were rejected must not
      // be attachable through the generic endpoint — the presidency-transfer
      // flow is the only path that moves wildcard access.
      const legacyWildcardRole = roleFixture({
        id: 'role-legacy-star',
        chapter_id: 'chapter-1',
        name: 'Legacy Star',
        permissions: ['*'],
        display_order: 9,
      });
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([
        presidentRole,
        memberRole,
        legacyWildcardRole,
      ]);

      await expect(
        service.updateRoles(
          'member-1',
          ['role-1', 'role-legacy-star'],
          'chapter-1',
          'user-actor',
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it('writes role_ids and never custom_role_ids (#4075)', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRoleRepo.findByChapter.mockResolvedValue([presidentRole, memberRole]);
      const updated = { ...existingMember };
      mockRepo.setRoleIds.mockResolvedValue(updated);

      await service.updateRoles(
        'member-1',
        ['role-1'],
        'chapter-1',
        'user-actor',
      );

      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        'member-1',
        expect.any(Array),
        ['role-1'],
      );
    });
  });

  it('should update onboarding status', async () => {
    const updatedMember = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
      has_completed_onboarding: true,
      updated_at: '2024-01-02',
    });
    mockRepo.completeOnboarding.mockResolvedValue({
      member: updatedMember,
      changed: true,
    });

    const result = await service.updateOnboarding('member-1', true);

    // Only when it was still false, so the join is announced once (#5627).
    expect(mockRepo.completeOnboarding).toHaveBeenCalledWith('member-1');
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(result).toEqual({ member: updatedMember, firstFinish: true });
  });

  it('is no first finish when onboarding was already done', async () => {
    const member = memberFixture({ has_completed_onboarding: true });
    mockRepo.completeOnboarding.mockResolvedValue({ member, changed: false });

    await expect(service.updateOnboarding('member-1', true)).resolves.toEqual({
      member,
      firstFinish: false,
    });
  });

  it('never resets onboarding, so a join is announced only once (#5627)', async () => {
    const member = memberFixture({ has_completed_onboarding: true });
    mockRepo.findById.mockResolvedValue(member);

    await expect(service.updateOnboarding('member-1', false)).resolves.toEqual({
      member,
      firstFinish: false,
    });
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(mockRepo.completeOnboarding).not.toHaveBeenCalled();
  });

  describe('markFrontDoorSeen (#6560)', () => {
    it("records the door on the caller's account and answers the stored time", async () => {
      mockUserRepo.markFrontDoorSeen.mockResolvedValue(
        '2026-12-11T12:00:00.000Z',
      );

      await expect(service.markFrontDoorSeen('user-1')).resolves.toBe(
        '2026-12-11T12:00:00.000Z',
      );
      expect(mockUserRepo.markFrontDoorSeen).toHaveBeenCalledWith('user-1');
    });

    it('leaves has_completed_onboarding alone: only leaving the last step sets it (#5815)', async () => {
      mockUserRepo.markFrontDoorSeen.mockResolvedValue(
        '2026-12-11T12:00:00.000Z',
      );

      await service.markFrontDoorSeen('user-1');

      expect(mockRepo.completeOnboarding).not.toHaveBeenCalled();
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('is a 404 for an account that is gone', async () => {
      mockUserRepo.markFrontDoorSeen.mockResolvedValue(null);

      await expect(service.markFrontDoorSeen('user-1')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  // #4071: the rank rules on giving and taking roles, over a chapter with a
  // President, exec officers, chairs and brothers.
  describe('updateRoles rank rules', () => {
    const roles = tieredChapterRoles();
    // A second chair, so a chair has a peer.
    const SOCIAL_CHAIR_MEMBER = 'member-social-chair';
    const members = [
      ...tieredChapterMembers(),
      {
        ...tieredChapterMembers()[0],
        id: SOCIAL_CHAIR_MEMBER,
        user_id: 'user-social-chair',
        role_ids: [ROLE.socialChair, ROLE.brother],
      },
    ];
    const memberRow = (id: string) => members.find((m) => m.id === id)!;
    const save = (
      memberId: string,
      roleIds: string[],
      actorUserId: string,
      extraPermissions: string[] = [],
    ) => {
      mockRepo.findById.mockResolvedValue(memberRow(memberId));
      mockRoleRepo.findByChapter.mockResolvedValue(roles);
      mockRepo.setRoleIds.mockImplementation(
        async (_chapterId, id, _held, ids) => ({
          ...memberRow(id),
          role_ids: ids,
        }),
      );
      const context = tieredRankContext(actorUserId);
      mockRbacService.getRankContext.mockResolvedValue({
        ...context,
        reach: {
          ...context.reach,
          permissions: new Set([
            ...context.reach.permissions,
            ...extraPermissions,
          ]),
        },
      });
      return service.updateRoles(memberId, roleIds, CHAPTER_ID, actorUserId);
    };

    describe('giveRole (#6449)', () => {
      // A chair who may manage roles gives the pledges' role around.
      const PLEDGE_MEMBER = 'member-pledge';
      const give = (memberIds: string[], roleId: string = ROLE.pledge) => {
        const everyone = [
          ...members,
          {
            ...tieredChapterMembers()[3],
            id: PLEDGE_MEMBER,
            user_id: 'user-pledge',
            role_ids: [ROLE.pledge],
          },
        ];
        mockRepo.findById.mockImplementation(
          async (id: string) => everyone.find((m) => m.id === id) ?? null,
        );
        mockRoleRepo.findByChapter.mockResolvedValue(roles);
        mockRepo.setRoleIds.mockImplementation(
          async (_chapterId, id, _held, ids) => ({
            ...everyone.find((m) => m.id === id)!,
            role_ids: ids,
          }),
        );
        mockRbacService.getRankContext.mockResolvedValue(
          tieredRankContext(USER.riskChair),
        );
        return service.giveRole(roleId, memberIds, CHAPTER_ID, USER.riskChair);
      };

      it('saves each member on their own and says what happened to each, in the order asked', async () => {
        const giving = give([
          TIERED_MEMBER.brother,
          TIERED_MEMBER.president,
          'member-nobody',
          PLEDGE_MEMBER,
          SOCIAL_CHAIR_MEMBER,
        ]);
        // One member's roles move while the caller is saving.
        mockRepo.setRoleIds.mockImplementation(
          async (_chapterId, id, _held, ids) =>
            id === SOCIAL_CHAIR_MEMBER
              ? null
              : { ...memberRow(id), role_ids: ids },
        );
        const results = await giving;

        expect(results.map((r) => [r.member_id, r.outcome])).toEqual([
          [TIERED_MEMBER.brother, 'given'],
          // A role below the caller goes on a member above them (#5903).
          [TIERED_MEMBER.president, 'given'],
          ['member-nobody', 'refused'],
          [PLEDGE_MEMBER, 'already_held'],
          [SOCIAL_CHAIR_MEMBER, 'refused'],
        ]);
        expect(results[2]).toMatchObject({
          code: null,
          message: 'Member not found',
        });
        expect(results[4].message).toContain('changed while you were saving');
        expect(results[0]).toMatchObject({ code: null, message: null });
        // The role is added to what each held, and nothing is written for
        // the one who had it or the one who isn't there.
        expect(mockRepo.setRoleIds.mock.calls.map((call) => call[1])).toEqual([
          TIERED_MEMBER.brother,
          TIERED_MEMBER.president,
          SOCIAL_CHAIR_MEMBER,
        ]);
        expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
          CHAPTER_ID,
          TIERED_MEMBER.brother,
          [ROLE.brother],
          expect.arrayContaining([ROLE.brother, ROLE.pledge]),
        );
      });

      it("refuses everyone a role in the caller's own tier, by the single save's code", async () => {
        const results = await give(
          [TIERED_MEMBER.brother, TIERED_MEMBER.president],
          ROLE.socialChair,
        );
        expect(results.map((r) => [r.outcome, r.code])).toEqual([
          ['refused', ROLE_ASSIGN_OUT_OF_REACH_CODE],
          ['refused', ROLE_ASSIGN_OUT_OF_REACH_CODE],
        ]);
        expect(results[0].message).toContain('ranks too high');
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it('saves a member named twice once', async () => {
        const results = await give([
          TIERED_MEMBER.brother,
          TIERED_MEMBER.brother,
        ]);
        expect(results).toHaveLength(1);
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(1);
      });

      it("refuses a member of another chapter as not found, never saying they're elsewhere", async () => {
        members.push({
          ...tieredChapterMembers()[3],
          id: 'member-elsewhere',
          chapter_id: 'another-chapter',
        });
        const [result] = await give(['member-elsewhere']);
        members.pop();
        expect(result).toMatchObject({
          outcome: 'refused',
          message: 'Member not found',
        });
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("is a 400, with nobody read, for a role that isn't the chapter's", async () => {
        await expect(
          give([TIERED_MEMBER.brother], 'role-of-another-chapter'),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(mockRepo.findById).not.toHaveBeenCalled();
      });

      it('reports a wildcard role as refused for everyone, as a single save refuses it', async () => {
        const results = await give(
          [TIERED_MEMBER.brother, TIERED_MEMBER.riskChair],
          ROLE.president,
        );
        expect(results.map((r) => r.outcome)).toEqual(['refused', 'refused']);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("reports a save that broke as that member's answer, keeps the rest, and tells the logs", async () => {
        const giving = give([
          TIERED_MEMBER.brother,
          SOCIAL_CHAIR_MEMBER,
          TIERED_MEMBER.president,
        ]);
        // Set after `give` arranged its mocks: the second save breaks.
        mockRepo.setRoleIds.mockImplementation(
          async (_chapterId, id, _held, ids) => {
            if (id === SOCIAL_CHAIR_MEMBER) throw new Error('database down');
            return { ...memberRow(id), role_ids: ids };
          },
        );
        const results = await giving;

        expect(results.map((r) => [r.member_id, r.outcome])).toEqual([
          [TIERED_MEMBER.brother, 'given'],
          [SOCIAL_CHAIR_MEMBER, 'failed'],
          [TIERED_MEMBER.president, 'given'],
        ]);
        expect(results[1]).toMatchObject({
          code: null,
          message: GIVE_ROLE_FAILED_MESSAGE,
        });
        // The cause stays out of the answer and goes to the logs.
        expect(results[1].message).not.toContain('database down');
      });

      it('writes over the roles it read, so roles that moved meanwhile refuse the save and are never undone', async () => {
        // The member is read once. The write names what that read held, and
        // the database refuses it when the row no longer holds that.
        await give([TIERED_MEMBER.brother]);
        expect(mockRepo.findById).toHaveBeenCalledTimes(1);
        const [, , held, next] = mockRepo.setRoleIds.mock.calls[0];
        expect(held).toEqual([ROLE.brother]);
        expect(next).toEqual(
          expect.arrayContaining([ROLE.brother, ROLE.pledge]),
        );
      });

      it("reads the chapter's roles and the caller's rank once, however many members", async () => {
        await give([
          TIERED_MEMBER.brother,
          TIERED_MEMBER.president,
          SOCIAL_CHAIR_MEMBER,
        ]);
        expect(mockRoleRepo.findByChapter).toHaveBeenCalledTimes(1);
        expect(mockRbacService.getRankContext).toHaveBeenCalledTimes(1);
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(3);
      });
    });

    it("stops a chair giving themselves an officer's role", async () => {
      await expect(
        save(
          TIERED_MEMBER.riskChair,
          [ROLE.riskChair, ROLE.brother, ROLE.vicePresident],
          USER.riskChair,
        ),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it("stops a chair giving anyone a role in the chairs' own tier", async () => {
      await expect(
        save(
          TIERED_MEMBER.brother,
          [ROLE.brother, ROLE.socialChair],
          USER.riskChair,
        ),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('stops a chair handing themselves a lower role that carries more than they hold', async () => {
      await expect(
        save(
          TIERED_MEMBER.riskChair,
          [ROLE.riskChair, ROLE.brother, ROLE.treasuryAssistant],
          USER.riskChair,
        ),
      ).rejects.toThrow(/billing:view/);
    });

    it("stops a chair taking an officer's own role away from an officer who outranks them", async () => {
      await expect(
        save(TIERED_MEMBER.vicePresident, [ROLE.brother], USER.riskChair),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('lets a chair give a brother a role below the chairs', async () => {
      await save(
        TIERED_MEMBER.brother,
        [ROLE.brother, ROLE.pledge],
        USER.riskChair,
      );
      expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
        expect.any(String),
        TIERED_MEMBER.brother,
        expect.any(Array),
        [ROLE.brother, ROLE.pledge],
      );
    });

    it("refuses a role below the chair that carries a permission the chair lacks, so a second account can't collect it", async () => {
      // The treasury assistant ranks with the brothers but holds billing:view.
      await expect(
        save(
          TIERED_MEMBER.brother,
          [ROLE.brother, ROLE.treasuryAssistant],
          USER.riskChair,
        ),
      ).rejects.toThrow(/billing:view/);
      await expect(
        save(
          TIERED_MEMBER.brother,
          [ROLE.brother, ROLE.alumni],
          USER.riskChair,
        ),
      ).rejects.toThrow(/alumni:post/);
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    // #5730: Shawn, a cabinet officer with roles:manage, was refused New
    // Member with a bare 403. His chapter's New members tier carries
    // backwork:upload, which the 2026-11-12 backfill left off tiers above
    // when the Member role lacked it. The refusal names its rule by code.
    it('refuses a floor role carrying a permission the officer lacks, by a code the clients word (#5730)', async () => {
      const newMember = {
        ...roles.find((role) => role.id === ROLE.pledge)!,
        id: 'role-new-member',
        name: 'New Member',
        permissions: ['members:view', 'backwork:upload'],
      };
      const withNewMember = [...roles, newMember];
      mockRepo.findById.mockResolvedValue(memberRow(TIERED_MEMBER.brother));
      mockRoleRepo.findByChapter.mockResolvedValue(withNewMember);
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(USER.vicePresident),
      );
      const refusal = await service
        .updateRoles(
          TIERED_MEMBER.brother,
          [ROLE.brother, newMember.id],
          CHAPTER_ID,
          USER.vicePresident,
        )
        .catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(NotAllowedError);
      expect((refusal as NotAllowedError).getResponse()).toEqual({
        code: 'role.assign_permission_not_held',
        message:
          'You can only give roles whose permissions you hold: backwork:upload.',
      });
      expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
    });

    it('names the rank refusal by code (#5730)', async () => {
      const refusal = await save(
        TIERED_MEMBER.brother,
        [ROLE.brother, ROLE.socialChair],
        USER.riskChair,
      ).catch((error: unknown) => error);
      expect((refusal as NotAllowedError).getResponse()).toMatchObject({
        code: 'role.assign_out_of_reach',
      });
    });

    // #5843 (Paul's go, relayed by Shawn, 2026-11-23): a peer at the
    // caller's own rank is reachable for roles ranked below them, so a
    // cabinet officer can give a fellow cabinet officer a committee role.
    // Roles at the caller's own rank stay out of reach, so nobody strips a
    // peer's position or hands themselves one.
    describe('on a fellow member of the same tier (#5843)', () => {
      it('lets a chair give a fellow chair a role below the chairs', async () => {
        await save(
          SOCIAL_CHAIR_MEMBER,
          [ROLE.socialChair, ROLE.brother, ROLE.pledge],
          USER.riskChair,
        );
        expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
          expect.any(String),
          SOCIAL_CHAIR_MEMBER,
          expect.any(Array),
          [ROLE.socialChair, ROLE.brother, ROLE.pledge],
        );
      });

      it('lets a chair take a role below the chairs away from a fellow chair', async () => {
        await save(SOCIAL_CHAIR_MEMBER, [ROLE.socialChair], USER.riskChair);
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(1);
      });

      it("refuses giving a fellow chair a role at the chairs' own rank", async () => {
        const refusal = await save(
          SOCIAL_CHAIR_MEMBER,
          [ROLE.socialChair, ROLE.brother, ROLE.riskChair],
          USER.riskChair,
        ).catch((error: unknown) => error);
        expect((refusal as NotAllowedError).getResponse()).toMatchObject({
          code: 'role.assign_out_of_reach',
        });
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("refuses taking a fellow chair's own chair role away", async () => {
        await expect(
          save(SOCIAL_CHAIR_MEMBER, [ROLE.brother], USER.riskChair),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("leaves the President unaffected: `*` still gives and takes any role, a cabinet officer's included", async () => {
        await save(
          TIERED_MEMBER.vicePresident,
          [ROLE.brother, ROLE.treasurer],
          USER.president,
        );
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(1);
      });
    });

    // #5725 (Paul, 2026-11-20): `roles:assign_own_level` reaches the
    // caller's own rank too, for the roles and for the member.
    describe('with roles:assign_own_level', () => {
      const OWN = ['roles:assign_own_level'];

      it('is off by default: a chair cannot give a fellow chair a chair-level role', async () => {
        await expect(
          save(
            SOCIAL_CHAIR_MEMBER,
            [ROLE.socialChair, ROLE.brother, ROLE.riskChair],
            USER.riskChair,
          ),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it('lets a chair give a fellow chair a lower role, and a chair-level role', async () => {
        await save(
          SOCIAL_CHAIR_MEMBER,
          [ROLE.socialChair, ROLE.brother, ROLE.pledge],
          USER.riskChair,
          OWN,
        );
        await save(
          TIERED_MEMBER.brother,
          [ROLE.brother, ROLE.socialChair],
          USER.riskChair,
          OWN,
        );
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(2);
      });

      it('lets a chair take a chair role away from a fellow chair', async () => {
        await save(SOCIAL_CHAIR_MEMBER, [ROLE.brother], USER.riskChair, OWN);
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(1);
      });

      it('still stops a chair giving an officer ranked above them a chair-level role, or anyone an officer role', async () => {
        // Their own rank is reachable on a peer or below, never on a member
        // ranked above them (#5903).
        await expect(
          save(
            TIERED_MEMBER.vicePresident,
            [ROLE.vicePresident, ROLE.brother, ROLE.socialChair],
            USER.riskChair,
            OWN,
          ),
        ).rejects.toBeInstanceOf(NotAllowedError);
        await expect(
          save(
            TIERED_MEMBER.brother,
            [ROLE.brother, ROLE.vicePresident],
            USER.riskChair,
            OWN,
          ),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it('still refuses a role carrying a permission the caller lacks', async () => {
        await expect(
          save(
            SOCIAL_CHAIR_MEMBER,
            [ROLE.socialChair, ROLE.brother, ROLE.treasuryAssistant],
            USER.riskChair,
            OWN,
          ),
        ).rejects.toThrow(/billing:view/);
      });
    });

    // #5903 (Paul's option 3, relayed by Shawn, 2026-11-23): on a member
    // ranked above them, the President included, an officer gives and takes
    // only roles ranked below their own. Never one at or above it, never `*`.
    describe('on a member ranked above the caller (#5903)', () => {
      const PRESIDENT_ON_FLOOR = 'member-president-on-floor';
      const PRESIDENT_TREASURER = 'member-president-treasurer';
      beforeAll(() => {
        members.push(
          {
            ...memberRow(TIERED_MEMBER.president),
            id: PRESIDENT_ON_FLOOR,
            user_id: 'user-president-on-floor',
            role_ids: [ROLE.president, ROLE.brother],
          },
          {
            ...memberRow(TIERED_MEMBER.president),
            id: PRESIDENT_TREASURER,
            user_id: 'user-president-treasurer',
            role_ids: [ROLE.president, ROLE.treasurer],
          },
        );
      });

      it('lets a cabinet officer give the President a lower role', async () => {
        await save(
          TIERED_MEMBER.president,
          [ROLE.president, ROLE.socialChair],
          USER.vicePresident,
        );
        expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
          expect.any(String),
          TIERED_MEMBER.president,
          expect.any(Array),
          [ROLE.president, ROLE.socialChair],
        );
      });

      it('lets a cabinet officer take a lower role away from the President', async () => {
        await save(PRESIDENT_ON_FLOOR, [ROLE.president], USER.vicePresident);
        expect(mockRepo.setRoleIds).toHaveBeenCalledWith(
          expect.any(String),
          PRESIDENT_ON_FLOOR,
          expect.any(Array),
          [ROLE.president],
        );
      });

      it('lets a chair give and take a lower role on an officer ranked above them', async () => {
        await save(
          TIERED_MEMBER.vicePresident,
          [ROLE.vicePresident, ROLE.brother, ROLE.pledge],
          USER.riskChair,
        );
        await save(
          TIERED_MEMBER.vicePresident,
          [ROLE.vicePresident],
          USER.riskChair,
        );
        expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(2);
      });

      it("refuses giving the President a role at the officer's own rank, even with roles:assign_own_level", async () => {
        for (const extra of [[], ['roles:assign_own_level']]) {
          const refusal = await save(
            TIERED_MEMBER.president,
            [ROLE.president, ROLE.treasurer],
            USER.vicePresident,
            extra,
          ).catch((error: unknown) => error);
          expect((refusal as NotAllowedError).getResponse()).toMatchObject({
            code: 'role.assign_out_of_reach',
          });
        }
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("refuses taking a role at the officer's own rank from the President, even with roles:assign_own_level", async () => {
        await expect(
          save(PRESIDENT_TREASURER, [ROLE.president], USER.vicePresident, [
            'roles:assign_own_level',
          ]),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("refuses taking a role at or above the caller's rank from a member above them", async () => {
        await expect(
          save(TIERED_MEMBER.vicePresident, [ROLE.brother], USER.riskChair),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it("never moves the President's `*` role", async () => {
        await expect(
          save(PRESIDENT_ON_FLOOR, [ROLE.brother], USER.vicePresident),
        ).rejects.toThrow(/presidency-transfer/);
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });

      it('refuses a lower base role whose swap would take one at or above the caller from the President', async () => {
        // A chapter that put its Actives role in the Cabinet tier: giving
        // the President New Member would take Actives away (`rolesAfterSave`).
        const actives = {
          ...roles.find((role) => role.id === ROLE.vicePresident)!,
          id: 'role-actives',
          name: 'Actives',
          system_key: 'MEMBER',
          is_system: true,
          permissions: ['members:view'],
        };
        const newMember = {
          ...roles.find((role) => role.id === ROLE.pledge)!,
          id: 'role-new-member',
          name: 'New Member',
          system_key: 'NEW_MEMBER',
          is_system: true,
          permissions: ['members:view'],
        };
        mockRepo.findById.mockResolvedValue({
          ...memberRow(TIERED_MEMBER.president),
          role_ids: [ROLE.president, actives.id],
        });
        mockRoleRepo.findByChapter.mockResolvedValue([
          ...roles,
          actives,
          newMember,
        ]);
        mockRbacService.getRankContext.mockResolvedValue(
          tieredRankContext(USER.vicePresident),
        );
        const refusal = await service
          .updateRoles(
            TIERED_MEMBER.president,
            [ROLE.president, actives.id, newMember.id],
            CHAPTER_ID,
            USER.vicePresident,
          )
          .catch((error: unknown) => error);
        expect((refusal as NotAllowedError).getResponse()).toMatchObject({
          code: 'role.assign_out_of_reach',
        });
        expect(mockRepo.setRoleIds).not.toHaveBeenCalled();
      });
    });

    it('lets an exec officer make a brother a chair, and the President do anything', async () => {
      await save(
        TIERED_MEMBER.brother,
        [ROLE.brother, ROLE.socialChair],
        USER.vicePresident,
      );
      await save(TIERED_MEMBER.vicePresident, [ROLE.treasurer], USER.president);
      expect(mockRepo.setRoleIds).toHaveBeenCalledTimes(2);
    });
  });

  describe('remove', () => {
    const existingMember = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
      has_completed_onboarding: true,
    });

    it('removes a member belonging to the active chapter', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(mockRepo.findById).toHaveBeenCalledWith('member-1');
      expect(mockRepo.delete).toHaveBeenCalledWith('member-1');
    });

    // #1302: a re-invite creates a new `members` row for the same `users.id`,
    // so an id left in a PRIVATE channel's `member_ids` would let the member
    // straight back in, full history included.
    // #5017: the row delete cascades to the member's scheduled messages.
    it('discards the uploads of the scheduled messages the removal takes, after the row goes', async () => {
      const scheduled = [
        {
          id: 'sched-1',
          chapter_id: 'chapter-1',
          attachments: [],
          lease_until: null,
        },
      ];
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);
      chatAttachments.scheduledUploadsIn.mockResolvedValue(scheduled);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(chatAttachments.scheduledUploadsIn).toHaveBeenCalledWith({
        chapterId: 'chapter-1',
        memberId: 'member-1',
      });
      expect(chatAttachments.discardCascadedUploads).toHaveBeenCalledWith(
        scheduled,
        'member-removed',
      );
      expect(
        chatAttachments.scheduledUploadsIn.mock.invocationCallOrder[0],
      ).toBeLessThan(mockRepo.delete.mock.invocationCallOrder[0]);
      expect(mockRepo.delete.mock.invocationCallOrder[0]).toBeLessThan(
        chatAttachments.discardCascadedUploads.mock.invocationCallOrder[0],
      );
    });

    it('keeps the scheduled uploads when the row delete fails', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockRejectedValue(new Error('db'));
      const logged = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(
        service.remove('member-1', 'chapter-1', 'actor-1'),
      ).rejects.toThrow('db');
      expect(chatAttachments.discardCascadedUploads).not.toHaveBeenCalled();
      logged.mockRestore();
    });

    it('removes nothing when it cannot read the scheduled messages first', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      chatAttachments.scheduledUploadsIn.mockRejectedValue(new Error('down'));

      await expect(
        service.remove('member-1', 'chapter-1', 'actor-1'),
      ).rejects.toThrow('down');
      // Read before anything changes: no photo purge, no prune, no delete.
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      expect(
        mockChannelRepo.removeUserFromPrivateChannels,
      ).not.toHaveBeenCalled();
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it("takes the member off the chapter's PRIVATE channels, before the row goes", async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(
        mockChannelRepo.removeUserFromPrivateChannels,
      ).toHaveBeenCalledWith('chapter-1', 'user-1');
      expect(
        mockChannelRepo.removeUserFromPrivateChannels.mock
          .invocationCallOrder[0],
      ).toBeLessThan(mockRepo.delete.mock.invocationCallOrder[0]);
    });

    it('evicts every pruned channel from the push cache and records them in the audit entry', async () => {
      // A re-invite inside the cache's TTL would otherwise be pushed from the
      // pre-prune list, and the audit entry is how an officer learns which
      // channels to add a mistakenly removed member back to.
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);
      mockChannelRepo.removeUserFromPrivateChannels.mockResolvedValue([
        'chan-a',
        'chan-b',
      ]);
      mockChannelRepo.removeUserFromChannelAccessLists.mockResolvedValue([
        'chan-c',
      ]);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(
        mockChannelRepo.removeUserFromChannelAccessLists,
      ).toHaveBeenCalledWith('chapter-1', 'user-1');
      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-a');
      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-b');
      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-c');
      expect(mockAuditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          diff: {
            user_id: existingMember.user_id,
            private_channel_ids: ['chan-a', 'chan-b'],
            channel_list_ids: ['chan-c'],
          },
        }),
      );
    });

    it('does not remove the member when their channels cannot be updated', async () => {
      // Blocking is retryable; removing the row first would leave ids behind
      // that no later removal of this member could reach.
      mockRepo.findById.mockResolvedValue(existingMember);
      mockChannelRepo.removeUserFromPrivateChannels.mockRejectedValue(
        new Error('pg down'),
      );

      await expect(
        service.remove('member-1', 'chapter-1', 'actor-1'),
      ).rejects.toThrow('pg down');
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('still invalidates private channels already pruned when stripping channel access lists fails', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockChannelRepo.removeUserFromPrivateChannels.mockResolvedValue([
        'chan-a',
      ]);
      mockChannelRepo.removeUserFromChannelAccessLists.mockRejectedValue(
        new Error('strip failed'),
      );

      await expect(
        service.remove('member-1', 'chapter-1', 'actor-1'),
      ).rejects.toThrow('strip failed');
      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-a');
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('writes a chapter_audit_log entry after a successful removal', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(mockAuditLogService.record).toHaveBeenCalledWith({
        chapterId: 'chapter-1',
        actorUserId: 'actor-1',
        action: 'member_removed',
        targetType: 'member',
        targetId: 'member-1',
        diff: {
          user_id: existingMember.user_id,
          private_channel_ids: [],
          channel_list_ids: [],
        },
      });
    });

    // #349: removing the President is one of the two ways a chapter can be
    // orphaned (spec/behavior/rbac.md § Presidency Transfer "Edge case").
    it('checks whether the removed member held the President role', async () => {
      mockRepo.findById.mockResolvedValue(existingMember);
      mockRepo.delete.mockResolvedValue(undefined);

      await service.remove('member-1', 'chapter-1', 'actor-1');

      expect(mockRbacService.flagIfPresidentRemoved).toHaveBeenCalledWith(
        'chapter-1',
        existingMember.role_ids,
        'actor-1',
      );
    });

    it('throws when member is not found', async () => {
      mockRepo.findById.mockResolvedValue(null);

      await expect(
        service.remove('member-x', 'chapter-1', 'actor-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockRepo.delete).not.toHaveBeenCalled();
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
      expect(mockRbacService.flagIfPresidentRemoved).not.toHaveBeenCalled();
    });

    it('throws when member belongs to a different chapter', async () => {
      mockRepo.findById.mockResolvedValue({
        ...existingMember,
        chapter_id: 'chapter-other',
      });

      await expect(
        service.remove('member-1', 'chapter-1', 'actor-1'),
      ).rejects.toThrow(NotAllowedError);
      expect(mockRepo.delete).not.toHaveBeenCalled();
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
      expect(mockRbacService.flagIfPresidentRemoved).not.toHaveBeenCalled();
    });

    // #711: closes the ex-chapter avatar residue — removal used to delete
    // only the membership row and leave every profile photo behind.
    describe('profile-photo purge', () => {
      it("lists and deletes the removed member's photo folder in this chapter", async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([
          'chapters/chapter-1/profiles/user-1/photo.jpg',
        ]);

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(mockStorageProvider.listFiles).toHaveBeenCalledWith(
          'profiles',
          'chapters/chapter-1/profiles/user-1',
        );
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
          'profiles',
          ['chapters/chapter-1/profiles/user-1/photo.jpg'],
        );
      });

      it('skips deleteFiles when the folder is empty', async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([]);

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('purges storage before deleting the membership row', async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([
          'chapters/chapter-1/profiles/user-1/photo.jpg',
        ]);
        const order: string[] = [];
        mockStorageProvider.deleteFiles.mockImplementation(async () => {
          order.push('storage-purged');
        });
        mockRepo.delete.mockImplementation(async () => {
          order.push('member-deleted');
        });

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(order).toEqual(['storage-purged', 'member-deleted']);
      });

      // No independent sweep reaps orphaned profile photos (unlike report
      // exports, which the 24h retention sweep covers), so a purge failure
      // must block the removal rather than silently orphan the objects.
      it('blocks the removal — does not delete the row or write an audit entry — when the purge fails', async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockStorageProvider.listFiles.mockRejectedValue(
          new Error('storage unavailable'),
        );

        await expect(
          service.remove('member-1', 'chapter-1', 'actor-1'),
        ).rejects.toThrow('storage unavailable');
        expect(mockRepo.delete).not.toHaveBeenCalled();
        expect(mockAuditLogService.record).not.toHaveBeenCalled();
        expect(mockRbacService.flagIfPresidentRemoved).not.toHaveBeenCalled();
      });

      // avatar_url is a global column on `users`, not scoped to any one
      // chapter, and survives a chapter removal — found by diff-review:
      // purging the folder without also clearing a reference into it left a
      // still-active-elsewhere member with a permanently broken avatar.
      it("clears avatar_url when it points into the purged chapter's folder", async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([
          'chapters/chapter-1/profiles/user-1/photo.jpg',
        ]);
        mockUserRepo.findById.mockResolvedValue({
          id: 'user-1',
          avatar_url: 'chapters/chapter-1/profiles/user-1/photo.jpg',
        } as User);

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', {
          avatar_url: null,
        });
      });

      it('leaves avatar_url alone when it points into a different chapter', async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([]);
        mockUserRepo.findById.mockResolvedValue({
          id: 'user-1',
          avatar_url: 'chapters/chapter-other/profiles/user-1/photo.jpg',
        } as User);

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(mockUserRepo.update).not.toHaveBeenCalled();
      });

      it('leaves avatar_url alone when the user has none set', async () => {
        mockRepo.findById.mockResolvedValue(existingMember);
        mockRepo.delete.mockResolvedValue(undefined);
        mockStorageProvider.listFiles.mockResolvedValue([]);
        mockUserRepo.findById.mockResolvedValue({
          id: 'user-1',
          avatar_url: null,
        } as User);

        await service.remove('member-1', 'chapter-1', 'actor-1');

        expect(mockUserRepo.update).not.toHaveBeenCalled();
      });
    });
  });

  // Removal follows the rank rules (#4071): never yourself, and only members
  // ranked below you unless you hold `*`.
  describe('remove rank rules', () => {
    const members = tieredChapterMembers();
    const memberRow = (id: string) => members.find((m) => m.id === id)!;
    const removeAs = (memberId: string, actorUserId: string) => {
      mockRepo.findById.mockResolvedValue(memberRow(memberId));
      mockRepo.delete.mockResolvedValue(undefined);
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(actorUserId),
      );
      return service.remove(memberId, CHAPTER_ID, actorUserId);
    };

    it('stops the President removing themselves', async () => {
      await expect(
        removeAs(TIERED_MEMBER.president, USER.president),
      ).rejects.toThrow("You can't remove yourself from the chapter.");
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('stops an officer removing themselves', async () => {
      await expect(
        removeAs(TIERED_MEMBER.vicePresident, USER.vicePresident),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('stops a chair removing an officer', async () => {
      await expect(
        removeAs(TIERED_MEMBER.vicePresident, USER.riskChair),
      ).rejects.toThrow('You can only remove members ranked below you.');
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    // #5903 opened the President's lower roles and class to an officer, not
    // removal, which still needs the member to rank below the caller.
    it('stops an officer removing the President', async () => {
      await expect(
        removeAs(TIERED_MEMBER.president, USER.vicePresident),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('lets an officer remove a brother', async () => {
      await removeAs(TIERED_MEMBER.brother, USER.vicePresident);
      expect(mockRepo.delete).toHaveBeenCalledWith(TIERED_MEMBER.brother);
    });

    it('lets the President remove an officer', async () => {
      await removeAs(TIERED_MEMBER.vicePresident, USER.president);
      expect(mockRepo.delete).toHaveBeenCalledWith(TIERED_MEMBER.vicePresident);
    });
  });

  // Chat timeouts (#6006).
  describe('viewer_can_timeout and the timeout fields', () => {
    const members = tieredChapterMembers();
    const timedOutBrother = {
      ...members.find((m) => m.id === TIERED_MEMBER.brother)!,
      chat_timeout_until: '2999-01-01T00:00:00.000Z',
      chat_timeout_by: USER.vicePresident,
    };
    const profileAs = (
      memberId: string,
      viewerUserId: string,
      viewerPermissions: string[],
    ) => {
      mockRepo.findById.mockResolvedValue(
        memberId === TIERED_MEMBER.brother
          ? timedOutBrother
          : members.find((m) => m.id === memberId)!,
      );
      mockUserRepo.findById.mockResolvedValue(userFixture());
      mockRbacService.getEffectivePermissions.mockImplementation(
        async (_chapterId: string, userId: string) =>
          userId === viewerUserId
            ? viewerPermissions
            : userId === USER.president
              ? ['*']
              : ['members:view'],
      );
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(viewerUserId),
      );
      return service.findProfileById(memberId, CHAPTER_ID, viewerUserId);
    };

    it('is true, with the timeout, for an officer who can time out a brother', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'members:timeout'],
      );
      expect(profile).toMatchObject({
        viewer_can_timeout: true,
        chat_timeout_until: '2999-01-01T00:00:00.000Z',
        // Never served since #8299, even from a row an older timeout left.
        chat_timeout_reason: null,
      });
      expect(profile).not.toHaveProperty('chat_timeout_by');
    });

    it('hides the timeout from a member who can neither time out nor is them', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.riskChair, [
        'members:view',
      ]);
      expect(profile).toMatchObject({
        viewer_can_timeout: false,
        chat_timeout_until: null,
        chat_timeout_reason: null,
      });
    });

    it('shows a member their own timeout, with no Time out', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.brother, [
        'members:view',
      ]);
      expect(profile).toMatchObject({
        viewer_can_timeout: false,
        chat_timeout_until: '2999-01-01T00:00:00.000Z',
      });
    });

    it('is false on the President for another `*` holder', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.president,
        USER.vicePresident,
        ['*'],
      );
      expect(profile.viewer_can_timeout).toBe(false);
    });

    // Chat mutes (#6334): their own permission, the timeout's rank rule.
    it('answers viewer_can_mute from members:mute alone, with the mutes', async () => {
      muteRows.listForMember.mockResolvedValue([
        {
          id: 'mute-1',
          channel_id: 'ch-general',
          member_id: TIERED_MEMBER.brother,
          chapter_id: CHAPTER_ID,
          reason: 'spamming',
          muted_by: USER.vicePresident,
          created_at: '2026-11-30T00:00:00.000Z',
        },
      ]);
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'members:mute'],
      );
      expect(profile).toMatchObject({
        viewer_can_mute: true,
        viewer_can_timeout: false,
        chat_mutes: [{ channel_id: 'ch-general', reason: null }],
      });
    });

    it('hides mutes from a viewer who can neither mute nor is them', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.riskChair, [
        'members:view',
      ]);
      expect(profile).toMatchObject({ viewer_can_mute: false, chat_mutes: [] });
      expect(muteRows.listForMember).not.toHaveBeenCalled();
    });

    it('leaves out a mute in a channel the viewer can’t read', async () => {
      muteRows.listForMember.mockResolvedValue([
        {
          id: 'mute-1',
          channel_id: 'ch-exec',
          member_id: TIERED_MEMBER.brother,
          chapter_id: CHAPTER_ID,
          reason: 'x',
          muted_by: USER.vicePresident,
          created_at: '2026-11-30T00:00:00.000Z',
        },
      ]);
      channelReads.canRead.mockResolvedValue(false);
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'members:mute'],
      );
      expect(profile.chat_mutes).toEqual([]);
    });

    it('serves no mutes to a mute holder who can’t mute this member', async () => {
      muteRows.listForMember.mockResolvedValue([
        {
          id: 'mute-1',
          channel_id: 'ch-general',
          member_id: TIERED_MEMBER.vicePresident,
          chapter_id: CHAPTER_ID,
          reason: 'x',
          muted_by: USER.president,
          created_at: '2026-11-30T00:00:00.000Z',
        },
      ]);
      const profile = await profileAs(
        TIERED_MEMBER.vicePresident,
        USER.riskChair,
        ['members:view', 'members:mute'],
      );
      expect(profile.chat_mutes).toEqual([]);
    });

    it('is false for a mute holder on someone at their rank', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.vicePresident,
        USER.riskChair,
        ['members:view', 'members:mute'],
      );
      expect(profile.viewer_can_mute).toBe(false);
    });
  });

  it('leaves the timeout off Directory rows', async () => {
    const [row] = tieredChapterMembers();
    mockRepo.findByChapter.mockResolvedValue([
      {
        ...row,
        chat_timeout_until: '2999-01-01T00:00:00.000Z',
      },
    ]);
    mockUserRepo.findByIds.mockResolvedValue([
      { ...userFixture(), id: row.user_id },
    ]);
    const [listed] = await service.findByChapter(CHAPTER_ID);
    expect(listed).not.toHaveProperty('chat_timeout_until');
  });

  describe('viewer_can_remove', () => {
    const members = tieredChapterMembers();
    const memberRow = (id: string) => members.find((m) => m.id === id)!;
    const profileAs = (
      memberId: string,
      viewerUserId: string,
      permissions: string[],
    ) => {
      mockRepo.findById.mockResolvedValue(memberRow(memberId));
      mockUserRepo.findById.mockResolvedValue(userFixture());
      mockRbacService.getEffectivePermissions.mockResolvedValue(permissions);
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(viewerUserId),
      );
      return service.findProfileById(memberId, CHAPTER_ID, viewerUserId);
    };

    it('is false, without a rank read, for a viewer without members:remove', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.riskChair, [
        'members:view',
      ]);
      expect(profile.viewer_can_remove).toBe(false);
      expect(mockRbacService.getRankContext).not.toHaveBeenCalled();
    });

    it("is false on the President's own profile", async () => {
      const profile = await profileAs(TIERED_MEMBER.president, USER.president, [
        '*',
      ]);
      expect(profile.viewer_can_remove).toBe(false);
    });

    it('is true for an officer viewing a brother', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'members:remove'],
      );
      expect(profile.viewer_can_remove).toBe(true);
    });

    it('is true for a wildcard holder viewing someone else, without a rank read', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.president, [
        '*',
      ]);
      expect(profile.viewer_can_remove).toBe(true);
      expect(mockRbacService.getRankContext).not.toHaveBeenCalled();
    });

    it('answers false, and still serves the profile, when the rank read fails', async () => {
      mockRepo.findById.mockResolvedValue(memberRow(TIERED_MEMBER.brother));
      mockUserRepo.findById.mockResolvedValue(userFixture());
      mockRbacService.getEffectivePermissions.mockResolvedValue([
        'members:view',
        'members:remove',
      ]);
      mockRbacService.getRankContext.mockRejectedValue(new Error('tiers down'));
      const profile = await service.findProfileById(
        TIERED_MEMBER.brother,
        CHAPTER_ID,
        USER.vicePresident,
      );
      expect(profile.viewer_can_remove).toBe(false);
    });

    it('is false for an officer viewing the President', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.president,
        USER.vicePresident,
        ['members:view', 'members:remove'],
      );
      expect(profile.viewer_can_remove).toBe(false);
    });
  });

  // #4367: officers fix a member's name and graduation year.
  describe('correctProfile', () => {
    const members = tieredChapterMembers();
    const memberRow = (id: string) => members.find((m) => m.id === id)!;
    const correctAs = (
      memberId: string,
      actorUserId: string,
      changes: { display_name?: string; graduation_year?: number | null },
    ) => {
      const row = memberRow(memberId);
      mockRepo.findById.mockResolvedValue(row);
      mockUserRepo.findById.mockResolvedValue(
        userFixture({
          id: row.user_id,
          display_name: 'Jonh Smith',
          graduation_year: 2026,
        }),
      );
      mockUserRepo.correctSingleChapterProfile.mockResolvedValue('written');
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(actorUserId),
      );
      return service.correctProfile(memberId, CHAPTER_ID, actorUserId, changes);
    };

    it("settles an officer's name as the member's confirmed real name (#8209)", async () => {
      mockUserRepo.update.mockResolvedValue(userFixture());
      await correctAs(TIERED_MEMBER.brother, USER.vicePresident, {
        display_name: 'John Smith',
      });
      expect(mockUserRepo.update).toHaveBeenCalledWith(
        memberRow(TIERED_MEMBER.brother).user_id,
        { name_confirmed_at: expect.any(String) },
      );
    });

    it("lets an officer fix a brother's name and year, and audits the change", async () => {
      await correctAs(TIERED_MEMBER.brother, USER.vicePresident, {
        display_name: 'John Smith',
        graduation_year: 2027,
      });
      const row = memberRow(TIERED_MEMBER.brother);
      expect(mockUserRepo.correctSingleChapterProfile).toHaveBeenCalledWith(
        row.user_id,
        CHAPTER_ID,
        {
          display_name: 'John Smith',
          graduation_year: 2027,
        },
      );
      expect(mockAuditLogService.record).toHaveBeenCalledWith({
        chapterId: CHAPTER_ID,
        actorUserId: USER.vicePresident,
        action: 'member_profile_corrected',
        targetType: 'member',
        targetId: TIERED_MEMBER.brother,
        diff: {
          display_name: { from: 'Jonh Smith', to: 'John Smith' },
          graduation_year: { from: 2026, to: 2027 },
          // Whose profile, so Logs names them (#5817).
          user_id: row.user_id,
        },
      });
    });

    it('writes and audits only what changed', async () => {
      await correctAs(TIERED_MEMBER.brother, USER.vicePresident, {
        display_name: 'Jonh Smith',
        graduation_year: null,
      });
      expect(mockUserRepo.correctSingleChapterProfile).toHaveBeenCalledWith(
        expect.any(String),
        CHAPTER_ID,
        {
          graduation_year: null,
        },
      );
      expect(mockAuditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          diff: {
            graduation_year: { from: 2026, to: null },
            user_id: memberRow(TIERED_MEMBER.brother).user_id,
          },
        }),
      );
    });

    it('writes nothing when nothing changed', async () => {
      await correctAs(TIERED_MEMBER.brother, USER.vicePresident, {
        display_name: 'Jonh Smith',
      });
      expect(mockUserRepo.correctSingleChapterProfile).not.toHaveBeenCalled();
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
    });

    it('refuses your own profile', async () => {
      await expect(
        correctAs(TIERED_MEMBER.vicePresident, USER.vicePresident, {
          display_name: 'VP',
        }),
      ).rejects.toThrow(
        'Change your own name and graduation year from your profile.',
      );
      expect(mockUserRepo.correctSingleChapterProfile).not.toHaveBeenCalled();
    });

    it('stops a chair renaming an officer', async () => {
      await expect(
        correctAs(TIERED_MEMBER.vicePresident, USER.riskChair, {
          display_name: 'Someone',
        }),
      ).rejects.toThrow(
        'You can only edit the profiles of members ranked below you or at your own rank.',
      );
      expect(mockUserRepo.correctSingleChapterProfile).not.toHaveBeenCalled();
    });

    // #5900 (Paul's go, relayed by Shawn, 2026-11-23): a peer at the
    // caller's own rank is in reach, as for roles (#5843).
    it("lets a chair fix a fellow chair's name and year", async () => {
      const peer = {
        ...memberRow(TIERED_MEMBER.riskChair),
        id: 'member-social-chair',
        user_id: 'user-social-chair',
        role_ids: [ROLE.socialChair, ROLE.brother],
      };
      mockRepo.findById.mockResolvedValue(peer);
      mockUserRepo.findById.mockResolvedValue(
        userFixture({ id: peer.user_id, graduation_year: 2026 }),
      );
      mockUserRepo.correctSingleChapterProfile.mockResolvedValue('written');
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(USER.riskChair),
      );
      await service.correctProfile(peer.id, CHAPTER_ID, USER.riskChair, {
        graduation_year: 2027,
      });
      expect(mockUserRepo.correctSingleChapterProfile).toHaveBeenCalledWith(
        peer.user_id,
        CHAPTER_ID,
        {
          graduation_year: 2027,
        },
      );
    });

    // #5903 opened the President's lower roles and class to an officer, not
    // their name or graduation year.
    it('stops an officer renaming the President', async () => {
      await expect(
        correctAs(TIERED_MEMBER.president, USER.vicePresident, {
          display_name: 'Someone',
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('refuses a member who is also in another chapter', async () => {
      mockRepo.findByUser.mockResolvedValue([
        memberRow(TIERED_MEMBER.brother),
        memberFixture({ id: 'elsewhere', chapter_id: 'other-chapter' }),
      ]);
      await expect(
        correctAs(TIERED_MEMBER.brother, USER.president, {
          display_name: 'Someone',
        }),
      ).rejects.toThrow('This member is also in another chapter');
      expect(mockUserRepo.correctSingleChapterProfile).not.toHaveBeenCalled();
    });

    // #4484: an invite to another chapter redeemed after the refusal's read
    // and before the write. The RPC re-checks under the row's lock.
    it('refuses, and audits nothing, when another chapter joins mid-request', async () => {
      const pending = correctAs(TIERED_MEMBER.brother, USER.president, {
        display_name: 'Someone',
      });
      mockUserRepo.correctSingleChapterProfile.mockResolvedValue(
        'other_chapter',
      );
      await expect(pending).rejects.toThrow(
        'This member is also in another chapter',
      );
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
    });

    it('answers 404, and audits nothing, when they leave this chapter mid-request', async () => {
      const pending = correctAs(TIERED_MEMBER.brother, USER.president, {
        display_name: 'Someone',
      });
      mockUserRepo.correctSingleChapterProfile.mockResolvedValue('not_member');
      await expect(pending).rejects.toThrow('Member not found');
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
    });

    it('answers 404, and audits nothing, when the person was deleted mid-request', async () => {
      const pending = correctAs(TIERED_MEMBER.brother, USER.president, {
        display_name: 'Someone',
      });
      mockUserRepo.correctSingleChapterProfile.mockResolvedValue('missing');
      await expect(pending).rejects.toBeInstanceOf(NotFoundError);
      expect(mockAuditLogService.record).not.toHaveBeenCalled();
    });

    it('refuses a member of another chapter', async () => {
      mockRepo.findById.mockResolvedValue(
        memberFixture({ chapter_id: 'other-chapter' }),
      );
      await expect(
        service.correctProfile('member-1', CHAPTER_ID, USER.president, {
          display_name: 'X',
        }),
      ).rejects.toThrow('Member not in current chapter');
    });
  });

  describe('viewer_can_edit_profile', () => {
    const members = tieredChapterMembers();
    const memberRow = (id: string) => members.find((m) => m.id === id)!;
    const profileAs = (
      memberId: string,
      viewerUserId: string,
      permissions: string[],
    ) => {
      mockRepo.findById.mockResolvedValue(memberRow(memberId));
      mockUserRepo.findById.mockResolvedValue(userFixture());
      mockRbacService.getEffectivePermissions.mockResolvedValue(permissions);
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(viewerUserId),
      );
      return service.findProfileById(memberId, CHAPTER_ID, viewerUserId);
    };

    it('is false, with no reads, for a viewer without roles:manage', async () => {
      const profile = await profileAs(TIERED_MEMBER.brother, USER.riskChair, [
        'members:view',
      ]);
      expect(profile.viewer_can_edit_profile).toBe(false);
      expect(mockRepo.findByUser).not.toHaveBeenCalled();
    });

    it('is true for an officer with roles:manage viewing a brother', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'roles:manage'],
      );
      expect(profile.viewer_can_edit_profile).toBe(true);
    });

    it('is true for a chair viewing a fellow chair (#5900), while removal stays below only', async () => {
      const peer = {
        ...memberRow(TIERED_MEMBER.riskChair),
        id: 'member-social-chair',
        user_id: 'user-social-chair',
        role_ids: [ROLE.socialChair, ROLE.brother],
      };
      mockRepo.findById.mockResolvedValue(peer);
      mockUserRepo.findById.mockResolvedValue(userFixture());
      mockRbacService.getEffectivePermissions.mockResolvedValue([
        'members:view',
        'roles:manage',
        'members:remove',
      ]);
      mockRbacService.getRankContext.mockResolvedValue(
        tieredRankContext(USER.riskChair),
      );
      const profile = await service.findProfileById(
        peer.id,
        CHAPTER_ID,
        USER.riskChair,
      );
      expect(profile.viewer_can_edit_profile).toBe(true);
      expect(profile.viewer_can_remove).toBe(false);
    });

    it('is false for that officer viewing the President', async () => {
      const profile = await profileAs(
        TIERED_MEMBER.president,
        USER.vicePresident,
        ['members:view', 'roles:manage'],
      );
      expect(profile.viewer_can_edit_profile).toBe(false);
    });

    it('is false on your own profile', async () => {
      const profile = await profileAs(TIERED_MEMBER.president, USER.president, [
        '*',
      ]);
      expect(profile.viewer_can_edit_profile).toBe(false);
    });

    it('is true for a wildcard holder, false once the member is in another chapter', async () => {
      const first = await profileAs(TIERED_MEMBER.brother, USER.president, [
        '*',
      ]);
      expect(first.viewer_can_edit_profile).toBe(true);
      mockRepo.findByUser.mockResolvedValue([
        memberFixture({ id: 'elsewhere', chapter_id: 'other-chapter' }),
      ]);
      const second = await profileAs(TIERED_MEMBER.brother, USER.president, [
        '*',
      ]);
      expect(second.viewer_can_edit_profile).toBe(false);
    });

    it('reads the rank context once when both removal and correction need it', async () => {
      mockRbacService.getRankContext.mockClear();
      const profile = await profileAs(
        TIERED_MEMBER.brother,
        USER.vicePresident,
        ['members:view', 'roles:manage', 'members:remove'],
      );
      expect(profile.viewer_can_edit_profile).toBe(true);
      expect(profile.viewer_can_remove).toBe(true);
      expect(mockRbacService.getRankContext).toHaveBeenCalledTimes(1);
    });

    it('carries the phone the member set', async () => {
      mockRepo.findById.mockResolvedValue(memberRow(TIERED_MEMBER.brother));
      mockUserRepo.findById.mockResolvedValue(
        userFixture({ phone: '(518) 555-0142' }),
      );
      const profile = await service.findProfileById(
        TIERED_MEMBER.brother,
        CHAPTER_ID,
        USER.riskChair,
      );
      expect(profile.phone).toBe('(518) 555-0142');
    });
  });

  describe('findProfileByUserId', () => {
    it("reads the profile of the user's membership in this chapter", async () => {
      const member = memberFixture({
        chapter_id: 'chapter-1',
        has_completed_onboarding: true,
      });
      mockRepo.findByUserAndChapter.mockResolvedValue(member);
      mockUserRepo.findById.mockResolvedValue(
        userFixture({ display_name: 'John Doe' }),
      );

      const result = await service.findProfileByUserId(
        'user-1',
        'chapter-1',
        'viewer-1',
      );

      expect(mockRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
      );
      expect(result).toMatchObject({
        id: 'member-1',
        user_id: 'user-1',
        display_name: 'John Doe',
      });
      // Built from the chapter-scoped row, not read a second time by id.
      expect(mockRepo.findById).not.toHaveBeenCalled();
    });

    it('answers 404 for a user with no membership in this chapter', async () => {
      mockRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.findProfileByUserId('user-9', 'chapter-1', 'viewer-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockRepo.findById).not.toHaveBeenCalled();
    });
  });

  describe('findProfileById', () => {
    it('should return member profile with user info', async () => {
      const member = memberFixture({
        chapter_id: 'chapter-1',
        role_ids: ['role-1'],
        has_completed_onboarding: true,
      });
      const user = userFixture({
        email: 'john@example.com',
        display_name: 'John Doe',
        bio: 'Engineer',
        graduation_year: 2024,
        current_city: 'NYC',
        current_company: 'Acme',
      });
      mockRepo.findById.mockResolvedValue(member);
      mockUserRepo.findById.mockResolvedValue(user);

      const result = await service.findProfileById(
        'member-1',
        'chapter-1',
        'viewer-1',
      );

      expect(mockRepo.findById).toHaveBeenCalledWith('member-1');
      expect(mockUserRepo.findById).toHaveBeenCalledWith('user-1');
      expect(result).toMatchObject({
        id: 'member-1',
        user_id: 'user-1',
        chapter_id: 'chapter-1',
        display_name: 'John Doe',
        email: 'john@example.com',
        bio: 'Engineer',
        graduation_year: 2024,
        current_city: 'NYC',
        current_company: 'Acme',
        custom_fields: [],
      });
    });

    it("serves the member's uploaded photo as a signed URL (#732)", async () => {
      const path = 'chapters/chapter-1/profiles/user-1/p.png';
      mockRepo.findById.mockResolvedValue(
        memberFixture({
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      );
      mockUserRepo.findById.mockResolvedValue({
        id: 'user-1',
        email: 'a@b.c',
        display_name: 'A',
        avatar_url: path,
      } as User);

      const result = await service.findProfileById(
        'member-1',
        'chapter-1',
        'viewer-1',
      );

      expect(result.avatar_url).toBe(`signed:${path}`);
    });

    it('passes the viewer-allowed visibility set to the custom-field lookup', async () => {
      const member = memberFixture({
        chapter_id: 'chapter-1',
        role_ids: ['role-1'],
        has_completed_onboarding: true,
      });
      mockRepo.findById.mockResolvedValue(member);
      mockUserRepo.findById.mockResolvedValue(
        userFixture({
          email: 'john@example.com',
          display_name: 'John Doe',
        }),
      );

      // A different viewer (not self) who is the president (wildcard).
      mockRbacService.getEffectivePermissions.mockResolvedValue(['*']);
      mockCustomFieldService.findVisibleValuesForMember.mockResolvedValue([
        {
          field_id: 'f1',
          key: 'gpa',
          label: 'GPA',
          type: 'decimal',
          visibility: 'president',
          value: '3.9',
        },
      ]);

      const result = await service.findProfileById(
        'member-1',
        'chapter-1',
        'president-user',
      );

      expect(mockRbacService.getEffectivePermissions).toHaveBeenCalledWith(
        'chapter-1',
        'president-user',
      );
      const [, , allowed] =
        mockCustomFieldService.findVisibleValuesForMember.mock.calls[0];
      // President (wildcard), viewing someone else: chapter + exec + president,
      // but NOT self.
      expect(Array.from(allowed as Set<string>).sort()).toEqual([
        'chapter',
        'exec',
        'president',
      ]);
      expect(result.custom_fields).toHaveLength(1);
    });

    it('should throw NotFoundError when member not found', async () => {
      mockRepo.findById.mockResolvedValue(null);

      await expect(
        service.findProfileById('member-x', 'chapter-1', 'viewer-1'),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.findProfileById('member-x', 'chapter-1', 'viewer-1'),
      ).rejects.toThrow('Member not found');
    });

    it('should throw NotAllowedError when member not in chapter', async () => {
      mockRepo.findById.mockResolvedValue(
        memberFixture({
          chapter_id: 'chapter-other',
        }),
      );

      await expect(
        service.findProfileById('member-1', 'chapter-1', 'viewer-1'),
      ).rejects.toThrow(NotAllowedError);
      await expect(
        service.findProfileById('member-1', 'chapter-1', 'viewer-1'),
      ).rejects.toThrow('Member not in current chapter');
    });
  });

  describe('searchByChapterAndName', () => {
    it('should return matching members by display name', async () => {
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'john@example.com',
          display_name: 'John Doe',
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'john',
        'viewer-user-1',
      );

      expect(mockRepo.findByChapter).toHaveBeenCalledWith('chapter-1');
      expect(mockUserRepo.findByIds).toHaveBeenCalledWith(['user-1']);
      expect(result).toHaveLength(1);
      expect(result[0].display_name).toBe('John Doe');
    });

    it('should return empty array when no members match', async () => {
      mockRepo.findByChapter.mockResolvedValue([]);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'xyz',
        'viewer-user-1',
      );

      expect(result).toEqual([]);
    });

    it('should match on email as well as display name (#588)', async () => {
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'jdoe@school.edu',
          display_name: 'Jane Roe',
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'jdoe@school',
        'viewer-user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].email).toBe('jdoe@school.edu');
    });

    it('should match a member solely by a visible custom-field value', async () => {
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'john@example.com',
          display_name: 'John Doe',
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);
      mockRbacService.getEffectivePermissions.mockResolvedValue([
        'members:view',
      ]);
      mockCustomFieldService.findFieldIdsByVisibility.mockResolvedValue([
        { id: 'field-1', visibility: 'chapter' },
      ]);
      mockCustomFieldService.findValuesMatching.mockResolvedValue([
        {
          member_id: 'member-1',
          field_id: 'field-1',
          value: 'Mechanical Engineering',
        },
      ]);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'mechanical',
        'viewer-user-1',
      );

      expect(
        mockCustomFieldService.findFieldIdsByVisibility,
      ).toHaveBeenCalledWith('chapter-1', new Set(['chapter', 'self']));
      // The match runs in SQL over the visible fields only (#3262).
      expect(mockCustomFieldService.findValuesMatching).toHaveBeenCalledWith(
        ['field-1'],
        'mechanical',
      );
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('member-1');
    });

    it('re-checks each value it is handed, since a `*` in the search over-matches in SQL (#3262)', async () => {
      const members = [
        memberFixture({
          id: 'member-1',
          user_id: 'user-1',
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({
          id: 'user-1',
          display_name: 'Alice',
          email: 'alice@example.com',
        }),
      ]);
      mockCustomFieldService.findFieldIdsByVisibility.mockResolvedValue([
        { id: 'field-1', visibility: 'chapter' },
      ]);
      // What PostgREST hands back for `j*n`, read as `%j%n%`.
      mockCustomFieldService.findValuesMatching.mockResolvedValue([
        { member_id: 'member-1', field_id: 'field-1', value: 'Junior' },
      ]);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'j*n',
        'viewer-user-1',
      );

      expect(result).toEqual([]);
    });

    it('never matches an exec-tier field value for a baseline member viewer (#588)', async () => {
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'john@example.com',
          display_name: 'John Doe',
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);
      // Baseline member: members:view only, so allowedVisibilities() never
      // includes 'exec' — the exec-tier field must not even be a candidate.
      mockRbacService.getEffectivePermissions.mockResolvedValue([
        'members:view',
      ]);

      await service.searchByChapterAndName(
        'chapter-1',
        'secret',
        'viewer-user-2',
      );

      expect(
        mockCustomFieldService.findFieldIdsByVisibility,
      ).toHaveBeenCalledWith('chapter-1', new Set(['chapter', 'self']));
    });

    it('matches a self-tier field value only on the viewer’s own row', async () => {
      const members = [
        memberFixture({
          user_id: 'viewer-user-1',
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
        memberFixture({
          id: 'member-2',
          user_id: 'user-2',
          chapter_id: 'chapter-1',
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          id: 'viewer-user-1',
          email: 'me@example.com',
          display_name: 'Me',
        }),
        userFixture({
          id: 'user-2',
          supabase_auth_id: 'auth-2',
          email: 'them@example.com',
          display_name: 'Them',
        }),
      ];
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);
      mockRbacService.getEffectivePermissions.mockResolvedValue([
        'members:view',
      ]);
      mockCustomFieldService.findFieldIdsByVisibility.mockResolvedValue([
        { id: 'field-self', visibility: 'self' },
      ]);
      // Both the viewer's own row and another member's row hold a matching
      // value on the self-tier field — only the viewer's own row may match.
      mockCustomFieldService.findValuesMatching.mockResolvedValue([
        {
          member_id: 'member-1',
          field_id: 'field-self',
          value: 'private note',
        },
        {
          member_id: 'member-2',
          field_id: 'field-self',
          value: 'private note',
        },
      ]);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'private',
        'viewer-user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('member-1');
    });
  });

  // #732: every public member read hands clients a signed URL, never the bare
  // private-bucket path, which renders nothing. One case per read, so dropping
  // the signing from any one of them fails here.
  describe('every member read signs the stored photo path', () => {
    const PHOTO = 'chapters/chapter-1/profiles/user-1/p.jpg';
    const member = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-alumni'],
      has_completed_onboarding: true,
    });
    const user = userFixture({
      email: 'ann@example.com',
      display_name: 'Ann Lee',
      avatar_url: PHOTO,
      graduation_year: 2020,
    });

    beforeEach(() => {
      mockRepo.findByChapter.mockResolvedValue([member]);
      mockUserRepo.findByIds.mockResolvedValue([user]);
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Ann Lee', avatar_url: PHOTO },
      ]);
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(
        roleFixture({
          id: 'role-alumni',
          chapter_id: 'chapter-1',
          name: 'Alumni',
          is_system: true,
          display_order: 5,
        }),
      );
    });

    it.each([
      [
        'the directory (findByChapter)',
        () => service.findByChapter('chapter-1'),
      ],
      [
        'search (searchByChapterAndName)',
        () => service.searchByChapterAndName('chapter-1', 'ann', 'viewer-1'),
      ],
      [
        'the alumni directory (findAlumniByChapter)',
        () => service.findAlumniByChapter('chapter-1'),
      ],
    ])('%s', async (_label, read) => {
      const rows = await read();

      expect(rows.map((row) => row.avatar_url)).toEqual([`signed:${PHOTO}`]);
    });
  });

  describe('findAlumniByChapter', () => {
    it('should return alumni members with profile info', async () => {
      const alumniRole = roleFixture({
        id: 'role-alumni',
        chapter_id: 'chapter-1',
        name: 'Alumni',
        is_system: true,
        display_order: 5,
      });
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          role_ids: ['role-alumni'],
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'alumni@example.com',
          display_name: 'Alumni User',
          graduation_year: 2022,
          current_city: 'Boston',
          current_company: 'Tech Corp',
        }),
      ];
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);

      const result = await service.findAlumniByChapter('chapter-1');

      expect(mockRoleRepo.findByChapterAndSystemKey).toHaveBeenCalledWith(
        'chapter-1',
        SystemRoleKeys.ALUMNI,
      );
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        display_name: 'Alumni User',
        graduation_year: 2022,
        current_city: 'Boston',
        current_company: 'Tech Corp',
      });
    });

    it('should filter alumni by graduation_year', async () => {
      const alumniRole = roleFixture({
        id: 'role-alumni',
        chapter_id: 'chapter-1',
        name: 'Alumni',
        is_system: true,
        display_order: 5,
      });
      const members = [
        memberFixture({
          chapter_id: 'chapter-1',
          role_ids: ['role-alumni'],
          has_completed_onboarding: true,
        }),
        memberFixture({
          id: 'member-2',
          user_id: 'user-2',
          chapter_id: 'chapter-1',
          role_ids: ['role-alumni'],
          has_completed_onboarding: true,
        }),
      ];
      const users = [
        userFixture({
          email: 'a@example.com',
          display_name: 'User 1',
          graduation_year: 2022,
        }),
        userFixture({
          id: 'user-2',
          supabase_auth_id: 'auth-2',
          email: 'b@example.com',
          display_name: 'User 2',
          graduation_year: 2023,
        }),
      ];
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);

      const result = await service.findAlumniByChapter('chapter-1', {
        graduation_year: 2022,
      });

      expect(result).toHaveLength(1);
      expect(result[0].graduation_year).toBe(2022);
    });

    it('should return empty array when no Alumni role exists', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(null);

      const result = await service.findAlumniByChapter('chapter-1');

      expect(result).toEqual([]);
    });
  });

  // #2484: the directories split actives from alumni on this flag, so it has
  // to agree with `findAlumniByChapter` member for member — otherwise a
  // chapter's "Actives" and "Alumni" counts could overlap or leave someone out.
  describe('is_alumni', () => {
    const alumniRole = roleFixture({
      id: 'role-alumni',
      chapter_id: 'chapter-1',
      name: 'Alumni',
      system_key: SystemRoleKeys.ALUMNI,
      is_system: true,
      display_order: 5,
    });
    const memberRow = (id: string, roleIds: string[]) =>
      memberFixture({
        id,
        user_id: `user-of-${id}`,
        chapter_id: 'chapter-1',
        role_ids: roleIds,
        has_completed_onboarding: true,
      });
    const userRow = (memberId: string, name: string) =>
      userFixture({
        id: `user-of-${memberId}`,
        supabase_auth_id: `auth-of-${memberId}`,
        email: `${memberId}@example.com`,
        display_name: name,
      });
    const members = [
      memberRow('active', ['role-member']),
      memberRow('alumnus', ['role-alumni']),
      // Both roles at once: the Alumni role is what the lifecycle rule keys
      // on (spec/behavior/alumni.md), so this member is an alumnus.
      memberRow('both', ['role-member', 'role-alumni']),
    ];
    const users = [
      userRow('active', 'Active Member'),
      userRow('alumnus', 'Alumnus'),
      userRow('both', 'Both Roles'),
    ];

    beforeEach(() => {
      mockRepo.findByChapter.mockResolvedValue(members);
      mockUserRepo.findByIds.mockResolvedValue(users);
    });

    it('flags exactly the members GET /alumni returns', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);

      const listed = await service.findByChapter('chapter-1');
      const alumni = await service.findAlumniByChapter('chapter-1');

      expect(
        Object.fromEntries(listed.map((m) => [m.id, m.is_alumni])),
      ).toEqual({ active: false, alumnus: true, both: true });
      expect(alumni.map((m) => m.id).sort()).toEqual(
        listed
          .filter((m) => m.is_alumni)
          .map((m) => m.id)
          .sort(),
      );
      expect(alumni.every((m) => m.is_alumni)).toBe(true);
      // Through the lookup the alumni restrictions use, not a copy of it.
      expect(mockRbacService.getAlumniRoleId).toHaveBeenCalledWith('chapter-1');
    });

    it('shows each member at the email they prefer, with the others, and finds them by any (#8944)', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);
      mockUserRepo.findByIds.mockResolvedValue([
        {
          ...users[0],
          contact_email: 'active@home.example',
          contact_emails: ['active@home.example'],
        },
        // An alumnus who prefers their sign-in email stays at it.
        { ...users[1], contact_emails: ['alumnus@home.example'] },
        users[2],
      ]);

      const listed = await service.findByChapter('chapter-1');
      const found = await service.searchByChapterAndName(
        'chapter-1',
        'home.example',
        'viewer-user-1',
      );

      expect(
        Object.fromEntries(
          listed.map((m) => [m.id, [m.email, ...m.other_emails]]),
        ),
      ).toEqual({
        active: ['active@home.example', 'active@example.com'],
        alumnus: ['alumnus@example.com', 'alumnus@home.example'],
        both: ['both@example.com'],
      });
      expect(found.map((m) => m.id)).toEqual(['active', 'alumnus']);
    });

    it('is false for everyone when the chapter has no keyed Alumni role', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(null);

      const listed = await service.findByChapter('chapter-1');

      expect(listed.map((m) => m.is_alumni)).toEqual([false, false, false]);
      await expect(service.findAlumniByChapter('chapter-1')).resolves.toEqual(
        [],
      );
    });

    it('rides search results, so a searched Actives list can filter too', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);

      const result = await service.searchByChapterAndName(
        'chapter-1',
        'alumnus',
        'user-of-active',
      );

      expect(result).toEqual([
        expect.objectContaining({ id: 'alumnus', is_alumni: true }),
      ]);
    });

    it('rides the single-member read', async () => {
      mockRoleRepo.findByChapterAndSystemKey.mockResolvedValue(alumniRole);
      mockRepo.findById.mockResolvedValue(members[1]);
      mockUserRepo.findById.mockResolvedValue(users[1]);

      const result = await service.findProfileById(
        'alumnus',
        'chapter-1',
        'user-of-active',
      );

      expect(result).toMatchObject({ id: 'alumnus', is_alumni: true });
    });
  });

  describe('dismissOpsNudge', () => {
    const member = memberFixture({
      chapter_id: 'chapter-1',
      role_ids: ['role-1'],
      has_completed_onboarding: true,
    });

    it('appends the module key to the member row', async () => {
      mockRepo.findById.mockResolvedValue(member);
      mockRepo.update.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: ['dues'],
      });

      await service.dismissOpsNudge('member-1', 'dues');

      expect(mockRepo.update).toHaveBeenCalledWith('member-1', {
        dismissed_ops_nudges: ['dues'],
      });
    });

    it('preserves nudges already dismissed', async () => {
      mockRepo.findById.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: ['dues'],
      });
      mockRepo.update.mockResolvedValue({} as Member);

      await service.dismissOpsNudge('member-1', 'events');

      expect(mockRepo.update).toHaveBeenCalledWith('member-1', {
        dismissed_ops_nudges: ['dues', 'events'],
      });
    });

    // Idempotent, and specifically by *not writing*. A retried request or a
    // double-click must not grow the column with a duplicate entry — the array
    // would still read right with one, but it would
    // grow without bound over a member's lifetime.
    it('does not write when the nudge is already dismissed', async () => {
      mockRepo.findById.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: ['dues'],
      });

      const result = await service.dismissOpsNudge('member-1', 'dues');

      expect(mockRepo.update).not.toHaveBeenCalled();
      expect(result.dismissed_ops_nudges).toEqual(['dues']);
    });

    it('brings one back and keeps the others (the Undo, #6563)', async () => {
      mockRepo.findById.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: ['dues', 'setup-checklist'],
      });
      mockRepo.update.mockResolvedValue({} as Member);

      await service.dismissOpsNudge('member-1', 'setup-checklist', false);

      expect(mockRepo.update).toHaveBeenCalledWith('member-1', {
        dismissed_ops_nudges: ['dues'],
      });
    });

    it('does not write when there is nothing to bring back', async () => {
      mockRepo.findById.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: ['dues'],
      });

      await service.dismissOpsNudge('member-1', 'setup-checklist', false);

      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    // The column was added after these rows existed, so a row read back from a
    // fixture or an older cache has no array at all. Spreading `undefined`
    // would throw before the write ever happened.
    it('tolerates a row predating the column', async () => {
      mockRepo.findById.mockResolvedValue({
        ...member,
        dismissed_ops_nudges: undefined as unknown as string[],
      });
      mockRepo.update.mockResolvedValue({} as Member);

      await service.dismissOpsNudge('member-1', 'points');

      expect(mockRepo.update).toHaveBeenCalledWith('member-1', {
        dismissed_ops_nudges: ['points'],
      });
    });

    it('throws when the member does not exist', async () => {
      mockRepo.findById.mockResolvedValue(null);

      await expect(service.dismissOpsNudge('missing', 'dues')).rejects.toThrow(
        NotFoundError,
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });
  });
});
