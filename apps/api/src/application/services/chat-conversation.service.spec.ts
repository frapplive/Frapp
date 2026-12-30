import { isUnnamedGroupDmName } from '@repo/validation';
import {
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMember,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type { ChatChannel } from '#domain/entities/chat.entity';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatConversationService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockReadReceiptRepo: ChatServiceFixture['mockReadReceiptRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockChannelCache: ChatServiceFixture['mockChannelCache'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockNotificationService: ChatServiceFixture['mockNotificationService'];
  let chatChannelLists: ChatServiceFixture['chatChannelLists'];
  let chatConversations: ChatServiceFixture['chatConversations'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockReadReceiptRepo,
      mockMemberRepo,
      mockChannelCache,
      mockRbac,
      mockNotificationService,
      chatChannelLists,
      chatConversations,
    } = await createChatServiceFixture());
  });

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

  describe('getOrCreateDm', () => {
    it('should return existing DM if found', async () => {
      const dmChannel = {
        ...baseChannel,
        type: 'DM' as const,
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findDm.mockResolvedValue(dmChannel);

      const result = await chatConversations.getOrCreateDm({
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

      const result = await chatConversations.getOrCreateDm({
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

      await chatConversations.getOrCreateDm(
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
        chatConversations.getOrCreateDm(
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

      await chatConversations.getOrCreateDm({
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

      await chatConversations.getOrCreateDm(
        { chapter_id: 'ch-1', member_ids: ['user-1', 'user-2'] },
        'user-1',
      );

      expect(mockReadReceiptRepo.unhideChannel).not.toHaveBeenCalled();
    });

    it('should reject DM with wrong member count', async () => {
      await expect(
        chatConversations.getOrCreateDm({
          chapter_id: 'ch-1',
          member_ids: ['user-1'],
        }),
      ).rejects.toThrow(InvalidInputError);
    });

    it('refuses a DM with yourself and creates nothing', async () => {
      await expect(
        chatConversations.getOrCreateDm(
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
          chatConversations.getOrCreateDm(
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

        await chatConversations.getOrCreateDm(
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

      const refusal = await chatConversations
        .getOrCreateDm(
          { chapter_id: 'ch-1', member_ids: ['user-1', 'user-elsewhere'] },
          'user-1',
        )
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(NotFoundError);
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
        chatConversations.getOrCreateDm(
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

      const result = await chatConversations.createGroupDm('ch-1', [
        'user-1',
        'user-2',
        'user-3',
      ]);
      expect(result.type).toBe('GROUP_DM');
    });

    it('should reject group DM exceeding 10 members', async () => {
      const memberIds = Array.from({ length: 11 }, (_, i) => `user-${i}`);
      await expect(
        chatConversations.createGroupDm('ch-1', memberIds),
      ).rejects.toThrow(InvalidInputError);
    });

    it('checks every member against the chapter', async () => {
      mockChannelRepo.create.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM' as const,
      });

      await chatConversations.createGroupDm('ch-1', [
        'user-1',
        'user-2',
        'user-3',
      ]);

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

      await chatConversations.createGroupDm('ch-1', [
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
        chatConversations.createGroupDm('ch-1', [me, me.toUpperCase()]),
      ).rejects.toThrow('Group DMs require 2 to 10 members');
      expect(mockChannelRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a group with anyone outside the chapter and creates nothing', async () => {
      mockMemberRepo.findByUserAndChapter.mockImplementation(
        async (userId: string) => (userId === 'user-3' ? null : baseMember),
      );

      await expect(
        chatConversations.createGroupDm('ch-1', ['user-1', 'user-2', 'user-3']),
      ).rejects.toThrow(NotFoundError);
      expect(mockChannelRepo.create).not.toHaveBeenCalled();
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

      const result = await chatConversations.nameGroupConversation(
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

      const result = await chatConversations.nameGroupConversation(
        'ch-chan-1',
        'ch-1',
        'user-1',
        null,
      );

      // The one rule every reader uses (`@repo/validation`).
      expect(isUnnamedGroupDmName(result.name ?? '')).toBe(true);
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
        chatConversations.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'Mine',
        ),
      ).rejects.toThrow(NotAllowedError);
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
        chatConversations.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'Ours',
        ),
      ).rejects.toThrow(NotAllowedError);
    });

    it('refuses an archived group, which is frozen to every write', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-1'],
        archived_at: '2026-12-01T00:00:00.000Z',
      });

      await expect(
        chatConversations.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'Solo',
        ),
      ).rejects.toThrow(InvalidInputError);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a name that reads as the internal "no name", which no screen would show', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);

      await expect(
        chatConversations.nameGroupConversation(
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

      const result = await chatConversations.nameGroupConversation(
        'ch-chan-1',
        'ch-1',
        'user-1',
        'Rush',
      );
      mockChannelRepo.findById.mockResolvedValue({ ...groupDm, name: 'Rush' });

      expect(result).toEqual(
        await chatChannelLists.getChannel('ch-chan-1', 'ch-1', 'user-1'),
      );
    });

    it('answers a channel in another chapter as not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatConversations.nameGroupConversation(
          'ch-chan-x',
          'ch-other',
          'user-1',
          'X',
        ),
      ).rejects.toThrow(NotFoundError);
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a one-to-one', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      });

      await expect(
        chatConversations.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'Us',
        ),
      ).rejects.toThrow('Only a group conversation can be named');
      expect(mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a chapter channel, which an officer renames through its settings', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel); // PUBLIC

      await expect(
        chatConversations.nameGroupConversation(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'general',
        ),
      ).rejects.toThrow(InvalidInputError);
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

      await chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1');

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
        chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    it('rejects a Group DM the caller is not a member of', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await expect(
        chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotAllowedError);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    it('rejects a channel in another chapter as not found', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatConversations.leaveChannel('ch-chan-x', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
    });

    // The RPC matching zero rows (lost a race with a concurrent delete/type
    // change between the `assertChannelAccess` check and the RPC call) must
    // not be reported as success.
    it('surfaces a not-found if the RPC matches no row', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.leaveGroupDm.mockResolvedValue(null);

      await expect(
        chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockChannelCache.invalidate).not.toHaveBeenCalled();
    });

    it('evicts the push worker channel cache on leave', async () => {
      mockChannelRepo.findById.mockResolvedValue(groupDm);
      mockChannelRepo.leaveGroupDm.mockResolvedValue({
        ...groupDm,
        member_ids: ['user-2', 'user-3'],
      });

      await chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1');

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

        await chatConversations.leaveChannel('ch-dm', 'ch-1', 'user-1');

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

        await chatConversations.leaveChannel('ch-dm', 'ch-1', 'user-1');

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

        await chatConversations.leaveChannel('ch-dm', 'ch-1', 'user-1');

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
          chatConversations.leaveChannel('ch-dm', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotAllowedError);
        expect(mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
      });

      it('surfaces a not-found if the RPC matches no row', async () => {
        mockChannelRepo.findById.mockResolvedValue(dm);
        mockReadReceiptRepo.hideDirectMessage.mockResolvedValue(null);

        await expect(
          chatConversations.leaveChannel('ch-dm', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundError);
      });
    });

    it('rejects a PRIVATE channel the caller is in', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-1'],
      });

      await expect(
        chatConversations.leaveChannel('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
      expect(mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
      expect(mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
    });
  });
});
