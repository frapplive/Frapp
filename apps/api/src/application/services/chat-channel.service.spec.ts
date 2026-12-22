import {
  canAccessChannel,
  MEMBER_ACCESS_HOLDER,
} from '#domain/utils/channel-access';
import {
  baseChannel,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type { ChatChannel } from '#domain/entities/chat.entity';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatChannelService', () => {
  let attachments: ChatServiceFixture['attachments'];
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockScheduledRepo: ChatServiceFixture['mockScheduledRepo'];
  let mockStorageProvider: ChatServiceFixture['mockStorageProvider'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockChannelCache: ChatServiceFixture['mockChannelCache'];
  let mockRoleRepo: ChatServiceFixture['mockRoleRepo'];
  let mockTierRepo: ChatServiceFixture['mockTierRepo'];
  let mockCategoryRepo: ChatServiceFixture['mockCategoryRepo'];
  let chatChannels: ChatServiceFixture['chatChannels'];

  beforeEach(async () => {
    ({
      attachments,
      mockChannelRepo,
      mockScheduledRepo,
      mockStorageProvider,
      mockMemberRepo,
      mockChannelCache,
      mockRoleRepo,
      mockTierRepo,
      mockCategoryRepo,
      chatChannels,
    } = await createChatServiceFixture());
  });

  // A role and a tier of chapter `ch-1`, as a who-can-see or who-can-post
  // list names them (#3722).
  const EXEC_ROLE = '00000000-0000-4000-8000-00000000e0e0';
  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;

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

      const result = await chatChannels.createChannel(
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

      await chatChannels.createChannel(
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

      await chatChannels.createChannel(
        { chapter_id: 'ch-1', name: 'random', type: 'PUBLIC' },
        'u-creator',
      );

      expect(mockChannelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ display_locked: false }),
      );
    });

    it('should reject DM/GROUP_DM through createChannel', async () => {
      await expect(
        chatChannels.createChannel(
          {
            chapter_id: 'ch-1',
            name: 'dm',
            type: 'DM',
          },
          'u-creator',
        ),
      ).rejects.toThrow(InvalidInputError);
    });

    // A channel only some can see needs a list of who: ROLE_GATED with no
    // who-can-see list, or an empty one, would be a channel nobody but the
    // President can open.
    it.each([undefined, []])(
      'should reject a ROLE_GATED channel with who_can_see %p',
      async (whoCanSee) => {
        await expect(
          chatChannels.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'exec-board',
              type: 'ROLE_GATED',
              who_can_see: whoCanSee,
            },
            'u-creator',
          ),
        ).rejects.toThrow(InvalidInputError);

        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      },
    );

    // #1008: `member_ids` NULL makes a PRIVATE channel unreadable by everyone
    // including its creator, with no repair path — `updateChannel` cannot write
    // the column. The row is only reachable from the create response's id.
    it('should seed a PRIVATE channel with its creator', async () => {
      mockChannelRepo.create.mockResolvedValue(baseChannel);

      await chatChannels.createChannel(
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

      const created = await chatChannels.createChannel(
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

      const created = await chatChannels.createChannel(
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

        await chatChannels.createChannel(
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

        await chatChannels.createChannel(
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

        await chatChannels.createChannel(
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

        await chatChannels.createChannel(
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
          chatChannels.createChannel(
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
          chatChannels.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'secret',
              type: 'PRIVATE',
              who_can_see: [`role:${EXEC_ROLE}`],
            },
            'u-creator',
          ),
        ).rejects.toThrow(InvalidInputError);
      });

      // A page left open across the deploy still sends the old fields.
      it.each([
        { required_permissions: ['roles:manage'] },
        { is_read_only: true },
      ])('refuses an old page that sends %p', async (legacy) => {
        await expect(
          chatChannels.createChannel(
            { chapter_id: 'ch-1', name: 'x', type: 'PUBLIC', ...legacy },
            'u-creator',
          ),
        ).rejects.toThrow('Reload the page');
        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      });

      it("accepts an old page's create that changes nothing about access", async () => {
        mockChannelRepo.create.mockResolvedValue(baseChannel);

        await chatChannels.createChannel(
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

      await chatChannels.updateChannel('chan-1', 'ch-1', { name: 'renamed' });

      expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
        name: 'renamed',
      });
    });

    describe('who can see and post (#3722)', () => {
      it('writes a list sent and keeps the other', async () => {
        withChapterRolesAndTiers();
        mockChannelRepo.findById.mockResolvedValue(roleGated);
        mockChannelRepo.update.mockResolvedValue(roleGated);

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          who_can_see: null,
        });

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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          who_can_post: null,
        });
        expect(mockChannelRepo.update).toHaveBeenCalledWith('chan-1', 'ch-1', {
          who_can_post: null,
          is_read_only: false,
        });

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', {
            who_can_post: [`role:${EXEC_ROLE}`],
          }),
        ).rejects.toThrow(InvalidInputError);
      });

      it('refuses an empty list', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', { who_can_see: [] }),
        ).rejects.toThrow(
          'Pick at least one tier, role, class or person who can see it, or choose everyone',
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          category_id: 'cat-2',
        });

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
          chatChannels.updateChannel('chan-1', 'ch-1', {
            category_id: 'cat-other-chapter',
          }),
        ).rejects.toThrow(NotFoundError);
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
          chatChannels.createChannel(
            {
              chapter_id: 'ch-1',
              name: 'budget',
              type: 'PUBLIC',
              category_id: 'cat-other-chapter',
            },
            'u-creator',
          ),
        ).rejects.toThrow(NotFoundError);
        expect(mockChannelRepo.create).not.toHaveBeenCalled();
      });

      it('refuses matching with no category, or with lists sent too', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', {
            match_category_access: true,
          }),
        ).rejects.toThrow("This channel isn't in a category");
        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', {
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
            chatChannels.updateChannel('chan-1', 'ch-1', { who_can_see: null }),
          ).rejects.toThrow(InvalidInputError);
          expect(mockChannelRepo.update).not.toHaveBeenCalled();
        },
      );

      it('refuses an old page that sends required_permissions', async () => {
        mockChannelRepo.findById.mockResolvedValue(roleGated);

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', {
            required_permissions: ['roles:manage'],
          }),
        ).rejects.toThrow('Reload the page');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('refuses an old page that flips read-only, and ignores one that repeats it', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', { is_read_only: true }),
        ).rejects.toThrow('Reload the page');

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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
          chatChannels.updateChannel('chan-1', 'ch-1', input),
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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
            chatChannels.updateChannel('chan-1', 'ch-1', {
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
          chatChannels.updateChannel('chan-1', 'ch-1', { is_read_only: false }),
        ).rejects.toThrow('The audit log channel is always read-only');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('refuses a rename', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', { name: 'officer-log' }),
        ).rejects.toThrow("The audit log channel can't be renamed");
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });

      it('still saves its description, and a save that repeats its name and read-only', async () => {
        mockChannelRepo.findById.mockResolvedValue(auditLog);
        mockChannelRepo.update.mockResolvedValue(auditLog);

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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
          chatChannels.updateChannel('chan-1', 'ch-1', { who_can_post: null }),
        ).rejects.toThrow('Everyone sees the audit log channel');
        expect(mockChannelRepo.update).not.toHaveBeenCalled();
      });
    });

    describe('default_notification_level (#2771)', () => {
      it('passes an officer-set default through, and evicts the push cache', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockResolvedValue(baseChannel);
        await chatChannels.updateChannel('chan-1', 'ch-1', {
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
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
            chatChannels.updateChannel('chan-1', 'ch-1', {
              default_notification_level: 'off',
            }),
          ).rejects.toThrow(InvalidInputError);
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

        const result = await chatChannels.updateChannel('chan-1', 'ch-1', {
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

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          is_default: true,
        });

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
          chatChannels.updateChannel('chan-1', 'ch-1', {
            who_can_see: [],
            is_default: true,
          }),
        ).rejects.toThrow(InvalidInputError);
        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('never moves the default when the plain update fails', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockChannelRepo.update.mockRejectedValue(new Error('name taken'));

        await expect(
          chatChannels.updateChannel('chan-1', 'ch-1', {
            name: 'general',
            is_default: true,
          }),
        ).rejects.toThrow('name taken');
        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('leaves the default alone when this channel already holds it', async () => {
        mockChannelRepo.findById.mockResolvedValue(asDefault);

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          is_default: true,
        });

        expect(mockChannelRepo.setDefault).not.toHaveBeenCalled();
      });

      it('unsets it with a plain update', async () => {
        mockChannelRepo.findById.mockResolvedValue(asDefault);
        mockChannelRepo.update.mockResolvedValue(baseChannel);

        await chatChannels.updateChannel('chan-1', 'ch-1', {
          is_default: false,
        });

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
            chatChannels.updateChannel('chan-1', 'ch-1', { is_default: true }),
          ).rejects.toThrow(InvalidInputError);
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

      await chatChannels.updateChannel('chan-1', 'ch-1', { category_id: null });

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

      await chatChannels.updateChannel('chan-1', 'ch-1', { who_can_see: null });

      expect(mockChannelCache.invalidate).toHaveBeenCalledWith('chan-1');
    });

    it('does not evict the cache when the update is rejected', async () => {
      mockChannelRepo.findById.mockResolvedValue(roleGated);

      await expect(
        chatChannels.updateChannel('chan-1', 'ch-1', { who_can_see: [] }),
      ).rejects.toThrow(InvalidInputError);

      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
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

        const result = await chatChannels.addPrivateChannelMember(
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
          chatChannels.addPrivateChannelMember('ch-chan-1', 'ch-1', 'outsider'),
        ).rejects.toThrow(InvalidInputError);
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
            chatChannels.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
          ).rejects.toThrow(InvalidInputError);
          expect(
            mockChannelRepo.addPrivateChannelMember,
          ).not.toHaveBeenCalled();
        },
      );

      it('answers 404 for a channel in another chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          chatChannels.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(NotFoundError);
        expect(mockChannelRepo.addPrivateChannelMember).not.toHaveBeenCalled();
      });

      it('answers 404 when the channel is deleted between the check and the write', async () => {
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockChannelRepo.addPrivateChannelMember.mockResolvedValue(null);

        await expect(
          chatChannels.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(NotFoundError);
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
          chatChannels.addPrivateChannelMember('ch-chan-1', 'ch-1', 'user-1'),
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

        const result = await chatChannels.removePrivateChannelMember(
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
          chatChannels.removePrivateChannelMember(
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
          chatChannels.removePrivateChannelMember(
            'ch-chan-1',
            'ch-1',
            'user-1',
          ),
        ).rejects.toThrow(ConflictError);
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      });

      it('answers 404 when the channel is deleted between the check and the write', async () => {
        mockChannelRepo.findById
          .mockResolvedValueOnce(privateChannel)
          .mockResolvedValueOnce(null);
        mockChannelRepo.removePrivateChannelMember.mockResolvedValue(null);

        await expect(
          chatChannels.removePrivateChannelMember(
            'ch-chan-1',
            'ch-1',
            'user-1',
          ),
        ).rejects.toThrow(NotFoundError);
      });

      it('refuses a Group DM, whose membership changes only by leaving', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...privateChannel,
          type: 'GROUP_DM',
          member_ids: ['user-1', 'user-2', 'user-3'],
        });

        await expect(
          chatChannels.removePrivateChannelMember(
            'ch-chan-1',
            'ch-1',
            'user-2',
          ),
        ).rejects.toThrow(InvalidInputError);
        expect(
          mockChannelRepo.removePrivateChannelMember,
        ).not.toHaveBeenCalled();
      });

      it('answers 404 for a channel in another chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          chatChannels.removePrivateChannelMember(
            'ch-chan-1',
            'ch-1',
            'user-1',
          ),
        ).rejects.toThrow(NotFoundError);
      });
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

      const result = await chatChannels.setDisplayLock(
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

      await chatChannels.setDisplayLock(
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
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-member',
          false,
          true,
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses everyone but channels:manage on a channel with no recorded creator', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);

      await expect(
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-member',
          false,
          false,
        ),
      ).rejects.toThrow(NotAllowedError);
    });

    it.each(['DM', 'GROUP_DM'] as const)('refuses a %s', async (type) => {
      mockChannelRepo.findById.mockResolvedValue({ ...baseChannel, type });

      await expect(
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-officer',
          true,
          true,
        ),
      ).rejects.toThrow(InvalidInputError);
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
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-creator',
          false,
          true,
        ),
      ).rejects.toThrow(NotAllowedError);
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

      await chatChannels.setDisplayLock(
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
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-member',
          false,
          true,
        ),
      ).rejects.toThrow(NotAllowedError);
    });

    it('writes nothing when the lock is already in that state', async () => {
      const locked = { ...created, display_locked: true };
      mockChannelRepo.findById.mockResolvedValue(locked);

      await expect(
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-creator',
          false,
          true,
        ),
      ).resolves.toEqual(locked);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('answers 404 for a channel outside the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatChannels.setDisplayLock(
          'ch-chan-1',
          'ch-1',
          'u-officer',
          true,
          true,
        ),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('deleteChannel', () => {
    it('should delete existing channel', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.delete.mockResolvedValue();

      await chatChannels.deleteChannel('ch-chan-1', 'ch-1');
      expect(mockChannelRepo.delete).toHaveBeenCalledWith('ch-chan-1', 'ch-1');
    });

    it('refuses deleting the audit log (#3909)', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        name: 'chapter-audit',
        is_read_only: true,
        is_audit_log: true,
      });

      await expect(
        chatChannels.deleteChannel('ch-chan-1', 'ch-1'),
      ).rejects.toThrow("The audit log channel can't be deleted");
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
          chatChannels.deleteChannel('ch-chan-1', 'ch-1'),
        ).rejects.toThrow("A DM or group DM can't be deleted");
        expect(mockChannelRepo.delete).not.toHaveBeenCalled();
        expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
      },
    );

    it('should throw if channel not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);
      await expect(
        chatChannels.deleteChannel('ch-chan-x', 'ch-1'),
      ).rejects.toThrow(NotFoundError);
    });

    // #988: a deleted channel's row must not outlive it in the push worker's
    // cache, the same as an updated one.
    it('evicts the push worker channel cache on delete', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockChannelRepo.delete.mockResolvedValue();

      await chatChannels.deleteChannel('ch-chan-1', 'ch-1');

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

      await chatChannels.deleteChannel('ch-chan-1', 'ch-1');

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

      await expect(
        chatChannels.deleteChannel('ch-chan-1', 'ch-1'),
      ).rejects.toThrow('down');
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

      await expect(
        chatChannels.deleteChannel('ch-chan-1', 'ch-1'),
      ).rejects.toThrow('db');
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('does not evict the cache when the channel is not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatChannels.deleteChannel('ch-chan-x', 'ch-1'),
      ).rejects.toThrow(NotFoundError);

      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });
  });
});
