import { Test } from '@nestjs/testing';
import { unnamedGroupDmName } from '@repo/validation';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { CHAT_MEMBER_BLOCK_REPOSITORY } from '#domain/repositories/chat-moderation.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import type { ChatNotificationPreferenceRow } from '#domain/repositories/chat-notification-preference.repository.interface';
import { CHAT_PUSH_DISPATCH_REPOSITORY } from '#domain/repositories/chat-push-dispatch.repository.interface';
import { CHAT_THREAD_REPOSITORY } from '#domain/repositories/chat-thread.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SHARED_CONVERSATION_REPOSITORY } from '#domain/repositories/shared-conversation.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import {
  SPRING_TOKEN,
  eventNamesProviders,
  eventsRead,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { profilePhotoProviders } from '#test/helpers/profile-photo-url.stub';
import { ChannelAccessService } from '../services/channel-access.service';
import {
  ChannelCacheService,
  type CachedChannelRow,
} from '../services/channel-cache.service';
import { ChatBlockService } from '../services/chat-block.service';
import {
  NotificationService,
  type NotifyMembersOptions,
  type NotifyPayload,
} from '../services/notification.service';
import { RbacService } from '../services/rbac.service';
import { TaskMentionService } from '../services/task-mention.service';
import { ChatPushWorkerService } from './chat-push-worker.service';

const COUNCIL = 'council';
const ALPHA = 'alpha';
const KAPPA = 'kappa';
const SAID = '2026-12-12T12:00:00.000Z';

const PRESIDENTS: CachedChannelRow = {
  id: 'presidents',
  chapter_id: COUNCIL,
  name: 'presidents',
  type: 'COUNCIL_JOB',
  is_read_only: false,
  member_ids: null,
  who_can_see: null,
  who_can_post: null,
  default_notification_level: null,
};

/**
 * Pushes about a conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`). Theo sends for Kappa Tau; Ana
 * and Al read for Alpha, Kim for Kappa Tau and Dana for the council.
 */
