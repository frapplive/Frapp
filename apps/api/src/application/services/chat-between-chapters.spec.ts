import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type {
  ChannelSeat,
  ChatMessage,
  SharedChannel,
} from '#domain/entities/chat.entity';
import { isUnnamedGroupDmName, unnamedGroupDmName } from '@repo/validation';
import { messageBegan } from '#domain/utils/channel-access';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { BLOCKED_MESSAGE_CONTENT } from './chat-block-mask';
import {
  ChatFirstTextError,
  ChatMessageDuplicateError,
} from '#domain/repositories/chat.repository.interface';
import { PollService } from './poll.service';

/**
 * What the chat services do in a conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`): the caller reads for a chapter,
 * the channel is the council's, and the two ids never stand in for each other.
 */
describe('a conversation between chapters', () => {
  const CHAPTER = 'chapter-a';
  const OTHER = 'chapter-b';
  const COUNCIL = 'council-1';
  const ME = 'user-me';
  const SINCE = '2026-12-10T00:00:00.000Z';
  const BEFORE = '2026-12-09T00:00:00.000Z';
  const LATER = '2026-12-11T00:00:00.000Z';

  let f: ChatServiceFixture;
  let stored: Map<string, ChatMessage>;

  /** The caller's place, and who else reads the channel. */
  function seated(
    seat: Partial<ChannelSeat> = {},
    channel: Partial<SharedChannel> = {},
    stopped = false,
  ): SharedChannel {
    const shared = {
      ...baseChannel,
      id: 'job',
      chapter_id: COUNCIL,
      name: 'presidents',
      type: 'COUNCIL_JOB',
      council_job: 'president',
      ...channel,
      seat: {
        chapter_id: CHAPTER,
        since: null,
        council: false,
        closed: false,
        texts_left: null,
        ...seat,
      },
    } as SharedChannel;
    f.mockSharedRepo.findSeats.mockResolvedValue([
      { channel: shared, stopped },
    ]);
    return shared;
  }

  function readers(...rows: [id: string, chapter: string, since?: string][]) {
    f.mockSharedRepo.findReaders.mockResolvedValue(
      rows.map(([user_id, chapter_id, since]) => ({
        user_id,
        chapter_id,
        since: since ?? null,
      })),
    );
    f.mockSharedRepo.findShownPeople.mockImplementation((id) =>
      f.mockSharedRepo.findReaders(id),
    );
    f.mockUserRepo.findDisplayIdentitiesByIds.mockImplementation(
      (ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({
            id,
            display_name: id.replace('user-', ''),
            avatar_url: null,
          })),
        ),
    );
  }

  function store(over: Partial<ChatMessage> & { id: string }): ChatMessage {
    const message = {
      ...baseMessage,
      channel_id: 'job',
      sender_id: 'user-ben',
      created_at: LATER,
      ...over,
    };
    stored.set(message.id, message);
    return message;
  }

  const send = (over: Record<string, unknown> = {}) =>
    f.chatSends.sendMessage({
      chapter_id: CHAPTER,
      channel_id: 'job',
      sender_id: ME,
      content: 'Hello',
      between: true,
      ...over,
    });
  const written = () => f.mockMessageRepo.create.mock.calls[0]?.[0];

  beforeEach(async () => {
    f = await createChatServiceFixture();
    stored = new Map();
    // The channel repository never answers one of these, whoever asks.
    f.mockChannelRepo.findById.mockResolvedValue(null);
    f.mockChannelRepo.findByIds.mockResolvedValue([]);
    f.mockMessageRepo.findById.mockImplementation((id) =>
      Promise.resolve(stored.get(id) ?? null),
    );
    f.mockMessageRepo.findBegan.mockImplementation((ids) =>
      Promise.resolve(
        new Map(
          ids.flatMap((id) => {
            const message = stored.get(id);
            if (!message) return [];
            const root = stored.get(message.thread_root_id ?? '');
            return [[id, messageBegan(message, root)] as const];
          }),
        ),
      ),
    );
    f.mockMessageRepo.create.mockImplementation((row) =>
      Promise.resolve({ ...baseMessage, ...row, id: 'new' }),
    );
    for (const update of ['update', 'updateIfLive'] as const) {
      f.mockMessageRepo[update].mockImplementation((id, row) =>
        Promise.resolve({ ...stored.get(id), ...row } as ChatMessage),
      );
    }
    readers([ME, CHAPTER], ['user-ben', OTHER]);
    seated();
  });

  describe('sending', () => {
    it('writes the chapter the sender speaks for, which is not the channel’s', async () => {
      await send();
      expect(written()).toMatchObject({
        channel_id: 'job',
        from_chapter_id: CHAPTER,
      });
    });

    it('is refused where the route did not say so: a forward, a scheduled post, the server', async () => {
      await expect(send({ between: undefined })).rejects.toThrow(NotFoundError);
      expect(f.mockMessageRepo.create).not.toHaveBeenCalled();
    });

    const file = (chapter: string) => ({
      attachments: [
        {
          storage_path: `chapters/${chapter}/chat/job/00000000-0000-4000-8000-000000000001/notes.pdf`,
          filename: 'notes.pdf',
          content_type: 'application/pdf',
          size_bytes: 10,
        },
      ],
    });

    it('asks about a request only between two people', async () => {
      await send();
      expect(f.mockSharedRepo.acceptRequestByWriting).not.toHaveBeenCalled();
    });

    it('takes a file from the council’s folder and refuses one from the chapter’s', async () => {
      await expect(send(file(CHAPTER))).rejects.toThrow(InvalidInputError);
      await expect(send(file(COUNCIL))).resolves.toBeDefined();
    });

    it('is refused when the place is lost or a stop made while its files are read', async () => {
      const seat = seated();
      for (const [after, refusal] of [
        [[], NotFoundError],
        [[{ channel: seat, stopped: true }], NotAllowedError],
      ] as const) {
        f.mockSharedRepo.findSeats
          .mockResolvedValueOnce([{ channel: seat, stopped: false }])
          .mockResolvedValueOnce([...after]);
        await expect(send(file(COUNCIL))).rejects.toThrow(refusal);
      }
      expect(f.mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('takes a poll while the sender’s own chapter has Polls off, and no other card', async () => {
      await send({
        kind: 'poll',
        payload: {
          question: 'Friday?',
          options: [
            { id: 'a', label: 'Yes' },
            { id: 'b', label: 'No' },
          ],
        },
        enabled_modules: { polls: false },
      });
      expect(written()).toMatchObject({ kind: 'poll' });

      for (const kind of ['signup', 'form', 'announcement']) {
        await expect(send({ kind, payload: {} })).rejects.toThrow(
          InvalidInputError,
        );
      }
      expect(f.mockMessageRepo.create).toHaveBeenCalledTimes(1);
    });

    it('mentions by name across chapters, and nobody by @everyone or @here', async () => {
      await send({ content: '@ben @everyone @here' });
      expect(written()?.mentions).toEqual(['user-ben']);
    });

    it('does not mention someone whose place began after the thread did', async () => {
      store({ id: 'root', created_at: BEFORE });
      readers([ME, CHAPTER], ['user-ben', OTHER, SINCE], ['user-cal', OTHER]);
      await send({ content: '@ben @cal', thread_root_id: 'root' });
      expect(written()?.mentions).toEqual(['user-cal']);
    });

    it('quotes and threads only what the sender can see', async () => {
      seated({ since: SINCE });
      store({ id: 'old', created_at: BEFORE });
      store({ id: 'new-one', created_at: SINCE });
      for (const target of ['reply_to_id', 'thread_root_id']) {
        await expect(send({ [target]: 'old' })).rejects.toThrow(
          InvalidInputError,
        );
        await expect(send({ [target]: 'new-one' })).resolves.toBeDefined();
      }
    });

    it('in announcements is the council’s alone, thread replies too', async () => {
      const announcements = {
        type: 'COUNCIL_ANNOUNCEMENTS',
        council_job: null,
      } as const;
      store({ id: 'root' });
      seated({}, announcements);
      await expect(send()).rejects.toThrow(NotAllowedError);
      await expect(send({ thread_root_id: 'root' })).rejects.toThrow(
        NotAllowedError,
      );

      seated({ chapter_id: COUNCIL, council: true }, announcements);
      await send();
      await send({ thread_root_id: 'root' });
      expect(f.mockMessageRepo.create).toHaveBeenCalledTimes(2);
      expect(written()).toMatchObject({ from_chapter_id: COUNCIL });
    });

    it('is refused to a person Frapp stopped, and so is fixing what they said', async () => {
      seated({}, {}, true);
      store({ id: 'mine', sender_id: ME });
      const stopped = { body: { code: 'chat.shared_stopped' } };
      await expect(send()).rejects.toMatchObject(stopped);
      await expect(
        f.chatEdits.editMessage('mine', CHAPTER, ME, 'Hi'),
      ).rejects.toMatchObject(stopped);
      // Taking their own words back stays theirs.
      await expect(
        f.chatEdits.deleteMessage('mine', CHAPTER, ME, false),
      ).resolves.toBeDefined();
    });
  });

  describe('forwarding', () => {
    const forward = (from: string, to: string) =>
      f.chatForwards.forwardMessage({
        message_id: from,
        chapter_id: CHAPTER,
        sender_id: ME,
        channel_id: to,
      });

    beforeEach(() => {
      f.mockChannelRepo.findById.mockImplementation((id) =>
        Promise.resolve(
          id === 'general' ? { ...baseChannel, id, chapter_id: CHAPTER } : null,
        ),
      );
      store({ id: 'shared' });
      store({ id: 'own', channel_id: 'general' });
    });

    it('is refused out of one and into one, and works beside it', async () => {
      await expect(forward('shared', 'general')).rejects.toThrow(NotFoundError);
      await expect(forward('own', 'job')).rejects.toThrow(NotFoundError);
      expect(f.mockMessageRepo.create).not.toHaveBeenCalled();
      await expect(forward('own', 'general')).resolves.toBeDefined();
    });
  });

  describe('editing', () => {
    it('resolves mentions over the people in it', async () => {
      store({ id: 'mine', sender_id: ME });
      await f.chatEdits.editMessage('mine', CHAPTER, ME, 'ask @ben @everyone');
      expect(f.mockMessageRepo.update).toHaveBeenCalledWith(
        'mine',
        expect.objectContaining({ mentions: ['user-ben'] }),
      );
    });

    it('keeps the stored mentions when its people can’t be read', async () => {
      store({ id: 'mine', sender_id: ME, mentions: ['user-ben'] });
      f.mockSharedRepo.findReaders.mockRejectedValue(new Error('down'));
      await f.chatEdits.editMessage('mine', CHAPTER, ME, 'ask @cal');
      expect(f.mockMessageRepo.update).toHaveBeenCalledWith(
        'mine',
        expect.objectContaining({ mentions: ['user-ben'] }),
      );
    });

    it('rewrites each reader’s notification under the chapter they read for', async () => {
      store({ id: 'mine', sender_id: ME, created_at: LATER });
      readers(
        [ME, CHAPTER],
        ['user-ben', OTHER],
        ['user-head', COUNCIL],
        ['user-late', OTHER, '2026-12-12T00:00:00.000Z'],
      );
      await f.chatEdits.editMessage('mine', CHAPTER, ME, 'Fixed');
      const rewritten = new Map(
        f.mockNotificationService.rewriteChatMessagePreview.mock.calls.map(
          ([chapter, , , ids]) => [chapter, ids],
        ),
      );
      expect(rewritten).toEqual(
        new Map([
          [CHAPTER, [ME]],
          [OTHER, ['user-ben']],
          [COUNCIL, ['user-head']],
        ]),
      );
    });
  });

  describe('deleting', () => {
    const remove = (id: string, manages: boolean) =>
      f.chatEdits.deleteMessage(id, CHAPTER, ME, manages);

    it('a chapter’s permissions do not reach another chapter’s message', async () => {
      store({ id: 'theirs' });
      await expect(remove('theirs', true)).rejects.toThrow(NotAllowedError);
    });

    it('the council removes anyone’s with its own permission, and not without', async () => {
      seated({ chapter_id: COUNCIL, council: true });
      store({ id: 'theirs' });
      await expect(remove('theirs', false)).rejects.toThrow(NotAllowedError);
      await expect(remove('theirs', true)).resolves.toMatchObject({
        is_deleted: true,
      });
    });

    it('tells the phone which of them are gone, but not one from before the caller’s place', async () => {
      seated({ since: SINCE });
      store({ id: 'old', created_at: BEFORE });
      store({ id: 'recent' });
      store({ id: 'late-reply', thread_root_id: 'old' });
      f.mockMessageRepo.findDeletedAmong.mockResolvedValue(
        ['old', 'recent', 'late-reply'].map((id) => ({
          id,
          channel_id: 'job',
        })),
      );
      const ask = () =>
        f.chatEdits.findDeletedMessageIds(CHAPTER, ME, [
          'old',
          'recent',
          'late-reply',
        ]);
      await expect(ask()).resolves.toEqual(['recent']);

      f.mockSharedRepo.findSeats.mockResolvedValue([]);
      await expect(ask()).resolves.toEqual([]);
    });
  });

  describe('reading', () => {
    it('starts at the caller’s place and hides everyone they blocked anywhere', async () => {
      seated({ since: SINCE });
      f.mockMessageRepo.findByChannel.mockResolvedValue([
        store({ id: 'one', content: 'words' }),
      ]);
      f.mockChatBlocks.personBlocked.mockResolvedValue(['user-ben']);
      const [masked] = await f.chatMessageReads.getMessages('job', CHAPTER, ME);
      expect(f.mockMessageRepo.findByChannel).toHaveBeenCalledWith(
        'job',
        expect.objectContaining({ notBefore: SINCE }),
      );
      expect(masked.content).toBe(BLOCKED_MESSAGE_CONTENT);
    });

    it('is not found for someone with no place in it, on every read', async () => {
      f.mockSharedRepo.findSeats.mockResolvedValue([]);
      store({ id: 'one' });
      const reads = [
        () => f.chatMessageReads.getMessages('job', CHAPTER, ME),
        () => f.chatReadState.markChannelRead('job', CHAPTER, ME),
        () => f.chatReadState.markMessageUnread('one', CHAPTER, ME),
        () => f.attachments.listMessageAttachments('job', CHAPTER, ME, 'one'),
        () =>
          f.attachments.listAttachmentsForMessages('job', CHAPTER, ME, ['one']),
        () =>
          f.attachments.requestChatUploadUrls('job', CHAPTER, ME, [
            { filename: 'a.pdf', contentType: 'application/pdf' },
          ]),
        () => f.notificationPreferences.muteChannel('job', CHAPTER, ME, 60),
      ];
      for (const read of reads)
        await expect(read()).rejects.toThrow(NotFoundError);
    });

    it('marks the caller read for the chapter their notifications are filed under', async () => {
      f.mockReadReceiptRepo.markRead.mockResolvedValue({
        receipt: {},
      } as never);
      await f.chatReadState.markChannelRead('job', CHAPTER, ME);
      expect(f.mockReadReceiptRepo.markRead).toHaveBeenCalledWith(
        expect.objectContaining({
          channelId: 'job',
          chapterId: CHAPTER,
          userId: ME,
        }),
      );
    });

    it('mark-unread won’t start before the caller’s place', async () => {
      seated({ since: SINCE });
      store({ id: 'old', created_at: BEFORE });
      store({ id: 'recent' });
      await expect(
        f.chatReadState.markMessageUnread('old', CHAPTER, ME),
      ).rejects.toThrow(NotFoundError);
      await expect(
        f.chatReadState.markMessageUnread('recent', CHAPTER, ME),
      ).resolves.not.toThrow();
    });
  });

  describe('files', () => {
    it('are uploaded to and read from the council’s folder', async () => {
      f.mockStorageProvider.getSignedUploadUrl.mockResolvedValue({
        signedUrl: 'https://files.test/up',
        token: 't',
        path: 'p',
      } as never);
      await f.attachments.requestChatUploadUrls('job', CHAPTER, ME, [
        { filename: 'a.pdf', contentType: 'application/pdf', sizeBytes: 10 },
      ]);
      const path = f.mockStorageProvider.getSignedUploadUrl.mock.calls[0]?.[1];
      expect(path).toMatch(new RegExp(`^chapters/${COUNCIL}/`));

      store({ id: 'one' });
      await f.attachments.listMessageAttachments('job', CHAPTER, ME, 'one');
      expect(f.mockAttachmentRepo.findByMessage).toHaveBeenCalledWith(
        'one',
        COUNCIL,
      );
    });

    it('from before the caller’s place are not found, or left out of a list', async () => {
      seated({ since: SINCE });
      store({ id: 'old', created_at: BEFORE });
      store({ id: 'late-reply', thread_root_id: 'old' });
      store({ id: 'recent' });
      for (const id of ['old', 'late-reply']) {
        await expect(
          f.attachments.listMessageAttachments('job', CHAPTER, ME, id),
        ).rejects.toThrow('Message not found');
      }
      await f.attachments.listAttachmentsForMessages('job', CHAPTER, ME, [
        'old',
        'late-reply',
        'recent',
      ]);
      expect(f.mockAttachmentRepo.findByMessages).toHaveBeenCalledWith(
        'job',
        ['recent'],
        COUNCIL,
      );
    });

    it('from someone the caller blocked in any chapter are not found', async () => {
      store({ id: 'one' });
      f.mockChatBlocks.personBlocked.mockResolvedValue(['user-ben']);
      await expect(
        f.attachments.listMessageAttachments('job', CHAPTER, ME, 'one'),
      ).rejects.toThrow('Message not found');
    });
  });

  describe('its notification setting', () => {
    it('is the person’s own, kept under the chapter they read it for', async () => {
      const {
        notificationPreferences: prefs,
        mockChatNotificationPrefs: rows,
      } = f;
      rows.upsertChannelLevel.mockResolvedValue({ level: 'mentions' });
      rows.setChannelMute.mockResolvedValue({ muted_until: LATER });
      rows.findPreferencesForUser.mockImplementation(
        (_user: string, chapter: string) =>
          Promise.resolve(
            chapter === CHAPTER
              ? [{ scope: 'channel', scope_id: 'job', level: 'default' }]
              : [],
          ),
      );
      await prefs.setChannelNotificationLevel('job', CHAPTER, ME, 'mentions');
      await prefs.muteChannel('job', CHAPTER, ME, 60);
      await prefs.unmuteChannel('job', CHAPTER, ME);
      await prefs.clearChannelNotificationLevel('job', CHAPTER, ME);
      const key = [ME, CHAPTER, 'job'];
      expect(rows.upsertChannelLevel.mock.calls).toEqual([
        [...key, 'mentions'],
      ]);
      expect(rows.setChannelMute.mock.calls).toEqual([
        [...key, expect.any(String), 'default'],
      ]);
      expect(rows.deleteChannelLevel.mock.calls).toEqual([key, key]);
    });
  });

  describe('reactions and votes', () => {
    const act = (
      id: string,
      action_type: string,
      payload: Record<string, unknown> | null = null,
    ) =>
      f.reactions.recordMessageAction(
        id,
        CHAPTER,
        ME,
        { action_type, payload },
        { polls: false },
      );

    beforeEach(() => {
      f.mockActionRepo.create.mockImplementation((row) =>
        Promise.resolve({ ...row, id: 'act', created_at: LATER } as never),
      );
    });

    it('takes a reaction, and a vote with the caller’s own Polls off', async () => {
      store({ id: 'one' });
      store({
        id: 'poll',
        kind: 'poll',
        payload: {
          question: 'Friday?',
          options: [{ id: 'a' }, { id: 'b' }],
        },
      });
      await act('one', 'reaction:👍');
      await act('poll', 'vote', { option_id: 'a', option_ids: ['a'] });
      expect(f.mockActionRepo.create).toHaveBeenCalledTimes(2);
    });

    it('takes no other card’s answer, and nothing on what the caller can’t see', async () => {
      seated({ since: SINCE });
      store({ id: 'signup', kind: 'signup', payload: { slots: [] } });
      store({ id: 'old', created_at: BEFORE });
      await expect(
        act('signup', 'signup', { slot_ids: ['a'] }),
      ).rejects.toThrow('Message not found');
      await expect(act('old', 'reaction:👍')).rejects.toThrow(
        'Message not found',
      );
      expect(f.mockActionRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('closing a poll', () => {
    const close = (moderates: boolean) =>
      new PollService(
        f.mockMessageRepo,
        {} as never,
        f.channelAccess,
        f.mockChatBlocks as never,
      ).close('poll', ME, CHAPTER, { polls: false }, () =>
        Promise.resolve(moderates),
      );
    const poll = (sender_id: string) =>
      store({
        id: 'poll',
        sender_id,
        kind: 'poll',
        payload: { question: 'Friday?', options: [{ id: 'a' }] },
      });

    it('is its author’s, or the council’s, never another chapter’s manager’s', async () => {
      poll('user-ben');
      await expect(close(true)).rejects.toThrow(NotAllowedError);
      expect(f.mockMessageRepo.updateIfLive).not.toHaveBeenCalled();

      seated({ chapter_id: COUNCIL, council: true });
      await expect(close(true)).resolves.toBeDefined();
      seated();
      poll(ME);
      await expect(close(false)).resolves.toBeDefined();
    });
  });

  describe('of two people', () => {
    const FOLDER = 'shared/job';
    const file = (folder: string) => ({
      attachments: [
        {
          storage_path: `${folder}/00000000-0000-4000-8000-000000000001/notes.pdf`,
          filename: 'notes.pdf',
          content_type: 'application/pdf',
          size_bytes: 10,
        },
      ],
    });
    /** A conversation no chapter owns, which is what makes it theirs. */
    const direct = (seat: Partial<ChannelSeat> = {}, stopped = false) =>
      seated(
        seat,
        { chapter_id: null, type: 'SHARED_DM', council_job: null },
        stopped,
      );
    const refusal = (code: string) => ({
      kind: 'not_allowed',
      body: { code },
    });

    beforeEach(() => {
      direct();
      f.mockStorageProvider.getSignedUploadUrl.mockResolvedValue({
        signedUrl: 'https://files.test/up',
        token: 't',
        path: 'p',
      } as never);
    });

    it('takes a message, under the chapter its sender speaks for', async () => {
      await expect(send()).resolves.toMatchObject({ direct: true });
      expect(written()).toMatchObject({
        channel_id: 'job',
        from_chapter_id: CHAPTER,
      });
    });

    it('accepts what the other person had asked, once the message has landed', async () => {
      f.mockSharedRepo.acceptRequestByWriting.mockResolvedValue(true);
      await send();
      expect(f.mockSharedRepo.acceptRequestByWriting.mock.calls).toEqual([
        [ME, 'job'],
      ]);
      expect(
        f.mockSharedRepo.acceptRequestByWriting.mock.invocationCallOrder[0],
      ).toBeGreaterThan(f.mockMessageRepo.create.mock.invocationCallOrder[0]);
      expect(f.mockAnalytics.trackForChapter).toHaveBeenCalledWith(
        'shared-request-accepted',
        CHAPTER,
        { how: 'wrote' },
      );
    });

    it('counts nothing when they had asked nothing', async () => {
      await send();
      expect(f.mockAnalytics.trackForChapter).not.toHaveBeenCalledWith(
        'shared-request-accepted',
        expect.anything(),
        expect.anything(),
      );
    });

    it('still sends when that fails, and a retry of the send tries it again', async () => {
      f.mockSharedRepo.acceptRequestByWriting.mockRejectedValueOnce(
        new Error('down'),
      );
      await expect(send()).resolves.toMatchObject({ deduplicated: false });

      f.mockMessageRepo.create.mockRejectedValueOnce(
        new ChatMessageDuplicateError('job', ME, 'client-1'),
      );
      f.mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        id: 'new',
      });
      await expect(
        send({ client_message_id: 'client-1' }),
      ).resolves.toMatchObject({ deduplicated: true });
      expect(f.mockSharedRepo.acceptRequestByWriting).toHaveBeenCalledTimes(2);
    });

    it('keeps its files in a folder of its own, and refuses any other', async () => {
      await f.attachments.requestChatUploadUrls('job', CHAPTER, ME, [
        { filename: 'a.pdf', contentType: 'application/pdf', sizeBytes: 10 },
      ]);
      expect(
        f.mockStorageProvider.getSignedUploadUrl.mock.calls[0]?.[1],
      ).toMatch(/^shared\/job\//);

      await expect(send(file(FOLDER))).resolves.toBeDefined();
      for (const elsewhere of [
        'shared/another',
        `chapters/${CHAPTER}/chat/job`,
        `chapters/${OTHER}/chat/job`,
        'chapters/null/chat/job',
      ]) {
        await expect(send(file(elsewhere))).rejects.toThrow(InvalidInputError);
      }
    });

    it('reads, lists and deletes them as nobody’s, never as a chapter’s', async () => {
      store({ id: 'one' });
      await f.attachments.listMessageAttachments('job', CHAPTER, ME, 'one');
      expect(f.mockAttachmentRepo.findByMessage).toHaveBeenLastCalledWith(
        'one',
        null,
      );
      await f.attachments.listAttachmentsForMessages('job', CHAPTER, ME, [
        'one',
      ]);
      expect(f.mockAttachmentRepo.findByMessages).toHaveBeenCalledWith(
        'job',
        ['one'],
        null,
      );

      store({ id: 'mine', sender_id: ME });
      f.mockAttachmentRepo.findByMessage.mockResolvedValue([
        {
          bucket: 'chat',
          storage_path: `${FOLDER}/00000000-0000-4000-8000-000000000001/notes.pdf`,
        } as never,
      ]);
      await f.chatEdits.deleteMessage('mine', CHAPTER, ME, false);
      expect(f.mockAttachmentRepo.findByMessage).toHaveBeenLastCalledWith(
        'mine',
        null,
      );
    });

    it('lets nobody remove the other’s words, whatever they manage', async () => {
      store({ id: 'theirs' });
      for (const council of [false, null as unknown as boolean]) {
        direct({ council });
        await expect(
          f.chatEdits.deleteMessage('theirs', CHAPTER, ME, true),
        ).rejects.toThrow(NotAllowedError);
      }
    });

    describe('before the other person has written', () => {
      beforeEach(() => direct({ texts_left: 2 }));

      it('takes text', async () => {
        await expect(send()).resolves.toBeDefined();
      });

      it.each([
        ['a file', file(FOLDER)],
        ['a GIF', { gif: { id: 'g', url: 'https://gifs.test/g.gif' } }],
        [
          'a poll',
          {
            kind: 'poll',
            payload: { question: 'Friday?', options: [{ id: 'a' }] },
          },
        ],
      ])(
        'refuses %s before it reads or stores anything',
        async (_label, over) => {
          await expect(send(over)).rejects.toMatchObject(
            refusal('chat.shared_text_only'),
          );
          expect(f.mockMessageRepo.create).not.toHaveBeenCalled();
          expect(f.mockAnalytics.trackForChapter).toHaveBeenCalledWith(
            'message-refused-before-reply',
            CHAPTER,
            { reason: 'text_only' },
          );
        },
      );

      it('signs no upload', async () => {
        await expect(
          f.attachments.requestChatUploadUrls('job', CHAPTER, ME, [
            { filename: 'a.pdf', contentType: 'application/pdf' },
          ]),
        ).rejects.toMatchObject(refusal('chat.shared_text_only'));
        expect(f.mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
      });

      // The third one, sent again because its answer was lost: only the
      // database can tell it from a fourth.
      it('sends a text on with none left, and says what the database said', async () => {
        direct({ texts_left: 0 });
        for (const [reason, code] of [
          ['wait', 'chat.shared_wait'],
          ['text_only', 'chat.shared_text_only'],
          ['closed', 'chat.shared_closed'],
        ] as const) {
          f.mockMessageRepo.create.mockRejectedValueOnce(
            new ChatFirstTextError(reason),
          );
          await expect(send()).rejects.toMatchObject(refusal(code));
        }
        expect(f.mockMessageRepo.create).toHaveBeenCalledTimes(3);
        // Closed is no limit, so it isn't counted as one.
        expect(f.mockAnalytics.trackForChapter).toHaveBeenCalledTimes(2);
      });

      it('still lets them fix one of their own', async () => {
        direct({ texts_left: 0 });
        store({ id: 'mine', sender_id: ME });
        await expect(
          f.chatEdits.editMessage('mine', CHAPTER, ME, 'Fixed'),
        ).resolves.toBeDefined();
      });
    });

    it('with nobody there, takes nothing and can still be read', async () => {
      direct({ closed: true });
      store({ id: 'mine', sender_id: ME });
      const closed = refusal('chat.shared_closed');
      await expect(send()).rejects.toMatchObject(closed);
      await expect(
        f.chatEdits.editMessage('mine', CHAPTER, ME, 'Hi'),
      ).rejects.toMatchObject(closed);
      f.mockMessageRepo.findByChannel.mockResolvedValue([store({ id: 'one' })]);
      await expect(
        f.chatMessageReads.getMessages('job', CHAPTER, ME),
      ).resolves.toHaveLength(1);
      await expect(
        f.chatEdits.deleteMessage('mine', CHAPTER, ME, false),
      ).resolves.toBeDefined();
    });

    it('is hidden for the caller, under the chapter they read it for', async () => {
      f.mockReadReceiptRepo.hideDirectMessage.mockResolvedValue({
        last_read_at: LATER,
      } as never);
      await f.chatConversations.leaveChannel('job', CHAPTER, ME);
      expect(f.mockReadReceiptRepo.hideDirectMessage).toHaveBeenCalledWith(
        'job',
        CHAPTER,
        ME,
      );
      expect(
        f.mockNotificationService.markChatChannelNotificationsRead,
      ).toHaveBeenCalled();
    });
  });

  describe('of several people', () => {
    const group = (seat: Partial<ChannelSeat> = {}, stopped = false) =>
      seated(
        seat,
        { chapter_id: null, type: 'SHARED_GROUP', council_job: null },
        stopped,
      );
    const name = (value: string | null) =>
      f.chatConversations.nameGroupConversation('job', CHAPTER, ME, value);
    const leave = () => f.chatConversations.leaveChannel('job', CHAPTER, ME);

    beforeEach(() => {
      group();
      f.mockSharedRepo.nameGroup.mockResolvedValue(true);
      f.mockSharedRepo.leaveGroup.mockResolvedValue(true);
    });

    // The stored mentions are what everyone sees, so a name that never became
    // one would tell them.
    it('mentions someone it shows who never reads it, like anyone else', async () => {
      readers(['user-ben', OTHER]);
      f.mockSharedRepo.findShownPeople.mockResolvedValue([
        { user_id: 'user-ben', chapter_id: OTHER, since: null },
        { user_id: 'user-ann', chapter_id: OTHER, since: null },
      ]);
      await send({ content: '@ben @ann hello' });
      expect([...(written()?.mentions ?? [])].sort()).toEqual([
        'user-ann',
        'user-ben',
      ]);
    });

    it('keeps its files in a folder of its own, and has no threads', async () => {
      f.mockStorageProvider.getSignedUploadUrl.mockResolvedValue({
        signedUrl: 'https://files.test/up',
        token: 't',
        path: 'p',
      } as never);
      await f.attachments.requestChatUploadUrls('job', CHAPTER, ME, [
        { filename: 'a.pdf', contentType: 'application/pdf', sizeBytes: 10 },
      ]);
      expect(
        f.mockStorageProvider.getSignedUploadUrl.mock.calls[0]?.[1],
      ).toMatch(/^shared\/job\//);

      store({ id: 'root' });
      await expect(send({ thread_root_id: 'root' })).rejects.toThrow(
        InvalidInputError,
      );
    });

    it('is named by anyone in it, and answers its id and name alone', async () => {
      await expect(name('Formal')).resolves.toEqual({
        id: 'job',
        name: 'Formal',
      });
      expect(f.mockSharedRepo.nameGroup).toHaveBeenCalledWith(
        'job',
        CHAPTER,
        ME,
        'Formal',
      );
      await expect(name(null)).resolves.toEqual({ id: 'job', name: null });
      expect(
        isUnnamedGroupDmName(
          f.mockSharedRepo.nameGroup.mock.calls[1]?.[3] ?? '',
        ),
      ).toBe(true);
      expect(f.mockChannelRepo.update).not.toHaveBeenCalled();
    });

    it('is not named with a name that stands for none, with nobody there, or by someone Frapp stopped', async () => {
      await expect(name(unnamedGroupDmName())).rejects.toThrow(
        InvalidInputError,
      );
      group({ closed: true });
      await expect(name('Formal')).rejects.toMatchObject({
        body: { code: 'chat.shared_closed' },
      });
      expect(f.mockSharedRepo.nameGroup).not.toHaveBeenCalled();

      group();
      f.mockSharedRepo.nameGroup.mockResolvedValue(false);
      await expect(name('Formal')).rejects.toThrow('Channel not found');
      f.mockSharedRepo.findStop.mockResolvedValue({ until: null });
      await expect(name('Formal')).rejects.toMatchObject({
        body: { code: 'chat.shared_stopped' },
      });
    });

    it('is left for good, with its notifications', async () => {
      await leave();
      expect(f.mockSharedRepo.leaveGroup).toHaveBeenCalledWith(
        'job',
        CHAPTER,
        ME,
      );
      expect(f.mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
      expect(f.mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
      expect(
        f.mockNotificationService.markChatChannelNotificationsRead,
      ).toHaveBeenCalled();

      f.mockSharedRepo.leaveGroup.mockResolvedValue(false);
      await expect(leave()).rejects.toThrow('Channel not found');
    });
  });

  it.each([
    ['a council’s channel', 'COUNCIL_JOB', COUNCIL],
    ['a conversation of two people', 'SHARED_DM', null],
  ] as const)('%s can’t be named', async (_, type, chapter_id) => {
    seated({}, { type, chapter_id });
    await expect(
      f.chatConversations.nameGroupConversation('job', CHAPTER, ME, 'Mine'),
    ).rejects.toThrow('Channel not found');
    expect(f.mockSharedRepo.nameGroup).not.toHaveBeenCalled();
    expect(f.mockChannelRepo.update).not.toHaveBeenCalled();
  });

  it('a council’s channel can’t be left', async () => {
    await expect(
      f.chatConversations.leaveChannel('job', CHAPTER, ME),
    ).rejects.toThrow('Channel not found');
    expect(f.mockReadReceiptRepo.hideDirectMessage).not.toHaveBeenCalled();
    expect(f.mockChannelRepo.leaveGroupDm).not.toHaveBeenCalled();
  });
});
