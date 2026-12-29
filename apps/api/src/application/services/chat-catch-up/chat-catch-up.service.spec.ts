import type { CatchUpMessageRow } from '#domain/repositories/chat-catch-up.repository.interface';
import { ChatCatchUpService } from './chat-catch-up.service';

const CHAPTER = 'chapter-a';
const READER = 'lee';
const CHANNEL = 'channel-general';
const NOW = new Date('2026-11-12T18:00:00.000Z');
const NAMES: Record<string, string> = {
  lee: 'Lee Park',
  sam: 'Sam Ortiz',
  dana: 'Dana Reyes',
  quiet: 'Quinn Shaw',
  blocked: 'Blake Hart',
};

let seq = 0;
const row = (
  sender: string | null,
  content: string,
  over: Partial<CatchUpMessageRow> = {},
): CatchUpMessageRow => {
  seq += 1;
  return {
    id: `msg-${seq}`,
    sender_id: sender,
    content,
    created_at: new Date(NOW.getTime() - (500 - seq) * 60_000).toISOString(),
    thread_root_id: null,
    mentions: [],
    ...over,
  };
};

/** A busy afternoon in #general: six messages by members who said yes. */
const afternoon = (): CatchUpMessageRow[] => [
  row('sam', 'Where are we holding formal this year?'),
  row('dana', 'The boathouse quoted us 900 for the night.'),
  row('sam', 'We voted last night and the boathouse it is.'),
  row('dana', 'Deposits are due Friday at noon.'),
  row('sam', '@Lee Park can you book the bus by Thursday?', {
    mentions: [READER],
  }),
  row('lee', 'On it.'),
];

function build(options: {
  rows?: CatchUpMessageRow[];
  total?: number;
  yes?: string[];
  blocked?: string[];
  chatSwitch?: boolean;
  channel?: Record<string, unknown>;
  thread?: 'missing';
  /** Thread roots the repository says are recruitment candidate cards. */
  rushRootIds?: string[];
  place?: {
    channel_id: string;
    created_at: string;
    thread_root_id: string | null;
  };
}) {
  const rows = options.rows ?? afternoon();
  const stretch = { messages: rows, total: options.total ?? rows.length };
  const channels = {
    readable: jest.fn(async (): Promise<Record<string, unknown> | null> => ({
      id: CHANNEL,
      name: 'general',
      type: 'PUBLIC',
      is_audit_log: false,
      ...options.channel,
    })),
  };
  const yes = new Set(options.yes ?? ['lee', 'sam', 'dana', 'blocked']);
  const consent = {
    chapterSwitchOn: jest.fn(async () => options.chatSwitch ?? true),
    chatAuthorsWhoSaidYes: jest.fn(
      async (_chapter: string, ids: readonly string[]) =>
        new Set(ids.filter((id) => yes.has(id))),
    ),
  };
  const stretches = {
    findRushRootIds: jest.fn(
      async (_rootIds: readonly string[]): Promise<ReadonlySet<string>> =>
        new Set(options.rushRootIds ?? []),
    ),
    readThread: jest.fn(async () =>
      options.thread === 'missing' ? null : stretch,
    ),
    readChannelWindow: jest.fn(
      async (_input: {
        from?: string;
        before?: string;
        limit: number;
        keep: 'newest' | 'oldest';
      }) => stretch,
    ),
    readConversationFrom: jest.fn(
      async (_input: {
        chapterId: string;
        channelId: string;
        anchorId?: string | null;
        anchorAt?: string | null;
        before?: string;
        limit: number;
      }) => stretch,
    ),
    locateMessage: jest.fn(
      async (_input: { chapterId: string; messageId: string }) =>
        options.place === undefined ? null : options.place,
    ),
    // Not read by Catch me up: Ask History's check (#7425).
    locateMessages: jest.fn(async () => new Map()),
    // Nor these: Ask's tools read the names of files (#9330).
    findFileMessages: jest.fn(async () => ({ messages: [], cut: false })),
    fileNames: jest.fn(async () => new Map([['m-1', ['Budget.xlsx']]])),
  };
  const blocks = {
    findBlockedUserIds: jest.fn(async () => options.blocked ?? []),
  };
  const users = {
    findDisplayIdentitiesByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({
        id,
        display_name: NAMES[id] ?? '',
        avatar_url: null,
      })),
    ),
  };
  const service = new ChatCatchUpService(
    channels as never,
    consent as never,
    stretches,
    blocks,
    users,
  );
  return { service, channels, consent, stretches, blocks, users };
}

