import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChatLinkPreviewService } from './chat-link-preview.service';

const CARD = {
  url: 'https://example.com/a',
  title: 'A good read',
  site_name: null,
  description: null,
  has_image: true,
};

const message = (overrides: Record<string, unknown> = {}) => ({
  id: 'm1',
  channel_id: 'c1',
  sender_id: 'sender',
  content: 'https://example.com/a',
  is_deleted: false,
  link_preview: CARD,
  metadata: {},
  created_at: '2026-11-30T12:00:00.000Z',
  ...overrides,
});

function build() {
  const previews = {
    remove: jest.fn().mockResolvedValue(true),
    findImages: jest.fn().mockResolvedValue([]),
  };
  const messageRepo = {
    findById: jest.fn().mockResolvedValue(message({ link_preview: null })),
  };
  const storage = {
    getSignedDownloadUrls: jest.fn(async (_bucket: string, paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, `signed:${p}`])),
    ),
  };
  const channelAccess = {
    assertMessageAccess: jest.fn().mockResolvedValue(message()),
    assertChannelAccess: jest.fn().mockResolvedValue({ id: 'c1' }),
  };
  const chatBlocks = {
    listBlockedUserIds: jest.fn().mockResolvedValue([]),
  };
  const service = new ChatLinkPreviewService(
    previews as never,
    messageRepo as never,
    storage as never,
    channelAccess as never,
    chatBlocks as never,
  );
  return { service, previews, messageRepo, storage, channelAccess, chatBlocks };
}

describe('ChatLinkPreviewService (#4806)', () => {
  describe('remove', () => {
    it('lets the sender remove the card and answers the row after', async () => {
      const { service, previews } = build();
      const after = await service.remove('m1', 'chapter', 'sender');
      expect(previews.remove).toHaveBeenCalledWith('chapter', 'm1');
      expect(after.link_preview).toBeNull();
    });

    it('masks the row it answers with against the caller’s block list', async () => {
      const { service, messageRepo, chatBlocks } = build();
      chatBlocks.listBlockedUserIds.mockResolvedValue(['bob']);
      messageRepo.findById.mockResolvedValue(
        message({
          link_preview: null,
          thread_last_reply: {
            id: 'r1',
            sender_id: 'bob',
            content: 'from bob',
            created_at: '2026-11-30T12:00:00.000Z',
          },
        }),
      );
      const after = await service.remove('m1', 'chapter', 'sender');
      expect(chatBlocks.listBlockedUserIds).toHaveBeenCalledWith(
        'chapter',
        'sender',
      );
      expect(after.thread_last_reply).toMatchObject({ sender_blocked: true });
    });

    it('refuses anyone but the sender', async () => {
      const { service, previews } = build();
      await expect(
        service.remove('m1', 'chapter', 'someone-else'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(previews.remove).not.toHaveBeenCalled();
    });

    it('is idempotent on a message with no card', async () => {
      const { service, previews, channelAccess } = build();
      channelAccess.assertMessageAccess.mockResolvedValue(
        message({ link_preview: null }),
      );
      await service.remove('m1', 'chapter', 'sender');
      expect(previews.remove).not.toHaveBeenCalled();
    });

    it('passes the access check’s 404 through', async () => {
      const { service, channelAccess } = build();
      channelAccess.assertMessageAccess.mockRejectedValue(
        new NotFoundException('Message not found'),
      );
      await expect(
        service.remove('m1', 'chapter', 'sender'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('imageUrls', () => {
    it('signs held images and keys every asked id', async () => {
      const { service, previews, storage } = build();
      previews.findImages.mockResolvedValue([
        { message_id: 'm1', image_path: 'p1', sender_id: 'sender' },
      ]);
      await expect(
        service.imageUrls('c1', 'chapter', 'viewer', ['m1', 'm2']),
      ).resolves.toEqual({ m1: 'signed:p1', m2: null });
      // Forced download, as an attachment's URL is.
      expect(storage.getSignedDownloadUrls).toHaveBeenCalledWith(
        'chat',
        ['p1'],
        3600,
        true,
      );
    });

    it('withholds the image of a sender the viewer blocked', async () => {
      const { service, previews, chatBlocks, storage } = build();
      chatBlocks.listBlockedUserIds.mockResolvedValue(['sender']);
      previews.findImages.mockResolvedValue([
        { message_id: 'm1', image_path: 'p1', sender_id: 'sender' },
      ]);
      await expect(
        service.imageUrls('c1', 'chapter', 'viewer', ['m1']),
      ).resolves.toEqual({ m1: null });
      expect(storage.getSignedDownloadUrls).not.toHaveBeenCalled();
    });

    it('checks channel access before reading anything', async () => {
      const { service, previews, channelAccess } = build();
      channelAccess.assertChannelAccess.mockRejectedValue(
        new NotFoundException(),
      );
      await expect(
        service.imageUrls('c1', 'chapter', 'viewer', ['m1']),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(previews.findImages).not.toHaveBeenCalled();
    });

    it('reuses cached signed URLs across repeated calls while still enforcing access and block masks', async () => {
      const { service, previews, chatBlocks, channelAccess, storage } = build();
      previews.findImages.mockResolvedValue([
        { message_id: 'm1', image_path: 'p1', sender_id: 'sender' },
      ]);

      const first = await service.imageUrls('c1', 'chapter', 'viewer', ['m1']);
      const second = await service.imageUrls('c1', 'chapter', 'viewer', ['m1']);

      expect(first).toEqual({ m1: 'signed:p1' });
      expect(second).toEqual(first);
      expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);

      // Block mask still withholds the image even though its URL is cached.
      chatBlocks.listBlockedUserIds.mockResolvedValue(['sender']);
      await expect(
        service.imageUrls('c1', 'chapter', 'viewer', ['m1']),
      ).resolves.toEqual({ m1: null });
      expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);

      // Channel access is still enforced on cached images.
      channelAccess.assertChannelAccess.mockRejectedValue(
        new NotFoundException(),
      );
      await expect(
        service.imageUrls('c1', 'chapter', 'viewer', ['m1']),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
