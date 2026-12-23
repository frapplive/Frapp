import { actionItemKey } from '#domain/utils/minutes-action-item-key';
import {
  MINUTES_MESSAGES_PER_POST_MAX,
  MinutesMessagesService,
  minutesMessageId,
  tellItems,
} from './minutes-messages.service';
import { InvalidInputError } from '#domain/errors/domain-error';

const CHAPTER = '00000000-0000-4000-8000-000000000001';
const MEETING = '00000000-0000-4000-8000-000000000002';
const OFFICER = '00000000-0000-4000-8000-000000000003';
const RYAN = '00000000-0000-4000-8000-000000000004';
const CHANNEL = '00000000-0000-4000-8000-000000000005';

const RYAN_TELL = {
  message: 'The retreat moved.',
  to_user_id: RYAN,
  to_channel_id: null,
};
const item = (text: string, tell: unknown = null) => ({
  text,
  owner_user_id: null,
  due_date: null,
  ...(tell ? { tell } : {}),
});
const posted = (items: unknown[]) =>
  ({
    id: MEETING,
    chapter_id: CHAPTER,
    status: 'posted',
    content: { action_items: items },
  }) as never;

function build() {
  const chat = {
    getOrCreateDm: jest.fn(async () => ({ id: 'dm-1' })),
    sendMessage: jest.fn(async () => ({
      message: { id: 'msg-1' },
      deduplicated: false,
    })),
  };
  const sent = {
    claim: jest.fn(async () => true),
    setMessage: jest.fn(async () => undefined),
    release: jest.fn(async () => undefined),
    listForMeeting: jest.fn(async () => [] as { item_key: string }[]),
  };
  const members = {
    findByUserAndChapter: jest.fn(async () => ({ id: 'member-row' })),
  };
  const service = new MinutesMessagesService(
    chat as never,
    chat as never,
    sent as never,
    members as never,
  );
  return { service, chat, sent, members };
}