beforeEach(() => {
  seq = 0;
});

describe('ChatCatchUpService', () => {
  // The summary of a member's time away reads its channels here (#8298).
  describe('readNew', () => {
    const reader = { chapterId: CHAPTER, userId: READER };
    const from = '2026-11-12T00:00:00.000Z';
    const channels = [
      { id: CHANNEL, name: 'general', from },
      { id: 'channel-house', name: 'house', from },
    ];

    it('reads each channel from its own moment and keeps its messages under it', async () => {
      const { service, stretches, channels: access } = build({});
      stretches.readChannelWindow
        .mockResolvedValueOnce({
          messages: [row('sam', 'Bus at 6.'), row('quiet', 'Not this one.')],
          total: 2,
        })
        .mockResolvedValueOnce({
          messages: [
            row('dana', 'Door code changed.', { mentions: [READER] }),
            row('lee', '@here thanks', { mentions: [READER] }),
          ],
          total: 2,
        });

      const read = await service.readNew(reader, channels, 60);

      expect(stretches.readChannelWindow).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        channelId: 'channel-house',
        from,
        limit: 60,
        keep: 'newest',
      });
      expect(read?.readerName).toBe('Lee Park');
      expect(
        read?.channels.map(({ name, messages }) => [
          name,
          messages.map((m) => [m.senderName, m.mentionsReader]),
        ]),
      ).toEqual([
        // Quinn has not said yes, so their message is nowhere in it.
        ['general', [['Sam Ortiz', false]]],
        // The reader's own @here never addresses them.
        [
          'house',
          [
            ['Dana Reyes', true],
            ['Lee Park', false],
          ],
        ],
      ]);
      // The caller checked access to every channel it names.
      expect(access.readable).not.toHaveBeenCalled();
    });

    it('leaves out a member the reader blocked and an imported message nobody linked', async () => {
      const { service } = build({
        rows: [
          row('blocked', 'Formal is cancelled.'),
          row(null, 'From the old server.'),
          row('sam', 'Formal is on.'),
        ],
        blocked: ['blocked'],
      });
      const read = await service.readNew(reader, channels.slice(0, 1), 60);
      expect(read?.channels[0].messages.map((m) => m.content)).toEqual([
        'Formal is on.',
      ]);
    });

    it('reads nothing while the chapter has chat switched off', async () => {
      const { service, stretches } = build({ chatSwitch: false });
      await expect(service.readNew(reader, channels, 60)).resolves.toBeNull();
      expect(stretches.readChannelWindow).not.toHaveBeenCalled();
    });
  });

  // Ask's tools read a channel through the same reader (#4900).
  describe('readStretch', () => {
    const reader = { chapterId: CHAPTER, userId: READER };
    const window = { channelId: CHANNEL, limit: 20 };

    it('returns the readable messages with names', async () => {
      const { service, stretches } = build({});
      const read = await service.readStretch(reader, window);
      expect(read).toMatchObject({
        channel: { id: CHANNEL, name: 'general' },
        leftOut: 0,
        notRead: 0,
        chatOff: false,
      });
      expect(read?.messages.map((message) => message.senderName)).toEqual([
        'Sam Ortiz',
        'Dana Reyes',
        'Sam Ortiz',
        'Dana Reyes',
        'Sam Ortiz',
        'Lee Park',
      ]);
      expect(read?.messages[4].mentionsReader).toBe(true);
      expect(stretches.readChannelWindow).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        channelId: CHANNEL,
        limit: 20,
        keep: 'newest',
      });
    });

    it('leaves out and counts authors who have not said yes, and leaves a blocked member out uncounted', async () => {
      const { service } = build({
        rows: [
          row('sam', 'Bus leaves at six.'),
          row('quiet', 'I never agreed to this.'),
          row(null, 'An imported line nobody linked.'),
          row('blocked', 'You blocked me.'),
        ],
        yes: ['sam', 'blocked'],
        blocked: ['blocked'],
      });
      const read = await service.readStretch(reader, window);
      expect(read?.messages.map((message) => message.content)).toEqual([
        'Bus leaves at six.',
      ]);
      expect(read?.leftOut).toBe(2);
    });

    it('says how much of a longer stretch was not read', async () => {
      const { service } = build({ total: 240 });
      const read = await service.readStretch(reader, window);
      expect(read?.notRead).toBe(234);
    });

    it('is null for a channel the reader can’t open, and reads nothing', async () => {
      const { service, channels, stretches, consent } = build({});
      channels.readable.mockResolvedValueOnce(null);
      expect(await service.readStretch(reader, window)).toBeNull();
      expect(stretches.readChannelWindow).not.toHaveBeenCalled();
      expect(consent.chatAuthorsWhoSaidYes).not.toHaveBeenCalled();
    });

    it.each([
      [{ type: 'DM' }],
      [{ type: 'GROUP_DM' }],
      [{ is_audit_log: true }],
    ])('is null for %j, and reads nothing', async (channel) => {
      const { service, stretches } = build({ channel });
      expect(await service.readStretch(reader, window)).toBeNull();
      expect(stretches.readChannelWindow).not.toHaveBeenCalled();
    });

    it('reads nothing while the chapter has chat switched off', async () => {
      const { service, stretches } = build({ chatSwitch: false });
      expect(await service.readStretch(reader, window)).toMatchObject({
        messages: [],
        chatOff: true,
      });
      expect(stretches.readChannelWindow).not.toHaveBeenCalled();
    });

    it('passes the bounds and the end to keep', async () => {
      const { service, stretches } = build({});
      await service.readStretch(reader, {
        channelId: CHANNEL,
        from: '2026-11-01T00:00:00.000Z',
        before: '2026-11-08T00:00:00.000Z',
        limit: 4,
        keep: 'oldest',
      });
      expect(stretches.readChannelWindow).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        channelId: CHANNEL,
        from: '2026-11-01T00:00:00.000Z',
        before: '2026-11-08T00:00:00.000Z',
        limit: 4,
        keep: 'oldest',
      });
    });

    it('reads around a message: the messages before it, then it and what follows', async () => {
      const at = '2026-11-12T15:00:00.000Z';
      const { service, channels, stretches } = build({
        place: { channel_id: CHANNEL, created_at: at, thread_root_id: null },
      });
      const read = await service.readStretch(reader, {
        aroundMessageId: 'msg-hit',
        limit: 9,
      });
      expect(stretches.locateMessage).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        messageId: 'msg-hit',
      });
      // The channel is the message's own, and is checked like any other.
      expect(channels.readable).toHaveBeenCalledWith(CHANNEL, CHAPTER, READER);
      expect(
        stretches.readChannelWindow.mock.calls.map(([call]) => call),
      ).toEqual([
        expect.objectContaining({ before: at, limit: 4, keep: 'newest' }),
        // The message asked about is kept even when it is only a file.
        expect.objectContaining({
          from: at,
          limit: 5,
          keep: 'oldest',
          including: 'msg-hit',
        }),
      ]);
      expect(read?.notRead).toBe(0);
    });

    it('reads the thread when the message is a reply, or when the thread is asked for', async () => {
      const reply = build({
        place: {
          channel_id: CHANNEL,
          created_at: '2026-11-12T15:00:00.000Z',
          thread_root_id: 'msg-root',
        },
      });
      await reply.service.readStretch(reader, {
        aroundMessageId: 'msg-reply',
        limit: 20,
      });
      expect(reply.stretches.readThread).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        channelId: CHANNEL,
        rootId: 'msg-root',
        limit: 20,
        including: 'msg-reply',
      });

      const root = build({
        place: {
          channel_id: CHANNEL,
          created_at: '2026-11-12T15:00:00.000Z',
          thread_root_id: null,
        },
      });
      await root.service.readStretch(reader, {
        threadOfMessageId: 'msg-root',
        limit: 20,
      });
      expect(root.stretches.readThread).toHaveBeenCalledWith(
        expect.objectContaining({ rootId: 'msg-root' }),
      );
    });

    it('is null for a message that cannot be located (a direct message, another chapter, a rush thread)', async () => {
      const { service, channels } = build({});
      expect(
        await service.readStretch(reader, {
          aroundMessageId: 'msg-x',
          limit: 20,
        }),
      ).toBeNull();
      expect(channels.readable).not.toHaveBeenCalled();
    });

    it('is null for a thread that is not there', async () => {
      const { service } = build({
        thread: 'missing',
        place: {
          channel_id: CHANNEL,
          created_at: '2026-11-12T15:00:00.000Z',
          thread_root_id: 'msg-rush-card',
        },
      });
      expect(
        await service.readStretch(reader, {
          aroundMessageId: 'msg-r',
          limit: 20,
        }),
      ).toBeNull();
    });
  });

  describe('readConversation', () => {
    const reader = { chapterId: CHAPTER, userId: READER };
    const req = {
      channelId: CHANNEL,
      anchorId: 'msg-anchor',
      anchorAt: '2026-11-12T15:00:00.000Z',
      keep: 10,
      readLimit: 60,
    };

    it('returns null for a channel the reader can’t open, and reads no rows', async () => {
      const { service, channels, stretches, consent } = build({});
      channels.readable.mockResolvedValueOnce(null);
      expect(await service.readConversation(reader, req)).toBeNull();
      expect(stretches.readConversationFrom).not.toHaveBeenCalled();
      expect(consent.chatAuthorsWhoSaidYes).not.toHaveBeenCalled();
    });

    it.each([
      [{ type: 'DM' }],
      [{ type: 'GROUP_DM' }],
      [{ is_audit_log: true }],
    ])('returns null for %j, and reads no rows', async (channel) => {
      const { service, stretches } = build({ channel });
      expect(await service.readConversation(reader, req)).toBeNull();
      expect(stretches.readConversationFrom).not.toHaveBeenCalled();
    });

    it('returns chatOff: true and reads no rows when the chat switch is off', async () => {
      const { service, stretches } = build({ chatSwitch: false });
      expect(await service.readConversation(reader, req)).toMatchObject({
        channel: { id: CHANNEL, name: 'general' },
        messages: [],
        leftOut: 0,
        withheld: [],
        notRead: 0,
        chatOff: true,
      });
      expect(stretches.readConversationFrom).not.toHaveBeenCalled();
    });

    it('skips four withheld or blocked rows before consenting ones, counts only withheld before the stop point, and applies keep after filtering', async () => {
      const rows = [
        row('quiet', 'Opted out 1.'),
        row('blocked', 'Blocked 1.'),
        row(null, 'Unlinked 1.'),
        row('blocked', 'Blocked 2.'),
        row('sam', 'Consenting 1.'),
        row('dana', 'Consenting 2.'),
        // After keep=2 is satisfied, neither withheld nor consenting rows are counted or kept.
        row('quiet', 'Opted out after stop.'),
        row('sam', 'Consenting 3.'),
      ];
      const { service, stretches } = build({
        rows,
        total: 12,
        yes: ['sam', 'dana', 'blocked'],
        blocked: ['blocked'],
      });

      const read = await service.readConversation(reader, {
        ...req,
        keep: 2,
        readLimit: 60,
      });

      expect(stretches.readConversationFrom).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        channelId: CHANNEL,
        anchorId: 'msg-anchor',
        anchorAt: '2026-11-12T15:00:00.000Z',
        limit: 60,
      });
      expect(read?.messages.map((m) => m.content)).toEqual([
        'Consenting 1.',
        'Consenting 2.',
      ]);
      // Only quiet (row 0) and unlinked (row 2) before the stop point:
      // blocked rows (1, 3) are never counted, and quiet (row 6) is after stop.
      expect(read?.leftOut).toBe(2);
      expect(read?.withheld.map((w) => w.id)).toEqual([rows[0].id, rows[2].id]);
      // 12 total - 6 walked before stopping = 6 not read.
      expect(read?.notRead).toBe(6);
      expect(read?.chatOff).toBe(false);
    });
  });

  describe('withFiles', () => {
    it("names each message's files, and leaves one with none as it was (#9330)", async () => {
      const { service, stretches } = build({});
      const message = (id: string) => ({
        id,
        senderId: 'sam',
        senderName: 'Sam Ortiz',
        content: 'Here it is.',
        createdAt: '2026-11-12T00:00:00.000Z',
        threadRootId: null,
        mentionsReader: false,
      });
      const reader = { chapterId: CHAPTER, userId: READER };
      expect(
        await service.withFiles(reader, [message('m-1'), message('m-2')]),
      ).toEqual([
        { ...message('m-1'), files: ['Budget.xlsx'] },
        message('m-2'),
      ]);
      expect(stretches.fileNames).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        messageIds: ['m-1', 'm-2'],
      });
      stretches.fileNames.mockClear();
      expect(await service.withFiles(reader, [])).toEqual([]);
      expect(stretches.fileNames).not.toHaveBeenCalled();
    });
  });

  describe('readableAmong', () => {
    it('applies the stretch rule to rows a caller already holds', async () => {
      const { service } = build({ yes: ['sam'], blocked: ['blocked'] });
      const read = await service.readableAmong(
        { chapterId: CHAPTER, userId: READER },
        [
          row('sam', 'Bus leaves at six.'),
          row('quiet', 'Not agreed.'),
          row('blocked', 'Blocked.'),
        ],
      );
      expect(read.messages.map((message) => message.senderName)).toEqual([
        'Sam Ortiz',
      ]);
      expect(read.leftOut).toBe(1);
      // Which message, and whose: for a caller that counts each once.
      expect(read.withheld).toEqual([
        {
          id: expect.any(String),
          senderId: 'quiet',
          createdAt: expect.any(String),
        },
      ]);
      expect(read.chatOff).toBe(false);
    });

    it('keeps what kind each message is, so a line can name an announcement (#4915)', async () => {
      const { service } = build({ yes: ['sam'] });
      const read = await service.readableAmong(
        { chapterId: CHAPTER, userId: READER },
        [
          row('sam', 'Dues are due November 20.', { kind: 'announcement' }),
          row('sam', 'old server days', { kind: 'imported' }),
          row('sam', 'Bus leaves at six.'),
        ],
      );
      expect(read.messages.map((message) => message.kind)).toEqual([
        'announcement',
        'imported',
        undefined,
      ]);
    });

    it('drops a reply under a recruitment candidate’s card, and counts it nowhere (#5180)', async () => {
      const { service, stretches } = build({
        yes: ['sam'],
        rushRootIds: ['rush-card'],
      });
      const read = await service.readableAmong(
        { chapterId: CHAPTER, userId: READER },
        [
          row('sam', 'He seemed great at the cookout.', {
            thread_root_id: 'rush-card',
          }),
          row('sam', 'Bus leaves at six.', { thread_root_id: 'plan' }),
          row('sam', 'Formal is Friday.'),
        ],
      );
      expect(stretches.findRushRootIds).toHaveBeenCalledWith([
        'rush-card',
        'plan',
      ]);
      expect(read.messages.map((message) => message.content)).toEqual([
        'Bus leaves at six.',
        'Formal is Friday.',
      ]);
      expect(read.leftOut).toBe(0);
    });

    it('reads nothing for no rows', async () => {
      const { service, consent } = build({});
      expect(
        await service.readableAmong({ chapterId: CHAPTER, userId: READER }, []),
      ).toEqual({ messages: [], leftOut: 0, withheld: [], chatOff: false });
      expect(consent.chatAuthorsWhoSaidYes).not.toHaveBeenCalled();
    });

    it('reads nothing and counts nothing while the chapter has chat off for AI', async () => {
      const { service, consent } = build({ yes: ['sam'], chatSwitch: false });
      expect(
        await service.readableAmong({ chapterId: CHAPTER, userId: READER }, [
          row('sam', 'Bus leaves at six.'),
          row('quiet', 'Not agreed.'),
        ]),
      ).toEqual({ messages: [], leftOut: 0, withheld: [], chatOff: true });
      expect(consent.chatAuthorsWhoSaidYes).not.toHaveBeenCalled();
    });
  });
});