describe('ChatPushWorkerService, between chapters', () => {
  const findReaders = jest.fn();
  const findMessage = jest.fn();
  const findForUsers = jest.fn();
  const findPersonBlockersAmong = jest.fn();
  const findByIds = jest.fn();
  const findFollowStates = jest.fn();
  const remindFrom = jest.fn();
  const notifyMembers = jest.fn();
  let eventRepo: ReturnType<typeof eventsRead>;
  let worker: ChatPushWorkerService;

  const seat = (
    user_id: string,
    chapter_id: string,
    since: string | null = null,
  ) => ({ user_id, chapter_id, since });

  const say = (over: Record<string, unknown> = {}) =>
    worker.handleMessage({
      id: 'm-1',
      channel_id: PRESIDENTS.id,
      sender_id: 'theo',
      from_chapter_id: KAPPA,
      content: 'dues are late again',
      kind: 'text',
      mentions: [],
      created_at: SAID,
      ...over,
    });

  /** Who was told, by the chapter whose list it went in. */
  const told = () =>
    Object.fromEntries(
      notifyMembers.mock.calls.map(
        ([chapterId, userIds]: [string, string[]]) => [chapterId, userIds],
      ),
    );
  const sent = () =>
    notifyMembers.mock.calls[0] as [
      string,
      string[],
      NotifyPayload,
      NotifyMembersOptions | undefined,
    ];

  beforeEach(async () => {
    jest.resetAllMocks();
    findReaders.mockResolvedValue([
      seat('theo', KAPPA),
      seat('kim', KAPPA),
      seat('ana', ALPHA),
      seat('al', ALPHA),
      seat('dana', COUNCIL),
    ]);
    findForUsers.mockResolvedValue(new Map());
    findPersonBlockersAmong.mockResolvedValue(new Set());
    findByIds.mockResolvedValue([
      { id: COUNCIL, name: 'Greek Council' },
      { id: KAPPA, name: 'Kappa Tau' },
    ]);
    notifyMembers.mockImplementation(async (_chapterId, userIds) => ({
      insertedUserIds: userIds,
      preferenceSkippedUserIds: [],
      failedUserIds: [],
    }));
    eventRepo = eventsRead([spring()]);

    const mod = await Test.createTestingModule({
      providers: [
        ChatPushWorkerService,
        ChannelCacheService,
        ChannelAccessService,
        ChatBlockService,
        ...profilePhotoProviders(),
        ...eventNamesProviders(eventRepo),
        { provide: TaskMentionService, useValue: { remindFrom } },
        { provide: NotificationService, useValue: { notifyMembers } },
        {
          provide: SUPABASE_CLIENT,
          useValue: {
            channel: () => ({
              subscribe: jest.fn(),
              presenceState: () => ({}),
            }),
          },
        },
        {
          provide: CHAPTER_REPOSITORY,
          useValue: {
            findByIds,
            findById: async () => ({ enabled_modules: null }),
          },
        },
        {
          provide: USER_REPOSITORY,
          useValue: {
            findDisplayIdentitiesByIds: async () => [
              { id: 'theo', display_name: 'Theo Grant', avatar_url: null },
            ],
          },
        },
        {
          provide: MEMBER_REPOSITORY,
          useValue: {
            // Theo's nickname, which only his own chapter may read.
            findShownNicknames: async () => new Map([['theo', 'Teddy']]),
          },
        },
        {
          provide: SHARED_CONVERSATION_REPOSITORY,
          useValue: { findReaders },
        },
        {
          provide: CHAT_CHANNEL_REPOSITORY,
          useValue: { findPushRouting: async () => PRESIDENTS },
        },
        {
          provide: CHAT_MESSAGE_REPOSITORY,
          useValue: { findById: findMessage },
        },
        { provide: CHAT_THREAD_REPOSITORY, useValue: { findFollowStates } },
        {
          provide: CHAT_MEMBER_BLOCK_REPOSITORY,
          useValue: {
            findPersonBlockersAmong,
            // The council's own list, which knows of no block between two
            // people who aren't in it.
            findBlockersAmong: async () => new Set(),
          },
        },
        {
          provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
          useValue: { findForUsers },
        },
        { provide: CHAT_MUTE_REPOSITORY, useValue: {} },
        {
          provide: CHAT_PUSH_DISPATCH_REPOSITORY,
          useValue: { claim: async () => 'claimed' },
        },
        {
          provide: RbacService,
          // Nobody reads it through a role in the council.
          useValue: { getChapterMemberAccess: async () => [] },
        },
      ],
    }).compile();
    worker = mod.get(ChatPushWorkerService);
  });

  it('tells each person under the chapter they read it for', async () => {
    await say();

    expect(told()).toEqual({
      [KAPPA]: ['kim'],
      [ALPHA]: ['ana', 'al'],
      [COUNCIL]: ['dana'],
    });
  });

  it("names the sender with their chapter and the channel with its council, and never their chapter's nickname", async () => {
    await say();

    const [, , payload] = sent();
    expect(payload.title).toBe(
      'Theo Grant, Kappa Tau, in #presidents, Greek Council',
    );
    expect(payload.communication).toMatchObject({
      senderId: 'theo',
      senderName: 'Theo Grant, Kappa Tau',
      groupName: '#presidents, Greek Council',
    });
    expect(payload).toMatchObject({
      body: 'dues are late again',
      priority: 'NORMAL',
      data: {
        between: true,
        senderId: 'theo',
        senderName: 'Theo Grant',
        target: { screen: 'chat', channelId: 'presidents' },
      },
    });
  });

  it('names the council once when the sender speaks for it', async () => {
    await say({ from_chapter_id: COUNCIL });

    expect(sent()[2]).toMatchObject({
      title: 'Theo Grant in #presidents, Greek Council',
      communication: { senderName: 'Theo Grant' },
    });
  });

  it('still pushes when the chapters can’t be named', async () => {
    findByIds.mockRejectedValue(new Error('down'));

    await say();

    expect(sent()[2].title).toBe('Theo Grant in #presidents');
    expect(Object.keys(told())).toHaveLength(3);
  });

  it('is an ordinary push in the announcements channel, which quiet hours hold back', async () => {
    worker.__setChannelForTest({
      ...PRESIDENTS,
      type: 'COUNCIL_ANNOUNCEMENTS',
      name: 'announcements',
    });

    await say({ sender_id: 'dana', from_chapter_id: COUNCIL });

    expect(sent()[2]).toMatchObject({ priority: 'NORMAL', category: 'chat' });
  });

  it('leaves out anyone who blocked the sender in any chapter, mentioned or not', async () => {
    findPersonBlockersAmong.mockImplementation(
      async (blocked: string, among: string[]) =>
        new Set(blocked === 'theo' ? among.filter((id) => id === 'ana') : []),
    );

    await say({ mentions: ['ana'] });

    expect(told()[ALPHA]).toEqual(['al']);
  });

  it('goes by the level each person set in their own chapter', async () => {
    const off = (
      user_id: string,
      chapter_id: string,
    ): ChatNotificationPreferenceRow => ({
      user_id,
      chapter_id,
      scope: 'channel',
      scope_id: PRESIDENTS.id,
      scope_kind: null,
      level: 'off',
    });
    findForUsers.mockImplementation(
      async (userIds: string[], chapterId: string) =>
        new Map(
          [off('ana', ALPHA), off('dana', COUNCIL)]
            .filter(
              (row) =>
                row.chapter_id === chapterId && userIds.includes(row.user_id),
            )
            .map((row) => [row.user_id, [row]]),
        ),
    );

    await say();

    expect(told()).toEqual({ [KAPPA]: ['kim'], [ALPHA]: ['al'] });
  });

  it('reaches someone it mentions through a channel they turned off, and says so', async () => {
    findForUsers.mockImplementation(async (userIds: string[]) =>
      userIds.includes('ana')
        ? new Map([
            [
              'ana',
              [
                {
                  user_id: 'ana',
                  chapter_id: ALPHA,
                  scope: 'channel',
                  scope_id: PRESIDENTS.id,
                  scope_kind: null,
                  level: 'off',
                },
              ],
            ],
          ])
        : new Map(),
    );

    await say({ mentions: ['ana'] });

    expect(told()[ALPHA]).toContain('ana');
    expect(sent()[3]?.overridesByUser?.get('ana')).toMatchObject({
      data: { mentioned: true },
    });
  });

  it('skips someone whose chapter joined after the message, though it mentions them', async () => {
    findReaders.mockResolvedValue([
      seat('ana', ALPHA, '2026-12-12T12:00:00.001Z'),
      seat('kim', KAPPA, '2026-12-12T12:00:00.000Z'),
    ]);

    await say({ mentions: ['ana'] });

    expect(told()).toEqual({ [KAPPA]: ['kim'] });
  });

  it('sends a reply to the thread’s followers, but not to one who can’t read how it began', async () => {
    findReaders.mockResolvedValue([
      seat('ana', ALPHA, '2026-12-11T00:00:00.000Z'),
      seat('kim', KAPPA),
      seat('dana', COUNCIL),
    ]);
    findMessage.mockResolvedValue({ created_at: '2026-12-10T00:00:00.000Z' });
    findFollowStates.mockResolvedValue(
      new Map([
        ['ana', 'following'],
        ['kim', 'following'],
      ]),
    );

    await say({ thread_root_id: 'root-1' });

    expect(told()).toEqual({ [KAPPA]: ['kim'] });
    expect(sent()[2].data?.target).toMatchObject({ threadRootId: 'root-1' });
  });

  it('names no event and reminds nobody of a task, which belong to one chapter', async () => {
    await say({ content: SPRING_TOKEN });

    expect(sent()[2].body).toBe('an event');
    expect(sent()[3]).toBeUndefined();
    expect(eventRepo.findByIds).not.toHaveBeenCalled();
    expect(remindFrom).not.toHaveBeenCalled();
  });

  describe('in a conversation of two people', () => {
    beforeEach(() => {
      worker.__setChannelForTest({
        ...PRESIDENTS,
        chapter_id: null,
        type: 'SHARED_DM',
        name: 'dm-theo-ana',
      });
      findReaders.mockResolvedValue([seat('theo', KAPPA), seat('ana', ALPHA)]);
    });

    it('is a direct message from someone at their chapter, to the other one', async () => {
      await say();

      expect(told()).toEqual({ [ALPHA]: ['ana'] });
      const [, , payload] = sent();
      expect(payload).toMatchObject({
        title: 'Theo Grant, Kappa Tau',
        body: 'dues are late again',
        communication: { senderName: 'Theo Grant, Kappa Tau' },
        data: {
          between: true,
          direct: true,
          chatKind: 'dm',
          senderId: 'theo',
          senderName: 'Theo Grant',
        },
      });
      // Its stored name is two ids.
      expect(JSON.stringify(payload)).not.toContain('dm-theo-ana');
      expect(payload.communication).not.toHaveProperty('groupName');
    });

    it('tells someone who blocked the sender nothing at all', async () => {
      findPersonBlockersAmong.mockResolvedValue(new Set(['ana']));
      await say();
      expect(notifyMembers).not.toHaveBeenCalled();
    });
  });

  describe('in a group', () => {
    const group = (name: string) => {
      worker.__setChannelForTest({
        ...PRESIDENTS,
        chapter_id: null,
        type: 'SHARED_GROUP',
        name,
      });
      findReaders.mockResolvedValue([
        seat('theo', KAPPA),
        seat('kim', KAPPA),
        seat('ana', ALPHA),
      ]);
    };

    it('is from whoever wrote, in the group once it has a name', async () => {
      group(unnamedGroupDmName());
      await say();
      expect(told()).toEqual({ [KAPPA]: ['kim'], [ALPHA]: ['ana'] });
      const [, , unnamed] = sent();
      expect(unnamed).toMatchObject({
        title: 'Theo Grant, Kappa Tau',
        data: { between: true, group: true, senderName: 'Theo Grant' },
      });
      expect(unnamed.data).not.toHaveProperty('direct');
      // The name it is stored under stands for none.
      expect(JSON.stringify(unnamed)).not.toContain('group-dm-');

      notifyMembers.mockClear();
      group('Formal');
      await say();
      expect(sent()[2].title).toBe('Theo Grant, Kappa Tau, in Formal');
    });

    it('pushes nobody it mentions who doesn’t read it', async () => {
      group('Formal');
      await say({ mentions: ['ana', 'nobody-tells'] });
      expect(Object.values(told()).flat().sort()).toEqual(['ana', 'kim']);
    });
  });

  it('is marked neither direct nor a group in a council’s channel', async () => {
    await say();
    expect(sent()[2].data).not.toHaveProperty('direct');
    expect(sent()[2].data).not.toHaveProperty('group');
  });

  it('tells the other chapters when one of them fails', async () => {
    const answer = notifyMembers.getMockImplementation()!;
    notifyMembers.mockImplementation(async (chapterId, userIds) => {
      if (chapterId === ALPHA) throw new Error('down');
      return (await answer(chapterId, userIds)) as unknown;
    });

    await say();

    expect(Object.keys(told()).sort()).toEqual([ALPHA, COUNCIL, KAPPA].sort());
  });

  it('pushes nobody when its readers can’t be read', async () => {
    findReaders.mockRejectedValue(new Error('down'));

    await say();

    expect(notifyMembers).not.toHaveBeenCalled();
  });
});