describe('MinutesMessagesService (2026-12-03)', () => {
  it('sends a member’s message as a direct message from the officer who posts', async () => {
    const { service, chat, sent } = build();
    const done = await service.sendPosted(
      posted([
        item('Tell Ryan Ellis the retreat moved', {
          message: 'The retreat moved to Saturday.',
          to_user_id: RYAN,
          to_channel_id: null,
        }),
        item('Book the bus'),
      ]),
      OFFICER,
    );
    const key = actionItemKey('Tell Ryan Ellis the retreat moved');
    expect(chat.getOrCreateDm).toHaveBeenCalledWith({
      chapter_id: CHAPTER,
      member_ids: [OFFICER, RYAN],
    });
    expect(chat.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel_id: 'dm-1',
        sender_id: OFFICER,
        content: 'The retreat moved to Saturday.',
        client_message_id: minutesMessageId(MEETING, key),
      }),
    );
    expect(sent.setMessage).toHaveBeenCalledWith(CHAPTER, MEETING, key, {
      channel_id: 'dm-1',
      message_id: 'msg-1',
    });
    expect([...done]).toEqual([key]);
  });

  it('posts a channel’s message in the channel', async () => {
    const { service, chat } = build();
    await service.sendPosted(
      posted([
        item('Tell the brotherhood committee the retreat moved', {
          message: 'The retreat moved.',
          to_user_id: null,
          to_channel_id: CHANNEL,
        }),
      ]),
      OFFICER,
    );
    expect(chat.getOrCreateDm).not.toHaveBeenCalled();
    expect(chat.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel_id: CHANNEL, sender_id: OFFICER }),
    );
  });

  it('sends an item already claimed by an earlier try only once', async () => {
    const { service, chat, sent } = build();
    sent.claim.mockResolvedValue(false);
    const done = await service.sendPosted(
      posted([
        item('Tell Ryan Ellis the retreat moved', {
          message: 'The retreat moved.',
          to_user_id: RYAN,
          to_channel_id: null,
        }),
      ]),
      OFFICER,
    );
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(done.size).toBe(0);
  });

  it('gives the item back when the chat refuses it, so it stays a task', async () => {
    const { service, sent, chat } = build();
    chat.sendMessage.mockRejectedValue(
      new InvalidInputError('You cannot post here'),
    );
    const done = await service.sendPosted(
      posted([
        item('Tell Ryan Ellis the retreat moved', {
          message: 'The retreat moved.',
          to_user_id: RYAN,
          to_channel_id: null,
        }),
      ]),
      OFFICER,
    );
    expect(sent.release).toHaveBeenCalled();
    expect(done.size).toBe(0);
  });

  it('sends nothing to a member who has left, even over a DM they still have', async () => {
    const { service, chat, sent, members } = build();
    members.findByUserAndChapter.mockResolvedValue(null as never);
    const done = await service.sendPosted(
      posted([item('Tell Ryan Ellis the retreat moved', RYAN_TELL)]),
      OFFICER,
    );
    expect(chat.getOrCreateDm).not.toHaveBeenCalled();
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(sent.release).toHaveBeenCalled();
    expect(done.size).toBe(0);
  });

  it('counts a delivered message as sent when recording it fails, and keeps its claim', async () => {
    const { service, sent } = build();
    sent.setMessage.mockRejectedValue(new Error('network'));
    const done = await service.sendPosted(
      posted([item('Tell Ryan Ellis the retreat moved', RYAN_TELL)]),
      OFFICER,
    );
    expect(sent.release).not.toHaveBeenCalled();
    expect([...done]).toEqual([
      actionItemKey('Tell Ryan Ellis the retreat moved'),
    ]);
  });

  it('goes on to the next item when one item\u2019s claim fails', async () => {
    const { service, sent, chat } = build();
    sent.claim
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(true);
    const done = await service.sendPosted(
      posted([
        item('Tell Ryan Ellis the retreat moved', RYAN_TELL),
        item('Tell Ryan Ellis the bus is booked', {
          ...RYAN_TELL,
          message: 'The bus is booked.',
        }),
      ]),
      OFFICER,
    );
    expect(chat.sendMessage).toHaveBeenCalledTimes(1);
    expect([...done]).toEqual([
      actionItemKey('Tell Ryan Ellis the bus is booked'),
    ]);
  });

  it(`sends at most ${MINUTES_MESSAGES_PER_POST_MAX} messages for one post`, async () => {
    const { service, chat } = build();
    await service.sendPosted(
      posted(
        Array.from({ length: MINUTES_MESSAGES_PER_POST_MAX + 3 }, (_, n) =>
          item(`Tell Ryan Ellis news number ${n}`, RYAN_TELL),
        ),
      ),
      OFFICER,
    );
    expect(chat.sendMessage).toHaveBeenCalledTimes(
      MINUTES_MESSAGES_PER_POST_MAX,
    );
  });

  it('stops counting a claim that never got its message once it is stale', async () => {
    const { service, sent } = build();
    const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    sent.listForMeeting.mockResolvedValue([
      { item_key: 'sent', message_id: 'm', created_at: old },
      {
        item_key: 'sending',
        message_id: null,
        created_at: new Date().toISOString(),
      },
      { item_key: 'died', message_id: null, created_at: old },
    ] as never);
    expect([...(await service.sentKeys(CHAPTER, MEETING))]).toEqual([
      'sent',
      'sending',
    ]);
  });

  it('sends nothing for draft minutes, or to the poster themselves', async () => {
    const { service, chat } = build();
    await service.sendPosted(
      {
        ...(posted([]) as object),
        status: 'draft',
      } as never,
      OFFICER,
    );
    await service.sendPosted(
      posted([
        item('Tell Paul the bus is booked', {
          message: 'The bus is booked.',
          to_user_id: OFFICER,
          to_channel_id: null,
        }),
      ]),
      OFFICER,
    );
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });
});

describe('tellItems', () => {
  it('keeps only items with a message and someone to send it to, each wording once', () => {
    const tell = { message: 'Hi.', to_user_id: RYAN, to_channel_id: null };
    expect(
      tellItems([
        item('Tell Ryan hi', tell),
        item('Tell Ryan hi', tell),
        item('Tell Owen hi', { ...tell, to_user_id: null }),
        item('Book the bus'),
      ] as never).map((entry) => entry.item.text),
    ).toEqual(['Tell Ryan hi']);
  });
});

describe('minutesMessageId', () => {
  it('is a stable UUID for one item of one minutes', () => {
    const id = minutesMessageId(MEETING, 'k');
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(minutesMessageId(MEETING, 'k')).toBe(id);
    expect(minutesMessageId(MEETING, 'j')).not.toBe(id);
  });
});
