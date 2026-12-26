import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import { ChatMessageDuplicateError } from '#domain/repositories/chat.repository.interface';
import type { ChatMessage } from '#domain/entities/chat.entity';
import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';

describe('ChatCardService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockNotificationService: ChatServiceFixture['mockNotificationService'];
  let chatCards: ChatServiceFixture['chatCards'];
  let channelAccess: ChatServiceFixture['channelAccess'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockMemberRepo,
      mockNotificationService,
      chatCards,
      channelAccess,
    } = await createChatServiceFixture());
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
      chatCards.sendMinutesCard({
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
        NotFoundError,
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
      await expect(
        chatCards.privatizeEventCards('ch-1', [EVENT]),
      ).resolves.toBe(1);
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
      await chatCards.privatizeEventCards('ch-1', [EVENT]);
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ content: TOKEN }),
      );
    });

    it('rewrites the in-app rows for every member, naming no event', async () => {
      mockMessageRepo.findLiveEventCards.mockResolvedValue([
        card({ content_is_label: true }, 'Paul scheduled "Officers dinner"'),
      ] as never);
      await chatCards.privatizeEventCards('ch-1', [EVENT]);
      const [, , preview, readers] =
        mockNotificationService.rewriteChatMessagePreview.mock.calls[0];
      expect(preview).not.toContain('Officers dinner');
      expect(readers).toEqual(['user-1', 'user-2']);
    });

    it('reads no members when there is no card', async () => {
      await expect(
        chatCards.privatizeEventCards('ch-1', [EVENT]),
      ).resolves.toBe(0);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });
  });

  describe('sendRecordMention (#8187)', () => {
    const DOC = '11111111-2222-4333-8444-555555555555';
    const TOKEN = `https://app.frapp.live/documents?document=${DOC}`;
    const send = (overrides: Record<string, unknown> = {}) =>
      chatCards.sendRecordMention({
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
        NotFoundError,
      );
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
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

    it('closes it through the write that won’t erase a Schedule or its ending', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLiveAndUnended.mockImplementation(
        async (_id: string, data: Partial<ChatMessage>) => ({
          ...card,
          ...data,
        }),
      );

      const closed = await chatCards.closeCard('msg-1', 'ch-1', 'user-1');

      expect(mockMessageRepo.updateIfLiveAndUnended).toHaveBeenCalledWith(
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

    it('tells its ending of the close, and the close stands when that fails (#9181)', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLiveAndUnended.mockImplementation(
        async (_id: string, data: Partial<ChatMessage>) => ({
          ...card,
          ...data,
        }),
      );
      const listener = jest.fn().mockRejectedValue(new Error('down'));
      chatCards.onFindTimeClosed(listener);

      const closed = await chatCards.closeCard('msg-1', 'ch-1', 'user-1');

      expect(listener).toHaveBeenCalledWith('ch-1', closed);
      expect(closed.payload).toMatchObject({ closed_by: 'user-1' });
    });

    it('refuses a close that lost the race to a Schedule', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLiveAndUnended.mockResolvedValue(null);

      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Find a time is already closed');
    });

    it('is frozen with the Events module', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);

      await expect(
        chatCards.closeCard(
          'msg-1',
          'ch-1',
          'user-1',
          () => Promise.resolve(false),
          { events: false },
        ),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.updateIfLiveAndUnended).not.toHaveBeenCalled();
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

      const closed = await chatCards.closeCard('msg-1', 'ch-1', 'user-1');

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
        chatCards as unknown as {
          channelAccess: {
            assertChannelAccess: (...a: unknown[]) => Promise<unknown>;
          };
        }
      ).channelAccess;
      const refusal = new NotAllowedError('No access');
      const spy = jest
        .spyOn(access, 'assertChannelAccess')
        .mockRejectedValue(refusal);

      await expect(chatCards.closeCard('msg-1', 'ch-1', 'user-1')).rejects.toBe(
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
        chatCards.closeCard('msg-1', 'ch-1', 'user-1', async () => false),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();

      await chatCards.closeCard('msg-1', 'ch-1', 'user-1', async () => true);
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
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(message);
      expect(mockMessageRepo.updateIfLive).not.toHaveBeenCalled();
    });

    it('refuses a message that is not a sign-up card, and a deleted one', async () => {
      mockMessageRepo.findById.mockResolvedValue({ ...card, kind: 'poll' });
      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Message is not a sign-up, form or Find a time card');

      mockMessageRepo.findById.mockResolvedValue({ ...card, is_deleted: true });
      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Cannot close a deleted sign-up');
    });

    it('refuses when a delete lands between the read and the write', async () => {
      mockMessageRepo.findById.mockResolvedValue(card);
      mockMessageRepo.updateIfLive.mockResolvedValue(null);

      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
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
      const closed = await chatCards.closeCard('msg-1', 'ch-1', 'user-1');
      expect(closed.payload).toMatchObject({ closed_by: 'user-1' });

      mockMessageRepo.findById.mockResolvedValue({
        ...form,
        payload: { ...form.payload, closed_at: '2026-01-01T00:00:00.000Z' },
      });
      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('This form is already closed');

      mockMessageRepo.findById.mockResolvedValue({ ...form, sender_id: 'x' });
      await expect(
        chatCards.closeCard('msg-1', 'ch-1', 'user-1', async () => false),
      ).rejects.toThrow(
        'Only the form’s creator or a member who manages channels can close it',
      );
    });
  });
});
