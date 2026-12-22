import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ARCHIVED_CHANNEL_REFUSAL,
  CHAT_SINCE_NOT_FOUND_CODE,
  isUnnamedGroupDmName,
  moduleDisabledMessage,
} from '@repo/validation';
import {
  canAccessChannel,
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import { tombstoneMetadata } from './chat-block-mask';
import { ChatService } from './chat.service';
import { ChatAttachmentService } from './chat-attachment.service';
import {
  baseChannel,
  baseMember,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import {
  ChatMessageCursorNotFoundError,
  ChatMessageDuplicateError,
} from '#domain/repositories/chat.repository.interface';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import { ReportedMessageGrant } from './channel-access.service';
import type { ChatMessageReportView } from '#domain/entities/chat-moderation.entity';
import { BLOCKED_MESSAGE_CONTENT } from './chat-block-mask';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';

describe('ChatService', () => {
  let service: ChatService;
  let attachments: ChatAttachmentService;
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockScheduledRepo: ChatServiceFixture['mockScheduledRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockAttachmentRepo: ChatServiceFixture['mockAttachmentRepo'];
  let mockReadReceiptRepo: ChatServiceFixture['mockReadReceiptRepo'];
  let mockStorageProvider: ChatServiceFixture['mockStorageProvider'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockActivation: ChatServiceFixture['mockActivation'];
  let mockChannelCache: ChatServiceFixture['mockChannelCache'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockChatBlocks: ChatServiceFixture['mockChatBlocks'];
  let mockReportRepo: ChatServiceFixture['mockReportRepo'];
  let mockNotificationService: ChatServiceFixture['mockNotificationService'];
  let mockRoleRepo: ChatServiceFixture['mockRoleRepo'];
  let mockTierRepo: ChatServiceFixture['mockTierRepo'];
  let mockCategoryRepo: ChatServiceFixture['mockCategoryRepo'];
  let mockUserRepo: ChatServiceFixture['mockUserRepo'];
  let linkPreviews: ChatServiceFixture['linkPreviews'];
  beforeEach(async () => {
    ({
      service,
      attachments,
      mockChannelRepo,
      mockScheduledRepo,
      mockMessageRepo,
      mockAttachmentRepo,
      mockReadReceiptRepo,
      mockStorageProvider,
      mockMemberRepo,
      mockActivation,
      mockChannelCache,
      mockRbac,
      mockChatBlocks,
      mockReportRepo,
      mockNotificationService,
      mockRoleRepo,
      mockTierRepo,
      mockCategoryRepo,
      mockUserRepo,
      linkPreviews,
    } = await createChatServiceFixture());
  });

  // A role and a tier of chapter `ch-1`, as a who-can-see or who-can-post
  // list names them (#3722).
  const EXEC_ROLE = '00000000-0000-4000-8000-00000000e0e0';
  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;
  const holderOf = (...entries: string[]): ChannelAccessHolder => ({
    ...MEMBER_ACCESS_HOLDER,
    entries: new Set(entries),
  });
  const WILDCARD: ChannelAccessHolder = {
    ...MEMBER_ACCESS_HOLDER,
    wildcard: true,
  };
  const ALUMNI_ROLE = '00000000-0000-4000-8000-0000000a1a11';
  const ALUMNUS: ChannelAccessHolder = {
    ...holderOf(`role:${ALUMNI_ROLE}`),
    alumniEntries: new Set([`role:${ALUMNI_ROLE}`]),
  };
  // The chapter's announcements channel (`isAnnouncementChannel`), postable by
  // the officers on its who-can-post list: the only place an announcement
  // card may be posted (#3414). `asAnnouncer` makes the sender one of them.
  const announcementsChannel: ChatChannel = {
    ...baseChannel,
    name: 'announcements',
    is_read_only: true,
    who_can_post: [OFFICERS],
  };
  const asAnnouncer = () => {
    mockChannelRepo.findById.mockResolvedValue(announcementsChannel);
    mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
  };

  const withChapterRolesAndTiers = () => {
    mockRoleRepo.findByChapter.mockResolvedValue([
      { id: EXEC_ROLE, chapter_id: 'ch-1', tier_id: EXEC_TIER },
    ]);
    mockTierRepo.findByChapter.mockResolvedValue([
      { id: EXEC_TIER, chapter_id: 'ch-1' },
    ]);
  };

  // ── Channels ─────────────────────────────────────────────────────────

  describe('createChannel', () => {
    it('should create a PUBLIC channel', async () => {
      mockChannelRepo.create.mockResolvedValue(baseChannel);

      const result = await service.createChannel(
        {
          chapter_id: 'ch-1',
          name: 'general',
          type: 'PUBLIC',
        },
        'u-creator',
      );

      expect(result).toEqual(baseChannel);
      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          chapter_id: 'ch-1',
          name: 'general',
          type: 'PUBLIC',
        }),
      );
    });

    it('records the creator and Always formal (#3787)', async () => {
      mockChannelRepo.create.mockResolvedValue(baseChannel);

      await service.createChannel(
        {
          chapter_id: 'ch-1',
          name: 'announcements-2',
          type: 'PUBLIC',
          display_locked: true,
        },
        'u-creator',
      );

      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          created_by: 'u-creator',
          display_locked: true,
        }),
      );
    });

    it('leaves a new channel unlocked by default', async () => {
      mockChannelRepo.create.mockResolvedValue(baseChannel);

      await service.createChannel(
        { chapter_id: 'ch-1', name: 'random', type: 'PUBLIC' },
        'u-creator',
      );

      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ display_locked: false }),
      );
    });

    it('should reject DM/GROUP_DM through createChannel', async () => {
      await expect(
        service.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'dm',
            type: 'DM',
          },
          'u-creator',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    // A channel only some can see needs a list of who: ROLE_GATED with no
    // who-can-see list, or an empty one, would be a channel nobody but the
    // President can open.
    it.each([undefined, []])(
      'should reject a ROLE_GATED channel with who_can_see %p',
      async (whoCanSee) => {
        await expect(
          service.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'exec-board',
              type: 'ROLE_GATED',
              who_can_see: whoCanSee,
            },
            'u-creator',
          ),
        ).rejects.toThrow(BadRequestException);

        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      },
    );

    // #1008: `member_ids` NULL makes a PRIVATE channel unreadable by everyone
    // including its creator, with no repair path — `updateChannel` cannot write
    // the column. The row is only reachable from the create response's id.
    it('should seed a PRIVATE channel with its creator', async () => {
      mockChannelRepo.create.mockResolvedValue(baseChannel);

      await service.createChannel(
        {
          chapter_id: 'ch-1',
          name: 'exec-private',
          type: 'PRIVATE',
        },
        'u-creator',
      );

      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'PRIVATE',
          member_ids: ['u-creator'],
        }),
      );
    });

    // The seeded row must actually satisfy the predicate that reads it —
    // asserting the insert shape alone would not prove the channel is readable.
    it('should produce a PRIVATE row its creator can actually read', async () => {
      mockChannelRepo.create.mockImplementation((data) =>
        Promise.resolve({ ...baseChannel, ...data }),
      );

      const created = await service.createChannel(
        {
          chapter_id: 'ch-1',
          name: 'exec-private',
          type: 'PRIVATE',
        },
        'u-creator',
      );

      expect(
        canAccessChannel({
          channel: created,
          userId: 'u-creator',
          isChapterMember: true,
          holder: MEMBER_ACCESS_HOLDER,
        }),
      ).toBe(true);
    });

    // A PRIVATE channel is not a public one: seeding the creator must not make
    // it readable by another chapter member.
    it('should not make a seeded PRIVATE channel readable by anyone else', async () => {
      mockChannelRepo.create.mockImplementation((data) =>
        Promise.resolve({ ...baseChannel, ...data }),
      );

      const created = await service.createChannel(
        {
          chapter_id: 'ch-1',
          name: 'exec-private',
          type: 'PRIVATE',
        },
        'u-creator',
      );

      expect(
        canAccessChannel({
          channel: created,
          userId: 'u-other',
          isChapterMember: true,
          // Even `*` must not open it: the PRIVATE branch has no wildcard bypass.
          holder: { ...MEMBER_ACCESS_HOLDER, wildcard: true },
        }),
      ).toBe(false);
    });

    // PUBLIC and ROLE_GATED resolve access by who can see; a membership list
    // there would imply something that is never consulted.
    it.each(['PUBLIC', 'ROLE_GATED'] as const)(
      'should not seed member_ids on a %s channel',
      async (type) => {
        withChapterRolesAndTiers();
        mockChannelRepo.create.mockResolvedValue(baseChannel);

        await service.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'general',
            type,
            who_can_see:
              type === 'ROLE_GATED' ? [`role:${EXEC_ROLE}`] : undefined,
          },
          'u-creator',
        );

        expect(mockChannelRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ member_ids: null }),
        );
      },
    );

    describe('who can see and post (#3722)', () => {
      it('writes the lists sent, sorted, with type and read-only to match', async () => {
        withChapterRolesAndTiers();
        mockChannelRepo.create.mockResolvedValue(baseChannel);

        await service.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'exec-board',
            type: 'PUBLIC',
            who_can_see: [`role:${EXEC_ROLE}`, `tier:${EXEC_TIER}`],
            who_can_post: [`TIER:${EXEC_TIER}`.toLowerCase()],
          },
          'u-creator',
        );

        expect(mockChannelRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'ROLE_GATED',
            who_can_see: [`role:${EXEC_ROLE}`, `tier:${EXEC_TIER}`],
            who_can_post: [`tier:${EXEC_TIER}`],
            is_read_only: true,
          }),
        );
        const written = mockChannelRepo.create.mock.calls[0][0];
        expect(written).not.toHaveProperty('required_permissions');
      });

      it("copies its category's lists for a list it leaves out", async () => {
        withChapterRolesAndTiers();
        mockChannelRepo.create.mockResolvedValue(baseChannel);
        mockCategoryRepo.findById.mockResolvedValue({
          id: 'cat-1',
          chapter_id: 'ch-1',
          name: 'Exec',
          display_order: 0,
          created_at: '',
          who_can_see: [`tier:${EXEC_TIER}`],
          who_can_post: null,
        });

        await service.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'budget',
            type: 'PUBLIC',
            category_id: 'cat-1',
          },
          'u-creator',
        );

        expect(mockCategoryRepo.findById).toHaveBeenCalledWith('cat-1', 'ch-1');
        expect(mockChannelRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'ROLE_GATED',
            who_can_see: [`tier:${EXEC_TIER}`],
            who_can_post: null,
            is_read_only: false,
          }),
        );
      });

      it('is everyone with no lists and no category', async () => {
        mockChannelRepo.create.mockResolvedValue(baseChannel);

        await service.createChannel(
          { chapter_id: 'ch-1', name: 'random', type: 'PUBLIC' },
          'u-creator',
        );

        expect(mockChannelRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'PUBLIC',
            who_can_see: null,
            who_can_post: null,
            is_read_only: false,
          }),
        );
      });

      it("refuses an entry that isn't a tier or role of this chapter", async () => {
        withChapterRolesAndTiers();

        await expect(
          service.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'exec',
              type: 'PUBLIC',
              who_can_see: ['role:00000000-0000-4000-8000-0000000000ff'],
            },
            'u-creator',
          ),
        ).rejects.toThrow("That role isn't in this chapter anymore");
        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      });

      it('refuses lists on a private channel, which its members decide', async () => {
        withChapterRolesAndTiers();

        await expect(
          service.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'secret',
              type: 'PRIVATE',
              who_can_see: [`role:${EXEC_ROLE}`],
            },
            'u-creator',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      // A page left open across the deploy still sends the old fields.
      it.each([
        { required_permissions: ['roles:manage'] },
        { is_read_only: true },
      ])('refuses an old page that sends %p', async (legacy) => {
        await expect(
          service.createChannel(
            { chapter_id: 'ch-1', name: 'x', type: 'PUBLIC', ...legacy },
            'u-creator',
          ),
        ).rejects.toThrow('Reload the page');
        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      });

      it("accepts an old page's create that changes nothing about access", async () => {
        mockChannelRepo.create.mockResolvedValue(baseChannel);

        await service.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'x',
            type: 'PUBLIC',
            is_read_only: false,
          },
          'u-creator',
        );

        expect(mockChannelRepo.create).toHaveBeenCalled();
      });
    });
  });

  describe('updateChannel', () => {
    const roleGated = {
      ...baseChannel,
      type: 'ROLE_GATED' as const,
      who_can_see: [`tier:${EXEC_TIER}`],
    };

    it('should leave the stored lists intact when neither is sent', async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGated);
      mockChannelRepo.update.mockResolvedValue(roleGated);

      await service.updateChannel('chan-1', 'ch-1', { name: 'renamed' });

      expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
        name: 'renamed',
      });
    });

    describe('who can see and post (#3722)', () => {
      it('writes a list sent and keeps the other', async () => {
        withChapterRolesAndTiers();
        mockChannelRepo.findById.mockResolvedValue(roleGated);
        mockChannelRepo.update.mockResolvedValue(roleGated);

        await service.updateChannel('chan-1', 'ch-1', {
          who_can_post: [`role:${EXEC_ROLE}`],
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          type: 'ROLE_GATED',
          who_can_see: [`tier:${EXEC_TIER}`],
          who_can_post: [`role:${EXEC_ROLE}`],
          is_read_only: true,
        });
        expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-1');
      });

      it('opens a channel to everyone with null', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await service.updateChannel('chan-1', 'ch-1', { who_can_see: null });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          type: 'PUBLIC',
          who_can_see: null,
          who_can_post: null,
          is_read_only: false,
        });
      });

      // A private channel made read-only before #3722 keeps its posters as a
      // list (migration 20261111233000): an officer may clear it, not set one.
      it('clears a read-only private channel and refuses setting one', async () => {
        const locked = {
          ...baseChannel,
          type: 'PRIVATE' as const,
          member_ids: ['u-1'],
          who_can_post: [`role:${EXEC_ROLE}`],
          is_read_only: true,
        };
        mockChannelRepo.findById.mockResolvedValue(locked);
        mockChannelRepo.update.mockResolvedValue(locked);

        await service.updateChannel('chan-1', 'ch-1', { who_can_post: null });
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          who_can_post: null,
          is_read_only: false,
        });

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            who_can_post: [`role:${EXEC_ROLE}`],
          }),
        ).rejects.toThrow(BadRequestException);
      });

      it('refuses an empty list', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          service.updateChannel('chan-1', 'ch-1', { who_can_see: [] }),
        ).rejects.toThrow(
          'Pick at least one tier, role, pledge class or person who can see it, or choose everyone',
        );
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it('matches the category: copies the lists of the category it ends up in', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...roleGated,
          category_id: 'cat-old',
        });
        mockChannelRepo.update.mockResolvedValue(baseChannel);
        mockCategoryRepo.findById.mockResolvedValue({
          id: 'cat-new',
          chapter_id: 'ch-1',
          name: 'Chapter',
          display_order: 0,
          created_at: '',
          who_can_see: null,
          who_can_post: [`tier:${EXEC_TIER}`],
        });

        await service.updateChannel('chan-1', 'ch-1', {
          category_id: 'cat-new',
          match_category_access: true,
        });

        expect(mockCategoryRepo.findById).toHaveBeenCalledWith(
          'cat-new',
          'ch-1',
        );
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          category_id: 'cat-new',
          type: 'PUBLIC',
          who_can_see: null,
          who_can_post: [`tier:${EXEC_TIER}`],
          is_read_only: true,
        });
      });

      it('keeps its lists when it moves to another category', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);
        mockChannelRepo.update.mockResolvedValue(roleGated);
        mockCategoryRepo.findById.mockResolvedValue({
          id: 'cat-2',
          chapter_id: 'ch-1',
          name: 'Chapter',
          display_order: 0,
          created_at: '',
          who_can_see: [`tier:${EXEC_TIER}`],
          who_can_post: null,
        });

        await service.updateChannel('chan-1', 'ch-1', { category_id: 'cat-2' });

        // Looked up only to check it is this chapter's; its lists aren't copied.
        expect(mockCategoryRepo.findById).toHaveBeenCalledWith('cat-2', 'ch-1');
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          category_id: 'cat-2',
        });
      });

      it("refuses a move into another chapter's category, writing nothing", async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);
        // Scoped to this chapter, so another chapter's category isn't found.
        mockCategoryRepo.findById.mockResolvedValue(null);

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            category_id: 'cat-other-chapter',
          }),
        ).rejects.toThrow(NotFoundException);
        expect(mockCategoryRepo.findById).toHaveBeenCalledWith(
          'cat-other-chapter',
          'ch-1',
        );
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it("refuses a new channel in another chapter's category, writing nothing", async () => {
        mockCategoryRepo.findById.mockResolvedValue(null);

        await expect(
          service.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'budget',
              type: 'PUBLIC',
              category_id: 'cat-other-chapter',
            },
            'u-creator',
          ),
        ).rejects.toThrow(NotFoundException);
        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      });

      it('refuses matching with no category, or with lists sent too', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            match_category_access: true,
          }),
        ).rejects.toThrow("This channel isn't in a category");
        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            match_category_access: true,
            who_can_see: null,
          }),
        ).rejects.toThrow('not both');
      });

      it.each(['PRIVATE', 'DM', 'GROUP_DM'] as const)(
        'refuses lists on a %s, which its members decide',
        async (type) => {
          mockChannelRepo.findById.mockResolvedValue({
            ...baseChannel,
            type,
            member_ids: ['user-1'],
          });

          await expect(
            service.updateChannel('chan-1', 'ch-1', { who_can_see: null }),
          ).rejects.toThrow(BadRequestException);
          expect(mockChannelRepo.update).not.toHaveBeenCalled();
        },
      );

      it('refuses an old page that sends required_permissions', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            required_permissions: ['roles:manage'],
          }),
        ).rejects.toThrow('Reload the page');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('refuses an old page that flips read-only, and ignores one that repeats it', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await expect(
          service.updateChannel('chan-1', 'ch-1', { is_read_only: true }),
        ).rejects.toThrow('Reload the page');

        await service.updateChannel('chan-1', 'ch-1', {
          is_read_only: false,
          name: 'random',
        });
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          name: 'random',
        });
      });
    });

    // #3633: a DM or group DM belongs to its members, so a `channels:manage`
    // holder with its id can't rename it, describe it or file it in a
    // category, and the refusal returns no row (with its `member_ids`).
    describe('a DM or group DM (#3633)', () => {
      const fields = [
        { name: 'renamed' },
        { description: 'Ours now' },
        { category_id: 'cat-1' },
        { is_default: false },
        { activity_excluded: false },
        { default_notification_level: null },
        { match_category_access: true },
        { who_can_post: null },
      ];
      it.each(
        (['DM', 'GROUP_DM'] as const).flatMap((type) =>
          fields.map((input) => [type, input] as const),
        ),
      )('refuses a %s change of %o', async (type, input) => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          type,
          member_ids: ['user-1', 'user-2'],
        });

        await expect(
          service.updateChannel('chan-1', 'ch-1', input),
        ).rejects.toThrow('A DM or group DM has no channel settings to change');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });
    });

    describe('Leave out of Activity (#3897)', () => {
      it('saves it on a chapter channel', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue({
          ...baseChannel,
          activity_excluded: true,
        });

        await service.updateChannel('chan-1', 'ch-1', {
          activity_excluded: true,
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          activity_excluded: true,
        });
      });

      it.each(['DM', 'GROUP_DM'] as const)(
        'refuses it on a %s, which has no officer',
        async (type) => {
          mockChannelRepo.findById.mockResolvedValue({ ...baseChannel, type });

          await expect(
            service.updateChannel('chan-1', 'ch-1', {
              activity_excluded: true,
            }),
          ).rejects.toThrow(
            'A DM or group DM has no channel settings to change',
          );
          expect(mockChannelRepo.update).not.toHaveBeenCalled();
        },
      );
    });

    describe('the audit log channel (#3909)', () => {
      const auditLog = {
        ...baseChannel,
        name: 'chapter-audit',
        is_read_only: true,
        who_can_post: [],
        is_audit_log: true,
      };

      it('refuses switching read-only off', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);

        await expect(
          service.updateChannel('chan-1', 'ch-1', { is_read_only: false }),
        ).rejects.toThrow('The audit log channel is always read-only');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('refuses a rename', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);

        await expect(
          service.updateChannel('chan-1', 'ch-1', { name: 'officer-log' }),
        ).rejects.toThrow("The audit log channel can't be renamed");
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('still saves its description, and a save that repeats its name and read-only', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);
        mockChannelRepo.update.mockResolvedValue(auditLog);

        await service.updateChannel('chan-1', 'ch-1', {
          name: 'chapter-audit',
          is_read_only: true,
          description: 'Every officer change, posted by Frapp.',
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          name: 'chapter-audit',
          description: 'Every officer change, posted by Frapp.',
        });
      });

      it('refuses who-can-see and who-can-post lists', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);

        await expect(
          service.updateChannel('chan-1', 'ch-1', { who_can_post: null }),
        ).rejects.toThrow('Everyone sees the audit log channel');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });
    });

    describe('default_notification_level (#2771)', () => {
      it('passes an officer-set default through, and evicts the push cache', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue(baseChannel);
        await service.updateChannel('chan-1', 'ch-1', {
          default_notification_level: 'mentions',
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          default_notification_level: 'mentions',
        });
        // The worker reads this column from its channel cache, so a change
        // that did not evict would keep pushing on the old default.
        expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-1');
      });

      it('passes null through, which clears it back to the built-in default', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await service.updateChannel('chan-1', 'ch-1', {
          default_notification_level: null,
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          default_notification_level: null,
        });
      });

      it.each(['DM', 'GROUP_DM'] as const)(
        'refuses a default on a %s, which always defaults to all',
        async (type) => {
          mockChannelRepo.findById.mockResolvedValue({
            ...baseChannel,
            type,
            member_ids: ['user-1', 'user-2'],
          });

          await expect(
            service.updateChannel('chan-1', 'ch-1', {
              default_notification_level: 'off',
            }),
          ).rejects.toThrow(BadRequestException);
          expect(mockChannelRepo.update).not.toHaveBeenCalled();
        },
      );
    });

    describe('is_default (the chapter default channel)', () => {
      const asDefault = { ...baseChannel, is_default: true };

      it('sets it through the one-transaction swap, after the plain fields', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue({
          ...baseChannel,
          name: 'renamed',
        });
        mockChannelRepo.setDefault.mockResolvedValue({
          ...asDefault,
          name: 'renamed',
        });

        const result = await service.updateChannel('chan-1', 'ch-1', {
          name: 'renamed',
          is_default: true,
        });

        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          name: 'renamed',
        });
        expect(mockChannelRepo.setDefault).toHaveBeenCalledWith(
          'chan-1',
          'ch-1',
        );
        expect(mockChannelRepo.update.mock.invocationCallOrder[0]).toBeLessThan(
          mockChannelRepo.setDefault.mock.invocationCallOrder[0],
        );
        expect(result.is_default).toBe(true);
      });

      it('skips the plain update when the default is all that changed', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.setDefault.mockResolvedValue(asDefault);

        await service.updateChannel('chan-1', 'ch-1', { is_default: true });

        expect(mockChannelRepo.update).not.toHaveBeenCalled();
        expect(mockChannelRepo.setDefault).toHaveBeenCalled();
      });

      it('never moves the default when the save is refused', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          type: 'ROLE_GATED',
          who_can_see: [OFFICERS],
        });

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            who_can_see: [],
            is_default: true,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('never moves the default when the plain update fails', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockRejectedValue(new Error('name taken'));

        await expect(
          service.updateChannel('chan-1', 'ch-1', {
            name: 'general',
            is_default: true,
          }),
        ).rejects.toThrow('name taken');
        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('leaves the default alone when this channel already holds it', async () => {
        mockChannelRepo.findById.mockResolvedValue(asDefault);

        await service.updateChannel('chan-1', 'ch-1', { is_default: true });

        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('unsets it with a plain update', async () => {
        mockChannelRepo.findById.mockResolvedValue(asDefault);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await service.updateChannel('chan-1', 'ch-1', { is_default: false });

        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          is_default: false,
        });
      });

      it.each(['DM', 'GROUP_DM'] as const)(
        'refuses a %s as the default',
        async (type) => {
          mockChannelRepo.findById.mockResolvedValue({
            ...baseChannel,
            type,
            member_ids: ['user-1', 'user-2'],
          });

          await expect(
            service.updateChannel('chan-1', 'ch-1', { is_default: true }),
          ).rejects.toThrow(BadRequestException);
          expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
          expect(mockChannelRepo.update).not.toHaveBeenCalled();
        },
      );
    });

    // Regression for the Chat Admin UI (#327): `category_id: undefined` is
    // dropped by JSON serialization before the request even leaves the
    // client, so "move this channel back to uncategorized" is only
    // expressible as a literal `null` in the body. `UpdateChannelDto.category_id`
    // is `@IsOptional() @IsUUID()`, which class-validator treats `null` the
    // same as `undefined` (both skip `@IsUUID()`), so the DTO accepts it and
    // this pins that the service passes it straight through rather than
    // coercing it back to `undefined` — which would silently un-fix the bug.
    it('should pass category_id: null through to the repository, clearing the category', async () => {
      const categorized = { ...baseChannel, category_id: 'cat-1' };
      mockChannelRepo.findById.mockResolvedValue(categorized);
      mockChannelRepo.update.mockResolvedValue({
        ...categorized,
        category_id: null,
      });

      await service.updateChannel('chan-1', 'ch-1', { category_id: null });

      expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
        category_id: null,
      });
    });

    // #988: the push worker's channel cache carries `who_can_see` as an
    // authorization input. A write that changes it must evict the cached
    // entry rather than let up to 30s of pushes decide from the old value.
    it('evicts the push worker channel cache on a successful update', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.update.mockResolvedValue(baseChannel);

      await service.updateChannel('chan-1', 'ch-1', { who_can_see: null });

      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-1');
    });

    it('does not evict the cache when the update is rejected', async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGated);

      await expect(
        service.updateChannel('chan-1', 'ch-1', { who_can_see: [] }),
      ).rejects.toThrow(BadRequestException);

      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });
  });

  // A channel row is not neutral metadata. `name` + `member_ids` +
  // the server's `dm-<a>-<b>` naming means one unfiltered row discloses a DM
  // pair twice over, so these assert on the payload, not on what a UI draws.
  describe('channel reads are access-filtered', () => {
    const dmMine: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-mine',
      name: 'dm-user-1-user-2',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };
    const dmTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-theirs',
      name: 'dm-user-2-user-3',
      type: 'DM',
      member_ids: ['user-2', 'user-3'],
    };
    const privMine: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-mine',
      name: 'my-committee',
      type: 'PRIVATE',
      member_ids: ['user-1'],
    };
    const privTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-theirs',
      name: 'exec-secrets',
      description: 'exec only',
      type: 'PRIVATE',
      member_ids: ['user-2'],
    };
    const roleGated: ChatChannel = {
      ...baseChannel,
      id: 'ch-exec',
      name: 'exec',
      type: 'ROLE_GATED',
      who_can_see: [OFFICERS],
    };
    // The row shape #1008 was about: a PRIVATE channel whose membership is
    // NULL. `privMine`/`privTheirs` both carry explicit lists, so they encode a
    // shape the API could produce only *after* the creator seed — this one
    // covers the orphan. It is unreachable through create now, but #1302's
    // remove-member route can reproduce it by removing the last member, which
    // is the hazard that issue's own criteria call out.
    const privOrphan: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-orphan',
      name: 'orphaned-committee',
      type: 'PRIVATE',
      member_ids: null,
    };
    const everything = [
      baseChannel,
      dmMine,
      dmTheirs,
      privMine,
      privTheirs,
      privOrphan,
      roleGated,
    ];

    describe('getChannels', () => {
      it('returns PUBLIC channels, the caller’s own DM, and their own PRIVATE channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual([
          'ch-chan-1',
          'ch-dm-mine',
          'ch-priv-mine',
        ]);
      });

      // #2303: a hidden DM stays in the response, flagged, so a jump that
      // resolves a channel id against this list still finds it.
      it('flags only the DMs the caller has hidden, and keeps them in the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
          new Set(['ch-dm-mine']),
        );

        const result = await service.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => [channel.id, channel.hidden])).toEqual([
          ['ch-chan-1', false],
          ['ch-dm-mine', true],
          ['ch-priv-mine', false],
        ]);
        expect(mockReadReceiptRepo.findHiddenChannelIds).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('shows every channel rather than failing the list when the hidden lookup fails', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockReadReceiptRepo.findHiddenChannelIds.mockRejectedValue(
          new Error('function get_hidden_channel_ids does not exist'),
        );

        const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

        const result = await service.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => [channel.id, channel.hidden])).toEqual([
          ['ch-chan-1', false],
          ['ch-dm-mine', false],
          ['ch-priv-mine', false],
        ]);
        expect(reported).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            level: 'warning',
            site: 'chat-hidden-channels-read',
          }),
        );
        reported.mockRestore();
      });

      it('skips the hidden lookup when the caller has no DM in the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

        const result = await service.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => channel.hidden)).toEqual([false]);
        expect(mockReadReceiptRepo.findHiddenChannelIds).not.toHaveBeenCalled();
      });

      it('leaves getChannels (the Activity page’s read) without the hidden lookup', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result.every((channel) => !('hidden' in channel))).toBe(true);
        expect(mockReadReceiptRepo.findHiddenChannelIds).not.toHaveBeenCalled();
      });

      it('hides a PRIVATE channel whose member_ids is NULL from everyone', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        for (const userId of ['user-1', 'user-2', 'user-3']) {
          const result = await service.getChannels('ch-1', userId);
          expect(result.map((channel) => channel.id)).not.toContain(
            'ch-priv-orphan',
          );
        }
      });

      it('does not return a DM between two other members', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await service.getChannels('ch-1', 'user-1');

        // The pair leaks through two independent fields, so assert both: the
        // uuid pair is in `name` as well as in `member_ids`.
        expect(result.map((channel) => channel.id)).not.toContain(
          'ch-dm-theirs',
        );
        expect(result.some((channel) => channel.name.includes('user-3'))).toBe(
          false,
        );
        expect(
          result.some((channel) =>
            (channel.member_ids ?? []).includes('user-3'),
          ),
        ).toBe(false);
      });

      it('does not return another member’s PRIVATE channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([
          baseChannel,
          privTheirs,
        ]);

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual(['ch-chan-1']);
        expect(
          result.some((channel) => channel.description === 'exec only'),
        ).toBe(false);
      });

      it('hides a channel whose who-can-see list leaves the caller out', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([roleGated]);

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result).toEqual([]);
      });

      it('returns it once the caller holds a tier or role on the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([roleGated]);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual(['ch-exec']);
      });

      it('returns nothing for a caller who is not a chapter member', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

        const result = await service.getChannels('ch-1', 'ghost');

        expect(result).toEqual([]);
      });

      it('returns an empty list without a membership lookup when the chapter has no channels', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([]);

        const result = await service.getChannels('ch-1', 'user-1');

        expect(result).toEqual([]);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });

      // The read filter and the post flag each ask once for the whole list
      // (#5643: `members:view` decides every channel), with the same role
      // ids, so the roles are one read per request (`readRolesByIds`).
      it('resolves what the caller holds once per pass, never per channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([baseChannel, dmMine]);

        await service.getChannels('ch-1', 'user-1');

        const calls = mockRbac.getChannelAccessHolder.mock.calls as [
          string,
          { role_ids?: string[] | null },
          boolean,
        ][];
        expect(calls).toHaveLength(2);
        expect(calls[0][1].role_ids).toEqual(calls[1][1].role_ids);
      });

      it('reads the chapter’s channels exactly once', async () => {
        // Pins the array-taking filter. Routing this list back through
        // `filterAccessibleChannelIds` would re-read every channel in the
        // chapter on a request that already holds the rows.
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        await service.getChannels('ch-1', 'user-1');

        expect(mockChannelRepo.findByChapter).toHaveBeenCalledTimes(1);
      });
    });

    describe('getChannel', () => {
      it('returns a channel the caller can read, annotated with can_post (#704)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.getChannel('ch-chan-1', 'ch-1', 'user-1'),
        ).resolves.toEqual({ ...baseChannel, can_post: true });
      });

      it('rejects a PRIVATE channel the caller is not in', async () => {
        mockChannelRepo.findById.mockResolvedValue(privTheirs);

        await expect(
          service.getChannel('ch-priv-theirs', 'ch-1', 'user-1'),
        ).rejects.toThrow(ForbiddenException);
      });

      it('404s a channel that does not resolve within the chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          service.getChannel('ch-nope', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundException);
      });

      it('still resolves the channel for updateChannel without a per-user check', async () => {
        // `channels:manage` authorizes the mutation; membership of the channel
        // does not. An officer editing a PRIVATE channel they are not in must
        // keep working even though they can no longer GET it.
        mockChannelRepo.findById.mockResolvedValue(privTheirs);
        mockChannelRepo.update.mockResolvedValue(privTheirs);

        await expect(
          service.updateChannel('ch-priv-theirs', 'ch-1', { name: 'renamed' }),
        ).resolves.toEqual(privTheirs);
        expect(mockChannelRepo.update).toHaveBeenCalled();
      });

      it('still resolves the channel for deleteChannel without a per-user check', async () => {
        mockChannelRepo.findById.mockResolvedValue(privTheirs);
        mockChannelRepo.delete.mockResolvedValue(undefined);

        await expect(
          service.deleteChannel('ch-priv-theirs', 'ch-1'),
        ).resolves.toBeUndefined();
        expect(mockChannelRepo.delete).toHaveBeenCalled();
      });
    });
  });

  describe('getOrCreateDm', () => {
    it('should return existing DM if found', async () => {
      const dmChannel = {
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findDm.mockResolvedValue(dmChannel);

      const result = await service.getOrCreateDm({
        chapter_id: 'ch-1',
        member_ids: ['user-1', 'user-2'],
      });

      expect(result).toEqual(dmChannel);
      expect(mockChannelRepo.createDm).not.toHaveBeenCalled();
    });

    it('should create a new DM if not found', async () => {
      const dmChannel = {
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findDm.mockResolvedValue(null);
      mockChannelRepo.createDm.mockResolvedValue(dmChannel);

      const result = await service.getOrCreateDm({
        chapter_id: 'ch-1',
        member_ids: ['user-1', 'user-2'],
      });

      expect(mockChannelRepo.createDm).toHaveBeenCalledWith('ch-1', [
        'user-1',
        'user-2',
      ]);
      expect(mockChannelRepo.create).not.toHaveBeenCalled();
      expect(result.type).toBe('DM');
    });

    // #2303: opening a DM you hid is the explicit way back to it.
    it('clears the opener’s own hide when they open an existing DM', async () => {
      const dmChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findDm.mockResolvedValue(dmChannel);

      await service.getOrCreateDm(
        { chapter_id: 'ch-1', member_ids: ['user-1', 'user-2'] },
        'user-1',
      );

      expect(mockReadReceiptRepo.unhideChannel).toHaveBeenCalledTimes(1);
      expect(mockReadReceiptRepo.unhideChannel).toHaveBeenCalledWith(
        'ch-dm',
        'user-1',
      );
    });

    it('still opens the DM when clearing the hide fails', async () => {
      const dmChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findDm.mockResolvedValue(dmChannel);
      mockReadReceiptRepo.unhideChannel.mockRejectedValue(new Error('down'));

      await expect(
        service.getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: ['user-1', 'user-2'] },
          'user-1',
        ),
      ).resolves.toEqual(dmChannel);
    });

    it('clears no hide when nobody opened it (a server-originated DM)', async () => {
      mockChannelRepo.findDm.mockResolvedValue({
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      });

      await service.getOrCreateDm({
        chapter_id: 'ch-1',
        member_ids: ['user-1', 'user-2'],
      });

      expect(mockReadReceiptRepo.unhideChannel).not.toHaveBeenCalled();
    });

    it('has nothing to unhide on a DM it just created', async () => {
      mockChannelRepo.findDm.mockResolvedValue(null);
      mockChannelRepo.createDm.mockResolvedValue({
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      });

      await service.getOrCreateDm(
        { chapter_id: 'ch-1', member_ids: ['user-1', 'user-2'] },
        'user-1',
      );

      expect(mockReadReceiptRepo.unhideChannel).not.toHaveBeenCalled();
    });

    it('should reject DM with wrong member count', async () => {
      await expect(
        service.getOrCreateDm({
          chapter_id: 'ch-1',
          member_ids: ['user-1'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses a DM with yourself and creates nothing', async () => {
      await expect(
        service.getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: ['user-1', 'user-1'] },
          'user-1',
        ),
      ).rejects.toThrow("You can't start a DM with yourself");
      expect(mockChannelRepo.createDm).not.toHaveBeenCalled();
    });

    // A UUID is the same id in either case, and Postgres stores it lowercase.
    describe('with an id in capitals', () => {
      const me = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
      const them = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';

      it('still refuses a DM with yourself', async () => {
        await expect(
          service.getOrCreateDm(
            { chapter_id: 'ch-1', member_ids: [me, me.toUpperCase()] },
            me,
          ),
        ).rejects.toThrow("You can't start a DM with yourself");
        expect(mockChannelRepo.findDm).not.toHaveBeenCalled();
        expect(mockChannelRepo.createDm).not.toHaveBeenCalled();
      });

      it('finds and creates the pair in lowercase', async () => {
        mockChannelRepo.findDm.mockResolvedValue(null);
        mockChannelRepo.createDm.mockResolvedValue({
          ...baseChannel,
          type: 'DM' as const,
          member_ids: [me, them],
        });

        await service.getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: [me, them.toUpperCase()] },
          me,
        );

        expect(mockChannelRepo.findDm).toHaveBeenCalledWith('ch-1', [me, them]);
        expect(mockChannelRepo.createDm).toHaveBeenCalledWith('ch-1', [
          me,
          them,
        ]);
        expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
          them,
          'ch-1',
        );
      });
    });

    // A new DM is only with a member of the chapter, and the refusal is the
    // same whether the id is nobody or someone in another chapter.
    it('refuses a new DM with someone outside the chapter, naming no one', async () => {
      mockChannelRepo.findDm.mockResolvedValue(null);
      mockMemberRepo.findByUserAndChapter.mockImplementation(
        async (userId: string) => (userId === 'user-1' ? baseMember : null),
      );

      const refusal = await service
        .getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: ['user-1', 'user-elsewhere'] },
          'user-1',
        )
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(NotFoundException);
      expect((refusal as Error).message).not.toContain('user-elsewhere');
      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'user-elsewhere',
        'ch-1',
      );
      expect(mockChannelRepo.createDm).not.toHaveBeenCalled();
    });

    it('still reopens an existing DM with a member who has since left', async () => {
      const dmChannel = {
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-left'],
      };
      mockChannelRepo.findDm.mockResolvedValue(dmChannel);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: ['user-1', 'user-left'] },
          'user-1',
        ),
      ).resolves.toEqual(dmChannel);
    });
  });

  describe('createGroupDm', () => {
    it('should create a group DM', async () => {
      const groupDm = {
        ...baseChannel,
        type: 'GROUP_DM' as const,
        member_ids: ['user-1', 'user-2', 'user-3'],
      };
      mockChannelRepo.create.mockResolvedValue(groupDm);

      const result = await service.createGroupDm('ch-1', [
        'user-1',
        'user-2',
        'user-3',
      ]);
      expect(result.type).toBe('GROUP_DM');
    });

    it('should reject group DM exceeding 10 members', async () => {
      const memberIds = Array.from({ length: 11 }, (_, i) => `user-${i}`);
      await expect(service.createGroupDm('ch-1', memberIds)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('checks every member against the chapter', async () => {
      mockChannelRepo.create.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM' as const,
      });

      await service.createGroupDm('ch-1', ['user-1', 'user-2', 'user-3']);

      for (const userId of ['user-1', 'user-2', 'user-3']) {
        expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
          userId,
          'ch-1',
        );
      }
    });

    // The caller is added by the route; listing themselves again in
    // capitals must not count them twice toward the cap, or store them twice.
    it('counts an id in capitals once, as the same person', async () => {
      const me = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
      const others = Array.from(
        { length: 9 },
        (_, i) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000001${i}`,
      );
      mockChannelRepo.create.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM' as const,
      });

      await service.createGroupDm('ch-1', [
        me,
        me.toUpperCase(),
        ...others.map((id) => id.toUpperCase()),
      ]);

      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ member_ids: [me, ...others] }),
      );
    });

    it('refuses a group of only the caller, however the id is spelled', async () => {
      const me = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
      await expect(
        service.createGroupDm('ch-1', [me, me.toUpperCase()]),
      ).rejects.toThrow('Group DMs require 2 to 10 members');
      expect(mockChannelRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a group with anyone outside the chapter and creates nothing', async () => {
      mockMemberRepo.findByUserAndChapter.mockImplementation(
        async (userId: string) => (userId === 'user-3' ? null : baseMember),
      );

      await expect(
        service.createGroupDm('ch-1', ['user-1', 'user-2', 'user-3']),
      ).rejects.toThrow(NotFoundException);
      expect(mockChannelRepo.create).not.toHaveBeenCalled();
    });
  });

  // #348 and #2303: spec/behavior/chat/README.md § Direct Messages.
  describe('private channel membership (#1302)', () => {
    const privateChannel: ChatChannel = {
      ...baseChannel,
      type: 'PRIVATE',
      member_ids: ['user-1'],
    };

    describe('addPrivateChannelMember', () => {
      it('adds a chapter member through the atomic RPC and evicts the push cache', async () => {
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        const updated = { ...privateChannel, member_ids: ['user-1', 'user-2'] };
        mockChannelRepo.addPrivateChannelMember.mockResolvedValue(updated);

        const result = await service.addPrivateChannelMember(
          'ch-chan-1',
          'ch-1',
          'user-2',
        );

        expect(result).toBe(updated);
        expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
          'user-2',
          'ch-1',
        );
        expect(mockChannelRepo.addPrivateChannelMember).toHaveBeenCalledWith(
          'ch-chan-1',
          'ch-1',
          'user-2',
        );
        // `member_ids` decides who is pushed this channel's messages.
        expect(mockChannelCache.invalidate).toHaveBeenCalledWith('ch-chan-1');
      });

      it('refuses someone who is not a member of the chapter, before writing', async () => {
        // `member_ids` has no foreign key, so this check is the only thing
        // keeping a foreign id out of the list.
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

        await expect(
          service.addPrivateChannelMember('ch-chan-1', 'ch-1', 'outsider'),
        ).rejects.toThrow(BadRequestException);
        expect(mockChannelRepo.addPrivateChannelMember).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it.each(['PUBLIC', 'ROLE_GATED', 'DM', 'GROUP_DM'] as const)(
        'refuses a %s channel',
        async (type) => {
          mockChannelRepo.findById.mockResolvedValue({
            ...privateChannel,
            type,
          });

          await expect(
            service.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
          ).rejects.toThrow(BadRequestException);
          expect(
            mockChannelRepo.addPrivateChannelMember,
          ).not.toHaveBeenCalled();
        },
      );

      it('answers 404 for a channel in another chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          service.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(NotFoundException);
        expect(mockChannelRepo.addPrivateChannelMember).not.toHaveBeenCalled();
      });

      it('answers 404 when the channel is deleted between the check and the write', async () => {
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockChannelRepo.addPrivateChannelMember.mockResolvedValue(null);

        await expect(
          service.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(NotFoundException);
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it('does not require the caller to be in the channel', async () => {
        // Authorized by `channels:manage` at the controller, like PATCH and
        // DELETE on a channel: an officer can add themselves to a private
        // channel they cannot yet read. Nothing here takes a caller id.
        mockChannelRepo.findById.mockResolvedValue({
          ...privateChannel,
          member_ids: ['someone-else'],
        });
        mockChannelRepo.addPrivateChannelMember.mockResolvedValue({
          ...privateChannel,
          member_ids: ['someone-else', 'user-1'],
        });

        await expect(
          service.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-1'),
        ).resolves.toEqual(
          expect.objectContaining({ member_ids: ['someone-else', 'user-1'] }),
        );
      });
    });

    describe('removePrivateChannelMember', () => {
      it('removes through the atomic RPC and evicts the push cache', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...privateChannel,
          member_ids: ['user-1', 'user-2'],
        });
        mockChannelRepo.removePrivateChannelMember.mockResolvedValue(
          privateChannel,
        );

        const result = await service.removePrivateChannelMember(
          'ch-chan-1',
          'ch-1',
          'user-2',
        );

        expect(result).toBe(privateChannel);
        expect(mockChannelRepo.removePrivateChannelMember).toHaveBeenCalledWith(
          'ch-chan-1',
          'ch-1',
          'user-2',
        );
        expect(mockChannelCache.invalidate).toHaveBeenCalledWith('ch-chan-1');
      });

      it('does not check chapter membership, so a stale id can be cleaned out', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...privateChannel,
          member_ids: ['user-1', 'left-the-chapter'],
        });
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);
        mockChannelRepo.removePrivateChannelMember.mockResolvedValue(
          privateChannel,
        );

        await expect(
          service.removePrivateChannelMember(
            'ch-chan-1',
            'ch-1',
            'left-the-chapter',
          ),
        ).resolves.toBe(privateChannel);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });

      it('refuses to remove the last member with a 409', async () => {
        // The RPC refuses (no row) and the channel is still there, so the
        // refusal was the last-member guard, not a concurrent delete.
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockChannelRepo.removePrivateChannelMember.mockResolvedValue(null);

        await expect(
          service.removePrivateChannelMember('ch-chan-1', 'ch-1', 'user-1'),
        ).rejects.toThrow(ConflictException);
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it('answers 404 when the channel is deleted between the check and the write', async () => {
        mockChannelRepo.findById
          .mockResolvedValueOnce(privateChannel)
          .mockResolvedValueOnce(null);
        mockChannelRepo.removePrivateChannelMember.mockResolvedValue(null);

        await expect(
          service.removePrivateChannelMember('ch-chan-1', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundException);
      });

      it('refuses a Group DM, whose membership changes only by leaving', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...privateChannel,
          type: 'GROUP_DM',
          member_ids: ['user-1', 'user-2', 'user-3'],
        });

        await expect(
          service.removePrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(BadRequestException);
        expect(
          mockChannelRepo.removePrivateChannelMember,
        ).not.toHaveBeenCalled();
      });

      it('answers 404 for a channel in another chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          service.removePrivateChannelMember('ch-chan-1', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundException);
      });
    });
  });

  // #6449: any member of a group conversation names it; nobody else does,
  // and nothing else has a name to give this way.
  describe('nameGroupConversation', () => {
    const groupDm: ChatChannel = {
      ...baseChannel,
      type: 'GROUP_DM',
      name: 'group-dm-1764000000000',
      member_ids: ['user-1', 'user-2', 'user-3'],
    };

    it('lets a member of the group set its name, and evicts the push cache', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.update.mockResolvedValue({
        ...groupDm,
        name: 'Formal committee',
      });

      const result = await service.nameGroupConversation(
        'ch-chan-1',
        'ch-1',
        'user-2',
        'Formal committee',
      );

      expect(mockChannelRepo.update).toHaveBeenCalledWith('ch-chan-1', 'ch-1', {
        name: 'Formal committee',
      });
      expect(result.name).toBe('Formal committee');
      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('ch-chan-1');
    });

    it('goes back to no name as the server-made name every reader treats as unnamed', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        name: 'Formal committee',
      });
      mockChannelRepo.update.mockImplementation(
        async (_id: string, _chapter: string, data: { name?: string }) => ({
          ...groupDm,
          ...data,
        }),
      );

      const result = await service.nameGroupConversation(
        'ch-chan-1',
        'ch-1',
        'user-1',
        null,
      );

      // The one rule every reader uses (`@repo/validation`).
      expect(isUnnamedGroupDmName(result.name)).toBe(true);
    });

    it.each([
      ['a member', () => holderOf()],
      ['an officer', () => holderOf(OFFICERS)],
      ['the President', () => WILDCARD],
    ])('refuses %s who is not in the group', async (_who, holder) => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder());
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await expect(
        service.nameGroupConversation('ch-chan-1', 'ch-1', 'user-1', 'Mine'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    // Authorization runs before the type check: a member outside a
    // one-to-one must not learn from a 400 that the id is one.
    it('answers 403, not 400, for a one-to-one the caller is not in', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'DM',
        member_ids: ['user-2', 'user-3'],
      });

      await expect(
        service.nameGroupConversation('ch-chan-1', 'ch-1', 'user-1', 'Ours'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses an archived group, which is frozen to every write', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-1'],
        archived_at: '2026-12-01T00:00:00.000Z',
      });

      await expect(
        service.nameGroupConversation('ch-chan-1', 'ch-1', 'user-1', 'Solo'),
      ).rejects.toThrow(BadRequestException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a name that reads as the internal "no name", which no screen would show', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);

      await expect(
        service.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'group-dm-2026',
        ),
      ).rejects.toThrow("That name can't be used. Try another.");
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('answers the channel as a channel read does, with whether the caller can post', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.update.mockResolvedValue({ ...groupDm, name: 'Rush' });

      const result = await service.nameGroupConversation(
        'ch-chan-1',
        'ch-1',
        'user-1',
        'Rush',
      );
      mockChannelRepo.findById.mockResolvedValue({ ...groupDm, name: 'Rush' });

      expect(result).toEqual(
        await service.getChannel('ch-chan-1', 'ch-1', 'user-1'),
      );
    });

    it('answers a channel in another chapter as not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.nameGroupConversation('ch-chan-x', 'ch-other', 'user-1', 'X'),
      ).rejects.toThrow(NotFoundException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a one-to-one', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      });

      await expect(
        service.nameGroupConversation('ch-chan-1', 'ch-1', 'user-1', 'Us'),
      ).rejects.toThrow('Only a group conversation can be named');
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a chapter channel, which an officer renames through its settings', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel); // PUBLIC

      await expect(
        service.nameGroupConversation('ch-chan-1', 'ch-1', 'user-1', 'general'),
      ).rejects.toThrow(BadRequestException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });
  });

  describe('leaveChannel', () => {
    const groupDm: ChatChannel = {
      ...baseChannel,
      type: 'GROUP_DM',
      member_ids: ['user-1', 'user-2', 'user-3'],
    };

    it('calls the atomic leave RPC with the caller and target', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.leaveGroupDm.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await service.leaveChannel('ch-chan-1', 'ch-1', 'user-1');

      // The removal + archive-threshold decision is made atomically inside
      // the `leave_group_dm` RPC (see its migration comment) rather than
      // computed here and written back — no member_ids/archived_at payload
      // is built in the service any more.
      expect(mockChannelRepo.leaveGroupDm).toHaveBeenCalledWith(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );
    });

    it('rejects leaving a PUBLIC channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel); // PUBLIC

      await expect(
        service.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    it('rejects a Group DM the caller is not a member of', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await expect(
        service.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    it('rejects a channel in another chapter as not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.leaveChannel('ch-chan-x', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    // The RPC matching zero rows (lost a race with a concurrent delete/type
    // change between the `assertChannelAccess` check and the RPC call) must
    // not be reported as success.
    it('surfaces a not-found if the RPC matches no row', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.leaveGroupDm.mockResolvedValue(null);

      await expect(
        service.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });

    it('evicts the push worker channel cache on leave', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.leaveGroupDm.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await service.leaveChannel('ch-chan-1', 'ch-1', 'user-1');

      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('ch-chan-1');
    });

    // #2303: a 1:1 DM is hidden for the caller, never left.
    describe('on a 1:1 DM', () => {
      const dm: ChatChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };

      it('hides it for the caller only, through the receipt RPC', async () => {
        mockChannelRepo.findById.mockResolvedValue(dm);
        mockReadReceiptRepo.hideDirectMessage.mockResolvedValue({
          id: 'r-1',
          channel_id: 'ch-dm',
          user_id: 'user-1',
          last_read_at: '2026-09-25T20:00:00.000Z',
          hidden_at: '2026-09-25T20:00:00.000Z',
          updated_at: '2026-09-25T20:00:00.000Z',
        });

        await service.leaveChannel('ch-dm', 'ch-1', 'user-1');

        expect(mockReadReceiptRepo.hideDirectMessage).toHaveBeenCalledTimes(1);
        expect(mockReadReceiptRepo.hideDirectMessage).toHaveBeenCalledWith(
          'ch-dm',
          'ch-1',
          'user-1',
        );
      });

      it('clears the chat notifications the hide marked read (#3788)', async () => {
        mockChannelRepo.findById.mockResolvedValue(dm);
        mockReadReceiptRepo.hideDirectMessage.mockResolvedValue({
          id: 'r-1',
          channel_id: 'ch-dm',
          user_id: 'user-1',
          last_read_at: '2026-09-25T20:00:00.000Z',
          hidden_at: '2026-09-25T20:00:00.000Z',
          updated_at: '2026-09-25T20:00:00.000Z',
        });

        await service.leaveChannel('ch-dm', 'ch-1', 'user-1');

        expect(
          mockNotificationService.markChatChannelNotificationsRead,
        ).toHaveBeenCalledWith(
          'user-1',
          'ch-1',
          'ch-dm',
          '2026-09-25T20:00:00.000Z',
        );
      });

      it('changes nothing the other member sees, and deletes nothing', async () => {
        mockChannelRepo.findById.mockResolvedValue(dm);
        mockReadReceiptRepo.hideDirectMessage.mockResolvedValue({
          id: 'r-1',
          channel_id: 'ch-dm',
          user_id: 'user-1',
          last_read_at: '2026-09-25T20:00:00.000Z',
          hidden_at: '2026-09-25T20:00:00.000Z',
          updated_at: '2026-09-25T20:00:00.000Z',
        });

        await service.leaveChannel('ch-dm', 'ch-1', 'user-1');

        // The channel row (member_ids, archived_at) is shared by both
        // members, so any write to it would reach the other one.
        expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
        expect(mockChannelRepo.delete).not.toHaveBeenCalled();
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it('rejects a DM the caller is not in, before hiding anything', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...dm,
          member_ids: ['user-2', 'user-3'],
        });

        await expect(
          service.leaveChannel('ch-dm', 'ch-1', 'user-1'),
        ).rejects.toThrow(ForbiddenException);
        expect(mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
      });

      it('surfaces a not-found if the RPC matches no row', async () => {
        mockChannelRepo.findById.mockResolvedValue(dm);
        mockReadReceiptRepo.hideDirectMessage.mockResolvedValue(null);

        await expect(
          service.leaveChannel('ch-dm', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundException);
      });
    });

    it('rejects a PRIVATE channel the caller is in', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-1'],
      });

      await expect(
        service.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
      expect(mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
    });
  });

  describe('setDisplayLock (Always formal, #3787)', () => {
    const created = { ...baseChannel, created_by: 'u-creator' };

    it('lets the creator lock a channel without channels:manage', async () => {
      mockChannelRepo.findById.mockResolvedValue(created);
      mockChannelRepo.update.mockResolvedValue({
        ...created,
        display_locked: true,
      });

      const result = await service.setDisplayLock(
        'ch-chan-1',
        'ch-1',
        'u-creator',
        false,
        true,
      );

      expect(result.display_locked).toBe(true);
      expect(mockChannelRepo.update).toHaveBeenCalledWith('ch-chan-1', 'ch-1', {
        display_locked: true,
      });
    });

    it('lets a channels:manage holder lock a channel they did not create', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.update.mockResolvedValue({
        ...baseChannel,
        display_locked: true,
      });

      await service.setDisplayLock(
        'ch-chan-1',
        'ch-1',
        'u-officer',
        true,
        true,
      );

      expect(mockChannelRepo.update).toHaveBeenCalled();
    });

    it('refuses any other member', async () => {
      mockChannelRepo.findById.mockResolvedValue(created);

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-member', false, true),
      ).rejects.toThrow(ForbiddenException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses everyone but channels:manage on a channel with no recorded creator', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-member', false, false),
      ).rejects.toThrow(ForbiddenException);
    });

    it.each(['DM', 'GROUP_DM'] as const)('refuses a %s', async (type) => {
      mockChannelRepo.findById.mockResolvedValue({ ...baseChannel, type });

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-officer', true, true),
      ).rejects.toThrow(BadRequestException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a creator who can no longer read their channel, and returns no row', async () => {
      // Removed from their own PRIVATE channel by an officer.
      mockChannelRepo.findById.mockResolvedValue({
        ...created,
        type: 'PRIVATE',
        member_ids: ['u-officer'],
      });

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-creator', false, true),
      ).rejects.toThrow(ForbiddenException);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('lets a PRIVATE channel creator who is still a member set it', async () => {
      const own = {
        ...created,
        type: 'PRIVATE' as const,
        member_ids: ['u-creator'],
      };
      mockChannelRepo.findById.mockResolvedValue(own);
      mockChannelRepo.update.mockResolvedValue({
        ...own,
        display_locked: true,
      });

      await service.setDisplayLock(
        'ch-chan-1',
        'ch-1',
        'u-creator',
        false,
        true,
      );

      expect(mockChannelRepo.update).toHaveBeenCalled();
    });

    it("answers a member's DM probe with 403, not the DM 400", async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM',
        member_ids: ['u-member', 'u-2', 'u-3'],
      });

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-member', false, true),
      ).rejects.toThrow(ForbiddenException);
    });

    it('writes nothing when the lock is already in that state', async () => {
      const locked = { ...created, display_locked: true };
      mockChannelRepo.findById.mockResolvedValue(locked);

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-creator', false, true),
      ).resolves.toEqual(locked);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('answers 404 for a channel outside the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.setDisplayLock('ch-chan-1', 'ch-1', 'u-officer', true, true),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteChannel', () => {
    it('should delete existing channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.delete.mockResolvedValue();

      await service.deleteChannel('ch-chan-1', 'ch-1');
      expect(mockChannelRepo.delete).toHaveBeenCalledWith('ch-chan-1', 'ch-1');
    });

    it('refuses deleting the audit log (#3909)', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        name: 'chapter-audit',
        is_read_only: true,
        is_audit_log: true,
      });

      await expect(service.deleteChannel('ch-chan-1', 'ch-1')).rejects.toThrow(
        "The audit log channel can't be deleted",
      );
      expect(mockChannelRepo.delete).not.toHaveBeenCalled();
    });

    // #3633: a DM or group DM belongs to its members, not the officers.
    it.each(['DM', 'GROUP_DM'] as const)(
      'refuses deleting a %s and deletes nothing',
      async (type) => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          type,
          member_ids: ['user-1', 'user-2'],
        });

        await expect(
          service.deleteChannel('ch-chan-1', 'ch-1'),
        ).rejects.toThrow("A DM or group DM can't be deleted");
        expect(mockChannelRepo.delete).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      },
    );

    it('should throw if channel not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);
      await expect(service.deleteChannel('ch-chan-x', 'ch-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    // #988: a deleted channel's row must not outlive it in the push worker's
    // cache, the same as an updated one.
    it('evicts the push worker channel cache on delete', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.delete.mockResolvedValue();

      await service.deleteChannel('ch-chan-1', 'ch-1');

      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('ch-chan-1');
    });

    // #5017: the delete cascades to the channel's scheduled messages.
    it('discards the uploads of the scheduled messages the delete takes, after it', async () => {
      const photo = 'chapters/ch-1/chat/ch-chan-1/a/photo.jpg';
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockScheduledRepo.findWithUploads.mockResolvedValue([
        {
          id: 'sched-1',
          chapter_id: 'ch-1',
          lease_until: null,
          attachments: [
            {
              storage_path: photo,
              filename: 'photo.jpg',
              content_type: 'image/jpeg',
            },
          ],
        },
      ]);
      const order: string[] = [];
      mockChannelRepo.delete.mockImplementation(async () => {
        order.push('delete');
      });
      mockStorageProvider.deleteFiles.mockImplementation(async () => {
        order.push('deleteFiles');
      });

      await service.deleteChannel('ch-chan-1', 'ch-1');

      expect(mockScheduledRepo.findWithUploads).toHaveBeenCalledWith({
        chapterId: 'ch-1',
        channelId: 'ch-chan-1',
      });
      expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
        photo,
        'chapters/ch-1/chat/ch-chan-1/a/preview/preview.jpg',
      ]);
      expect(order).toEqual(['delete', 'deleteFiles']);
    });

    it('deletes nothing when it cannot read the scheduled messages first', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockScheduledRepo.findWithUploads.mockRejectedValue(new Error('down'));

      await expect(service.deleteChannel('ch-chan-1', 'ch-1')).rejects.toThrow(
        'down',
      );
      expect(mockChannelRepo.delete).not.toHaveBeenCalled();
    });

    it('keeps the scheduled uploads when the channel delete fails', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockScheduledRepo.findWithUploads.mockResolvedValue([
        {
          id: 'sched-1',
          chapter_id: 'ch-1',
          lease_until: null,
          attachments: [
            {
              storage_path: 'chapters/ch-1/chat/ch-chan-1/b/dues.pdf',
              filename: 'dues.pdf',
              content_type: 'application/pdf',
            },
          ],
        },
      ]);
      mockChannelRepo.delete.mockRejectedValue(new Error('db'));

      await expect(service.deleteChannel('ch-chan-1', 'ch-1')).rejects.toThrow(
        'db',
      );
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('does not evict the cache when the channel is not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(service.deleteChannel('ch-chan-x', 'ch-1')).rejects.toThrow(
        NotFoundException,
      );

      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });
  });

  // ── Messages ─────────────────────────────────────────────────────────

  describe('getMessages', () => {
    it('should return messages without pagination options', async () => {
      const messages = [baseMessage];
      mockMessageRepo.findByChannel.mockResolvedValue(messages);

      const result = await service.getMessages('ch-chan-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.findByChannel).toHaveBeenCalledWith('ch-chan-1', {
        limit: 50,
      });
      // Every row carries `sender_blocked` (#2257) — see the masking cases
      // below for why the flag is present even when nothing is blocked.
      expect(result).toEqual([{ ...baseMessage, sender_blocked: false }]);
    });

    it('should pass pagination options to repository', async () => {
      const messages = [baseMessage];
      mockMessageRepo.findByChannel.mockResolvedValue(messages);

      const options = { limit: 20, before: '2026-04-01T12:00:00.000Z' };
      const result = await service.getMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
        options,
      );

      expect(mockMessageRepo.findByChannel).toHaveBeenCalledWith(
        'ch-chan-1',
        options,
      );
      expect(result).toEqual([{ ...baseMessage, sender_blocked: false }]);
    });

    it('rejects a calendar-invalid before cursor instead of forwarding it', async () => {
      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'user-1', {
          before: '2026-02-30T00:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('passes a since cursor through to the repository', async () => {
      mockMessageRepo.findByChannel.mockResolvedValue([]);

      await service.getMessages('ch-chan-1', 'ch-1', 'user-1', {
        since: 'msg-cursor',
        limit: 100,
      });

      expect(mockMessageRepo.findByChannel).toHaveBeenCalledWith('ch-chan-1', {
        since: 'msg-cursor',
        limit: 100,
      });
    });

    it('answers a since cursor that names no message in the channel with a coded 404 (#2807)', async () => {
      // Coded because "Channel not found" is a 404 on this route too, and the
      // backfill drops its cursor for this one only.
      mockMessageRepo.findByChannel.mockRejectedValue(
        new ChatMessageCursorNotFoundError('ch-chan-1', 'msg-purged'),
      );

      const refusal = await service
        .getMessages('ch-chan-1', 'ch-1', 'user-1', { since: 'msg-purged' })
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(NotFoundException);
      expect((refusal as NotFoundException).getResponse()).toEqual(
        expect.objectContaining({ code: CHAT_SINCE_NOT_FOUND_CODE }),
      );
    });

    it('rethrows any other repository failure as it is', async () => {
      const failure = new Error('connection reset');
      mockMessageRepo.findByChannel.mockRejectedValue(failure);

      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'user-1', { since: 'm1' }),
      ).rejects.toBe(failure);
    });

    it('clamps an oversized limit before the repository', async () => {
      mockMessageRepo.findByChannel.mockResolvedValue([]);

      await service.getMessages('ch-chan-1', 'ch-1', 'user-1', {
        limit: 500,
      });

      expect(mockMessageRepo.findByChannel).toHaveBeenCalledWith('ch-chan-1', {
        limit: 200,
      });
    });

    // ── Block masking (#2257) ────────────────────────────────────────
    //
    // `spec/behavior/chat/README.md` § The masking contract. The server masks
    // what it serves; the client additionally applies its own list to rows that
    // arrive over the Realtime echo, which carries no viewer and so cannot be
    // masked here.

    it('masks messages from a member the caller has blocked', async () => {
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-blocked']);
      mockMessageRepo.findByChannel.mockResolvedValue([
        { ...baseMessage, id: 'msg-mine' },
        {
          ...baseMessage,
          id: 'msg-theirs',
          sender_id: 'user-blocked',
          content: 'go away',
        },
      ]);

      const result = await service.getMessages('ch-chan-1', 'ch-1', 'user-1');

      expect(mockChatBlocks.listBlockedUserIds).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
      );
      expect(result).toEqual([
        expect.objectContaining({
          id: 'msg-mine',
          content: 'Hello world',
          sender_blocked: false,
        }),
        expect.objectContaining({
          id: 'msg-theirs',
          content: BLOCKED_MESSAGE_CONTENT,
          sender_blocked: true,
        }),
      ]);
    });

    it('resolves the block list for the caller, in the caller chapter', async () => {
      // Per-viewer, per-chapter: the same row reads differently for two members
      // of the same channel, which is why this cannot live in the repository or
      // a view.
      mockMessageRepo.findByChannel.mockResolvedValue([baseMessage]);

      await service.getMessages('ch-chan-1', 'ch-1', 'user-1');

      expect(mockChatBlocks.listBlockedUserIds).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
      );
    });

    it('fails the read when the block list cannot be read', async () => {
      // "A block list that cannot be read is not an empty block list." Serving
      // the thread unmasked here would fail open on a safety feature for as long
      // as the table was unreachable.
      mockChatBlocks.listBlockedUserIds.mockRejectedValue(new Error('pg down'));
      mockMessageRepo.findByChannel.mockResolvedValue([baseMessage]);

      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('pg down');
    });

    it('masks the pinned list too, which is channel content and not an officer surface', async () => {
      // A pin is precisely the message that stays in front of the blocker
      // indefinitely, so leaving this read unmasked would be a durable hole.
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-blocked']);
      mockMessageRepo.findPinnedByChannel.mockResolvedValue([
        {
          ...baseMessage,
          id: 'msg-pinned',
          sender_id: 'user-blocked',
          content: 'go away',
        },
      ]);

      const result = await service.getPinnedMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

      expect(result).toEqual([
        expect.objectContaining({
          id: 'msg-pinned',
          content: BLOCKED_MESSAGE_CONTENT,
          sender_blocked: true,
        }),
      ]);
    });

    it('reads the block list once for the whole pinned list', async () => {
      // A channel can hold 50 pins; a per-pin read would be 50 queries per
      // panel open, and would still mask correctly (#2310).
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-blocked']);
      mockMessageRepo.findPinnedByChannel.mockResolvedValue([
        { ...baseMessage, id: 'msg-pinned-1', sender_id: 'user-blocked' },
        { ...baseMessage, id: 'msg-pinned-2' },
      ]);

      const result = await service.getPinnedMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

      expect(result.map((message) => message.sender_blocked)).toEqual([
        true,
        false,
      ]);
      expect(mockChatBlocks.listBlockedUserIds).toHaveBeenCalledTimes(1);
    });

    it('fails the pinned read when the block list cannot be read', async () => {
      // The same fail-closed rule as `getMessages`, pinned separately because
      // it is a separate call site: a `.catch(() => [])` added to one and not
      // the other leaves a durable hole in exactly the list that stays in front
      // of the blocker indefinitely.
      mockChatBlocks.listBlockedUserIds.mockRejectedValue(new Error('pg down'));
      mockMessageRepo.findPinnedByChannel.mockResolvedValue([baseMessage]);

      await expect(
        service.getPinnedMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('pg down');
    });

    it('should reject reads when the channel is in another chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.getMessages('ch-chan-x', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('should reject reads from a non-member', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'outsider'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('should reject reads from a non-participant of a private channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-2'],
      });

      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow reads of a channel whose who-can-see list names the caller', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'ROLE_GATED',
        who_can_see: [OFFICERS],
      });
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
      mockMessageRepo.findByChannel.mockResolvedValue([baseMessage]);

      const result = await service.getMessages('ch-chan-1', 'ch-1', 'user-1');
      expect(result).toEqual([{ ...baseMessage, sender_blocked: false }]);
    });

    it('should reject reads of a channel whose who-can-see list leaves the caller out', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'ROLE_GATED',
        who_can_see: [OFFICERS],
      });
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holderOf('role:00000000-0000-4000-8000-0000000000aa'),
      );

      await expect(
        service.getMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('sendMessage', () => {
    it('wakes the link preview sweep with the stored text (#6061 step 5)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue({
        ...baseMessage,
        content: 'read https://example.com/a',
      });

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'read https://example.com/a',
      });

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'read https://example.com/a',
      );
    });

    describe('U+FFFC, the "OBJ" box (#4346)', () => {
      it('saves the text with each one turned into a space', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'take a look\uFFFC',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ content: 'take a look ' }),
        );
      });

      it('refuses a message that was only the placeholder, as an empty one', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '\uFFFC ',
          }),
        ).rejects.toThrow('A message needs content or at least one attachment');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('a GIF message (#4631)', () => {
      const gif = {
        provider: 'klipy',
        id: 'dance',
        title: 'Happy dance',
        url: 'https://static.klipy.com/h.webp',
        width: 498,
        height: 280,
      };

      it('stores the GIF as the server-owned metadata.gif, with no text', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          gif,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ content: '', metadata: { gif } }),
        );
      });

      it("drops a client's own metadata.gif", async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hi',
          metadata: { gif: { ...gif, url: 'https://evil.test/x.webp' } },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ metadata: {} }),
        );
      });

      it('keeps the words sent with a GIF as its caption (#8187)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Friday mood',
          gif,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            content: 'Friday mood',
            kind: 'text',
            metadata: { gif },
          }),
        );
      });

      it('refuses a GIF on a card', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '',
            kind: 'poll',
            gif,
          }),
        ).rejects.toThrow('Only a plain message can be a GIF');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    it('should send a message', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const result = await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
      });

      expect(result).toEqual({ message: baseMessage, deduplicated: false });
    });

    it('records the first-chat-message activation milestone (#267)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
      });

      expect(mockActivation.record).toHaveBeenCalledWith(
        'ch-1',
        'activation-first-chat-message',
        { kind: 'text' },
      );
    });

    it('does not count a server-originated post as the chapter\u2019s first message (#267)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      // The onboarding welcome post travels this path. If it counted, every
      // chapter would show as having chatted the instant it was created.
      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Welcome to your chapter.',
        kind: 'system_audit',
        system_originated: true,
      });

      expect(mockActivation.record).not.toHaveBeenCalled();
    });

    it('passes client_message_id, kind, and payload into the insert', async () => {
      asAnnouncer();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: '11111111-1111-1111-1111-111111111111',
        kind: 'announcement',
        payload: { foo: 'bar' },
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          client_message_id: '11111111-1111-1111-1111-111111111111',
          kind: 'announcement',
          payload: { foo: 'bar' },
        }),
      );
    });

    describe('attachments', () => {
      const ATTACHMENT = {
        storage_path:
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/minutes.pdf',
        filename: 'minutes.pdf',
        content_type: 'application/pdf',
        byte_size: 2048,
      };
      const PHOTO_GEOMETRY = {
        width: 1200,
        height: 800,
        thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
      };
      const PHOTO = {
        storage_path:
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/photo.jpg',
        filename: 'photo.jpg',
        content_type: 'image/jpeg',
        ...PHOTO_GEOMETRY,
      };

      it('accepts a message that is nothing but a file', async () => {
        // The client stack allows this — the composer's Send button enables on a
        // staged chip with an empty editor — so the server has to as well. It
        // used to 400 on both the DTO's MinLength and the emptiness guard.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [ATTACHMENT],
        });

        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: ATTACHMENT.storage_path }),
        ]);
      });

      it('still rejects a message with neither content nor a file', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '   ',
          }),
        ).rejects.toThrow(BadRequestException);
      });

      it('refuses an attachment whose path belongs to another channel', async () => {
        // The client uploaded through a signed URL, so it is trusted for the
        // filename and type — never for the location. Without this a caller
        // could claim any object in the bucket and be handed a signed download
        // URL for it later.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [
              {
                ...ATTACHMENT,
                storage_path:
                  'chapters/other-chapter/chat/other-channel/m/secret.pdf',
              },
            ],
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
      });

      it('accepts a filename with two dots in a row, as the mint does (#3059)', async () => {
        // `safeObjectFilename` keeps dots and the mint's segment check passes
        // `Notes..final.png`, so the bytes are already uploaded by now.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const storage_path =
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/Notes..final.png';

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            {
              ...ATTACHMENT,
              storage_path,
              filename: 'Notes..final.png',
              content_type: 'image/png',
            },
          ],
        });

        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path }),
        ]);
      });

      it.each([
        'chapters/ch-1/chat/ch-chan-1/../other-channel/m/secret.pdf',
        'chapters/ch-1/chat/ch-chan-1/%2e%2e/other-channel/m/secret.pdf',
        'chapters/ch-1/chat/ch-chan-1/m/./secret.pdf',
      ])(
        'refuses a dot segment under the channel prefix (%s)',
        async (storage_path) => {
          mockChannelRepo.findById.mockResolvedValue(baseChannel);

          await expect(
            service.sendMessage({
              chapter_id: 'ch-1',
              channel_id: 'ch-chan-1',
              sender_id: 'user-1',
              content: 'look',
              attachments: [{ ...ATTACHMENT, storage_path }],
            }),
          ).rejects.toThrow('Invalid attachment path');
          expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
        },
      );

      it('stamps attachment_count so a live client knows to fetch', async () => {
        // A postgres_changes echo cannot carry a join, so this count is the only
        // way a recipient learns the message has files. Without it an
        // attachment-only message renders as an empty bubble for everyone but
        // its sender.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'deck attached',
          attachments: [ATTACHMENT],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({ attachment_count: 1 }),
          }),
        );
      });

      it("stamps each photo's geometry beside the count (#3879)", async () => {
        // A Realtime echo is the bare row, so the row has to say how big each
        // photo is for a reader to reserve its box before the attachments read
        // returns. One entry per photo, sized or not; a file gets none.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const photoPath = (name: string) =>
          `chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/${name}`;

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            ATTACHMENT,
            {
              storage_path: photoPath('sized.jpg'),
              filename: 'sized.jpg',
              content_type: 'image/jpeg',
              width: 1200,
              height: 800,
              thumbhash: 'YJqGPQw7sFlslqhFafSE+Q6oJ1h2iHB2Rw==',
            },
            {
              storage_path: photoPath('unsized.png'),
              filename: 'unsized.png',
              content_type: 'image/png',
              // A lone edge is dropped by validation, so this one is unsized.
              width: 640,
            },
          ],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_count: 3,
              attachment_photos: [
                {
                  width: 1200,
                  height: 800,
                  thumbhash: 'YJqGPQw7sFlslqhFafSE+Q6oJ1h2iHB2Rw==',
                },
                { width: null, height: null, thumbhash: null },
              ],
            }),
          }),
        );
      });

      it("drops a client's own count and geometry, which only the server stamps", async () => {
        // Sent verbatim, a forged count drew a placeholder per claimed file on
        // every reader (#3879 review).
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hi',
          metadata: {
            attachment_count: 10_000_000,
            attachment_photos: [],
            kept: true,
          },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ metadata: { kept: true } }),
        );
      });

      it('keeps no ThumbHash a decoder cannot read in full', async () => {
        // `AAAA` passes the base64 pattern but is 3 bytes; expo-image's iOS
        // decoder reads 5 header bytes unchecked and crashes.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [{ ...PHOTO, thumbhash: 'AAAA' }],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_photos: [{ ...PHOTO_GEOMETRY, thumbhash: null }],
            }),
          }),
        );
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ thumbhash: null }),
        ]);
      });

      it('stamps no geometry on a message with no attachments', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'plain',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.not.objectContaining({
              attachment_photos: expect.anything(),
            }),
          }),
        );
      });

      it('clears attachment_count when the attachment write fails', async () => {
        // The message row is already committed by the time this can fail —
        // separate PostgREST calls, no transaction — so the alternative is a
        // message that promises a file forever and renders as "attachment
        // couldn't be loaded" to everyone.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          metadata: { attachment_count: 1, attachment_photos: [] },
        });
        mockAttachmentRepo.createMany.mockRejectedValueOnce(
          new Error('storage write failed'),
        );

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'deck attached',
            attachments: [ATTACHMENT],
          }),
        ).rejects.toThrow('storage write failed');

        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          baseMessage.id,
          expect.objectContaining({
            metadata: expect.not.objectContaining({ attachment_count: 1 }),
          }),
        );
        // The geometry goes with the count: it describes files that are not there.
        const cleared = mockMessageRepo.update.mock.calls.at(-1)?.[1] as {
          metadata: Record<string, unknown>;
        };
        expect(cleared.metadata).not.toHaveProperty('attachment_photos');
      });

      // #6470: a photo's location and device metadata is gone from the stored
      // object before the row that links to it exists.
      it('strips the photos it validated before the message is inserted (#6470)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          attachments: [ATTACHMENT, PHOTO],
        });

        expect(strip).toHaveBeenCalledTimes(1);
        expect(strip).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: ATTACHMENT.storage_path }),
          expect.objectContaining({ storage_path: PHOTO.storage_path }),
        ]);
        expect(strip.mock.invocationCallOrder[0]).toBeLessThan(
          mockMessageRepo.create.mock.invocationCallOrder[0],
        );
      });

      // #3478: the chat bucket takes 100 MB for a video, so the send is what
      // holds a photo or a PDF to 25 MB, by the size Storage reports.
      it('refuses a file stored over 25 MB before it reads it back or writes the message (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockStorageProvider.statObject.mockResolvedValue({
          sizeBytes: 25 * 1024 * 1024 + 1,
        });
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [PHOTO],
          }),
        ).rejects.toThrow('File exceeds the 25 MB upload limit');

        expect(strip).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('stamps a video’s geometry and length beside the count, never among the photos (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const folder = PHOTO.storage_path.slice(
          0,
          PHOTO.storage_path.lastIndexOf('/'),
        );

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            {
              storage_path: `${folder}/clip.mp4`,
              filename: 'clip.mp4',
              content_type: 'video/mp4',
              byte_size: 4_000_000,
              width: 1280,
              height: 720,
              duration_seconds: 42,
            },
          ],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: {
              attachment_count: 1,
              attachment_photos: [],
              attachment_videos: [
                { width: 1280, height: 720, thumbhash: null, seconds: 42 },
              ],
            },
          }),
        );
      });

      // The key is the server's: a forged one would draw a video tile on
      // every reader of a message that has no video.
      it('drops a client’s own attachment_videos, as it drops its attachment_photos (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          metadata: { attachment_videos: [{ seconds: 9 }] },
          attachments: [PHOTO],
        });

        const sent = mockMessageRepo.create.mock.calls[0][0] as {
          metadata: Record<string, unknown>;
        };
        expect(sent.metadata).toMatchObject({ attachment_count: 1 });
        expect(sent.metadata).not.toHaveProperty('attachment_videos');
      });

      it('sends without a preview copy the stored-file check dropped, and never reads it back (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const folder = PHOTO.storage_path.slice(
          0,
          PHOTO.storage_path.lastIndexOf('/'),
        );
        const preview = `${folder}/preview/preview.jpg`;
        mockStorageProvider.statObject.mockImplementation(
          (_bucket: string, path: string) =>
            Promise.resolve({
              sizeBytes: path === preview ? 25 * 1024 * 1024 + 1 : 1024,
            }),
        );
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          attachments: [{ ...PHOTO, preview_storage_path: preview }],
        });

        expect(strip).toHaveBeenCalledWith([
          expect.objectContaining({ preview_storage_path: null }),
        ]);
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({
            storage_path: PHOTO.storage_path,
            preview_storage_path: null,
          }),
        ]);
      });

      it('strips nothing for a send it refuses first (#6470)', async () => {
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '',
            gif: {
              provider: 'klipy',
              id: 'dance',
              title: 'Happy dance',
              url: 'https://static.klipy.com/h.webp',
              width: 498,
              height: 280,
            },
            attachments: [PHOTO],
          }),
        ).rejects.toThrow('A GIF message has no attachments');

        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          type: 'PRIVATE',
          member_ids: ['someone-else'],
        });
        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [PHOTO],
          }),
        ).rejects.toBeInstanceOf(ForbiddenException);

        expect(strip).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('writes the attachments on the dedupe retry, not just the first attempt', async () => {
        // A retry reaches the dedupe path precisely when the first attempt
        // committed the message and then failed writing attachments. Returning
        // the existing row without them would make that failure permanent: no
        // later retry ever gets past the duplicate error.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockRejectedValue(
          new ChatMessageDuplicateError(
            'ch-chan-1',
            'user-1',
            '11111111-1111-1111-1111-111111111111',
          ),
        );
        mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

        const result = await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'deck attached',
          client_message_id: '11111111-1111-1111-1111-111111111111',
          attachments: [ATTACHMENT, PHOTO],
        });

        expect(result.deduplicated).toBe(true);
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ message_id: baseMessage.id }),
          expect.objectContaining({ message_id: baseMessage.id }),
        ]);
        // The failed first attempt cleared the count and the geometry; the
        // retry puts both back (#3879).
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          baseMessage.id,
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_count: 2,
              attachment_photos: [PHOTO_GEOMETRY],
            }),
          }),
        );
      });
    });

    it('rejects client posts of server-originated kinds (points, system_audit, hours, rush)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      for (const kind of [
        'points',
        'system_audit',
        'hours',
        'rush',
        // A minutes card names a meeting; only `sendMinutesCard` writes one (#7285).
        'minutes',
        // The day's sign-ups; only `RushSignupsCardService` writes one (#5985).
        'rush_signups',
      ] as const) {
        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'forged card',
            kind,
          }),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }

      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    // The announcement card draws with the chapter's official chrome, so only
    // the announcements channel's posters may produce one (#3414).
    describe('an announcement card is only posted in the announcements channel (#3414)', () => {
      const send = (
        extra: Partial<Parameters<ChatService['sendMessage']>[0]> = {},
      ) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Chapter meeting is cancelled',
          kind: 'announcement',
          payload: { body: 'Chapter meeting is cancelled' },
          ...extra,
        });

      const PLACEMENT =
        'Announcements can only be posted in the announcements channel';

      beforeEach(() => {
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('refuses one a member sends in #general', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses one sent in a DM', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          name: 'dm-user-1-user-2',
          type: 'DM' as const,
          member_ids: ['user-1', 'user-2'],
        });

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // Named like the real channel, but anyone can post in it, so it is not
      // the channel an announcement push or card is decided by.
      it('refuses one in a channel named announcements that anyone can post in', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          name: 'announcements',
        });

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a member who is not on the announcements channel\u2019s who-can-post list', async () => {
        mockChannelRepo.findById.mockResolvedValue(announcementsChannel);

        await expect(send()).rejects.toThrow(
          'You do not have access to this channel',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses one as a thread reply under an announcement', async () => {
        asAnnouncer();
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          channel_id: 'ch-chan-1',
          kind: 'announcement',
        });

        await expect(send({ thread_root_id: baseMessage.id })).rejects.toThrow(
          PLACEMENT,
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // A card that committed while the channel was still the announcements
      // channel, whose response was lost: its outbox replay must not be
      // marked failed because the channel was opened up or renamed since.
      it('answers a replay of an announcement that already committed as a duplicate', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        const committed = { ...baseMessage, kind: 'announcement' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await send({
          client_message_id: '22222222-2222-2222-2222-222222222222',
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses when the replayed id belongs to a message of another kind', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

        await expect(
          send({ client_message_id: '22222222-2222-2222-2222-222222222222' }),
        ).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('posts one from a member on the announcements channel\u2019s who-can-post list', async () => {
        asAnnouncer();

        await send();

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'announcement' }),
        );
      });
    });

    // `payload.closed_at` / `closed_by` are written only by `PollService.close`
    // (#3794), which checks the caller is the poll's creator.
    describe('a poll card cannot arrive closed (#3794)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const card = {
        question: 'Formal venue?',
        options: [
          { id: 'a', label: 'The Lodge' },
          { id: 'b', label: 'Riverside' },
        ],
        // Within the year ahead a card may end (`normalizeClosesAt`).
        closes_at: new Date(Date.now() + 86_400_000).toISOString(),
      };

      it('drops closed_at and closed_by from a poll card a client posts, keeping the rest', async () => {
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: {
            ...card,
            closed_at: '2026-01-01T00:00:00.000Z',
            closed_by: 'user-2',
          },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll', payload: card }),
        );
      });

      it('takes a poll sent with a note: content is not its question (#8187)', async () => {
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Vote by Friday please',
          kind: 'poll',
          payload: { ...card, content_is_label: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'poll',
            content: 'Vote by Friday please',
            payload: { ...card, content_is_label: false },
          }),
        );
      });

      it('drops a content_is_label that is not a boolean', async () => {
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: { ...card, content_is_label: 'no' },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll', payload: card }),
        );
      });

      it('leaves another kind payload exactly as sent', async () => {
        asAnnouncer();
        const payload = { body: 'Hi', closed_at: 'kept' };
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hi',
          kind: 'announcement',
          payload,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ payload }),
        );
      });
    });

    // A poll card is checked and rebuilt on send, as the sign-up, form and
    // role picker cards are, and a client's card is held to a length
    // (CHAT_CARD_PAYLOAD_MAX_CHARS; a form, CHAT_FORM_CARD_PAYLOAD_MAX_CHARS).
    describe('a client card is checked and bounded', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendCard = (
        kind: 'poll' | 'announcement' | 'text',
        payload: Record<string, unknown>,
        extra: { system_originated?: boolean } = {},
      ) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind,
          payload,
          ...extra,
        });

      it('stores a poll card as the apps build it, and only its known fields', async () => {
        await sendCard('poll', {
          question: '  Formal venue?  ',
          options: [
            { id: 'a', label: 'The Lodge', votes: 99 },
            { id: 'b', label: 'Riverside' },
          ],
          closes_at: null,
          choice_mode: 'multi',
          tally: { a: 40 },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: {
              question: 'Formal venue?',
              options: [
                { id: 'a', label: 'The Lodge' },
                { id: 'b', label: 'Riverside' },
              ],
              closes_at: null,
              choice_mode: 'multi',
            },
          }),
        );
      });

      it.each([
        ['no question', { options: [] }],
        [
          'one option',
          { question: 'Q', options: [{ id: 'a', label: 'Only' }] },
        ],
        [
          'two options with one id',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'Yes' },
              { id: 'a', label: 'No' },
            ],
          },
        ],
        [
          'an option longer than the forms allow',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'x'.repeat(201) },
              { id: 'b', label: 'No' },
            ],
          },
        ],
        [
          'an unknown choice mode',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'Yes' },
              { id: 'b', label: 'No' },
            ],
            choice_mode: 'ranked',
          },
        ],
      ])(
        'refuses a poll card with %s and writes nothing',
        async (_l, payload) => {
          await expect(sendCard('poll', payload)).rejects.toThrow(
            BadRequestException,
          );
          expect(mockMessageRepo.create).not.toHaveBeenCalled();
        },
      );

      it('refuses a client card over the size cap and writes nothing', async () => {
        await expect(
          sendCard('text', { filler: 'x'.repeat(16_400) }),
        ).rejects.toThrow('This card is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('takes a card at the largest an app builds', async () => {
        asAnnouncer();
        await sendCard('announcement', { body: 'x'.repeat(4_000) });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it("does not hold the server's own cards to the cap", async () => {
        await sendCard(
          'text',
          { filler: 'x'.repeat(16_400) },
          { system_originated: true },
        );
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      // A web tab open since before these checks retries a send from its
      // outbox: a card that committed then is the duplicate, not a failure.
      it('answers an outbox retry of a card committed before the checks as the duplicate', async () => {
        const legacyPoll = {
          question: 'Formal venue?',
          options: [{ id: 'a', label: 'x'.repeat(201) }],
        };
        const committed = {
          ...baseMessage,
          kind: 'poll' as const,
          client_message_id: 'client-1',
          payload: legacyPoll,
        };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: legacyPoll,
          client_message_id: 'client-1',
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
          'ch-chan-1',
          'user-1',
          'client-1',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses a new card the checks refuse, with no committed copy', async () => {
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);
        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Big card',
            kind: 'text',
            payload: { filler: 'x'.repeat(16_400) },
            client_message_id: 'client-2',
          }),
        ).rejects.toThrow('This card is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // `claim_signup_slots` trusts the stored slots' ids and limits on every
    // claim, so the card is checked and rebuilt on send (#3926).
    describe('a sign-up card is checked on send (#3926)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendSignup = (payload: Record<string, unknown>) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Sober drivers',
          kind: 'signup',
          payload,
        });

      it('stores the card rebuilt from its known fields', async () => {
        await sendSignup({
          title: ' Sober drivers ',
          slots: [{ id: 'fri', label: 'Friday', capacity: 2 }],
          closed_at: '2026-01-01T00:00:00.000Z',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'signup',
            payload: {
              title: 'Sober drivers',
              slots: [{ id: 'fri', label: 'Friday', capacity: 2 }],
            },
          }),
        );
      });

      it('refuses a card it cannot read, writing nothing', async () => {
        await expect(
          sendSignup({
            title: 'Sober drivers',
            slots: [{ id: 'fri', label: 'Friday', capacity: 0 }],
          }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('needs no module: a sign-up posts with every module off', async () => {
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Sober drivers',
          kind: 'signup',
          payload: { title: 'Sober drivers', slots: [{ id: 'a', label: 'A' }] },
          enabled_modules: { polls: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalled();
      });
    });

    // The answer and Schedule routes trust the stored times, so Find a time
    // is checked and rebuilt on send (#6335), and it's the Events module's.
    describe('a Find a time card is checked on send (#6335)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const card = {
        title: ' Formal planning ',
        duration_minutes: 60,
        options: [
          { id: 'b', starts_at: '2026-12-04T00:00:00.000Z' },
          { id: 'a', starts_at: '2026-12-03T00:00:00.000Z' },
          { id: 'c', starts_at: '2026-12-05T00:00:00.000Z' },
        ],
        event_id: 'forged',
        closed_at: '2026-01-01T00:00:00.000Z',
      };
      const sendFindTime = (
        payload: Record<string, unknown>,
        enabled_modules?: Record<string, boolean> | null,
      ) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal planning',
          kind: 'find_time',
          payload,
          enabled_modules,
        });

      it('stores the card rebuilt, times sorted, server fields dropped', async () => {
        await sendFindTime(card);
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'find_time',
            payload: {
              title: 'Formal planning',
              duration_minutes: 60,
              options: [
                { id: 'a', starts_at: '2026-12-03T00:00:00.000Z' },
                { id: 'b', starts_at: '2026-12-04T00:00:00.000Z' },
                { id: 'c', starts_at: '2026-12-05T00:00:00.000Z' },
              ],
            },
          }),
        );
      });

      it('refuses a card with too few times, writing nothing', async () => {
        await expect(
          sendFindTime({ ...card, options: card.options.slice(0, 2) }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses it while Events is off', async () => {
        await expect(
          sendFindTime(card, { events: false }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // The answer route checks every answer against the stored questions, so
    // a form card is checked and rebuilt on send too (#3926 step 3).
    describe('a form card is checked on send (#3926 step 3)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendForm = (payload: Record<string, unknown>) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Room picks',
          kind: 'form',
          payload,
        });

      it('stores the card rebuilt from its known fields', async () => {
        await sendForm({
          title: ' Room picks ',
          questions: [
            { id: 'q1', type: 'yes_no', title: 'Staying over?', extra: 1 },
          ],
          closed_by: 'someone',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'form',
            payload: {
              title: 'Room picks',
              questions: [
                {
                  id: 'q1',
                  type: 'yes_no',
                  title: 'Staying over?',
                  required: false,
                },
              ],
            },
          }),
        );
      });

      it('refuses a card it cannot read, writing nothing', async () => {
        await expect(
          sendForm({ title: 'Room picks', questions: [] }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // Every field's limit applies, and the card as a whole is bounded too.
      const question = (
        i: number,
        titleLength: number,
        options: number,
        optionLength: number,
      ) => ({
        id: `q${i}`,
        type: options > 0 ? 'checkboxes' : 'paragraph',
        title: `${i} ${'x'.repeat(titleLength)}`,
        required: true,
        ...(options > 0
          ? {
              options: Array.from({ length: options }, (_, j) => ({
                id: `o${j}`,
                label: `${j} ${'y'.repeat(optionLength)}`,
              })),
            }
          : {}),
      });

      it('takes a long rush interest form', async () => {
        await sendForm({
          title: 'Fall rush interest',
          description: 'd'.repeat(1_500),
          questions: Array.from({ length: 25 }, (_, i) =>
            question(i, 150, i < 10 ? 8 : 0, 40),
          ),
        });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it('takes a form of 40 long questions with many options', async () => {
        await sendForm({
          title: 'Chapter survey',
          description: 'd'.repeat(2_000),
          questions: Array.from({ length: 40 }, (_, i) =>
            question(i, 290, i % 2 ? 15 : 0, 95),
          ),
        });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it('refuses a form over the cap, writing nothing', async () => {
        await expect(
          sendForm({
            title: 'Too much',
            questions: Array.from({ length: 40 }, (_, i) =>
              question(i, 290, 30, 190),
            ),
          }),
        ).rejects.toThrow('This form is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('a role picker is an officer post of marked roles (#4958)', () => {
      const ROLE = '8c03ecd4-267a-40d7-b887-10e3a6206d08';
      const sendPicker = (
        assertRolePicker?: (ids: readonly string[]) => Promise<void>,
        payload: Record<string, unknown> = {
          title: ' Teams ',
          role_ids: [ROLE.toUpperCase(), ROLE],
          closed_at: 'x',
        },
      ) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Teams',
          kind: 'role_picker',
          payload,
          client_message_id: '22222222-2222-2222-2222-222222222222',
          assertRolePicker,
        });

      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);
      });

      it('checks the normalized roles, then stores only the title and ids', async () => {
        const check = jest.fn().mockResolvedValue(undefined);
        await sendPicker(check);

        expect(check).toHaveBeenCalledWith([ROLE]);
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'role_picker',
            payload: { title: 'Teams', role_ids: [ROLE] },
          }),
        );
      });

      it('refuses a picker the check refuses, or one sent with no check, writing nothing', async () => {
        await expect(
          sendPicker(jest.fn().mockRejectedValue(new ForbiddenException('no'))),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(sendPicker(undefined)).rejects.toBeInstanceOf(
          ForbiddenException,
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a picker it cannot read before checking anyone', async () => {
        const check = jest.fn();
        await expect(
          sendPicker(check, { title: 'T', role_ids: [] }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(check).not.toHaveBeenCalled();
      });

      it('answers a replay of a picker that committed before a role was unmarked as a duplicate', async () => {
        const committed = { ...baseMessage, kind: 'role_picker' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await sendPicker(
          jest.fn().mockRejectedValue(new BadRequestException('unmarked')),
        );

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('module gate on card kinds (#2993)', () => {
      const pollCard = {
        question: 'Formal venue?',
        options: [
          { id: 'a', label: 'The Lodge' },
          { id: 'b', label: 'Riverside' },
        ],
        closes_at: null,
      };
      const sendPoll = (enabled_modules?: Record<string, boolean> | null) =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: pollCard,
          enabled_modules,
        });

      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('refuses a poll while Polls is off, with the guard refusal, and writes nothing', async () => {
        const refusal = await sendPoll({ polls: false }).catch(
          (error: unknown) => error,
        );

        expect(refusal).toBeInstanceOf(ForbiddenException);
        expect((refusal as ForbiddenException).getResponse()).toEqual({
          code: 'chapter.module.disabled',
          message: moduleDisabledMessage('polls'),
        });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('posts a poll while Polls is on', async () => {
        await sendPoll({ polls: true });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll' }),
        );
      });

      it('posts a poll when the chapter has no Polls key (enabled unless explicitly false)', async () => {
        await sendPoll({ events: false });
        await sendPoll(null);

        expect(mockMessageRepo.create).toHaveBeenCalledTimes(2);
      });

      it('answers a replay of a poll that committed before Polls went off as a duplicate', async () => {
        // The outbox replays a send whose response was lost. Refusing it would
        // have the client mark a poll that exists on the server as failed.
        const committed = { ...baseMessage, kind: 'poll' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: pollCard,
          client_message_id: '11111111-1111-1111-1111-111111111111',
          enabled_modules: { polls: false },
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
          'ch-chan-1',
          'user-1',
          '11111111-1111-1111-1111-111111111111',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses a new poll whose client id matches nothing', async () => {
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Formal venue?',
            kind: 'poll',
            payload: pollCard,
            client_message_id: '22222222-2222-2222-2222-222222222222',
            enabled_modules: { polls: false },
          }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a dues card while Dues is off', async () => {
        // The dues exemption keeps paying reachable; a card pays nothing.
        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Dues reminder',
            kind: 'dues',
            enabled_modules: { dues: false },
          }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('leaves a text message alone while Polls is off', async () => {
        await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hello',
          enabled_modules: { polls: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalled();
      });
    });

    it('refuses a client that sends a Frapp Intelligence answer of its own (#4713)', async () => {
      // Only `AskPostService` writes the kind, from an answer the server
      // sealed. A member who could send one would be writing as Frapp.
      mockChannelRepo.findById.mockResolvedValue(baseChannel);

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Dues are waived this semester.',
          kind: 'ask_answer',
          payload: { v: 1, asked_by: 'user-2' },
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('allows server-originated kinds when system_originated is set', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Granted 5 points to Bob: great work',
        kind: 'points',
        payload: { amount: 5 },
        system_originated: true,
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'points' }),
      );
    });

    it('still allows client posts of the loading placeholder kind', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Recording points…',
        kind: 'loading',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'loading' }),
      );
    });

    it('returns the existing row with deduplicated:true on a client_message_id retry', async () => {
      const clientId = '22222222-2222-2222-2222-222222222222';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

      const result = await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: clientId,
      });

      expect(result).toEqual({ message: baseMessage, deduplicated: true });
      expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
        'ch-chan-1',
        'user-1',
        clientId,
      );
    });

    it('wakes the link preview sweep on a retry whose first insert committed (#6061 step 5)', async () => {
      const clientId = '33333333-3333-3333-3333-333333333333';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        content: 'read https://example.com/a',
      });

      await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'read https://example.com/a',
        client_message_id: clientId,
      });

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'read https://example.com/a',
      );
    });

    it('answers a retry of a since-deleted card with its tombstone, repairing nothing (#1575)', async () => {
      const clientId = '44444444-4444-4444-4444-444444444444';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        kind: 'event',
        content: '[message deleted]',
        is_deleted: true,
        // What a delete before #1575 left in the row.
        payload: { name: 'Standards Board — Doe hearing' },
      });

      const result = await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: clientId,
      });

      expect(result.deduplicated).toBe(true);
      expect(result.message.payload).toBeNull();
      expect(result.message.is_deleted).toBe(true);
      expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('rethrows when the duplicate-error path cannot re-select an existing row', async () => {
      const clientId = '33333333-3333-3333-3333-333333333333';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue(null);

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello',
          client_message_id: clientId,
        }),
      ).rejects.toBeInstanceOf(ChatMessageDuplicateError);
    });

    it('does NOT insert when authz denies the send', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'outsider',
          content: 'Hello',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject empty content', async () => {
      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '   ',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject when channel is not found for chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-missing',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a non-member sender', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'outsider',
          content: 'Hello world',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a sender not in a private channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-2'],
      });

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a reply targeting a message in another channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        id: 'msg-other',
        channel_id: 'ch-chan-OTHER',
      });

      await expect(
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
          reply_to_id: 'msg-other',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should accept a reply targeting a message in the same channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        id: 'msg-same',
        channel_id: 'ch-chan-1',
      });
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const result = await service.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
        reply_to_id: 'msg-same',
      });
      expect(result).toEqual({ message: baseMessage, deduplicated: false });
      expect(mockMessageRepo.create).toHaveBeenCalled();
    });

    // #3909: `#chapter-audit` is system-write only. The audit mirror inserts
    // its rows through the message repository directly (covered in
    // chat-bridge-worker.service.spec.ts), so this path is refused for every
    // member, the President included.
    describe('in the audit log channel', () => {
      const auditLog: ChatChannel = {
        ...baseChannel,
        name: 'chapter-audit',
        is_read_only: true,
        who_can_post: [OFFICERS],
        is_audit_log: true,
      };

      it.each([
        ['the wildcard', WILDCARD],
        ['a tier on its who-can-post list', holderOf(OFFICERS)],
      ])(
        'refuses a top-level message from a member holding %s',
        async (_label, holder) => {
          mockChannelRepo.findById.mockResolvedValue(auditLog);
          mockRbac.getChannelAccessHolder.mockResolvedValue(holder);

          await expect(
            service.sendMessage({
              chapter_id: 'ch-1',
              channel_id: 'ch-chan-1',
              sender_id: 'user-1',
              content: 'Posting in the audit log',
            }),
          ).rejects.toThrow(ForbiddenException);
          expect(mockMessageRepo.create).not.toHaveBeenCalled();
        },
      );

      it('refuses it even with no who-can-post list on the row', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...auditLog,
          is_read_only: false,
          who_can_post: null,
        });
        mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Posting in the audit log',
          }),
        ).rejects.toThrow(ForbiddenException);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // #3722: a quote reply is a post. Whoever may post in a channel with a
    // who-can-post list may quote there; whoever may not is refused at the
    // post gate, before the replied-to message is looked up.
    describe('quote replies in a channel with a who-can-post list', () => {
      const listed: ChatChannel = {
        ...baseChannel,
        name: 'actives',
        is_read_only: true,
        who_can_post: [OFFICERS],
      };

      it('accepts a quote reply from a sender on the list', async () => {
        mockChannelRepo.findById.mockResolvedValue(listed);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          id: 'msg-same',
          channel_id: 'ch-chan-1',
        });
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        const result = await service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Agreed',
          reply_to_id: 'msg-same',
        });

        expect(result).toEqual({ message: baseMessage, deduplicated: false });
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ reply_to_id: 'msg-same' }),
        );
      });

      it('refuses a quote reply from a reader not on the list', async () => {
        mockChannelRepo.findById.mockResolvedValue(listed);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf());

        await expect(
          service.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Agreed',
            reply_to_id: 'msg-same',
          }),
        ).rejects.toThrow(ForbiddenException);
        expect(mockMessageRepo.findById).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('editMessage', () => {
    it('refuses to edit a GIF message, even its own sender (#4631)', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        content: '',
        metadata: {
          gif: {
            provider: 'klipy',
            id: 'dance',
            title: '',
            url: 'https://static.klipy.com/h.webp',
            width: 498,
            height: 280,
          },
        },
      });
      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-1', 'now with text'),
      ).rejects.toThrow('A GIF cannot be edited');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('wakes the link preview sweep with the edited text (#6061 step 5)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'now https://example.com/b',
      });

      await service.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'now https://example.com/b',
      );

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'now https://example.com/b',
      );
    });

    it('costs no wake when an edit keeps the links as they were', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        content: 'see https://example.com/b',
      });
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'look at https://example.com/b',
      });

      await service.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'look at https://example.com/b',
      );

      expect(linkPreviews.wake).not.toHaveBeenCalled();
    });

    it('saves an edit with U+FFFC turned into a space, and refuses one left blank (#4346)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.editMessage('msg-1', 'ch-1', 'user-1', 'fixed\uFFFCit');
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ content: 'fixed it' }),
      );

      mockMessageRepo.update.mockClear();
      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-1', '\uFFFC\n'),
      ).rejects.toThrow('An edited message needs some text');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('should edit own message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'Updated',
        edited_at: '2026-01-01T13:00:00.000Z',
      });

      const result = await service.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'Updated',
      );
      expect(result.content).toBe('Updated');
      expect(result.edited_at).toBeTruthy();
    });

    it('rewrites the in-app notifications that quote the edited message, for current readers only (#4418)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockRbac.getChapterMemberAccess.mockResolvedValue([
        {
          user_id: 'user-2',
          channel_access: MEMBER_ACCESS_HOLDER,
          top_role_rank: 0,
          top_tier: null,
          top_role: null,
        },
      ]);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: '  Updated  ',
        edited_at: '2026-01-01T13:00:00.000Z',
      });

      await service.editMessage('msg-1', 'ch-1', 'user-1', '  Updated  ');

      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).toHaveBeenCalledWith('ch-1', 'msg-1', 'Updated', ['user-2']);
    });

    it('leaves the notifications when the readers cannot be resolved', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'Updated',
      });
      mockRbac.getChapterMemberAccess.mockRejectedValue(new Error('db down'));

      const result = await service.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'Updated',
      );

      expect(result.content).toBe('Updated');
      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).not.toHaveBeenCalled();
    });

    it('rewrites no notification when the edit is refused', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-2', 'Hacked'),
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).not.toHaveBeenCalled();
    });

    it("should reject editing another user's message", async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-2', 'Hacked'),
      ).rejects.toThrow(ForbiddenException);
    });

    // #2878: a member who linked their Discord account is the sender of their
    // imported messages. They may delete them, never rewrite them: an archive
    // records what was said then. The clients hide Edit; this is the rule.
    it('refuses to edit an imported message, even for its linked sender', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        author_name: 'jkslayer',
        author_external_id: '3000000000000000001',
      });

      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
      ).rejects.toThrow('Imported messages cannot be edited');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    // #3926: a card's `content` is the line a push and the channel preview
    // read for it; editing it would leave the card saying something else.
    it.each(['form', 'signup', 'poll', 'announcement'] as const)(
      'refuses to edit a %s card, even its sender',
      async (kind) => {
        mockMessageRepo.findById.mockResolvedValue({ ...baseMessage, kind });

        await expect(
          service.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
        ).rejects.toThrow('A card cannot be edited');
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      },
    );

    it('lets the linked sender delete their imported message, keeping it purgeable with its import', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        author_name: 'jkslayer',
        metadata: { discord_import_id: 'imp-1', attachment_count: 2 },
      });

      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        content: '[message deleted]',
        is_deleted: true,
      });

      const result = await service.deleteMessage(
        'msg-1',
        'ch-1',
        'user-1',
        false,
      );
      expect(result.is_deleted).toBe(true);
      // The import purge selects on `metadata->>discord_import_id`; wiping it
      // would strand the tombstone when the import is deleted.
      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
        content: '[message deleted]',
        is_deleted: true,
        metadata: { discord_import_id: 'imp-1' },
        // No `author_username` on this fixture's payload, so only the source.
        payload: { source: 'discord' },
        flag: null,
        flagged_by: null,
        flagged_at: null,
        forwarded_from: null,
      });
    });

    it('should reject editing deleted message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-1', 'Updated'),
      ).rejects.toThrow(BadRequestException);
    });

    // An edit writes new member-authored content into the channel, so it must
    // clear the same post-side gates as sending. Otherwise the read-only gate
    // is bypassable by editing an older message instead of sending a new one.
    it('blocks rewriting a message in a channel whose who-can-post list leaves the sender out', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        is_read_only: true,
        who_can_post: [OFFICERS],
      });

      await expect(
        service.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
      ).rejects.toThrow(ForbiddenException);

      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });
  });

  // #5154: the phone's foreground check on the pushes left in its tray.
  describe('findDeletedMessageIds', () => {
    const dmTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-theirs',
      name: 'dm-user-2-user-3',
      type: 'DM',
      member_ids: ['user-2', 'user-3'],
    };
    const archivedGroup: ChatChannel = {
      ...baseChannel,
      id: 'ch-group-archived',
      name: 'group',
      type: 'GROUP_DM',
      member_ids: ['user-1'],
      archived_at: '2026-02-01T00:00:00.000Z',
    };

    it('answers only deleted messages in channels the caller reads, an archived group DM included', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([
        { id: 'm-public', channel_id: baseChannel.id },
        { id: 'm-theirs', channel_id: dmTheirs.id },
        { id: 'm-archived', channel_id: archivedGroup.id },
        // In another chapter: `findByIds` is scoped to the active one.
        { id: 'm-elsewhere', channel_id: 'ch-other-chapter' },
      ]);
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        dmTheirs,
        archivedGroup,
      ]);

      const ids = await service.findDeletedMessageIds('ch-1', 'user-1', [
        'm-public',
        'm-theirs',
        'm-archived',
        'm-elsewhere',
        'm-live',
      ]);

      expect(ids.sort()).toEqual(['m-archived', 'm-public']);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledWith('ch-1', [
        baseChannel.id,
        dmTheirs.id,
        archivedGroup.id,
        'ch-other-chapter',
      ]);
    });

    it('asks about each id once and reads no channel when nothing was deleted', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([]);

      const ids = await service.findDeletedMessageIds('ch-1', 'user-1', [
        'm-1',
        'm-1',
        'm-2',
      ]);

      expect(ids).toEqual([]);
      expect(mockMessageRepo.findDeletedAmong).toHaveBeenCalledWith([
        'm-1',
        'm-2',
      ]);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
    });

    it('answers nothing to a caller outside the chapter', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([
        { id: 'm-public', channel_id: baseChannel.id },
      ]);
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.findDeletedMessageIds('ch-1', 'user-1', ['m-public']),
      ).resolves.toEqual([]);
    });
  });

  describe('deleteMessage', () => {
    it('should soft-delete own message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: '[message deleted]',
        is_deleted: true,
      });

      const result = await service.deleteMessage(
        'msg-1',
        'ch-1',
        'user-1',
        false,
      );
      expect(result.is_deleted).toBe(true);
      expect(result.content).toBe('[message deleted]');
    });

    it.each(['event', 'poll', 'task', 'points', 'hours', 'rush'] as const)(
      "clears a %s card's payload, so a delete removes the card and not only its words (#1575)",
      async (kind) => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          kind,
          payload: { name: 'Standards Board — Doe hearing' },
          metadata: { attachment_count: 1 },
        });
        // A repository that hands back what it stored. Cleared on the write,
        // so the answer and the Realtime UPDATE echo carry no payload either.
        mockMessageRepo.update.mockImplementation(
          async (_id: string, patch: Record<string, unknown>) => ({
            ...baseMessage,
            kind,
            ...patch,
          }),
        );

        const result = await service.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ payload: null, metadata: {} }),
        );
        expect(result.payload).toBeNull();
        expect(JSON.stringify(result)).not.toContain('Doe hearing');
      },
    );

    it('should allow admin to delete any message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await service.deleteMessage('msg-1', 'ch-1', 'user-2', true);
      expect(mockMessageRepo.update).toHaveBeenCalled();
    });

    it('should reject non-owner without permission', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        service.deleteMessage('msg-1', 'ch-1', 'user-2', false),
      ).rejects.toThrow(ForbiddenException);
    });

    describe('a Frapp Intelligence answer posted to the channel (#4713)', () => {
      const posted = {
        ...baseMessage,
        sender_id: '00000000-0000-0000-0000-000000000000',
        kind: 'ask_answer' as const,
        payload: { v: 1, asked_by: 'user-2' },
      };

      it('can be taken back by the member who posted it', async () => {
        mockMessageRepo.findById.mockResolvedValue(posted);
        mockMessageRepo.update.mockResolvedValue({
          ...posted,
          is_deleted: true,
        });

        await service.deleteMessage('msg-1', 'ch-1', 'user-2', false);
        expect(mockMessageRepo.update).toHaveBeenCalled();
      });

      it('cannot be deleted by another member', async () => {
        mockMessageRepo.findById.mockResolvedValue(posted);

        await expect(
          service.deleteMessage('msg-1', 'ch-1', 'user-3', false),
        ).rejects.toThrow(ForbiddenException);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('gives no one a Frapp row of another kind by naming them in its payload', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...posted,
          kind: 'system_audit' as const,
        });

        await expect(
          service.deleteMessage('msg-1', 'ch-1', 'user-2', false),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    // #514: the spec says "Attachments for deleted messages are removed from
    // Storage". Soft-delete alone left the objects behind, still billable and
    // still reachable by any signed URL issued before the delete.
    describe('attachment purge (#514)', () => {
      const attachment = {
        id: 'att-1',
        message_id: 'msg-1',
        channel_id: 'ch-chan-1',
        bucket: 'chat',
        storage_path: 'chapters/ch-1/chat/ch-chan-1/msg-1/minutes.pdf',
        filename: 'minutes.pdf',
        content_type: 'application/pdf',
        byte_size: 2048,
        width: null,
        height: null,
        thumbhash: null,
        preview_storage_path: null,
        duration_seconds: null,
        external_url: null,
        created_at: '2026-01-01T00:00:00.000Z',
      };
      const uploaded = attachment;

      beforeEach(() => {
        mockMessageRepo.findById.mockResolvedValue(baseMessage);
        mockMessageRepo.update.mockResolvedValue({
          ...baseMessage,
          is_deleted: true,
        });
      });

      it('deletes the message objects from Storage', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('keeps an object another message still references', async () => {
        // The Discord importer maps every reference to a deduplicated export
        // file onto one object, and the table's unique key is per message — so
        // purging blind would delete the surviving message's bytes.
        const shared = {
          ...attachment,
          id: 'att-shared',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/shared.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded, shared]);
        mockAttachmentRepo.findSharedObjects.mockResolvedValue([
          { bucket: shared.bucket, storage_path: shared.storage_path },
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockAttachmentRepo.findSharedObjects).toHaveBeenCalledWith(
          [
            { bucket: 'chat', storage_path: uploaded.storage_path },
            { bucket: 'chat-archive', storage_path: shared.storage_path },
          ],
          'msg-1',
        );
        // Only the unshared one goes, and the shared bucket is never called.
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledTimes(1);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('groups the delete per bucket', async () => {
        const archived = {
          ...attachment,
          id: 'att-2',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/old.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([
          uploaded,
          archived,
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
          'chat-archive',
          [archived.storage_path],
        );
      });

      it('still soft-deletes when Storage fails', async () => {
        // The row is the source of truth; an outage must not roll back a
        // delete the member asked for, or 500 them.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockStorageProvider.deleteFiles.mockRejectedValue(
          new Error('storage down'),
        );

        const result = await service.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockMessageRepo.update).toHaveBeenCalled();
      });

      it('keeps every object when the shared-object check fails', async () => {
        // Fail closed: an unanswerable "is this shared?" must not read as
        // "no". Keeping an orphan costs storage; guessing wrong destroys a
        // live message's file.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockAttachmentRepo.findSharedObjects.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await service.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('still soft-deletes when the attachment lookup fails', async () => {
        // This read used to sit outside the try/catch, so a transient
        // PostgREST error turned a delete that was previously a single row
        // update into a 500 with the message still visible.
        mockAttachmentRepo.findByMessage.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await service.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
      });

      it('still purges the second bucket when the first fails', async () => {
        const archived = {
          ...attachment,
          id: 'att-2',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/old.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([
          uploaded,
          archived,
        ]);
        mockStorageProvider.deleteFiles.mockImplementation(
          async (bucket: string) => {
            if (bucket === 'chat') throw new Error('chat bucket down');
          },
        );

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
          'chat-archive',
          [archived.storage_path],
        );
      });

      it('touches Storage not at all for a message with no attachments', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockAttachmentRepo.findSharedObjects).not.toHaveBeenCalled();
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      // An open report holds what it snapshotted (#2481): the sender's own
      // delete must not destroy the evidence the report exists for.
      it('keeps an object an open report holds, and still purges the rest', async () => {
        const photo = {
          ...attachment,
          id: 'att-photo',
          storage_path: 'chapters/ch-1/chat/ch-chan-1/u/photo.png',
          filename: 'photo.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded, photo]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: photo.storage_path,
            heldOpen: true,
            pendingSince: null,
          },
          // A path the message never had: ignored.
          {
            bucket: 'chat',
            storage_path: 'chapters/ch-1/chat/other.png',
            heldOpen: true,
            pendingSince: null,
          },
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).toHaveBeenCalledWith('ch-1');
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledTimes(1);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('keeps an object a claimed report holds while its removal is in flight', async () => {
        // A removal moves its report to `actioned` before it deletes the
        // message, and may withdraw the claim. A sender delete landing in
        // between must not purge the evidence of a report that reopens: the
        // hold lasts until the release, not until the status changes.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: uploaded.storage_path,
            heldOpen: false,
            pendingSince: '2026-09-30T11:59:00.000Z',
          },
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).toHaveBeenCalledWith('ch-1');
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('keeps an object held by a report on another message that reaches it', async () => {
        // #1622: two messages can point at one object. The hold is asked by
        // object, so a report on the *other* message keeps it here too.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: uploaded.storage_path,
            heldOpen: true,
          },
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('keeps every object when the report hold cannot be read', async () => {
        // Fail closed, like the shared check: an orphan costs storage, a wrong
        // "nothing is held" destroys a report's evidence.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await service.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('does not ask for report holds when every object is shared', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockAttachmentRepo.findSharedObjects.mockResolvedValue([
          { bucket: 'chat', storage_path: uploaded.storage_path },
        ]);

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).not.toHaveBeenCalled();
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('purges only after the message is flagged deleted', async () => {
        // Ordering is load-bearing: `listMessageAttachments` 404s an
        // `is_deleted` message, so once the flag lands the files are
        // unreachable whatever Storage does next. Purging first and then
        // failing the update would leave a visible message with dead
        // downloads.
        const order: string[] = [];
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockMessageRepo.update.mockImplementation(async () => {
          order.push('update');
          return { ...baseMessage, is_deleted: true };
        });
        mockStorageProvider.deleteFiles.mockImplementation(async () => {
          order.push('deleteFiles');
        });

        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(order).toEqual(['update', 'deleteFiles']);
      });
    });
  });

  // #4864: a forward is a text message in the destination, sent by the
  // forwarder, carrying a server-built copy of the original.
  describe('sendMinutesCard (#7285)', () => {
    const CARD = {
      meeting_id: 'mtg-1',
      event_id: 'evt-1',
      title: 'Chapter',
      starts_at: '2026-11-29T23:00:00.000Z',
      meeting_type: 'chapter' as const,
      other_label: null,
    };
    const send = (overrides: Record<string, unknown> = {}) =>
      service.sendMinutesCard({
        card: CARD,
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        channel_id: 'ch-chan-1',
        ...overrides,
      });

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockImplementation(async (row) => ({
        ...baseMessage,
        ...row,
        id: 'min-1',
      }));
    });

    it('posts the server’s card under the sender’s note', async () => {
      const result = await send({
        content: 'minutes are up',
        client_message_id: 'cm-1',
      });
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          sender_id: 'user-1',
          content: 'minutes are up',
          kind: 'minutes',
          client_message_id: 'cm-1',
          payload: { ...CARD, content_is_label: false },
        }),
      );
      expect(result).toMatchObject({ id: 'min-1', deduplicated: false });
    });

    it('writes the card’s one line, in the sender’s zone, when no note was typed', async () => {
      mockNotificationService.timeZoneFor.mockResolvedValueOnce(
        'America/Chicago',
      );
      await send({ content: '   ' });
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: 'Minutes · Chapter · Sunday, November 29 · Chapter meeting',
          payload: { ...CARD, content_is_label: true },
        }),
      );
    });

    it('names the day in UTC when the sender’s zone is unknown', async () => {
      await send({ card: { ...CARD, starts_at: '2026-11-30T03:00:00.000Z' } });
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: 'Minutes · Chapter · Monday, November 30 · Chapter meeting',
        }),
      );
    });

    it('holds the channel’s own rules: no card in a channel the sender can’t reach', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);
      await expect(send({ content: 'hi' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('privatizeEventCards (#8279)', () => {
    const EVENT = '11111111-2222-4333-8444-666666666666';
    const TOKEN = `https://app.frapp.live/events?event=${EVENT}`;
    const card = (payload: Record<string, unknown>, content: string) => ({
      ...baseMessage,
      id: `card-${content.length}`,
      kind: 'event',
      content,
      payload: { event_id: EVENT, name: 'Officers dinner', ...payload },
    });

    beforeEach(() => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-1' },
        { user_id: 'user-2' },
      ]);
      mockMessageRepo.update.mockImplementation(async (id, data) => ({
        ...baseMessage,
        id,
        ...data,
      }));
    });

    it('turns a card into the token, keeping the sender’s note', async () => {
      mockMessageRepo.findLiveEventCards.mockResolvedValue([
        card({ content_is_label: false }, 'Bring a jacket'),
      ] as never);
      await expect(service.privatizeEventCards('ch-1', [EVENT])).resolves.toBe(
        1,
      );
      expect(mockMessageRepo.findLiveEventCards).toHaveBeenCalledWith('ch-1', [
        EVENT,
      ]);
      expect(mockMessageRepo.update).toHaveBeenCalledWith('card-14', {
        kind: 'text',
        payload: null,
        content: `${TOKEN}\nBring a jacket`,
      });
    });

    it('drops the card’s own line, which names the event', async () => {
      mockMessageRepo.findLiveEventCards.mockResolvedValue([
        card(
          { content_is_label: true },
          '"Officers dinner" — Dec 20, 2026, 7:00 PM UTC',
        ),
      ] as never);
      await service.privatizeEventCards('ch-1', [EVENT]);
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ content: TOKEN }),
      );
    });

    it('rewrites the in-app rows for every member, naming no event', async () => {
      mockMessageRepo.findLiveEventCards.mockResolvedValue([
        card({ content_is_label: true }, 'Paul scheduled "Officers dinner"'),
      ] as never);
      await service.privatizeEventCards('ch-1', [EVENT]);
      const [, , preview, readers] =
        mockNotificationService.rewriteChatMessagePreview.mock.calls[0];
      expect(preview).not.toContain('Officers dinner');
      expect(readers).toEqual(['user-1', 'user-2']);
    });

    it('reads no members when there is no card', async () => {
      await expect(service.privatizeEventCards('ch-1', [EVENT])).resolves.toBe(
        0,
      );
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });
  });

  describe('sendRecordMention (#8187)', () => {
    const DOC = '11111111-2222-4333-8444-555555555555';
    const TOKEN = `https://app.frapp.live/documents?document=${DOC}`;
    const send = (overrides: Record<string, unknown> = {}) =>
      service.sendRecordMention({
        record: { kind: 'document', id: DOC },
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        channel_id: 'ch-chan-1',
        client_message_id: 'cm-1',
        ...overrides,
      });

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockImplementation(async (row) => ({
        ...baseMessage,
        ...row,
        id: 'doc-msg-1',
      }));
    });

    it('sends the token, then the note on its own line, as the sender’s text message', async () => {
      const result = await send({ content: 'Read before Sunday' });
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          sender_id: 'user-1',
          content: `${TOKEN}\nRead before Sunday`,
          kind: 'text',
          client_message_id: 'cm-1',
        }),
      );
      expect(result).toMatchObject({ id: 'doc-msg-1', deduplicated: false });
    });

    it('sends the token alone when no note was typed', async () => {
      await send({ content: ' \n ' });
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ content: TOKEN, kind: 'text' }),
      );
    });

    it('answers a retry with the message already sent', async () => {
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', 'cm-1'),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        id: 'doc-msg-1',
        content: TOKEN,
      });
      const result = await send();
      expect(result).toMatchObject({ id: 'doc-msg-1', deduplicated: true });
    });

    it('refuses a note too long to go with the token, writing nothing', async () => {
      await expect(send({ content: 'x'.repeat(10_000) })).rejects.toThrow(
        'That note is too long to send with the link',
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('holds the channel’s own rules', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);
      await expect(send({ content: 'hi' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('forwardMessage', () => {
    const DEST = 'ch-dest';
    const destChannel: ChatChannel = {
      ...baseChannel,
      id: DEST,
      name: 'social',
    };
    const original: ChatMessage = {
      ...baseMessage,
      id: 'orig-1',
      sender_id: 'user-author',
      content: 'grill is in my garage',
      kind: 'text',
      metadata: { attachment_count: 2 },
    };
    const channels = (dest: ChatChannel | null) =>
      mockChannelRepo.findById.mockImplementation(async (id: string) =>
        id === DEST ? dest : baseChannel,
      );
    const forward = (overrides: Record<string, unknown> = {}) =>
      service.forwardMessage({
        message_id: 'orig-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        channel_id: DEST,
        ...overrides,
      });

    beforeEach(() => {
      channels(destChannel);
      mockMessageRepo.findById.mockResolvedValue(original);
      mockMessageRepo.create.mockImplementation(async (row) => ({
        ...baseMessage,
        ...row,
        id: 'fwd-1',
      }));
      mockUserRepo.findDisplayIdentitiesByIds.mockResolvedValue([
        { id: 'user-author', display_name: 'Devin', avatar_url: null },
      ]);
    });

    it('posts the comment with a copy of the original, naming its author as they are', async () => {
      const result = await forward({
        content: 'look',
        client_message_id: 'cm-1',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          channel_id: DEST,
          sender_id: 'user-1',
          content: 'look',
          kind: 'text',
          client_message_id: 'cm-1',
          forwarded_from: {
            message_id: 'orig-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-author',
            author_name: 'Devin',
            content: 'grill is in my garage',
            gif: null,
            attachment_count: 2,
            created_at: original.created_at,
          },
        }),
      );
      expect(result).toMatchObject({ id: 'fwd-1', sender_blocked: false });
      expect(result.forwarded_from?.sender_blocked).toBe(false);
    });

    it('allows no comment at all', async () => {
      await forward();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ content: '' }),
      );
    });

    it("copies a GIF message's GIF", async () => {
      const gif = {
        provider: 'klipy',
        id: 'dance',
        title: 'Happy dance',
        url: 'https://static.klipy.com/h.webp',
        width: 498,
        height: 280,
      };
      mockMessageRepo.findById.mockResolvedValue({
        ...original,
        content: '',
        metadata: { gif },
      });

      await forward();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          forwarded_from: expect.objectContaining({
            content: '',
            gif,
            attachment_count: 0,
          }),
        }),
      );
    });

    it("resolves the comment's mentions like a send's", async () => {
      mockMemberRepo.findChapterMemberIdentities.mockResolvedValue([
        { user_id: 'user-sam', display_name: 'Sam', role_ids: [] },
      ]);
      // Sam reads the channel it lands in (#6783).
      mockRbac.getChapterMemberAccess.mockResolvedValue([
        {
          user_id: 'user-sam',
          channel_access: MEMBER_ACCESS_HOLDER,
          top_role_rank: null,
          top_tier: null,
          top_role: null,
        },
      ]);

      await forward({ content: '@Sam see this' });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: ['user-sam'] }),
      );
    });

    it('passes on the copy a forward with no comment carries, so it never nests', async () => {
      const inner = {
        message_id: 'orig-0',
        channel_id: 'ch-src',
        sender_id: 'user-author',
        author_name: 'Devin',
        content: 'first said here',
        gif: null,
        attachment_count: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      };
      mockMessageRepo.findById.mockResolvedValue({
        ...original,
        content: '',
        metadata: {},
        forwarded_from: { ...inner, sender_blocked: false },
      });

      await forward();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ forwarded_from: inner }),
      );
    });

    it('copies a forward with a comment as itself, dropping its own copy', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...original,
        content: 'my take',
        metadata: {},
        forwarded_from: {
          message_id: 'orig-0',
          channel_id: 'ch-src',
          sender_id: 'user-x',
          author_name: 'X',
          content: 'first said here',
          gif: null,
          attachment_count: 0,
          created_at: '2026-01-01T00:00:00.000Z',
        },
      });

      await forward();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          forwarded_from: expect.objectContaining({
            message_id: 'orig-1',
            content: 'my take',
            author_name: 'Devin',
          }),
        }),
      );
    });

    it.each([
      ['a deleted message', { is_deleted: true }],
      ['a card', { kind: 'poll' as const }],
      [
        'a forward of a deleted original with no comment',
        {
          content: '',
          metadata: {},
          forwarded_from: {
            message_id: 'orig-0',
            channel_id: 'ch-src',
            sender_id: null,
            author_name: null,
            content: '',
            gif: null,
            attachment_count: 0,
            created_at: '2026-01-01T00:00:00.000Z',
            deleted: true,
          },
        },
      ],
    ])('refuses %s with a 400', async (_label, overrides) => {
      mockMessageRepo.findById.mockResolvedValue({ ...original, ...overrides });

      await expect(forward()).rejects.toThrow(
        new BadRequestException("This message can't be forwarded"),
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 404 for a message the caller cannot read', async () => {
      mockMessageRepo.findById.mockResolvedValue(null);

      await expect(forward()).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    // The source is authorized as a read by the REAL ChannelAccessService: a
    // message that exists, in a channel the caller can't read, is refused with
    // the 403 every message action answers there (`assertMessageAccess`). A
    // bare `findById` in its place would forward it.
    it.each([
      [
        "someone else's DM",
        {
          type: 'DM' as const,
          name: 'dm-user-2-user-3',
          member_ids: ['user-2', 'user-3'],
        },
      ],
      [
        'a private channel the caller is not in',
        {
          type: 'PRIVATE' as const,
          name: 'exec-secrets',
          member_ids: ['user-2'],
        },
      ],
    ])('answers 403 for a message in %s', async (_label, shape) => {
      const hidden: ChatChannel = { ...baseChannel, id: 'ch-hidden', ...shape };
      mockChannelRepo.findById.mockImplementation(async (id: string) =>
        id === DEST ? destChannel : id === 'ch-hidden' ? hidden : baseChannel,
      );
      mockMessageRepo.findById.mockResolvedValue({
        ...original,
        channel_id: 'ch-hidden',
      });

      await expect(forward()).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 404 for a destination in another chapter', async () => {
      channels(null);

      await expect(forward()).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 403 for a destination the caller cannot post in', async () => {
      channels({ ...announcementsChannel, id: DEST });

      await expect(forward()).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('forwards with no name when the author read fails', async () => {
      mockUserRepo.findDisplayIdentitiesByIds.mockRejectedValue(
        new Error('pg down'),
      );

      await forward();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          forwarded_from: expect.objectContaining({ author_name: null }),
        }),
      );
    });

    it('says a retry on the same client_message_id answered the forward already made (#4875)', async () => {
      const made = { ...baseMessage, id: 'fwd-1', client_message_id: 'cm-1' };
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError(DEST, 'user-1', 'cm-1'),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue(made);

      const result = await forward({ client_message_id: 'cm-1' });

      expect(result).toMatchObject({ id: 'fwd-1', deduplicated: true });
    });

    it('says a first forward is not a retry', async () => {
      const result = await forward({ client_message_id: 'cm-1' });

      expect(result.deduplicated).toBe(false);
    });

    it('withholds the copy in its answer when the caller blocked the author', async () => {
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-author']);

      const result = await forward();

      expect(result.forwarded_from).toMatchObject({
        content: '',
        author_name: null,
        sender_blocked: true,
      });
    });
  });

  // ── Pins ─────────────────────────────────────────────────────────────

  // #3921: one flag per message; anyone may add one, only the sender, the
  // flagger or an officer may replace or remove it.
  describe('message flags', () => {
    const flagged = {
      ...baseMessage,
      flag: 'important' as const,
      flagged_by: 'user-flagger',
      flagged_at: '2026-01-02T00:00:00.000Z',
    };

    it('lets any reader flag an unflagged message, guarded on it staying unflagged', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...baseMessage, ...data }),
      );

      const result = await service.setMessageFlag(
        'msg-1',
        'ch-1',
        'user-2',
        false,
        'important',
      );

      expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
        'msg-1',
        { flag: null, flagged_by: null, requireLive: true },
        expect.objectContaining({ flag: 'important', flagged_by: 'user-2' }),
      );
      expect(result).toMatchObject({
        flag: 'important',
        flagged_by: 'user-2',
        sender_blocked: false,
      });
    });

    it('refuses a bystander replacing someone else’s flag', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);

      await expect(
        service.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'funny'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.clearMessageFlag('msg-1', 'ch-1', 'user-2', false),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it.each([
      ['the sender', 'user-1', false],
      ['whoever added it', 'user-flagger', false],
      ['an officer', 'user-officer', true],
    ])('lets %s replace the flag', async (_who, userId, isOfficer) => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...flagged, ...data }),
      );

      await service.setMessageFlag('msg-1', 'ch-1', userId, isOfficer, 'fyi');

      expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
        'msg-1',
        { flag: 'important', flagged_by: 'user-flagger', requireLive: true },
        expect.objectContaining({ flag: 'fyi', flagged_by: userId }),
      );
    });

    it('refuses a message in a channel the caller cannot read, before any write', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'important'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.clearMessageFlag('msg-1', 'ch-1', 'user-2', true),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it('masks the flagged message it answers with, for a sender the caller has blocked', async () => {
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-1']);
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...baseMessage, ...data }),
      );

      const result = await service.setMessageFlag(
        'msg-1',
        'ch-1',
        'user-2',
        false,
        'funny',
      );

      expect(result).toMatchObject({
        content: BLOCKED_MESSAGE_CONTENT,
        sender_blocked: true,
        flag: null,
      });
    });

    it('answers 409 when the flag changed between the check and the write', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.compareAndSetFlag.mockResolvedValue(null);

      await expect(
        service.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'important'),
      ).rejects.toThrow(ConflictException);
    });

    it('treats setting the flag a message already has as done, for anyone', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);

      const result = await service.setMessageFlag(
        'msg-1',
        'ch-1',
        'user-2',
        false,
        'important',
      );

      expect(result.flag).toBe('important');
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it('refuses to flag a deleted message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await expect(
        service.setMessageFlag('msg-1', 'ch-1', 'user-1', false, 'important'),
      ).rejects.toThrow(BadRequestException);
    });

    it('clears all three fields, and is a no-op on an unflagged message', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...flagged, ...data }),
      );

      await service.clearMessageFlag('msg-1', 'ch-1', 'user-flagger', false);
      expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
        'msg-1',
        { flag: 'important', flagged_by: 'user-flagger', requireLive: false },
        { flag: null, flagged_by: null, flagged_at: null },
      );

      mockMessageRepo.compareAndSetFlag.mockClear();
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      await service.clearMessageFlag('msg-1', 'ch-1', 'user-2', false);
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it('withholds a blocked flagger’s id but keeps the flag', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-flagger']);

      const result = await service.setMessageFlag(
        'msg-1',
        'ch-1',
        'user-2',
        false,
        'important',
      );

      expect(result).toMatchObject({ flag: 'important', flagged_by: null });
    });

    it('clears the flag when the message is deleted', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockMessageRepo.update.mockResolvedValue({
        ...flagged,
        is_deleted: true,
      });

      await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({
          flag: null,
          flagged_by: null,
          flagged_at: null,
        }),
      );
    });
  });

  describe('closeCard on a Find a time card (#6335)', () => {
    const card: ChatMessage = {
      ...baseMessage,
      kind: 'find_time',
      sender_id: 'user-1',
      payload: {
        title: 'Formal planning',
        duration_minutes: 60,
        options: [{ id: 'a', starts_at: '2099-01-01T19:00:00.000Z' }],
      },
    };

    it('closes it through the write that won’t erase a Schedule', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLiveAndUnscheduled.mockImplementation(
        async (_id: string, data: Partial<ChatMessage>) => ({
          ...card,
          ...data,
        }),
      );

      const closed = await service.closeCard('msg-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.updateIfLiveAndUnscheduled).toHaveBeenCalledWith(
        card.id,
        {
          payload: {
            ...card.payload,
            closed_at: expect.any(String),
            closed_by: 'user-1',
          },
        },
      );
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();
      expect(closed.payload).toMatchObject({ closed_by: 'user-1' });
    });

    it('refuses a close that lost the race to a Schedule', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLiveAndUnscheduled.mockResolvedValue(null);

      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Find a time is already closed');
    });

    it('is frozen with the Events module', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);

      await expect(
        service.closeCard(
          'msg-1',
          'ch-1',
          'user-1',
          () => Promise.resolve(false),
          { events: false },
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.updateIfLiveAndUnscheduled).not.toHaveBeenCalled();
    });
  });

  describe('closeCard (#3926 steps 2 and 3)', () => {
    const card: ChatMessage = {
      ...baseMessage,
      kind: 'signup',
      sender_id: 'user-1',
      payload: {
        title: 'Sober drivers',
        slots: [{ id: 'fri', label: 'Friday', capacity: 2 }],
      },
    };

    it('stamps closed_at and closed_by on the creator’s card, only while it is live', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLive.mockImplementation(
        async (_id: string, data: Partial<ChatMessage>) => ({
          ...card,
          ...data,
        }),
      );

      const closed = await service.closeCard('msg-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.updateIfLive).toHaveBeenCalledWith(card.id, {
        payload: {
          ...card.payload,
          closed_at: expect.any(String),
          closed_by: 'user-1',
        },
      });
      expect(closed.payload).toMatchObject({ closed_by: 'user-1' });
    });

    it('checks the caller may close in the card’s channel before anything else', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      const access = (
        service as unknown as {
          channelAccess: {
            assertChannelAccess: (...a: unknown[]) => Promise<unknown>;
          };
        }
      ).channelAccess;
      const refusal = new ForbiddenException('No access');
      const spy = jest
        .spyOn(access, 'assertChannelAccess')
        .mockRejectedValue(refusal);

      await expect(service.closeCard('msg-1', 'ch-1', 'user-1')).rejects.toBe(
        refusal,
      );
      // 'close', not 'post': a creator who lost post rights can still close.
      expect(spy).toHaveBeenCalledWith(
        card.channel_id,
        'ch-1',
        'user-1',
        'close',
      );
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('lets a channels:manage holder close someone else’s card, and nobody else', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...card,
        sender_id: 'other',
      });
      mockMessageRepo.updateIfLive.mockResolvedValue(card);

      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1', async () => false),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();

      await service.closeCard('msg-1', 'ch-1', 'user-1', async () => true);
      expect(mockMessageRepo.updateIfLive).toHaveBeenCalled();
    });

    it.each([
      [
        'a card already closed',
        { closed_at: '2026-01-01T00:00:00.000Z' },
        'Sign-ups are already closed',
      ],
      [
        'a card past its end time',
        { closes_at: '2000-01-01T00:00:00.000Z' },
        'Sign-ups are already closed',
      ],
    ])('refuses %s', async (_, extra, message) => {
      mockMessageRepo.findById.mockResolvedValue({
        ...card,
        payload: { ...card.payload, ...extra },
      });

      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(message);
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();
    });

    it('refuses a message that is not a sign-up card, and a deleted one', async () => {
      mockMessageRepo.findById.mockResolvedValue({ ...card, kind: 'poll' });
      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Message is not a sign-up, form or Find a time card');

      mockMessageRepo.findById.mockResolvedValue({ ...card, is_deleted: true });
      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Cannot close a deleted sign-up');
    });

    it('refuses when a delete lands between the read and the write', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLive.mockResolvedValue(null);

      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Cannot close a deleted sign-up');
    });

    it('closes a form card the same way, in a form’s words', async () => {
      const form: ChatMessage = {
        ...card,
        kind: 'form',
        payload: {
          title: 'Room picks',
          questions: [
            { id: 'q1', type: 'short_answer', title: 'Name', required: true },
          ],
        },
      };
      mockMessageRepo.findById.mockResolvedValue(form);
      mockMessageRepo.updateIfLive.mockImplementation(
        async (_id: string, data: Partial<ChatMessage>) => ({
          ...form,
          ...data,
        }),
      );
      const closed = await service.closeCard('msg-1', 'ch-1', 'user-1');
      expect(closed.payload).toMatchObject({ closed_by: 'user-1' });

      mockMessageRepo.findById.mockResolvedValue({
        ...form,
        payload: { ...form.payload, closed_at: '2026-01-01T00:00:00.000Z' },
      });
      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('This form is already closed');

      mockMessageRepo.findById.mockResolvedValue({ ...form, sender_id: 'x' });
      await expect(
        service.closeCard('msg-1', 'ch-1', 'user-1', async () => false),
      ).rejects.toThrow(
        'Only the form’s creator or a member who manages channels can close it',
      );
    });
  });

  describe('pinMessage', () => {
    it('should pin a message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(5);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });

      const result = await service.pinMessage('msg-1', 'ch-1', 'user-1');
      expect(result.is_pinned).toBe(true);
    });

    it('records who pinned it beside when (#6449)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(0);
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.pinMessage('msg-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
        is_pinned: true,
        pinned_at: expect.any(String),
        pinned_by: 'user-1',
      });
    });

    it('should reject pinning already pinned message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });

      await expect(
        service.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses to pin a deleted message (#1575)', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
        payload: { name: 'Standards Board — Doe hearing' },
      });

      await expect(
        service.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Cannot pin a deleted message');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('should reject pinning when at 50 limit', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(50);

      await expect(
        service.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('unpinMessage', () => {
    it('should unpin a message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_pinned: false,
      });

      const result = await service.unpinMessage('msg-1', 'ch-1', 'user-1');
      expect(result.is_pinned).toBe(false);
    });

    it('clears who pinned it with the pin (#6449)', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
        pinned_at: '2026-12-01T00:00:00.000Z',
        pinned_by: 'user-2',
      });
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.unpinMessage('msg-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
        is_pinned: false,
        pinned_at: null,
        pinned_by: null,
      });
    });

    it('answers a deleted message without the card data a pre-#1575 delete left behind', async () => {
      // A pinned card deleted before the delete cleared `payload` still holds
      // it in the row; the unpin answer must not hand it back.
      const deletedCard = {
        ...baseMessage,
        kind: 'event' as const,
        content: '[message deleted]',
        is_deleted: true,
        is_pinned: true,
        payload: { name: 'Standards Board — Doe hearing' },
      };
      mockMessageRepo.findById.mockResolvedValue(deletedCard);
      mockMessageRepo.update.mockResolvedValue({
        ...deletedCard,
        is_pinned: false,
      });

      const result = await service.unpinMessage('msg-1', 'ch-1', 'user-1');
      expect(result.payload).toBeNull();
      expect(result.is_deleted).toBe(true);
    });

    it('should reject unpinning non-pinned message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        service.unpinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // #3909: `#chapter-audit` is the chapter's record of officer changes. Its
  // entries can't be altered or erased: none is deleted, and nothing there
  // takes a new pin or flag. A pin or flag from before the channel became
  // read-only can still come off, and a member's post there from then can
  // still be deleted, as anywhere else.
  describe('a line in the audit log', () => {
    const auditLog: ChatChannel = {
      ...baseChannel,
      name: 'chapter-audit',
      is_read_only: true,
      who_can_post: [],
      is_audit_log: true,
    };
    const auditLine: ChatMessage = {
      ...baseMessage,
      sender_id: SYSTEM_SENDER_ID,
      kind: 'system_audit',
      content: 'Role updated',
      client_message_id: 'audit:row-1',
    };
    // Posted before #3909 made the channel read-only.
    const memberPost: ChatMessage = {
      ...baseMessage,
      sender_id: 'user-1',
      kind: 'text',
      content: 'posting in the audit log',
    };
    const refusal = 'The audit log is read-only';
    const reportOn = (sender: string) =>
      ReportedMessageGrant.fromOpenReport({
        id: 'report-1',
        chapter_id: 'ch-1',
        message_id: 'msg-1',
        channel_id: 'ch-chan-1',
        reported_content: 'Role updated',
        reported_sender_id: sender,
        reported_author_name: null,
        reason: 'harassment',
        details: null,
        status: 'open',
        created_at: '2026-01-01T12:05:00.000Z',
        resolved_at: null,
        resolved_by: null,
        reported_attachments: [],
      });

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(auditLog);
      mockMessageRepo.findById.mockResolvedValue(auditLine);
      mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);
    });

    describe("one of Frapp's entries", () => {
      it('refuses a delete from a channels:manage holder and writes nothing', async () => {
        await expect(
          service.deleteMessage('msg-1', 'ch-1', 'user-2', true),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses an officer removing it through a report', async () => {
        await expect(
          service.deleteReportedMessage(
            reportOn(SYSTEM_SENDER_ID),
            'ch-1',
            'user-officer',
          ),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses a new flag and a new pin', async () => {
        await expect(
          service.setMessageFlag('msg-1', 'ch-1', 'user-2', true, 'important'),
        ).rejects.toThrow(refusal);
        await expect(
          service.pinMessage('msg-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses replacing a flag it already carries', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...auditLine,
          flag: 'funny',
          flagged_by: 'user-2',
        });
        await expect(
          service.setMessageFlag('msg-1', 'ch-1', 'user-2', true, 'important'),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
      });

      it('lets a flag from before come off', async () => {
        const flagged = {
          ...auditLine,
          flag: 'important' as const,
          flagged_by: 'user-2',
        };
        mockMessageRepo.findById.mockResolvedValue(flagged);
        mockMessageRepo.compareAndSetFlag.mockResolvedValue({
          ...flagged,
          flag: null,
          flagged_by: null,
        });
        await service.clearMessageFlag('msg-1', 'ch-1', 'user-2', true);
        expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ flag: 'important' }),
          { flag: null, flagged_by: null, flagged_at: null },
        );
      });

      it('lets a pin from before come off', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...auditLine,
          is_pinned: true,
        });
        mockMessageRepo.update.mockResolvedValue({
          ...auditLine,
          is_pinned: false,
        });
        await service.unpinMessage('msg-1', 'ch-1', 'user-2');
        expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
          is_pinned: false,
          pinned_at: null,
          pinned_by: null,
        });
      });
    });

    describe("a member's post from before it was read-only", () => {
      beforeEach(() => {
        mockMessageRepo.findById.mockResolvedValue(memberPost);
        mockMessageRepo.update.mockResolvedValue({
          ...memberPost,
          is_deleted: true,
        });
      });

      it('lets its author delete it', async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
        await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('lets a channels:manage holder delete it', async () => {
        await service.deleteMessage('msg-1', 'ch-1', 'user-2', true);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('still keeps it to its author or channels:manage', async () => {
        await expect(
          service.deleteMessage('msg-1', 'ch-1', 'user-2', false),
        ).rejects.toThrow(
          'You can only delete your own messages unless you have channels:manage permission',
        );
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('lets an officer remove it through an open report', async () => {
        const removal = await service.deleteReportedMessage(
          reportOn('user-1'),
          'ch-1',
          'user-officer',
        );
        expect(removal).toEqual({
          alreadyDeleted: false,
          channelId: memberPost.channel_id,
        });
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('still refuses a new flag or pin on it', async () => {
        await expect(
          service.setMessageFlag('msg-1', 'ch-1', 'user-1', false, 'funny'),
        ).rejects.toThrow(refusal);
        await expect(
          service.pinMessage('msg-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
      });
    });

    it('still lets a member delete their own message in an archived group DM', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM',
        member_ids: ['user-1', 'user-2'],
        archived_at: '2026-01-01T00:00:00Z',
      });
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });
      await service.deleteMessage('msg-1', 'ch-1', 'user-1', false);
      expect(mockMessageRepo.update).toHaveBeenCalled();
    });
  });

  // #2311, option 1 (owner decision 2026-09-22): an OPEN report lets a
  // `channels:manage` holder remove exactly the message it names — including
  // one in a DM they are not in — and nothing else. Run over the REAL
  // ChannelAccessService wired above, so the DM predicate is the one that ships.
  describe('deleteReportedMessage (report-scoped removal)', () => {
    const OFFICER = 'user-officer';
    const dmChannel: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm',
      name: 'dm-user-1-user-2',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };
    const reportedMessage: ChatMessage = {
      ...baseMessage,
      id: 'msg-reported',
      channel_id: 'ch-dm',
      sender_id: 'user-2',
      content: 'you are worthless',
    };
    const siblingMessage: ChatMessage = {
      ...reportedMessage,
      id: 'msg-sibling',
      content: 'a message nobody reported',
    };
    const openReport: ChatMessageReportView = {
      id: 'report-1',
      chapter_id: 'ch-1',
      message_id: 'msg-reported',
      channel_id: 'chan-1',
      reported_content: 'you are worthless',
      reported_sender_id: 'user-2',
      reported_author_name: null,
      reason: 'harassment',
      details: null,
      status: 'open',
      created_at: '2026-01-01T12:05:00.000Z',
      resolved_at: null,
      resolved_by: null,
      reported_attachments: [],
    };
    const grantFor = (report: ChatMessageReportView = openReport) =>
      ReportedMessageGrant.fromOpenReport(report);

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(dmChannel);
      mockMessageRepo.findById.mockImplementation((id: string) =>
        Promise.resolve(
          id === reportedMessage.id
            ? reportedMessage
            : id === siblingMessage.id
              ? siblingMessage
              : null,
        ),
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({
        ...baseMember,
        user_id: OFFICER,
      });
      // The officer is a President: the wildcard is exactly the permission the
      // DM predicate refuses to honour, which is what makes this the hard case.
      mockRbac.getEffectivePermissions.mockResolvedValue(['*']);
      mockMessageRepo.update.mockResolvedValue({
        ...reportedMessage,
        content: '[message deleted]',
        is_deleted: true,
      });
    });

    it('removes the reported DM message through the ordinary soft delete', async () => {
      await service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockChannelRepo.findById).toHaveBeenCalledWith('ch-dm', 'ch-1');
      expect(mockMessageRepo.update).toHaveBeenCalledTimes(1);
      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-reported', {
        content: '[message deleted]',
        is_deleted: true,
        metadata: {},
        payload: null,
        flag: null,
        flagged_by: null,
        flagged_at: null,
        forwarded_from: null,
      });
      // Same tail as `deleteMessage`: the attachment purge runs, scoped to the
      // chapter.
      expect(mockAttachmentRepo.findByMessage).toHaveBeenCalledWith(
        'msg-reported',
        'ch-1',
      );
    });

    it('returns nothing from the DM to the officer but the channel id', async () => {
      // Whether it removed anything, and the channel's id so the client can
      // blank that one cached timeline — no content, no channel row, no
      // message row.
      await expect(
        service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).resolves.toEqual({ alreadyDeleted: false, channelId: 'ch-dm' });
    });

    it('does not open the thread: the officer still cannot read the DM', async () => {
      // "A report about a DM does not open the DM to officers." Only the
      // delete path accepts a grant; every read goes through the unchanged
      // predicate.
      await expect(
        service.getMessages('ch-dm', 'ch-1', OFFICER),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('does not open the sibling messages to the ordinary delete route', async () => {
      // `DELETE /v1/channels/messages/:id` for any other message in the DM is
      // still the 403 it was, wildcard or not.
      await expect(
        service.deleteMessage('msg-sibling', 'ch-1', OFFICER, true),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('answers an already-deleted message as such, writing nothing', async () => {
      // Its sender, an ordinary delete, a sibling report's removal or an
      // earlier half-finished attempt got there first. Not an error — the
      // report still has to close — but nothing is removed now, and the caller
      // is told so it does not claim a removal it did not make.
      mockMessageRepo.findById.mockResolvedValue({
        ...reportedMessage,
        content: '[message deleted]',
        is_deleted: true,
      });

      await expect(
        service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).resolves.toEqual({ alreadyDeleted: true, channelId: 'ch-dm' });
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
      expect(mockAttachmentRepo.findByMessage).not.toHaveBeenCalled();
    });

    it('404s a message that no longer exists', async () => {
      mockMessageRepo.findById.mockResolvedValue(null);

      await expect(
        service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a grant minted in another chapter', async () => {
      // The caller's active chapter and the report's chapter are sourced
      // independently; a mismatch grants nothing.
      const foreign = grantFor({ ...openReport, chapter_id: 'ch-other' });

      await expect(
        service.deleteReportedMessage(foreign, 'ch-1', OFFICER),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('404s when the message channel is not in the caller chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a caller who is not a member of the chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(ForbiddenException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('also removes a reported message in a channel (non-DM) the officer is not in', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-dm',
        type: 'PRIVATE',
        member_ids: ['user-1', 'user-2'],
      });

      await service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-reported',
        expect.objectContaining({ is_deleted: true }),
      );
    });

    it('also removes a reported message in a PUBLIC channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-dm',
      });

      await service.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockMessageRepo.update).toHaveBeenCalledTimes(1);
    });

    describe('reportedMessageState', () => {
      it('says whether the message is still there, and its channel, with no content', async () => {
        await expect(
          service.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toEqual({ channelId: 'ch-dm', isDeleted: false });
        // Chapter-scoped like every message path: the channel must resolve in
        // the chapter asked about.
        expect(mockChannelRepo.findById).toHaveBeenCalledWith('ch-dm', 'ch-1');
      });

      it('reports a soft-deleted message as deleted', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...reportedMessage,
          is_deleted: true,
        });

        await expect(
          service.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toEqual({ channelId: 'ch-dm', isDeleted: true });
      });

      it('is null for a message that no longer exists', async () => {
        mockMessageRepo.findById.mockResolvedValue(null);

        await expect(
          service.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toBeNull();
      });

      it('is null for a message whose channel is not in the chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          service.reportedMessageState('msg-reported', 'ch-other'),
        ).resolves.toBeNull();
      });

      it('writes nothing', async () => {
        await service.reportedMessageState('msg-reported', 'ch-1');
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });
    });
  });

  // spec/behavior/multi-tenancy.md treats cross-chapter access as a critical
  // security bug, and spec/behavior/chat/README.md requires every message
  // surface to authorize through the channel → chapter → membership lookup.
  // These paths previously mutated straight off a message UUID.
  describe('cross-chapter message mutations', () => {
    // The message resolves, but its channel does not exist in the caller's
    // active chapter — assertMessageAccess normalizes that to a 404 so a
    // caller cannot probe for message ids in other chapters.
    const messageInAnotherChapter = () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockChannelRepo.findById.mockResolvedValue(null);
    };

    it('refuses to edit a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        service.editMessage('msg-1', 'ch-other', 'user-1', 'Hacked'),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to delete a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        service.deleteMessage('msg-1', 'ch-other', 'user-1', true),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to pin a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        service.pinMessage('msg-1', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to unpin a message from another chapter', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        service.unpinMessage('msg-1', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });
  });

  // ── Read Receipts ────────────────────────────────────────────────────

  describe('markMessageUnread (#3723)', () => {
    beforeEach(() => {
      mockReadReceiptRepo.upsert.mockImplementation(
        async (channelId, userId, lastReadAt) => ({
          id: 'rr-1',
          channel_id: channelId,
          user_id: userId,
          last_read_at: lastReadAt,
          hidden_at: null,
          updated_at: lastReadAt,
        }),
      );
    });

    it("moves the caller's cursor in the message's channel to just before it", async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        created_at: '2026-11-13T18:00:00.500Z',
      });

      const receipt = await service.markMessageUnread(
        'msg-1',
        'ch-1',
        'user-1',
      );

      expect(mockReadReceiptRepo.upsert).toHaveBeenCalledWith(
        baseMessage.channel_id,
        'user-1',
        '2026-11-13T18:00:00.499Z',
      );
      expect(receipt.last_read_at < '2026-11-13T18:00:00.500Z').toBe(true);
      // Mark unread clears nothing: the notifications stay as they are.
      expect(
        mockNotificationService.markChatChannelNotificationsRead,
      ).not.toHaveBeenCalled();
    });

    it('refuses a thread reply, which never counts in its channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        thread_root_id: 'root-1',
      });

      await expect(
        service.markMessageUnread('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(mockReadReceiptRepo.upsert).not.toHaveBeenCalled();
    });

    it('refuses a deleted message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await expect(
        service.markMessageUnread('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(mockReadReceiptRepo.upsert).not.toHaveBeenCalled();
    });
  });

  describe('markChannelRead', () => {
    it('should upsert read receipt', async () => {
      mockReadReceiptRepo.upsert.mockResolvedValue({
        id: 'rr-1',
        channel_id: 'ch-chan-1',
        user_id: 'user-1',
        last_read_at: '2026-01-01T12:00:00.000Z',
        hidden_at: null,
        updated_at: '2026-01-01T12:00:00.000Z',
      });

      const result = await service.markChannelRead(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );
      expect(result.channel_id).toBe('ch-chan-1');
    });

    it('clears the chat notifications the read covers, through the receipt instant (#3788)', async () => {
      mockReadReceiptRepo.upsert.mockImplementation(
        async (channelId, userId, lastReadAt) => ({
          id: 'rr-1',
          channel_id: channelId,
          user_id: userId,
          last_read_at: lastReadAt,
          hidden_at: null,
          updated_at: lastReadAt,
        }),
      );

      const result = await service.markChannelRead(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

      expect(
        mockNotificationService.markChatChannelNotificationsRead,
      ).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
        result.last_read_at,
      );
    });

    it('still returns the receipt when clearing the notifications fails', async () => {
      mockReadReceiptRepo.upsert.mockResolvedValue({
        id: 'rr-1',
        channel_id: 'ch-chan-1',
        user_id: 'user-1',
        last_read_at: '2026-01-01T12:00:00.000Z',
        hidden_at: null,
        updated_at: '2026-01-01T12:00:00.000Z',
      });
      mockNotificationService.markChatChannelNotificationsRead.mockRejectedValueOnce(
        new Error('db down'),
      );

      const result = await service.markChannelRead(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

      expect(result.channel_id).toBe('ch-chan-1');
    });

    describe('previous (#6081)', () => {
      const receipt = {
        id: 'rr-1',
        channel_id: 'ch-chan-1',
        user_id: 'user-1',
        last_read_at: '2026-01-01T12:00:00.000Z',
        hidden_at: null,
        updated_at: '2026-01-01T12:00:00.000Z',
      };
      const before = {
        channel_id: 'ch-chan-1',
        unread_count: 4,
        mention_count: 0,
        last_read_at: '2026-01-01T09:00:00.000Z',
        first_unread_at: '2026-01-01T10:00:00.000Z',
      };

      it('answers with the counts the stamp replaced, read before it lands', async () => {
        const order: string[] = [];
        mockReadReceiptRepo.getUnreadCount.mockImplementation(async () => {
          order.push('read');
          return before;
        });
        mockReadReceiptRepo.upsert.mockImplementation(async () => {
          order.push('stamp');
          return receipt;
        });

        const result = await service.markChannelRead(
          'ch-chan-1',
          'ch-1',
          'user-1',
          { previous: true },
        );

        expect(order).toEqual(['read', 'stamp']);
        expect(mockReadReceiptRepo.getUnreadCount).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
          'ch-chan-1',
        );
        expect(result).toEqual({ ...receipt, previous: before });
      });

      it('costs the stamps that do not ask nothing', async () => {
        mockReadReceiptRepo.upsert.mockResolvedValue(receipt);

        const result = await service.markChannelRead(
          'ch-chan-1',
          'ch-1',
          'user-1',
        );

        expect(mockReadReceiptRepo.getUnreadCount).not.toHaveBeenCalled();
        expect(result).not.toHaveProperty('previous');
      });

      it('still stamps when the read fails, answering null', async () => {
        mockReadReceiptRepo.getUnreadCount.mockRejectedValueOnce(
          new Error('db down'),
        );
        mockReadReceiptRepo.upsert.mockResolvedValue(receipt);

        const result = await service.markChannelRead(
          'ch-chan-1',
          'ch-1',
          'user-1',
          { previous: true },
        );

        expect(mockReadReceiptRepo.upsert).toHaveBeenCalled();
        expect(result).toEqual({ ...receipt, previous: null });
      });

      it('reads nothing for a channel the caller cannot open', async () => {
        jest
          .spyOn(service as never, 'assertChannelAccess' as never)
          .mockRejectedValueOnce(new Error('forbidden') as never);

        await expect(
          service.markChannelRead('ch-chan-1', 'ch-1', 'user-1', {
            previous: true,
          }),
        ).rejects.toThrow('forbidden');
        expect(mockReadReceiptRepo.getUnreadCount).not.toHaveBeenCalled();
      });
    });

    it('leaves the notifications alone when the receipt fails', async () => {
      mockReadReceiptRepo.upsert.mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.markChannelRead('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('db down');
      expect(
        mockNotificationService.markChatChannelNotificationsRead,
      ).not.toHaveBeenCalled();
    });
  });

  // ── File Upload ─────────────────────────────────────────────────────

  /**
   * Minting an upload URL and sending a message are the same authorization
   * question, so for any channel and any caller the two must reach the same
   * verdict. Each row asserts both halves of that: the verdict itself, and that
   * mint and send arrived at it together.
   *
   * Both halves earn their place. Pinning only the verdict would miss the two
   * drifting apart in a direction the table did not anticipate; asserting only
   * that they agree would pass if someone loosened both at once, which is how
   * #2186 would come back. Note the table guards over-tightening as much as
   * under-tightening — the DM, private, and role-gated rows fail if the mint
   * starts refusing callers `sendMessage` still accepts.
   */
  describe('mint and send agree', () => {
    type Verdict = 'allowed' | 'denied';

    /**
     * Scores only the channel-access 403 as a denial. `sendMessage` can throw
     * `ForbiddenException` for a second, unrelated reason (`SERVER_ONLY_KINDS`)
     * that the mint has no counterpart for, so treating every 403 as an
     * authorization answer would let two different refusals read as agreement.
     * Anything else — a 404, a validation error, a mock left unprimed — is a
     * broken test rather than a verdict, and rethrowing surfaces it as one.
     */
    // An archived channel's refusal is the same denial in its own words
    // (#5388), for a member who can still read it.
    const CHANNEL_ACCESS_DENIED = new Set([
      'You do not have access to this channel',
      ARCHIVED_CHANNEL_REFUSAL,
    ]);

    const verdictOf = async (
      call: () => Promise<unknown>,
    ): Promise<Verdict> => {
      try {
        await call();
        return 'allowed';
      } catch (error) {
        if (
          error instanceof ForbiddenException &&
          CHANNEL_ACCESS_DENIED.has(error.message)
        ) {
          return 'denied';
        }
        throw error;
      }
    };

    const cases: {
      name: string;
      channel: Partial<ChatChannel>;
      holder?: ChannelAccessHolder;
      expected: Verdict;
    }[] = [
      {
        name: 'an ordinary member in a public channel',
        channel: {},
        expected: 'allowed',
      },
      {
        name: 'a participant in a private channel',
        channel: { type: 'PRIVATE', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: 'a non-participant in a private channel',
        channel: { type: 'PRIVATE', member_ids: ['user-2'] },
        expected: 'denied',
      },
      {
        name: 'a participant in a DM',
        channel: { type: 'DM', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: 'a participant in a group DM',
        channel: { type: 'GROUP_DM', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: "a member left off a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        expected: 'denied',
      },
      {
        name: "an officer on a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: holderOf(OFFICERS),
        expected: 'allowed',
      },
      {
        name: 'the President in a channel with a who-can-post list',
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: WILDCARD,
        expected: 'allowed',
      },
      {
        name: 'a member in an archived channel',
        channel: { archived_at: '2026-01-02T00:00:00.000Z' },
        expected: 'denied',
      },
      {
        // With a who-can-post list, so the wildcard actually reaches the
        // predicate and the row proves `*` does not beat the archive freeze.
        name: 'the President in an archived channel (no override exists)',
        channel: {
          is_read_only: true,
          who_can_post: [OFFICERS],
          archived_at: '2026-01-02T00:00:00.000Z',
        },
        holder: WILDCARD,
        expected: 'denied',
      },
      {
        name: "a member left off a channel's who-can-see list",
        channel: { type: 'ROLE_GATED', who_can_see: [OFFICERS] },
        expected: 'denied',
      },
      {
        name: "a member on a channel's who-can-see list",
        channel: { type: 'ROLE_GATED', who_can_see: [OFFICERS] },
        holder: holderOf(OFFICERS),
        expected: 'allowed',
      },
      {
        // No alumni rule since 2026-11-30: the channel's lists decide.
        name: 'an alumni member in an open channel',
        channel: {},
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member in a private channel they belong to',
        channel: { type: 'PRIVATE', member_ids: ['user-1', 'user-2'] },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: "an alumni member left off a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: ALUMNUS,
        expected: 'denied',
      },
      {
        name: 'an alumni member in a DM',
        channel: { type: 'DM', member_ids: ['user-1', 'user-2'] },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member in the alumni channel',
        channel: {
          type: 'ROLE_GATED',
          who_can_see: [OFFICERS, `role:${ALUMNI_ROLE}`],
        },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member who is also President',
        channel: {},
        holder: { ...ALUMNUS, wildcard: true },
        expected: 'allowed',
      },
    ];

    it.each(cases)('agrees on $name', async ({ channel, holder, expected }) => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        ...channel,
      });
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder ?? MEMBER_ACCESS_HOLDER,
      );
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://storage.example.com/signed-url',
      );
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const mint = await verdictOf(() =>
        attachments.requestChatUploadUrl(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'photo.png',
          'image/png',
        ),
      );
      const send = await verdictOf(() =>
        service.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      );

      expect({ mint, send }).toEqual({ mint: expected, send: expected });
    });
  });

  // ── Notification triggers ──────────────────────────────────────────
  //
  // None. `sendMessage` pushes nothing itself: the chat push worker is the only
  // chat push path (#2771), and its DM, announcement, mute and block cases are
  // proven in `chat-push-worker.service.spec.ts`. `ChatService` no longer
  // injects `NotificationService` at all, and `chat-read-surface-ledger.spec.ts`
  // fails if a notify call reappears in this file.

  describe('getLatestMessages', () => {
    const latest = (channelId: string) => ({
      channel_id: channelId,
      message_id: `m-${channelId}`,
      sender_id: 'user-2',
      author_name: null,
      content: 'see you at 6',
      kind: 'text',
      payload: null,
      attachment_count: 0,
      created_at: '2026-11-06T18:00:00Z',
      forwarded_from: null,
      has_gif: false,
      read_status: null,
    });

    it('drops channels the caller cannot read, and DMs they hid', async () => {
      // A preview says far more than a count about a conversation between two
      // other members, so this filter carries the same weight as the unread one.
      const theirs: ChatChannel = {
        ...baseChannel,
        id: 'private-not-mine',
        type: 'PRIVATE',
        member_ids: ['someone-else', 'another'],
      };
      const hiddenDm: ChatChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        theirs,
        hiddenDm,
      ]);
      mockMessageRepo.findLatestPerChannel.mockResolvedValue([
        latest(baseChannel.id),
        latest(theirs.id),
        latest(hiddenDm.id),
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
        new Set([hiddenDm.id]),
      );

      await expect(
        service.getLatestMessages('ch-1', 'user-1'),
      ).resolves.toEqual([latest(baseChannel.id)]);
      expect(mockMessageRepo.findLatestPerChannel).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
      );
    });

    it('answers an empty list without an access lookup when no channel has a message', async () => {
      mockMessageRepo.findLatestPerChannel.mockResolvedValue([]);

      await expect(
        service.getLatestMessages('ch-1', 'user-1'),
      ).resolves.toEqual([]);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
    });
  });

  describe('getUnreadCounts', () => {
    const PRIVATE_OTHERS: ChatChannel = {
      ...baseChannel,
      id: 'private-not-mine',
      name: 'their-dm',
      type: 'PRIVATE',
      member_ids: ['someone-else', 'another'],
    };

    it('drops channels the caller cannot read', async () => {
      // The RPC answers for every channel in the chapter on purpose, so this
      // filter is the only thing standing between a member and the knowledge
      // that two other members have an active private conversation. An unread
      // count alone is enough to leak that.
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        PRIVATE_OTHERS,
      ]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 3,
          mention_count: 1,
          last_read_at: null,
          first_unread_at: null,
        },
        {
          channel_id: PRIVATE_OTHERS.id,
          unread_count: 9,
          mention_count: 4,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      const result = await service.getUnreadCounts('ch-1', 'user-1');

      expect(result).toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 3,
          mention_count: 1,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    // #2303: a hidden DM has no row on screen, so its count would light the
    // app badge with nothing to clear it from — the blocked-sender case above
    // all, since a blocked member's post never brings the thread back.
    it('drops a DM the caller has hidden', async () => {
      const dm: ChatChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel, dm]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 1,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
        {
          channel_id: dm.id,
          unread_count: 3,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
        new Set([dm.id]),
      );

      await expect(service.getUnreadCounts('ch-1', 'user-1')).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 1,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('keeps every count when the hidden lookup fails', async () => {
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 2,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockRejectedValue(
        new Error('down'),
      );

      await expect(service.getUnreadCounts('ch-1', 'user-1')).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 2,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('keeps a readable channel with nothing unread rather than dropping it', async () => {
      // The list needs a row per channel to render; a zero is a real answer.
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 0,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      await expect(service.getUnreadCounts('ch-1', 'user-1')).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 0,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('does not consult the access filter when the RPC returns nothing', async () => {
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([]);

      await expect(service.getUnreadCounts('ch-1', 'user-1')).resolves.toEqual(
        [],
      );
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('returns nothing for a non-member rather than the whole chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 5,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      await expect(service.getUnreadCounts('ch-1', 'ghost')).resolves.toEqual(
        [],
      );
    });
  });

  describe('sendMessage — mention resolution', () => {
    const roster = [
      { user_id: 'user-1', display_name: 'Sender One', role_ids: ['r-member'] },
      {
        user_id: 'user-2',
        display_name: 'Jane Doe',
        role_ids: ['r-member', 'r-officers'],
      },
      { user_id: 'user-3', display_name: 'Janet Roe', role_ids: ['r-member'] },
    ];

    function seedRoster() {
      mockMemberRepo.findChapterMemberIdentities.mockResolvedValue(roster);
    }

    /** Who `RbacService` says is in the chapter, each holding `members:view`. */
    function seedAccess(userIds: readonly string[]) {
      mockRbac.getChapterMemberAccess.mockResolvedValue(
        userIds.map((user_id) => ({
          user_id,
          channel_access: MEMBER_ACCESS_HOLDER,
          top_role_rank: null,
          top_tier: null,
          top_role: null,
        })),
      );
    }

    // Everyone on the roster reads the public channel these send in; the
    // #6783 cases below narrow it.
    beforeEach(() => seedAccess(roster.map((member) => member.user_id)));

    describe("a mention of a member who can't read the channel (#6783)", () => {
      // Jane (user-2) is the only Officer, and isn't in this private channel.
      const privateChannel: ChatChannel = {
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-1', 'user-3'],
      };

      beforeEach(() => {
        seedRoster();
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      async function send(content: string) {
        await service.sendMessage({
          channel_id: privateChannel.id,
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content,
        });
        return mockMessageRepo.create.mock.calls.at(-1)?.[0];
      }

      it('is not stored, so the name stays plain text', async () => {
        const row = await send('hey @janedoe and @Janet');
        expect(row?.mentions).toEqual(['user-3']);
        expect(row?.content).toBe('hey @janedoe and @Janet');
      });

      it("reaches only a role's holders who can read it", async () => {
        expect((await send('@Officers meeting'))?.mentions).toEqual([]);
      });

      it('still resolves the name chapter-wide, so @Jan stays ambiguous', async () => {
        // Jane can't read it, but `@jan` must not fall to Janet for that.
        expect((await send('@jan hi'))?.mentions).toEqual([]);
      });

      it('keeps the chapter-wide mentions when the readers read fails', async () => {
        mockRbac.getChapterMemberAccess.mockRejectedValue(new Error('db down'));
        expect((await send('hey @janedoe'))?.mentions).toEqual(['user-2']);
      });

      it('is narrowed on an edit too', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          channel_id: privateChannel.id,
          sender_id: 'user-1',
          mentions: [],
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage('msg-1', 'ch-1', 'user-1', '@janedoe @Janet');
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: ['user-3'] }),
        );
      });
    });

    const role = (
      id: string,
      name: string,
      extra: Partial<{
        system_key: string | null;
        display_order: number;
        mentionable: boolean;
      }> = {},
    ) => ({
      id,
      chapter_id: 'ch-1',
      name,
      system_key: null,
      permissions: [],
      is_system: false,
      display_order: 1,
      color: null,
      mentionable: true,
      created_at: '2026-11-06T00:00:00Z',
      ...extra,
    });

    describe('role mentions (2026-11-06)', () => {
      beforeEach(() => {
        seedRoster();
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
          // The Everyone role (#4191): pinged as @everyone, off by default.
          role('r-member', 'Everyone', {
            system_key: 'EVERYONE',
            display_order: 9,
            mentionable: false,
          }),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      async function send(content: string, senderId = 'user-1') {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: senderId,
          content,
        });
        return mockMessageRepo.create.mock.calls.at(-1)?.[0]?.mentions;
      }

      it('expands a role to everyone holding it', async () => {
        await expect(send('@Officers meeting at 8')).resolves.toEqual([
          'user-2',
        ]);
        // A role whose switch is on never needs the sender's permissions.
        expect(mockRbac.getEffectivePermissions).not.toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('lets a member ping nobody through a role an officer switched off', async () => {
        mockRbac.getEffectivePermissions.mockResolvedValue(['members:view']);
        await expect(send('@everyone read this')).resolves.toEqual([]);
        expect(mockRbac.getEffectivePermissions).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('lets an officer ping a role that is switched off', async () => {
        mockRbac.getEffectivePermissions.mockResolvedValue(['channels:manage']);
        await expect(send('@everyone read this')).resolves.toEqual([
          'user-1',
          'user-2',
          'user-3',
        ]);
      });

      it('lets anyone ping a role whose switch is on, however big', async () => {
        // On by default (owner, 2026-11-06): a role everyone holds included.
        mockRbac.findByChapter.mockResolvedValue([
          role('r-member', 'Brothers'),
        ]);
        await expect(send('@Brothers hi')).resolves.toEqual([
          'user-1',
          'user-2',
          'user-3',
        ]);
        expect(mockRbac.getEffectivePermissions).not.toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('re-resolves a role mention on edit as the editor', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage('msg-1', 'ch-1', 'user-1', 'cc @Officers');
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: ['user-2'] }),
        );
      });
    });

    describe('role picks (#7612)', () => {
      beforeEach(() => {
        seedRoster();
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
          role('r-member', 'Everyone', {
            system_key: 'EVERYONE',
            display_order: 9,
            mentionable: false,
          }),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const officersPick = {
        kind: 'role',
        id: 'r-officers',
        label: 'Officers',
      };

      it('stores the role a typed name reached, by id, beside the mentions', async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Officers meeting at 8',
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it("drops a client's metadata copy and stores only what the server reached", async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            role_picks: [{ kind: 'role', id: 'r-member', label: 'Jane Doe' }],
          },
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.metadata).not.toHaveProperty('role_picks');
        expect(stored?.mentions).toEqual(['user-2']);
      });

      it('stores no pick for a role the sender may not ping', async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@everyone hi',
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.mentions).toEqual([]);
        expect(stored?.metadata).not.toHaveProperty('role_picks');
      });

      it('gives an old message picks on an edit only for the roles its new body names', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: 'meeting at 8',
          mentions: [],
          metadata: {},
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);

        await service.editMessage('msg-1', 'ch-1', 'user-1', 'meeting at 9');
        expect(
          mockMessageRepo.update.mock.calls.at(-1)?.[1],
        ).not.toHaveProperty('metadata');

        await service.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('keeps the stored pick through an edit after the role was renamed', async () => {
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Executive Board'),
        ]);
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('keeps the stored pick through an edit whose roles read fails', async () => {
        mockRbac.findByChapter.mockRejectedValue(new Error('roles down'));
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('drops the stored picks when an edit takes the role out, keeping other metadata', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick], other: 1 },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage('msg-1', 'ch-1', 'user-1', 'meeting');
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: [], metadata: { other: 1 } }),
        );
      });
    });

    it('resolves a mention server-side and stores users.id', async () => {
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe can you cover?',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: ['user-2'] }),
      );
    });

    it('stores no mention when the token is ambiguous', async () => {
      // "jan" prefixes both Jane and Janet. Guessing would notify the wrong
      // member, and mentions override a per-channel mute — so it fails closed.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: '@jan you around?',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    describe('picked mentions (#3835)', () => {
      // "Jane Smith" left after the sender's picker loaded the roster; the
      // only Jane left is Jane Doe (user-2).
      const departed = { user_id: 'user-9', label: 'Jane Smith' };

      beforeEach(() => {
        seedRoster();
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('reads a picked member who left as nobody, not as the Jane still here', async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Jane Smith can you cover?',
        });
        // An old client, with no pick: the first word reaches Jane Doe.
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({ mentions: ['user-2'] }),
        );

        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Jane Smith can you cover?',
          mention_picks: [departed],
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: [],
            metadata: expect.objectContaining({ mention_picks: [departed] }),
          }),
        );
      });

      it('stores only the picks the body writes, never a client metadata copy', async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            mention_picks: [{ user_id: 'user-3', label: 'Jane Doe' }],
          },
          mention_picks: [
            { user_id: 'user-2', label: 'Jane Doe' },
            { user_id: 'user-3', label: 'Janet Roe' },
          ],
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: {
              mention_picks: [{ user_id: 'user-2', label: 'Jane Doe' }],
            },
          }),
        );
      });

      it('keeps the stored picks through an edit from a client that sends none', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          content: '@Jane Smith can you cover?',
          mentions: [],
          metadata: { mention_picks: [departed] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);

        await service.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Jane Smith can you cover Friday?',
        );
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: [],
            metadata: { mention_picks: [departed] },
          }),
        );

        // Edited out, the pick goes with it; a pick made in the edit lands.
        mockMessageRepo.update.mockClear();
        await service.editMessage('msg-1', 'ch-1', 'user-1', 'ask @Janet Roe', [
          { user_id: 'user-3', label: 'Janet Roe' },
        ]);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-3'],
            metadata: {
              mention_picks: [{ user_id: 'user-3', label: 'Janet Roe' }],
            },
          }),
        );
      });

      it('drops a client metadata copy of the picks even when it sends none of its own', async () => {
        await service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            mention_picks: [{ user_id: 'user-3', label: 'Jane Doe' }],
          },
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.metadata).not.toHaveProperty('mention_picks');
        expect(stored?.mentions).toEqual(['user-2']);
      });

      it('lets an edit re-pick a label, replacing the stored pick for it', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          content: '@Jane Doe hi',
          mentions: ['user-2'],
          metadata: {
            mention_picks: [{ user_id: 'user-2', label: 'Jane Doe' }],
          },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        // Someone else now holds the name; the sender picked them instead.
        mockMemberRepo.findChapterMemberIdentities.mockResolvedValue([
          ...roster,
          { user_id: 'user-4', display_name: 'Jane Doe', role_ids: [] },
        ]);
        seedAccess(['user-1', 'user-2', 'user-3', 'user-4']);

        await service.editMessage('msg-1', 'ch-1', 'user-1', '@Jane Doe hi!', [
          { user_id: 'user-4', label: 'Jane Doe' },
        ]);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-4'],
            metadata: {
              mention_picks: [{ user_id: 'user-4', label: 'Jane Doe' }],
            },
          }),
        );
      });

      it('leaves metadata alone on an edit with no picks either side', async () => {
        mockMessageRepo.findById.mockResolvedValue(baseMessage);
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage('msg-1', 'ch-1', 'user-1', 'plain edit');
        expect(
          mockMessageRepo.update.mock.calls.at(-1)?.[1],
        ).not.toHaveProperty('metadata');
      });
    });

    it('never trusts a client-supplied mention list', async () => {
      // The whole point of resolving server-side: a forged list would let any
      // member push to any other member in a channel they had muted.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'no mentions here',
        metadata: { mentions: ['user-2', 'user-3'] },
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('skips the roster lookup entirely when the body has no @', async () => {
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'plain message',
      });

      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('re-resolves mentions on edit', async () => {
      // Without this the stored list describes text that no longer exists:
      // editing someone in never counts toward their badge, and editing them
      // out leaves a mention of a message that no longer names them.
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.editMessage('msg-1', 'ch-1', 'user-1', 'now with @janedoe');

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: ['user-2'] }),
      );
    });

    it('clears mentions when an edit removes them', async () => {
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.editMessage('msg-1', 'ch-1', 'user-1', 'never mind');

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: [] }),
      );
    });

    // #3844: a reply pings the author it quotes, as an @mention does.
    describe('a reply counts as a mention of the quoted author', () => {
      const quoted = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
        ...baseMessage,
        id: 'msg-quoted',
        sender_id: 'user-2',
        ...overrides,
      });
      const reply = (content = 'agreed') =>
        service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content,
          reply_to_id: 'msg-quoted',
        });
      const stored = () =>
        mockMessageRepo.create.mock.calls.at(-1)?.[0]?.mentions;
      // The reply being edited, and what the quoted message reads as now.
      const editReply = async (
        previousMentions: string[],
        quotedNow: ChatMessage | Error,
        content = 'agreed, edited',
      ) => {
        mockMessageRepo.findById.mockImplementation((id: string) =>
          id === 'msg-quoted'
            ? quotedNow instanceof Error
              ? Promise.reject(quotedNow)
              : Promise.resolve(quotedNow)
            : Promise.resolve({
                ...baseMessage,
                reply_to_id: 'msg-quoted',
                mentions: previousMentions,
              }),
        );
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await service.editMessage('msg-1', 'ch-1', 'user-1', content);
        return mockMessageRepo.update.mock.calls.at(-1)?.[1]?.mentions;
      };

      beforeEach(() => {
        seedRoster();
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('adds the quoted author to mentions', async () => {
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply();
        expect(stored()).toEqual(['user-2']);
      });

      it('lists the author once when the reply also @mentions them', async () => {
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply('@janedoe agreed');
        expect(stored()).toEqual(['user-2']);
      });

      it.each([
        ['a reply to yourself', { sender_id: 'user-1' }],
        ['a row with no linked member', { sender_id: null }],
        ['a system row', { sender_id: SYSTEM_SENDER_ID }],
        ['a deleted message', { is_deleted: true }],
      ] as Array<[string, Partial<ChatMessage>]>)(
        'pings nobody for %s',
        async (_label, overrides) => {
          mockMessageRepo.findById.mockResolvedValue(quoted(overrides));
          await reply();
          expect(stored()).toEqual([]);
        },
      );

      it('pings through a block, as a typed @mention does', async () => {
        // Dropping the author would show the replier `mentions: []` where
        // every other reply shows the author: a "who blocked me" oracle.
        // Delivery applies blocks instead (push worker, unread counts).
        mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-2']);
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply();
        expect(stored()).toEqual(['user-2']);
      });

      it('keeps the ping through an edit', async () => {
        await expect(editReply(['user-2'], quoted())).resolves.toEqual([
          'user-2',
        ]);
      });

      it('keeps it even after the quoted message is deleted', async () => {
        await expect(
          editReply(['user-2'], quoted({ is_deleted: true })),
        ).resolves.toEqual(['user-2']);
      });

      it('does not add a ping the send never stored', async () => {
        await expect(editReply([], quoted())).resolves.toEqual([]);
      });

      it('keeps the stored mentions when the quoted message cannot be read', async () => {
        await expect(
          editReply(['user-2'], new Error('pg down')),
        ).resolves.toEqual(['user-2']);
      });

      it('still drops a body mention the edit removed', async () => {
        await expect(
          editReply(['user-3', 'user-2'], quoted(), 'never mind'),
        ).resolves.toEqual(['user-2']);
      });
    });

    it('still sends when the directory lookup fails', async () => {
      // Losing a highlight is acceptable; losing the message is not.
      mockMemberRepo.findChapterMemberIdentities.mockRejectedValue(
        new Error('directory down'),
      );
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await expect(
        service.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hey @janedoe',
        }),
      ).resolves.toBeDefined();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    // ── #986: the roster fetch is no longer paid per `@` ──────────────────

    it.each([
      ['an email address', 'ping me at paul@example.com'],
      ['a bare @ in prose', 'email me @ noon'],
      ['a leading-@ handle with no letter', 'weird @123 token'],
    ])('issues no roster query for %s', async (_label, content) => {
      // The old gate was `content.includes('@')`, so each of these bought a
      // full chapter roster fetch — plus a second query for every user row —
      // on the send hot path. None of them can resolve to a member.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content,
      });

      expect(mockMemberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('resolves a mention in exactly one query', async () => {
      // AC #2. Pinned as a count, not just a shape: the regression this guards
      // is someone reintroducing a roster-then-hydrate pair, which resolves the
      // same mentions and would pass every other test in this block.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe can you cover?',
      });

      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledTimes(
        1,
      );
      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledWith(
        'ch-1',
      );
      // The wide roster read is gone from this path entirely.
      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('scopes candidates to the sending chapter', async () => {
      // AC #3. The chapter predicate lives in the repository join now, so the
      // guarantee this pins is that the service still passes the *sending*
      // chapter and never a wider set — a member must not be able to mention
      // someone outside their chapter, since a mention overrides a mute.
      mockMemberRepo.findChapterMemberIdentities.mockResolvedValue([]);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await service.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe',
      });

      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledWith(
        'ch-1',
      );
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('issues no roster query when an edit removes the last mention', async () => {
      // The edit path re-resolves against the new body, so it inherits the same
      // early return. The new body deliberately still contains an `@` — under
      // the old `content.includes('@')` gate this edit bought a full roster
      // fetch, so a body without one would let this pass either way.
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await service.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'never mind, reach me @ 5pm',
      );

      expect(mockMemberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: [] }),
      );
    });
  });
});

describe('tombstoneMetadata (#2878)', () => {
  it('keeps only the import id on an imported row', () => {
    expect(
      tombstoneMetadata({
        kind: 'imported',
        metadata: { discord_import_id: 'imp-1', attachment_count: 3 },
      }),
    ).toEqual({ discord_import_id: 'imp-1' });
  });

  it('wipes everything on any other row, even one carrying the key', () => {
    expect(
      tombstoneMetadata({
        kind: 'text',
        metadata: { discord_import_id: 'imp-1', poll: true },
      }),
    ).toEqual({});
  });

  it('keeps nothing when the imported row has no string import id', () => {
    expect(tombstoneMetadata({ kind: 'imported', metadata: {} })).toEqual({});
    expect(
      tombstoneMetadata({
        kind: 'imported',
        metadata: { discord_import_id: 7 },
      }),
    ).toEqual({});
  });
});
