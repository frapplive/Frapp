import {
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import { BLOCKED_MESSAGE_CONTENT } from './chat-block-mask';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatMarkService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockChatBlocks: ChatServiceFixture['mockChatBlocks'];
  let chatEdits: ChatServiceFixture['chatEdits'];
  let chatMarks: ChatServiceFixture['chatMarks'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockChatBlocks,
      chatEdits,
      chatMarks,
    } = await createChatServiceFixture());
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

      const result = await chatMarks.setMessageFlag(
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
        chatMarks.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'funny'),
      ).rejects.toThrow(NotAllowedError);
      await expect(
        chatMarks.clearMessageFlag('msg-1', 'ch-1', 'user-2', false),
      ).rejects.toThrow(NotAllowedError);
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

      await chatMarks.setMessageFlag('msg-1', 'ch-1', userId, isOfficer, 'fyi');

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
        chatMarks.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'important'),
      ).rejects.toThrow(NotFoundError);
      await expect(
        chatMarks.clearMessageFlag('msg-1', 'ch-1', 'user-2', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it('masks the flagged message it answers with, for a sender the caller has blocked', async () => {
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-1']);
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...baseMessage, ...data }),
      );

      const result = await chatMarks.setMessageFlag(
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
        chatMarks.setMessageFlag('msg-1', 'ch-1', 'user-2', false, 'important'),
      ).rejects.toThrow(ConflictError);
    });

    it('treats setting the flag a message already has as done, for anyone', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);

      const result = await chatMarks.setMessageFlag(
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
        chatMarks.setMessageFlag('msg-1', 'ch-1', 'user-1', false, 'important'),
      ).rejects.toThrow(InvalidInputError);
    });

    it('clears all three fields, and is a no-op on an unflagged message', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockMessageRepo.compareAndSetFlag.mockImplementation(
        async (_id, _expected, data) => ({ ...flagged, ...data }),
      );

      await chatMarks.clearMessageFlag('msg-1', 'ch-1', 'user-flagger', false);
      expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
        'msg-1',
        { flag: 'important', flagged_by: 'user-flagger', requireLive: false },
        { flag: null, flagged_by: null, flagged_at: null },
      );

      mockMessageRepo.compareAndSetFlag.mockClear();
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      await chatMarks.clearMessageFlag('msg-1', 'ch-1', 'user-2', false);
      expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
    });

    it('withholds a blocked flagger’s id but keeps the flag', async () => {
      mockMessageRepo.findById.mockResolvedValue(flagged);
      mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-flagger']);

      const result = await chatMarks.setMessageFlag(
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

      await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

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

  describe('pinMessage', () => {
    it('should pin a message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(5);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });

      const result = await chatMarks.pinMessage('msg-1', 'ch-1', 'user-1');
      expect(result.is_pinned).toBe(true);
    });

    it('records who pinned it beside when (#6449)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(0);
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await chatMarks.pinMessage('msg-1', 'ch-1', 'user-1');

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
        chatMarks.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
    });

    it('refuses to pin a deleted message (#1575)', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
        payload: { name: 'Standards Board — Doe hearing' },
      });

      await expect(
        chatMarks.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Cannot pin a deleted message');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('should reject pinning when at 50 limit', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.countPinnedByChannel.mockResolvedValue(50);

      await expect(
        chatMarks.pinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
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

      const result = await chatMarks.unpinMessage('msg-1', 'ch-1', 'user-1');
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

      await chatMarks.unpinMessage('msg-1', 'ch-1', 'user-1');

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

      const result = await chatMarks.unpinMessage('msg-1', 'ch-1', 'user-1');
      expect(result.payload).toBeNull();
      expect(result.is_deleted).toBe(true);
    });

    it('should reject unpinning non-pinned message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        chatMarks.unpinMessage('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
    });
  });
});
