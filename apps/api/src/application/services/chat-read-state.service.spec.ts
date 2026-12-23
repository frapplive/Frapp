import {
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import { InvalidInputError } from '#domain/errors/domain-error';

describe('ChatReadStateService', () => {
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockReadReceiptRepo: ChatServiceFixture['mockReadReceiptRepo'];
  let mockNotificationService: ChatServiceFixture['mockNotificationService'];
  let chatReadState: ChatServiceFixture['chatReadState'];
  let channelAccess: ChatServiceFixture['channelAccess'];

  beforeEach(async () => {
    ({
      mockMessageRepo,
      mockReadReceiptRepo,
      mockNotificationService,
      chatReadState,
      channelAccess,
    } = await createChatServiceFixture());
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

      const receipt = await chatReadState.markMessageUnread(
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
        chatReadState.markMessageUnread('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
      expect(mockReadReceiptRepo.upsert).not.toHaveBeenCalled();
    });

    it('refuses a deleted message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await expect(
        chatReadState.markMessageUnread('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(InvalidInputError);
      expect(mockReadReceiptRepo.upsert).not.toHaveBeenCalled();
    });
  });

  describe('markChannelRead', () => {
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
    const read = {
      receipt,
      previous: null,
      previousError: null,
      clearError: null,
    };

    it('stamps, clears and counts in one call, at the present instant', async () => {
      mockReadReceiptRepo.markRead.mockResolvedValue(read);
      const from = Date.now();

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1'),
      ).resolves.toEqual(receipt);

      expect(mockReadReceiptRepo.markRead).toHaveBeenCalledTimes(1);
      expect(mockReadReceiptRepo.markRead).toHaveBeenCalledWith({
        channelId: 'ch-chan-1',
        chapterId: 'ch-1',
        userId: 'user-1',
        readAt: expect.any(String),
        withPrevious: false,
      });
      const { readAt } = mockReadReceiptRepo.markRead.mock.calls[0][0];
      expect(Date.parse(readAt)).toBeGreaterThanOrEqual(from);
      expect(Date.parse(readAt)).toBeLessThanOrEqual(Date.now());
      // The same call cleared the notifications (#3788).
      expect(
        mockNotificationService.markChatChannelNotificationsRead,
      ).not.toHaveBeenCalled();
    });

    it('answers with the counts the stamp replaced when asked (#6081)', async () => {
      mockReadReceiptRepo.markRead.mockResolvedValue({
        ...read,
        previous: before,
      });

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1', {
          previous: true,
        }),
      ).resolves.toEqual({ ...receipt, previous: before });
      expect(mockReadReceiptRepo.markRead).toHaveBeenCalledWith(
        expect.objectContaining({ withPrevious: true }),
      );
    });

    it('answers a null `previous`, and says so, when only the counts failed', async () => {
      mockReadReceiptRepo.markRead.mockResolvedValue({
        ...read,
        previousError: 'db down',
      });
      const warn = jest
        .spyOn(chatReadState['logger'], 'warn')
        .mockReturnValue();

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1', {
          previous: true,
        }),
      ).resolves.toEqual({ ...receipt, previous: null });
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('still answers the receipt, and says so, when only the clear failed', async () => {
      mockReadReceiptRepo.markRead.mockResolvedValue({
        ...read,
        clearError: 'db down',
      });
      const warn = jest
        .spyOn(chatReadState['logger'], 'warn')
        .mockReturnValue();

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1'),
      ).resolves.toEqual(receipt);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('touches nothing for a channel the caller cannot open', async () => {
      jest
        .spyOn(channelAccess, 'assertChannelAccess')
        .mockRejectedValueOnce(new Error('forbidden'));

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1', {
          previous: true,
        }),
      ).rejects.toThrow('forbidden');
      expect(mockReadReceiptRepo.markRead).not.toHaveBeenCalled();
    });

    it('fails when the receipt could not be stamped', async () => {
      mockReadReceiptRepo.markRead.mockRejectedValueOnce(new Error('db down'));

      await expect(
        chatReadState.markChannelRead('ch-chan-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('db down');
    });
  });
});
