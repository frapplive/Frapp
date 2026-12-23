import { MEMBER_ACCESS_HOLDER } from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import { ChatMessageDuplicateError } from '#domain/repositories/chat.repository.interface';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatForwardService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockChatBlocks: ChatServiceFixture['mockChatBlocks'];
  let mockUserRepo: ChatServiceFixture['mockUserRepo'];
  let chatForwards: ChatServiceFixture['chatForwards'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockMemberRepo,
      mockRbac,
      mockChatBlocks,
      mockUserRepo,
      chatForwards,
    } = await createChatServiceFixture());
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
      chatForwards.forwardMessage({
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
        new InvalidInputError("This message can't be forwarded"),
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 404 for a message the caller cannot read', async () => {
      mockMessageRepo.findById.mockResolvedValue(null);

      await expect(forward()).rejects.toThrow(NotFoundError);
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

      await expect(forward()).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 404 for a destination in another chapter', async () => {
      channels(null);

      await expect(forward()).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('answers 403 for a destination the caller cannot post in', async () => {
      channels({
        ...baseChannel,
        name: 'announcements',
        is_read_only: true,
        who_can_post: ['tier:00000000-0000-4000-8000-0000000071e1'],
        id: DEST,
      });

      await expect(forward()).rejects.toThrow(NotAllowedError);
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
});
