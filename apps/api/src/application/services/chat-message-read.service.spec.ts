import { CHAT_SINCE_NOT_FOUND_CODE } from '@repo/validation';
import {
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import { ChatMessageCursorNotFoundError } from '#domain/repositories/chat.repository.interface';
import { BLOCKED_MESSAGE_CONTENT } from './chat-block-mask';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatMessageReadService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockChatBlocks: ChatServiceFixture['mockChatBlocks'];
  let chatMessageReads: ChatServiceFixture['chatMessageReads'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockMemberRepo,
      mockRbac,
      mockChatBlocks,
      chatMessageReads,
    } = await createChatServiceFixture());
  });

  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;
  const holderOf = (...entries: string[]): ChannelAccessHolder => ({
    ...MEMBER_ACCESS_HOLDER,
    entries: new Set(entries),
  });

  // ── Messages ─────────────────────────────────────────────────────────

  describe('getMessages', () => {
    it('should return messages without pagination options', async () => {
      const messages = [baseMessage];
      mockMessageRepo.findByChannel.mockResolvedValue(messages);

      const result = await chatMessageReads.getMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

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
      const result = await chatMessageReads.getMessages(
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
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1', {
          before: '2026-02-30T00:00:00Z',
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('passes a since cursor through to the repository', async () => {
      mockMessageRepo.findByChannel.mockResolvedValue([]);

      await chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1', {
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

      const refusal = await chatMessageReads
        .getMessages('ch-chan-1', 'ch-1', 'user-1', { since: 'msg-purged' })
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(NotFoundError);
      expect((refusal as NotFoundError).getResponse()).toEqual(
        expect.objectContaining({ code: CHAT_SINCE_NOT_FOUND_CODE }),
      );
    });

    it('rethrows any other repository failure as it is', async () => {
      const failure = new Error('connection reset');
      mockMessageRepo.findByChannel.mockRejectedValue(failure);

      await expect(
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1', {
          since: 'm1',
        }),
      ).rejects.toBe(failure);
    });

    it('clamps an oversized limit before the repository', async () => {
      mockMessageRepo.findByChannel.mockResolvedValue([]);

      await chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1', {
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

      const result = await chatMessageReads.getMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );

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

      await chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1');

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
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1'),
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

      const result = await chatMessageReads.getPinnedMessages(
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

      const result = await chatMessageReads.getPinnedMessages(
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
        chatMessageReads.getPinnedMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('pg down');
    });

    it('should reject reads when the channel is in another chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatMessageReads.getMessages('ch-chan-x', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('should reject reads from a non-member', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'outsider'),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('should reject reads from a non-participant of a private channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-2'],
      });

      await expect(
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotAllowedError);
    });

    it('should allow reads of a channel whose who-can-see list names the caller', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'ROLE_GATED',
        who_can_see: [OFFICERS],
      });
      mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
      mockMessageRepo.findByChannel.mockResolvedValue([baseMessage]);

      const result = await chatMessageReads.getMessages(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );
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
        chatMessageReads.getMessages('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotAllowedError);
    });
  });
});
