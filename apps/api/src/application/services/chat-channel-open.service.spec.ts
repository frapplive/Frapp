import type { ChatMessageAction } from '#domain/entities/chat.entity';
import { CHANNEL_OPEN_PAGE_LIMIT } from '../../infrastructure/supabase/channel-open-early-read';
import {
  ChatChannelOpenService,
  visibleActions,
} from './chat-channel-open.service';
import type { ChannelAccessService } from './channel-access.service';
import type { ChatChannelListService } from './chat-channel-list.service';
import type { ChatMessageReadService } from './chat-message-read.service';
import type { ChatMentionService } from './chat-mention.service';
import type { ChatAttachmentService } from './chat-attachment.service';
import type { ChatLinkPreviewService } from './chat-link-preview.service';
import type { ChatBackgroundService } from './chat-background.service';
import type { ChatBlockService } from './chat-block.service';
import type { ChatImportantService } from './chat-important.service';
import type { IChatMessageActionRepository } from '#domain/repositories/chat.repository.interface';
import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';

const CHAPTER = 'chapter-1';
const CHANNEL = 'channel-1';
const VIEWER = 'user-viewer';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function action(
  overrides: Partial<ChatMessageAction> & Pick<ChatMessageAction, 'id'>,
): ChatMessageAction {
  return {
    message_id: 'm1',
    user_id: 'user-other',
    action_type: 'reaction:👍',
    payload: {},
    created_at: '2026-12-09T00:00:00.000Z',
    ...overrides,
  };
}

