import { Test, TestingModule } from '@nestjs/testing';
import {
  ChannelAccessService,
  ReportedMessageGrant,
} from './channel-access.service';
import type { ChatMessageReportView } from '#domain/entities/chat-moderation.entity';
import { ARCHIVED_CHANNEL_REFUSAL } from '@repo/validation';
import { RbacService } from './rbac.service';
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
import { SHARED_CONVERSATION_REPOSITORY } from '#domain/repositories/shared-conversation.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type {
  ChatChannel,
  ChatMessage,
  SharedChannelRow,
} from '#domain/entities/chat.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  EMPTY_ACCESS_HOLDER,
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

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
};

describe('ChannelAccessService', () => {
  let service: ChannelAccessService;
  let mockChannelRepo: jest.Mocked<IChatChannelRepository>;
  let mockMessageRepo: jest.Mocked<IChatMessageRepository>;
  let mockMemberRepo: jest.Mocked<IMemberRepository>;
  let mockMuteRepo: { findApplying: jest.Mock };
  let mockSharedRepo: { findSeats: jest.Mock };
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
      findSharedById: jest.fn(),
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
      findInCategoryTakingLists: jest.fn(),
      addPrivateChannelMember: jest.fn(),
      removePrivateChannelMember: jest.fn(),
      removeUserFromPrivateChannels: jest.fn(),
      removeUserFromChannelAccessLists: jest.fn(),
      setDefault: jest.fn(),
      reorder: jest.fn(),
    };
    mockMessageRepo = {
      findById: jest.fn(),
      findDeletedAmong: jest.fn().mockResolvedValue([]),
      findBegan: jest.fn().mockResolvedValue(new Map()),
      findLiveEventCards: jest.fn().mockResolvedValue([]),
      findByChannel: jest.fn(),
      findPinnedByChannel: jest.fn(),
      updateIfLiveAndUnscheduled: jest.fn(),
      updateIfLiveAndUnended: jest.fn(),
      findImportantInChannel: jest.fn(),
      findLatestPerChannel: jest.fn(),
      countPinnedByChannel: jest.fn(),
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
      findShownNicknames: jest.fn().mockResolvedValue(new Map()),
    };
    mockRbac = {
      // Default: an active member holding nothing a list names.
      getChannelAccessHolder: jest.fn().mockResolvedValue(MEMBER_ACCESS_HOLDER),
      getChapterMemberAccess: jest.fn().mockResolvedValue([]),
    };

    // Default: nobody is muted anywhere (#6334).
    mockMuteRepo = { findApplying: jest.fn().mockResolvedValue(null) };
    // Default: no place in any conversation between chapters.
    mockSharedRepo = { findSeats: jest.fn().mockResolvedValue([]) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        ChannelAccessService,
        { provide: CHAT_CHANNEL_REPOSITORY, useValue: mockChannelRepo },
        { provide: CHAT_MESSAGE_REPOSITORY, useValue: mockMessageRepo },
        { provide: MEMBER_REPOSITORY, useValue: mockMemberRepo },
        { provide: RbacService, useValue: mockRbac },
        { provide: CHAT_MUTE_REPOSITORY, useValue: mockMuteRepo },
        { provide: SHARED_CONVERSATION_REPOSITORY, useValue: mockSharedRepo },
      ],
    }).compile();

    service = moduleRef.get(ChannelAccessService);
  });

  describe('assertChannelAccess', () => {
    it('throws 404 when the channel does not resolve within the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.assertChannelAccess('ch-x', 'chap-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);

      // ...and allowed on it.
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
      await expect(
        service.assertChannelAccess('ch-announce', 'chap-1', 'user-1', 'post'),
      ).resolves.toBe(readOnlyChannel);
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
      ).rejects.toThrow(NotAllowedError);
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

  // The one place the rule lives: a route built on these answers a channel the
  // caller can't read exactly as one that doesn't exist.
  describe('readable, canRead and readableOrNotFound', () => {
    const at = (id: string, user = 'outsider') => [id, 'chap-1', user] as const;

    it('answers the channel to someone who reads it', async () => {
      mockChannelRepo.findById.mockResolvedValue(publicChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      const read = at('ch-public', 'user-1');

      await expect(service.readable(...read)).resolves.toBe(publicChannel);
      await expect(service.canRead(...read)).resolves.toBe(true);
      await expect(service.readableOrNotFound(...read)).resolves.toBe(
        publicChannel,
      );
    });

    it.each([
      ['private to others', () => privateChannel, () => member],
      ['limited to a role they lack', () => roleGatedChannel, () => member],
      ['in a chapter they are not in', () => publicChannel, () => null],
      ['not there', () => null, () => member],
    ])(
      'answers a channel that is %s with the same 404, word for word',
      async (_why, channel, row) => {
        mockChannelRepo.findById.mockResolvedValue(channel());
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(row());
        const read = at('ch-1');

        await expect(service.readable(...read)).resolves.toBeNull();
        await expect(service.canRead(...read)).resolves.toBe(false);
        await expect(service.readableOrNotFound(...read)).rejects.toEqual(
          new NotFoundError('Channel not found'),
        );
        await expect(
          service.readableOrNotFound(...read, 'Link not found'),
        ).rejects.toEqual(new NotFoundError('Link not found'));
      },
    );

    it('passes a failed read on, never as a missing channel', async () => {
      const outage = new Error('database unreachable');
      mockChannelRepo.findById.mockRejectedValue(outage);

      await expect(service.readable(...at('ch-1'))).rejects.toBe(outage);
      await expect(service.canRead(...at('ch-1'))).rejects.toBe(outage);
      await expect(service.readableOrNotFound(...at('ch-1'))).rejects.toBe(
        outage,
      );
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

    it('gives the same readers for a three-field roster as for full Member rows and drops other-chapter rows', async () => {
      const roles = [
        {
          id: '00000000-0000-4000-8000-00000000c0de',
          chapter_id: 'chap-1',
          name: 'Secret',
          system_key: null,
          permissions: ['members:view'],
          is_system: false,
          display_order: 1,
          color: null,
          mentionable: true,
          tier_id: null,
          permission_overrides: {},
          self_assignable: false,
          created_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: '00000000-0000-4000-8000-000000000001',
          chapter_id: 'chap-1',
          name: 'Member',
          system_key: null,
          permissions: ['members:view'],
          is_system: false,
          display_order: 2,
          color: null,
          mentionable: true,
          tier_id: null,
          permission_overrides: {},
          self_assignable: false,
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ];
      const realRbac = new RbacService(
        { findByChapter: jest.fn().mockResolvedValue(roles) } as never,
        mockMemberRepo,
        {} as never,
        { findByChapter: jest.fn().mockResolvedValue([]) } as never,
        {} as never,
        { findMemberships: jest.fn().mockResolvedValue([]) } as never,
      );
      const realService = new ChannelAccessService(
        mockChannelRepo,
        mockMessageRepo,
        mockMemberRepo,
        realRbac,
        mockMuteRepo as never,
        mockSharedRepo as never,
      );

      const fullRows: Member[] = [
        {
          id: 'm-1',
          chapter_id: 'chap-1',
          user_id: 'u-secret',
          role_ids: ['00000000-0000-4000-8000-00000000c0de'],
        } as Member,
        {
          id: 'm-2',
          chapter_id: 'chap-1',
          user_id: 'u-plain',
          role_ids: ['00000000-0000-4000-8000-000000000001'],
        } as Member,
        {
          id: 'm-3',
          chapter_id: 'chap-other',
          user_id: 'u-foreign',
          role_ids: ['00000000-0000-4000-8000-00000000c0de'],
        } as Member,
      ];
      const threeFieldRows: Array<
        Pick<Member, 'chapter_id' | 'user_id' | 'role_ids'>
      > = fullRows.map(({ chapter_id, user_id, role_ids }) => ({
        chapter_id,
        user_id,
        role_ids,
      }));

      const channels = [publicChannel, roleGatedChannel];
      const fromFull = await realService.readersOf('chap-1', channels, () =>
        Promise.resolve(fullRows),
      );
      const fromProjected = await realService.readersOf(
        'chap-1',
        channels,
        () => Promise.resolve(threeFieldRows),
      );

      expect(fromProjected).toEqual(fromFull);
      expect(fromProjected.get('ch-public')).toEqual(
        new Set(['u-secret', 'u-plain']),
      );
      expect(fromProjected.get('ch-role')).toEqual(new Set(['u-secret']));
      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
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
      ).rejects.toThrow(NotAllowedError);
      expect(mockRbac.getChapterMemberAccess).not.toHaveBeenCalled();
    });

    it('answers 404 for a channel outside the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.listChannelMembers('ch-x', 'chap-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);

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
      ).rejects.toThrow(NotAllowedError);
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
      to: 'officers',
      created_at: '2026-01-01T00:00:00.000Z',
      resolved_at: null,
      resolved_by: null,
      reported_attachments: [],
    };
    const grant = () =>
      ReportedMessageGrant.fromOpenReport(openReport, 'chap-1');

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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotAllowedError);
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
      ).rejects.toThrow(NotFoundError);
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
      ).rejects.toThrow(NotAllowedError);
    });

    it('does not widen channel reads: the DM itself stays closed', async () => {
      // `assertChannelAccess` takes no grant at all, so every thread read
      // (`getMessages`, pins, the channel row) is decided exactly as before.
      await expect(
        service.assertChannelAccess('ch-dm', 'chap-1', OFFICER),
      ).rejects.toThrow(NotAllowedError);
    });

    describe("Frapp's team, removing a message between chapters", () => {
      const COUNCIL = 'council-1';
      const frapps = ReportedMessageGrant.fromOpenReport(
        { ...openReport, chapter_id: 'frapp', to: 'frapp' },
        COUNCIL,
      );
      const remove = (tenant = COUNCIL) =>
        service.assertMessageAccess(
          'msg-reported',
          tenant,
          'user-frapp',
          'delete',
          frapps,
        );

      beforeEach(() => {
        mockMessageRepo.findById.mockResolvedValue(reported);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);
        mockChannelRepo.findSharedById.mockResolvedValue({
          id: 'ch-dm',
          type: 'COUNCIL_JOB',
          chapter_id: COUNCIL,
        } as SharedChannelRow);
      });

      it('reaches the one it names, a member of nothing', async () => {
        await expect(remove()).resolves.toEqual(reported);
      });

      it("reaches no chapter's own channel", async () => {
        mockChannelRepo.findSharedById.mockResolvedValue(null);
        mockChannelRepo.findById.mockResolvedValue(dmChannel);
        await expect(remove()).rejects.toThrow(NotFoundError);
      });

      it('reaches one between two people, and only on a report that says so', async () => {
        const direct = ReportedMessageGrant.fromOpenReport(
          { ...openReport, chapter_id: 'frapp', to: 'frapp' },
          null,
        );
        const removeDirect = () =>
          service.assertMessageAccess(
            'msg-reported',
            null,
            'user-frapp',
            'delete',
            direct,
          );
        // The council's channel, on a report about two people's.
        await expect(removeDirect()).rejects.toThrow(NotFoundError);

        mockChannelRepo.findSharedById.mockResolvedValue({
          id: 'ch-dm',
          type: 'SHARED_DM',
          chapter_id: null,
        } as SharedChannelRow);
        await expect(removeDirect()).resolves.toEqual(reported);
        await expect(remove()).rejects.toThrow(NotFoundError);

        mockChannelRepo.findSharedById.mockResolvedValue(null);
        await expect(removeDirect()).rejects.toThrow(NotFoundError);
      });

      it("reaches no other council's", async () => {
        mockChannelRepo.findSharedById.mockResolvedValue({
          id: 'ch-dm',
          chapter_id: 'council-2',
        } as SharedChannelRow);
        await expect(remove()).rejects.toThrow(NotFoundError);
      });
    });

    describe('ReportedMessageGrant.fromOpenReport', () => {
      it.each(['reviewed', 'actioned', 'dismissed'] as const)(
        'refuses a %s report',
        (status) => {
          expect(() =>
            ReportedMessageGrant.fromOpenReport(
              { ...openReport, status },
              'chap-1',
            ),
          ).toThrow(ConflictError);
        },
      );

      it('refuses a report whose message was hard-deleted', () => {
        expect(() =>
          ReportedMessageGrant.fromOpenReport(
            { ...openReport, message_id: null },
            'chap-1',
          ),
        ).toThrow(ConflictError);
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

    it('marks an open channel postable for an alumni member', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(ALUMNUS);

      const [result] = await service.withPostCapability('chap-1', 'user-1', [
        publicChannel,
      ]);

      expect(result).toEqual({ ...publicChannel, can_post: true });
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
        (error: NotAllowedError) => ({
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
          ).resolves.toBe(channel);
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
            .catch((error: NotAllowedError) => error.getResponse()),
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

  /**
   * A council's job channels and its announcements. The place comes from the
   * database, so what these hold is that nothing here opens one without it.
   */
  describe('a conversation between chapters', () => {
    const between = { between: true } as const;
    const SINCE = '2026-12-10T00:00:00.000Z';

    const seated = (
      over: {
        type?: 'COUNCIL_JOB' | 'COUNCIL_ANNOUNCEMENTS';
        council?: boolean;
        since?: string | null;
        stopped?: boolean;
      } = {},
    ) => {
      const {
        type = 'COUNCIL_JOB',
        council = false,
        since = null,
        stopped = false,
      } = over;
      const channel = {
        ...publicChannel,
        id: 'ch-job',
        chapter_id: 'council-1',
        type,
        council_job: type === 'COUNCIL_JOB' ? 'president' : null,
        seat: { chapter_id: 'chap-1', since, council },
      };
      mockSharedRepo.findSeats.mockResolvedValue([{ channel, stopped }]);
      return channel;
    };
    const access = (operation: 'read' | 'post' | 'thread' | 'react' | 'vote') =>
      service.assertChannelAccess(
        'ch-job',
        'chap-1',
        'user-1',
        operation,
        between,
      );

    beforeEach(() => {
      // What the channel repository answers for one, whoever asks.
      mockChannelRepo.findById.mockResolvedValue(null);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
    });

    it.each(['chap-1', 'council-1'])(
      'is not found from %s without the opt-in, and the place is not even asked for',
      async (chapterId) => {
        seated();
        await expect(
          service.assertChannelAccess('ch-job', chapterId, 'user-1'),
        ).rejects.toThrow(NotFoundError);
        await expect(
          service.canRead('ch-job', chapterId, 'user-1'),
        ).resolves.toBe(false);
        expect(mockSharedRepo.findSeats).not.toHaveBeenCalled();
      },
    );

    it('is not found without a place, whatever the person may do in their chapter', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);
      await expect(access('read')).rejects.toThrow(NotFoundError);
      expect(mockSharedRepo.findSeats).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        ['ch-job'],
      );
    });

    it('answers the channel with the seat, and both ids kept apart', async () => {
      const channel = seated();
      await expect(access('read')).resolves.toBe(channel);
      await expect(
        service.canRead('ch-job', 'chap-1', 'user-1', between),
      ).resolves.toBe(true);
    });

    it('leaves an ordinary channel to the ordinary rules', async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGatedChannel);
      mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
      await expect(
        service.assertChannelAccess(
          'ch-role',
          'chap-1',
          'user-1',
          'read',
          between,
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockSharedRepo.findSeats).not.toHaveBeenCalled();
    });

    it("isn't reached by the chapter's own timeout or mute", async () => {
      seated();
      const until = new Date(Date.now() + 3_600_000).toISOString();
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({
        ...member,
        chat_timeout_until: until,
      });
      await expect(access('post')).resolves.toBeDefined();
      expect(mockMuteRepo.findApplying).not.toHaveBeenCalled();
    });

    it('while stopped, writing and reacting are refused with the code a client reads', async () => {
      seated({ stopped: true });
      for (const operation of ['post', 'thread', 'react'] as const) {
        await expect(access(operation)).rejects.toMatchObject({
          body: { code: 'chat.shared_stopped' },
        });
      }
      await expect(access('read')).resolves.toBeDefined();
      await expect(access('vote')).resolves.toBeDefined();
    });

    it('only the council posts in announcements, thread replies included', async () => {
      seated({ type: 'COUNCIL_ANNOUNCEMENTS' });
      await expect(access('post')).rejects.toThrow(NotAllowedError);
      await expect(access('thread')).rejects.toThrow(NotAllowedError);
      await expect(access('react')).resolves.toBeDefined();
      await expect(access('vote')).resolves.toBeDefined();

      seated({ type: 'COUNCIL_ANNOUNCEMENTS', council: true });
      await expect(access('post')).resolves.toBeDefined();
    });

    describe('one message of it', () => {
      const message = (
        created_at: string,
        thread_root_id: string | null = null,
      ) =>
        ({
          id: 'msg-1',
          channel_id: 'ch-job',
          created_at,
          thread_root_id,
        }) as ChatMessage;
      const read = (operation: 'read' | 'pin' | 'flag' = 'read') =>
        service.messageAndChannel(
          'msg-1',
          'chap-1',
          'user-1',
          operation,
          between,
        );

      it('answers it with its channel, from the moment the place began', async () => {
        const channel = seated({ since: SINCE });
        const first = message(SINCE);
        mockMessageRepo.findById.mockResolvedValue(first);
        await expect(read()).resolves.toEqual({ message: first, channel });
      });

      it('is not found from before then, nor without the opt-in', async () => {
        seated({ since: SINCE });
        mockMessageRepo.findById.mockResolvedValue(
          message('2026-12-09T23:59:59.000Z'),
        );
        await expect(read()).rejects.toThrow('Message not found');

        mockMessageRepo.findById.mockResolvedValue(message(SINCE));
        await expect(
          service.assertMessageAccess('msg-1', 'chap-1', 'user-1'),
        ).rejects.toThrow(NotFoundError);
      });

      it('a new reply goes by its thread, whose first message is out of view', async () => {
        seated({ since: SINCE });
        const reply = message('2026-12-20T00:00:00.000Z', 'root-1');
        const root = (created_at: string) =>
          mockMessageRepo.findById.mockImplementation((id: string) =>
            Promise.resolve(id === 'root-1' ? message(created_at) : reply),
          );

        root('2026-12-01T00:00:00.000Z');
        await expect(read()).rejects.toThrow('Message not found');
        root('2026-12-11T00:00:00.000Z');
        await expect(read()).resolves.toMatchObject({ message: reply });
      });

      it.each(['pin', 'flag'] as const)(
        'has no %s, even for the council',
        async (operation) => {
          seated({ council: true });
          mockMessageRepo.findById.mockResolvedValue(message(SINCE));
          await expect(read(operation)).rejects.toThrow('Message not found');
        },
      );
    });
  });
});