describe('ChatChannelOpenService (#7465)', () => {
  let chat: jest.Mocked<
    Pick<ChatChannelListService, 'getChannel'> &
      Pick<ChatMessageReadService, 'getMessages'> &
      Pick<ChannelAccessService, 'listChannelMembers'>
  >;
  let mentions: jest.Mocked<Pick<ChatMentionService, 'listMentionRoles'>>;
  let attachments: jest.Mocked<
    Pick<ChatAttachmentService, 'listAttachmentsForMessages'>
  >;
  let linkPreviews: jest.Mocked<Pick<ChatLinkPreviewService, 'imageUrls'>>;
  let backgrounds: jest.Mocked<Pick<ChatBackgroundService, 'getForChannel'>>;
  let blocks: jest.Mocked<Pick<ChatBlockService, 'listBlockedUserIds'>>;
  let important: jest.Mocked<Pick<ChatImportantService, 'listUnseen'>>;
  let actionRepo: jest.Mocked<
    Pick<IChatMessageActionRepository, 'findEveryActionOnMessages'>
  >;
  let service: ChatChannelOpenService;

  beforeEach(() => {
    chat = {
      getChannel: jest.fn().mockResolvedValue({ id: CHANNEL, can_post: true }),
      getMessages: jest.fn().mockResolvedValue([
        { id: 'm1', metadata: { attachment_count: 2 }, is_deleted: false },
        {
          id: 'm2',
          metadata: {},
          is_deleted: false,
          link_preview: { url: 'https://example.com', has_image: true },
        },
        {
          id: 'm3',
          metadata: {},
          is_deleted: true,
          link_preview: { url: 'https://example.com', has_image: true },
        },
        { id: 'm4', metadata: { attachment_count: 'x' }, is_deleted: false },
      ]),
      listChannelMembers: jest.fn().mockResolvedValue([{ user_id: VIEWER }]),
    };
    mentions = {
      listMentionRoles: jest.fn().mockResolvedValue([
        {
          role_id: 'role-1',
          kind: 'role',
          name: 'Officers',
          color: null,
          mentionable: true,
          member_ids: ['a', 'b', 'c'],
        },
      ]),
    };
    attachments = {
      listAttachmentsForMessages: jest
        .fn()
        .mockResolvedValue({ m1: [{ id: 'a1' }] }),
    };
    linkPreviews = {
      imageUrls: jest.fn().mockResolvedValue({ m2: 'https://signed' }),
    };
    backgrounds = {
      getForChannel: jest.fn().mockResolvedValue({ background: 'plain' }),
    };
    blocks = {
      listBlockedUserIds: jest.fn().mockResolvedValue(['user-blocked']),
    };
    important = {
      listUnseen: jest.fn().mockResolvedValue({ messages: [], total: 0 }),
    };
    actionRepo = {
      findEveryActionOnMessages: jest
        .fn()
        .mockResolvedValue([
          action({ id: 'x1' }),
          action({ id: 'x2', user_id: 'user-blocked' }),
          action({ id: 'x3', user_id: 'user-blocked', action_type: 'vote' }),
        ]),
    };
    service = new ChatChannelOpenService(
      chat as unknown as ChatChannelListService,
      chat as unknown as ChatMessageReadService,
      chat as unknown as ChannelAccessService,
      mentions as unknown as ChatMentionService,
      attachments as unknown as ChatAttachmentService,
      linkPreviews as unknown as ChatLinkPreviewService,
      backgrounds as unknown as ChatBackgroundService,
      blocks as unknown as ChatBlockService,
      important as unknown as ChatImportantService,
      actionRepo as unknown as IChatMessageActionRepository,
    );
  });

  it('answers each part from the method its own route calls', async () => {
    const view = await service.open(CHANNEL, CHAPTER, VIEWER);

    expect(chat.getChannel).toHaveBeenCalledWith(CHANNEL, CHAPTER, VIEWER);
    expect(chat.getMessages).toHaveBeenCalledWith(CHANNEL, CHAPTER, VIEWER, {
      limit: CHANNEL_OPEN_PAGE_LIMIT,
    });
    expect(chat.listChannelMembers).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
    );
    expect(mentions.listMentionRoles).toHaveBeenCalledWith(
      CHAPTER,
      VIEWER,
      CHANNEL,
      { useSharedRoster: true },
    );
    expect(backgrounds.getForChannel).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
    );
    expect(important.listUnseen).toHaveBeenCalledWith(CHANNEL, CHAPTER, VIEWER);
    expect(view.important).toEqual({ messages: [], total: 0 });
    expect(view.channel).toEqual({ id: CHANNEL, can_post: true });
    expect(view.members).toEqual([{ user_id: VIEWER }]);
    expect(view.background).toEqual({ background: 'plain' });
    expect(view.mention_roles).toEqual([
      expect.objectContaining({ role_id: 'role-1', name: 'Officers' }),
    ]);
  });

  it('reads files only for messages that have some, and images only for live cards with one', async () => {
    const view = await service.open(CHANNEL, CHAPTER, VIEWER);

    expect(attachments.listAttachmentsForMessages).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
      ['m1'],
    );
    expect(linkPreviews.imageUrls).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
      ['m2'],
    );
    expect(view.attachments).toEqual({ m1: [{ id: 'a1' }] });
    expect(view.link_preview_images).toEqual({ m2: 'https://signed' });
    expect(actionRepo.findEveryActionOnMessages).toHaveBeenCalledWith([
      'm1',
      'm2',
      'm3',
      'm4',
    ]);
  });

  it('makes no file or image read for a page with none', async () => {
    chat.getMessages.mockResolvedValue([]);
    const view = await service.open(CHANNEL, CHAPTER, VIEWER);
    expect(attachments.listAttachmentsForMessages).not.toHaveBeenCalled();
    expect(linkPreviews.imageUrls).not.toHaveBeenCalled();
    expect(view.attachments).toEqual({});
    expect(view.link_preview_images).toEqual({});
  });

  it("leaves out a blocked member's reactions and keeps their votes, as the table's read policy does", async () => {
    const view = await service.open(CHANNEL, CHAPTER, VIEWER);
    expect(view.actions.map((row) => row.id)).toEqual(['x1', 'x3']);
  });

  it.each([
    ['a 403 for a channel the caller cannot read', new NotAllowedError()],
    ['a 404 for a channel outside the chapter', new NotFoundError()],
  ])('answers %s before reading anything else', async (_name, refusal) => {
    chat.getChannel.mockRejectedValue(refusal);
    await expect(service.open(CHANNEL, CHAPTER, VIEWER)).rejects.toBe(refusal);
    expect(chat.getMessages).not.toHaveBeenCalled();
    expect(chat.listChannelMembers).not.toHaveBeenCalled();
    expect(mentions.listMentionRoles).not.toHaveBeenCalled();
    expect(backgrounds.getForChannel).not.toHaveBeenCalled();
    expect(important.listUnseen).not.toHaveBeenCalled();
    expect(actionRepo.findEveryActionOnMessages).not.toHaveBeenCalled();
  });

  it('starts reactions, files and link previews as soon as getMessages resolves, before metadata settles', async () => {
    const messagesGate =
      deferred<Awaited<ReturnType<ChatMessageReadService['getMessages']>>>();
    const membersGate = deferred<unknown>();
    const mentionRolesGate = deferred<unknown>();
    const backgroundGate = deferred<unknown>();
    const blocksGate = deferred<string[]>();

    chat.getMessages.mockReturnValue(messagesGate.promise);
    chat.listChannelMembers.mockReturnValue(
      membersGate.promise as ReturnType<
        ChannelAccessService['listChannelMembers']
      >,
    );
    mentions.listMentionRoles.mockReturnValue(
      mentionRolesGate.promise as ReturnType<
        ChatMentionService['listMentionRoles']
      >,
    );
    backgrounds.getForChannel.mockReturnValue(
      backgroundGate.promise as ReturnType<
        ChatBackgroundService['getForChannel']
      >,
    );
    blocks.listBlockedUserIds.mockReturnValue(blocksGate.promise);

    const openPromise = service.open(CHANNEL, CHAPTER, VIEWER);
    await new Promise((resolve) => setImmediate(resolve));

    expect(actionRepo.findEveryActionOnMessages).not.toHaveBeenCalled();
    expect(attachments.listAttachmentsForMessages).not.toHaveBeenCalled();
    expect(linkPreviews.imageUrls).not.toHaveBeenCalled();

    messagesGate.resolve([
      { id: 'm1', metadata: { attachment_count: 2 }, is_deleted: false },
      {
        id: 'm2',
        metadata: {},
        is_deleted: false,
        link_preview: { url: 'https://example.com', has_image: true },
      },
    ] as Awaited<ReturnType<ChatMessageReadService['getMessages']>>);
    await new Promise((resolve) => setImmediate(resolve));

    expect(actionRepo.findEveryActionOnMessages).toHaveBeenCalledWith([
      'm1',
      'm2',
    ]);
    expect(attachments.listAttachmentsForMessages).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
      ['m1'],
    );
    expect(linkPreviews.imageUrls).toHaveBeenCalledWith(
      CHANNEL,
      CHAPTER,
      VIEWER,
      ['m2'],
    );

    membersGate.resolve([{ user_id: VIEWER }]);
    mentionRolesGate.resolve([
      {
        role_id: 'role-1',
        kind: 'role',
        name: 'Officers',
        color: null,
        mentionable: true,
        member_ids: ['a', 'b', 'c'],
      },
    ]);
    backgroundGate.resolve({ background: 'plain' });
    blocksGate.resolve(['user-blocked']);

    const view = await openPromise;
    expect(view.actions.map((row) => row.id)).toEqual(['x1', 'x3']);
    expect(view.attachments).toEqual({ m1: [{ id: 'a1' }] });
    expect(view.link_preview_images).toEqual({ m2: 'https://signed' });
    expect(view.members).toEqual([{ user_id: VIEWER }]);
  });

  it('skips stage 3 and rejects when getMessages rejects', async () => {
    const failure = new Error('messages read failed');
    chat.getMessages.mockRejectedValue(failure);

    await expect(service.open(CHANNEL, CHAPTER, VIEWER)).rejects.toBe(failure);
    expect(actionRepo.findEveryActionOnMessages).not.toHaveBeenCalled();
    expect(attachments.listAttachmentsForMessages).not.toHaveBeenCalled();
    expect(linkPreviews.imageUrls).not.toHaveBeenCalled();
  });

  it('rejects with no unhandled rejection when a metadata read fails before stage 3 settles', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const actionsGate = deferred<ChatMessageAction[]>();
      const backgroundGate = deferred<unknown>();
      const failure = new Error('background read failed');

      actionRepo.findEveryActionOnMessages.mockReturnValue(actionsGate.promise);
      backgrounds.getForChannel.mockReturnValue(
        backgroundGate.promise as ReturnType<
          ChatBackgroundService['getForChannel']
        >,
      );

      const openPromise = service.open(CHANNEL, CHAPTER, VIEWER);
      await new Promise((resolve) => setImmediate(resolve));
      expect(actionRepo.findEveryActionOnMessages).toHaveBeenCalled();

      backgroundGate.reject(failure);
      await expect(openPromise).rejects.toBe(failure);

      actionsGate.reject(new Error('late stage 3 failure'));
      await new Promise((resolve) => setImmediate(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('rejects with no unhandled rejection when a metadata read fails after stage 3 settles', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const membersGate = deferred<unknown>();
      const failure = new Error('members read failed');

      chat.listChannelMembers.mockReturnValue(
        membersGate.promise as ReturnType<
          ChannelAccessService['listChannelMembers']
        >,
      );

      const openPromise = service.open(CHANNEL, CHAPTER, VIEWER);
      await new Promise((resolve) => setImmediate(resolve));
      expect(actionRepo.findEveryActionOnMessages).toHaveBeenCalled();
      expect(attachments.listAttachmentsForMessages).toHaveBeenCalled();
      expect(linkPreviews.imageUrls).toHaveBeenCalled();

      membersGate.reject(failure);
      await expect(openPromise).rejects.toBe(failure);

      await new Promise((resolve) => setImmediate(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('rejects when listBlockedUserIds fails instead of falling back to an empty list', async () => {
    const failure = new Error('block list unavailable');
    blocks.listBlockedUserIds.mockRejectedValue(failure);

    await expect(service.open(CHANNEL, CHAPTER, VIEWER)).rejects.toBe(failure);
  });

  it.each([
    [
      'actions read',
      () =>
        actionRepo.findEveryActionOnMessages.mockRejectedValue(
          new Error('actions failed'),
        ),
      'actions failed',
    ],
    [
      'attachments read',
      () =>
        attachments.listAttachmentsForMessages.mockRejectedValue(
          new Error('attachments failed'),
        ),
      'attachments failed',
    ],
    [
      'link previews read',
      () =>
        linkPreviews.imageUrls.mockRejectedValue(
          new Error('link previews failed'),
        ),
      'link previews failed',
    ],
  ])('rejects when a stage 3 %s fails', async (_label, fail, message) => {
    fail();
    await expect(service.open(CHANNEL, CHAPTER, VIEWER)).rejects.toThrow(
      message,
    );
  });
});

describe('visibleActions', () => {
  it('keeps everything when the viewer blocked nobody', () => {
    const rows = [
      action({ id: 'a' }),
      action({ id: 'b', action_type: 'vote' }),
    ];
    expect(visibleActions(rows, [])).toEqual(rows);
  });
});
