import { Test } from '@nestjs/testing';
import { TaskMentionService } from '../services/task-mention.service';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import * as Sentry from '@sentry/nestjs';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { CHAT_THREAD_REPOSITORY } from '#domain/repositories/chat-thread.repository.interface';

/** Message threads (#3785): nobody follows anything unless a test says so. */
const threadRepoStub = {
  findFollowStates: jest.fn().mockResolvedValue(new Map()),
};
import {
  NotificationService,
  type NotifyMembersOptions,
  type NotifyPayload,
} from '../services/notification.service';
import {
  NOTIFICATION_PREFERENCE_REPOSITORY,
  NOTIFICATION_REPOSITORY,
  PUSH_TOKEN_REPOSITORY,
  PUSH_RECEIPT_TICKET_REPOSITORY,
  USER_SETTINGS_REPOSITORY,
} from '#domain/repositories/notification.repository.interface';
import { NOTIFICATION_PROVIDER } from '#domain/adapters/notification.interface';
import {
  CHAT_PUSH_CATCH_UP_LIMIT,
  CHAT_PUSH_CATCH_UP_MAX_PAGES,
  CHAT_PUSH_CATCH_UP_WINDOW_MS,
  CHAT_PUSH_CLAIM_RETENTION_MS,
  ChatPushWorkerService,
} from './chat-push-worker.service';
import type { ChatMessage } from '#domain/entities/chat.entity';
import {
  profilePhotoProviders,
  signedPhotoUrl,
} from '#test/helpers/profile-photo-url.stub';
import { chatPushPreview } from '../services/chat-push-preview';
import {
  CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
  type ChatNotificationPreferenceRow,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import { CHAT_PUSH_DISPATCH_REPOSITORY } from '#domain/repositories/chat-push-dispatch.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import { SHARED_CONVERSATION_REPOSITORY } from '#domain/repositories/shared-conversation.repository.interface';
import { ChannelAccessService } from '../services/channel-access.service';
import { RbacService } from '../services/rbac.service';
import {
  EMPTY_ACCESS_HOLDER,
  MEMBER_ACCESS_HOLDER,
} from '#domain/utils/channel-access';
import { ChatBlockService } from '../services/chat-block.service';
import {
  SPRING_ID,
  SPRING_LINE,
  SPRING_TOKEN,
  eventNamesProviders,
  eventsRead,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import {
  ChannelCacheService,
  type CachedChannelRow,
} from '../services/channel-cache.service';
import { SYSTEM_SENDER_ID } from '@repo/validation';
import { SupabaseQueryError } from '../../infrastructure/supabase/supabase-query-error';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<typeof import('@sentry/nestjs')>('@sentry/nestjs'),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}));

/**
 * `ChatBlockService` over a stub of its per-chapter filter, which is the one a
 * chapter's own channel asks. Conversations between chapters run on the real
 * service in `chat-push-worker.between.spec.ts`.
 */
function chapterBlocks(
  filterOutBlockers: (
    chapterId: string,
    senderId: string | null,
    recipientIds: string[],
  ) => Promise<string[]> | string[],
) {
  return {
    filterOutBlockersIn: (
      channel: CachedChannelRow,
      senderId: string | null,
      recipientIds: string[],
    ) => filterOutBlockers(channel.chapter_id ?? '', senderId, recipientIds),
  };
}

describe('ChatPushWorkerService', () => {
  let service: ChatPushWorkerService;
  let notifyUser: jest.Mock;
  let notifyMembers: jest.Mock;
  let timeZonesFor: jest.Mock;
  let delivered: jest.Mock;
  let findByChapter: jest.Mock;
  let eventRepo: ReturnType<typeof eventsRead>;
  let findForUsers: jest.Mock;
  let getEffectivePermissions: jest.Mock;
  let getChapterMemberAccess: jest.Mock;
  let filterOutBlockers: jest.Mock;
  let findDisplayIdentitiesByIds: jest.Mock;
  let findShownNicknames: jest.Mock;
  let claim: jest.Mock;
  let purgeBefore: jest.Mock;
  let findPushRouting: jest.Mock;
  // Task reminders a message carries (#6485): nobody reminded by default.
  const taskMentionsStub = { remindFrom: jest.fn() };

  /** Display names the sender lookup answers with; anyone else has none. */
  const NAMES: Record<string, string> = {
    sender: 'Sam Rivera',
    alice: 'Alice Chen',
  };

  const CHANNEL = {
    id: 'ch-1',
    chapter_id: 'chap-1',
    name: 'random',
    default_notification_level: null,
    is_read_only: false,
    type: 'PUBLIC',
    member_ids: null,
    who_can_see: null,
    who_can_post: null,
  } satisfies CachedChannelRow;

  const ANNOUNCEMENT_CHANNEL = {
    ...CHANNEL,
    id: 'ch-announce',
    name: 'announcements',
    is_read_only: true,
  } satisfies CachedChannelRow;

  beforeEach(async () => {
    notifyUser = jest.fn().mockResolvedValue(undefined);
    delivered = jest.fn();
    timeZonesFor = jest.fn().mockResolvedValue(new Map());
    notifyMembers = jest.fn(
      async (
        chapterId: string,
        userIds: readonly string[],
        payload: NotifyPayload,
        options?: NotifyMembersOptions,
      ) => {
        for (const userId of userIds) {
          const override = options?.overridesByUser?.get(userId);
          const resolved: NotifyPayload = override
            ? {
                ...payload,
                ...(override.title !== undefined
                  ? { title: override.title }
                  : {}),
                ...(override.body !== undefined ? { body: override.body } : {}),
                ...(override.data !== undefined
                  ? { data: { ...(payload.data ?? {}), ...override.data } }
                  : {}),
              }
            : payload;
          delivered(userId, chapterId, resolved);
        }
        return {
          insertedUserIds: [...userIds],
          preferenceSkippedUserIds: [],
          failedUserIds: [],
        };
      },
    );
    eventRepo = eventsRead([spring()]);
    taskMentionsStub.remindFrom.mockReset().mockResolvedValue([]);
    findShownNicknames = jest.fn().mockResolvedValue(new Map());
    findDisplayIdentitiesByIds = jest.fn(async (ids: string[]) =>
      ids
        .filter((id) => NAMES[id])
        .map((id) => ({ id, display_name: NAMES[id], avatar_url: null })),
    );
    findByChapter = jest.fn();
    // Default: this instance wins every claim, so the rule-chain cases below
    // run as a single instance would. The claim cases override it.
    claim = jest.fn().mockResolvedValue('claimed');
    purgeBefore = jest.fn().mockResolvedValue(0);
    findForUsers = jest.fn().mockResolvedValue(new Map());
    // Every test but the lookup cases seeds its channel through
    // `__setChannelForTest`, so the read never runs for them.
    findPushRouting = jest.fn().mockResolvedValue(null);
    getEffectivePermissions = jest.fn().mockResolvedValue([]);
    getChapterMemberAccess = jest.fn(async () => {
      // Default: the roster the case seeded through `findByChapter`, each an
      // ordinary member holding `members:view` (#5643). Read off the mock's
      // implementation, so the roster's own call count stays the worker's.
      const roster: { user_id: string }[] =
        (await findByChapter.getMockImplementation()?.()) ?? [];
      return roster.map(({ user_id }) => ({
        user_id,
        channel_access: MEMBER_ACCESS_HOLDER,
      }));
    });
    // Default: nobody has blocked the sender. Answered from the recipients
    // actually passed in rather than a fixed array, for the reason `setPrefs`
    // gives below — a static answer would stay green if the worker started
    // asking about the wrong audience.
    filterOutBlockers = jest.fn(
      async (
        _chapterId: string,
        _senderId: string | null,
        recipientIds: string[],
      ) => recipientIds,
    );

    service = await compileWorker({ claim, purgeBefore });
  });

  /**
   * One worker over this file's shared stubs, with its own claim store. Each
   * call is a separate instance (its own channel cache and presence
   * map), which is what the cross-instance claim cases need: two of these
   * behind one claim store are two API processes behind one database.
   */
  function channelAccessProviders(findPushRoutingFn: jest.Mock) {
    return [
      {
        provide: CHAT_CHANNEL_REPOSITORY,
        useValue: { findPushRouting: findPushRoutingFn },
      },
      { provide: CHAT_MESSAGE_REPOSITORY, useValue: {} },
      { provide: CHAT_MUTE_REPOSITORY, useValue: {} },
      { provide: SHARED_CONVERSATION_REPOSITORY, useValue: {} },
      ChannelAccessService,
    ];
  }

  function commonWorkerProviders(overrides?: {
    openChannel?: jest.Mock;
    findByChapterFn?: jest.Mock;
    channelCache?: ChannelCacheService;
  }) {
    const openChannel =
      overrides?.openChannel ??
      jest.fn(() => ({
        subscribe: jest.fn(),
        presenceState: () => ({}),
      }));
    return [
      ChatPushWorkerService,
      { provide: TaskMentionService, useValue: taskMentionsStub },
      {
        provide: CHAPTER_REPOSITORY,
        useValue: {
          findById: jest.fn().mockResolvedValue({ enabled_modules: null }),
        },
      },
      ...profilePhotoProviders(),
      ...eventNamesProviders(eventRepo),
      { provide: CHAT_THREAD_REPOSITORY, useValue: threadRepoStub },
      { provide: USER_REPOSITORY, useValue: { findDisplayIdentitiesByIds } },
      overrides?.channelCache
        ? { provide: ChannelCacheService, useValue: overrides.channelCache }
        : ChannelCacheService,
      {
        // Only the presence subscription reaches the client directly; every
        // test seeds its channel through `__setChannelForTest`. An empty
        // roster by default: nobody is reading.
        provide: SUPABASE_CLIENT,
        useValue: { channel: openChannel },
      },
      {
        provide: MEMBER_REPOSITORY,
        useValue: {
          findByChapter: overrides?.findByChapterFn ?? findByChapter,
          findShownNicknames,
        },
      },
    ];
  }

  async function compileWorker(
    dispatches: {
      claim: (messageId: string) => Promise<string>;
      purgeBefore?: jest.Mock;
      unclaimedSince?: jest.Mock;
    },
    openChannel: jest.Mock = jest.fn(() => ({
      subscribe: jest.fn(),
      presenceState: () => ({}),
    })),
  ): Promise<ChatPushWorkerService> {
    const mod = await Test.createTestingModule({
      providers: [
        ...commonWorkerProviders({ openChannel }),
        {
          provide: NotificationService,
          useValue: { notifyUser, notifyMembers, timeZonesFor },
        },
        {
          provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
          useValue: { findForUsers },
        },
        ...channelAccessProviders(findPushRouting),
        { provide: CHAT_PUSH_DISPATCH_REPOSITORY, useValue: dispatches },
        {
          provide: RbacService,
          useValue: { getEffectivePermissions, getChapterMemberAccess },
        },
        {
          provide: ChatBlockService,
          useValue: chapterBlocks(filterOutBlockers),
        },
      ],
    }).compile();

    const worker = mod.get(ChatPushWorkerService);
    // A catch-up waits for presence to sync before it fans out; the cases
    // that test that wait set it back.
    worker.__setCatchUpPresenceSyncMsForTest(0);
    return worker;
  }

  function setMembers(userIds: string[]) {
    findByChapter.mockResolvedValue(userIds.map((id) => ({ user_id: id })));
  }

  /** Members who hold these roles, for a decision that reads them. */
  function setReaders(rolesByUser: Record<string, string[]>) {
    const readers = Object.entries(rolesByUser).map(([user_id, role_ids]) => ({
      user_id,
      role_ids,
      permissions: new Set<string>(),
      channel_access: MEMBER_ACCESS_HOLDER,
    }));
    setMembers(Object.keys(rolesByUser));
    getChapterMemberAccess.mockResolvedValue(readers);
  }

  /**
   * Answer the preference read from the ids it was actually asked about.
   *
   * A `mockResolvedValue(new Map([['a', [pref]]]))` answers for `'a'` no matter
   * who the worker asked about, so a regression to the wrong audience — the
   * sender's id, an empty array — leaves every mute test green.
   * `docs/guides/testing.md` names that static form as the hazard that replaced
   * the old per-user stub's; this is the `chat-push-worker.realtime.spec.ts`
   * `setPrefs` shape, for the same reason.
   *
   * **Only for the workers built by the `beforeEach` module.** The nested
   * `channel cache eviction race (#988)` block compiles its own module with its
   * own `findForUsers` stub, which this helper does not touch — calling it from
   * there would configure a mock that worker never consults, and the test would
   * pass because no preference was read at all. That is the same "green for the
   * wrong reason" failure this helper exists to remove, so it is worth the two
   * lines to say it here rather than rediscover it.
   *
   * It does **not** discriminate `readerIds` from `recipientIds` (`findForUsers`
   * receives `readerIds`, before block filtering). Both tests using it run a
   * roster where every member can read the channel and nobody blocked the
   * sender, so the two arrays are equal and a swap is invisible — catching
   * non-readers needs a fixture with a member who cannot read the channel,
   * which is `ChannelAccessService.channelReaders` (`canReadAs`)'s own concern
   * rather than this helper's.
   *
   * A user with no rows is **absent** from the map rather than present with an
   * empty array, which is what pins the call site's `?? []` instead of assuming
   * it.
   */
  function setPrefs(byUser: Record<string, ChatNotificationPreferenceRow[]>) {
    findForUsers.mockImplementation(async (userIds: string[]) => {
      const map = new Map<string, ChatNotificationPreferenceRow[]>();
      for (const userId of userIds) {
        const rows = byUser[userId];
        if (rows?.length) map.set(userId, rows);
      }
      return map;
    });
  }

  /**
   * Put these members on "Each channel's default" (a chapter row of
   * `default`), so a channel's own default decides. With no rows a member is
   * on Every message (2026-12-02), which raises every `mentions` channel.
   */
  function onChannelDefaults(...userIds: string[]) {
    setPrefs(
      Object.fromEntries(
        userIds.map((userId) => [
          userId,
          [
            {
              user_id: userId,
              chapter_id: 'chap-1',
              scope: 'chapter' as const,
              scope_id: null,
              scope_kind: null,
              level: 'default' as const,
            },
          ],
        ]),
      ),
    );
  }

  describe('a message that mentions an event (#8816)', () => {
    const bodies = () =>
      Object.fromEntries(
        delivered.mock.calls.map(([userId, , payload]) => [
          userId,
          payload.body,
        ]),
      );
    const post = (over: Record<string, unknown> = {}) =>
      service.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: SPRING_TOKEN,
        kind: 'text',
        mentions: [],
        created_at: '',
        ...over,
      });

    beforeEach(() => {
      service.__setChannelForTest(CHANNEL);
      setReaders({
        sender: [BASE_ROLE.actives],
        ana: [BASE_ROLE.actives],
        lee: [BASE_ROLE.alumni],
      });
    });

    it('names it to those it invites and says "an event" to the rest, in one push', async () => {
      await post();
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      expect(notifyMembers.mock.calls[0][2].body).toBe('an event');
      expect(bodies()).toEqual({ ana: SPRING_LINE, lee: 'an event' });
    });

    it('says an event card’s time on each reader’s own clock (#8956)', async () => {
      setReaders({
        sender: [BASE_ROLE.actives],
        ana: [BASE_ROLE.actives],
        bea: [BASE_ROLE.actives],
      });
      timeZonesFor.mockResolvedValue(new Map([['ana', 'Europe/London']]));
      await post({
        kind: 'event',
        content:
          'Jane scheduled "Spring formal" — Mar 6, 2027, 7:00 PM UTC at The Lodge',
        payload: {
          event_id: SPRING_ID,
          name: 'Spring formal',
        },
      });
      expect(timeZonesFor).toHaveBeenCalledWith(['ana', 'bea']);
      expect(bodies()).toEqual({
        ana: 'Jane scheduled "Spring formal" — Saturday, March 6, 2027, 7–11 PM at The Lodge',
        bea: `Jane scheduled ${SPRING_LINE}`,
      });
    });

    it('names it inside other words, and keeps a mention’s mark', async () => {
      await post({
        content: `who is driving to ${SPRING_TOKEN}?`,
        mentions: ['ana', 'lee'],
      });
      expect(bodies()).toEqual({
        ana: 'who is driving to Spring formal?',
        lee: 'who is driving to an event?',
      });
      for (const [, , payload] of delivered.mock.calls) {
        expect(payload.data).toMatchObject({ mentioned: true });
      }
    });

    it('still withholds a forward from someone who blocked its author', async () => {
      setReaders({
        sender: [BASE_ROLE.actives],
        ana: [BASE_ROLE.actives],
        blocker: [BASE_ROLE.actives],
      });
      filterOutBlockers.mockImplementation(
        async (_chapterId: string, author: string | null, ids: string[]) =>
          author === 'orig-author' ? ids.filter((id) => id !== 'blocker') : ids,
      );
      await post({
        content: '',
        forwarded_from: { sender_id: 'orig-author', content: SPRING_TOKEN },
      });
      expect(bodies()).toEqual({
        ana: `Forwarded: ${SPRING_LINE}`,
        blocker: 'Forwarded a message',
      });
    });

    it('reads the events once for a full channel, and never a member at a time', async () => {
      setReaders(
        Object.fromEntries(
          Array.from({ length: 200 }, (_, i) => [
            `u${i}`,
            [i % 2 ? BASE_ROLE.alumni : BASE_ROLE.actives],
          ]),
        ),
      );
      await post();
      expect(delivered).toHaveBeenCalledTimes(200);
      expect(bodies()).toMatchObject({ u0: SPRING_LINE, u1: 'an event' });
      expect(eventRepo.findByIds).toHaveBeenCalledTimes(1);
      expect(getChapterMemberAccess).toHaveBeenCalledTimes(1);
      expect(getEffectivePermissions).not.toHaveBeenCalled();
    });

    it('reads no event for a message that mentions none', async () => {
      await post({ content: 'see you at 6' });
      expect(bodies()).toEqual({ ana: 'see you at 6', lee: 'see you at 6' });
      expect(eventRepo.findByIds).not.toHaveBeenCalled();
    });

    it('still pushes to everyone, naming nothing, when the read fails', async () => {
      eventRepo.findByIds.mockRejectedValue(new Error('down'));
      await post();
      expect(bodies()).toEqual({ ana: 'an event', lee: 'an event' });
    });
  });

  describe('blocked senders (#2257)', () => {
    /*
      `spec/behavior/chat/README.md` § Report and block. A push is the one
      delivery that reaches past every client-side list — it lands on a lock
      screen and `delivered` persists a notification row — so the block has to
      be applied to the AUDIENCE, not to the preview.
    */
    it('does not notify a recipient who has blocked the sender', async () => {
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'blocker', 'bystander']);
      filterOutBlockers.mockImplementation(
        async (
          _chapterId: string,
          _senderId: string | null,
          recipientIds: string[],
        ) => recipientIds.filter((id) => id !== 'blocker'),
      );

      await service.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: 'go away',
        kind: 'text',
        mentions: ['blocker', 'bystander'],
        created_at: '',
      });

      expect(filterOutBlockers).toHaveBeenCalledWith('chap-1', 'sender', [
        'blocker',
        'bystander',
      ]);
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'bystander',
        'chap-1',
        expect.anything(),
      );
    });

    it('records the sender on every row it writes, a burst included (#2715)', async () => {
      // The in-app list withholds a member's chat rows from someone who blocks
      // them later, and `senderId` is what it filters on. A row without it is
      // withheld from anyone with a block, so dropping it here would quietly
      // empty blockers' history instead of failing anything.
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'bystander']);

      for (let i = 0; i < 3; i++) {
        await service.handleMessage({
          id: `m${i}`,
          channel_id: CHANNEL.id,
          sender_id: 'sender',
          content: `message ${i}`,
          kind: 'text',
          mentions: ['bystander'],
          created_at: '',
        });
      }

      const data = delivered.mock.calls.map(
        (c) => (c[2] as { data: Record<string, unknown> }).data,
      );
      expect(data).toHaveLength(3);
      for (const d of data) {
        expect(d).toMatchObject({
          target: { screen: 'chat', channelId: CHANNEL.id },
          senderId: 'sender',
        });
      } // Every push stacks with its channel's others on iOS.
      for (const call of delivered.mock.calls) {
        expect(call[2]).toMatchObject({ threadId: `chat:${CHANNEL.id}` });
      }
    });

    it('drops a blocker even when the message mentions them', async () => {
      // The sharpest case: `decidePush` returns 'send' on `hasMention` BEFORE
      // the level check, so a mention overrides an explicit `off`. If the block
      // were applied anywhere downstream of that, a blocked member could force
      // a push into a channel the blocker had deliberately muted.
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'blocker']);
      setPrefs({
        blocker: [
          {
            user_id: 'blocker',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: CHANNEL.id,
            scope_kind: null,
            level: 'off',
          },
        ],
      });
      filterOutBlockers.mockResolvedValue([]);

      await service.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: 'hey @blocker',
        kind: 'text',
        mentions: ['blocker'],
        created_at: '',
      });

      expect(delivered).not.toHaveBeenCalled();
    });

    it('reads preferences for readerIds in parallel with block filtering and never delivers to a blocker', async () => {
      // Stage 2 overlaps the harmless preference read with block filtering on
      // `readerIds`; the block filter still runs before the fan-out loop, so a
      // blocker is excluded from `delivered` even when mentioned.
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'blocker', 'bystander']);
      filterOutBlockers.mockResolvedValue(['bystander']);

      await service.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: 'hello',
        kind: 'text',
        mentions: ['blocker', 'bystander'],
        created_at: '',
      });

      expect(findForUsers).toHaveBeenCalledWith(
        ['blocker', 'bystander'],
        'chap-1',
      );
      expect(delivered.mock.calls.map((c) => c[0])).toEqual(['bystander']);
    });

    it('sends nothing at all when the block list cannot be read', async () => {
      // Fail closed. "A block list that cannot be read is not an empty block
      // list" — so the whole fan-out for this message is lost rather than one
      // blocked member's content reaching the blocker's lock screen. The throw
      // is caught by `handleMessage`'s own try/catch, so the worker survives.
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'a', 'b']);
      filterOutBlockers.mockRejectedValue(new Error('pg down'));

      await expect(
        service.handleMessage({
          id: 'm1',
          channel_id: CHANNEL.id,
          sender_id: 'sender',
          content: 'hello @a @b',
          kind: 'text',
          mentions: ['a', 'b'],
          created_at: '',
        }),
      ).resolves.toBeUndefined();

      expect(delivered).not.toHaveBeenCalled();
    });
  });

  describe('task reminders (#6485)', () => {
    const TOKEN =
      'https://app.frapp.live/activity?task=0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';
    const send = (content: string) =>
      service.handleMessage({
        id: 'm-task',
        channel_id: ANNOUNCEMENT_CHANNEL.id,
        sender_id: 'sender',
        content,
        kind: 'text',
        mentions: [],
        created_at: '',
      });

    it('pushes a reminded assignee the reminder only, never the chat push too', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a', 'b']);
      taskMentionsStub.remindFrom.mockResolvedValue([
        { task_id: 't', user_id: 'a', reminded: true },
      ]);
      await send(`can you ${TOKEN}`);
      expect(taskMentionsStub.remindFrom).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'm-task',
          sender_id: 'sender',
          enabled_modules: null,
        }),
      );
      expect(delivered.mock.calls.map(([to]) => to)).toEqual(['b']);
    });

    it('still pushes the chat push to an assignee whose reminder did not count', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a', 'b']);
      taskMentionsStub.remindFrom.mockResolvedValue([
        { task_id: 't', user_id: 'a', reminded: false, skipped: 'limited' },
      ]);
      await send(`again ${TOKEN}`);
      expect(delivered.mock.calls.map(([to]) => to).sort()).toEqual(['a', 'b']);
    });

    it("runs the reminder pass for a task linked on the API's own APP_URL (#7609)", async () => {
      const saved = process.env.APP_URL;
      process.env.APP_URL = 'https://app.staging.frapp.live';
      try {
        service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
        setMembers(['sender', 'a']);
        await send(
          `can you ${TOKEN.replace('https://app.frapp.live', process.env.APP_URL)}`,
        );
        expect(taskMentionsStub.remindFrom).toHaveBeenCalled();
      } finally {
        if (saved === undefined) delete process.env.APP_URL;
        else process.env.APP_URL = saved;
      }
    });

    it('runs no reminder pass for a message with no task in it', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);
      await send('see you at 8 +1');
      expect(taskMentionsStub.remindFrom).not.toHaveBeenCalled();
    });
  });

  it('does not push the sender on their own message', async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'recipient']);
    onChannelDefaults('recipient');
    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: 'hello',
      kind: 'text',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(0); // mentions tier + no mention
  });

  it('pushes announcements to recipients with the default level', async () => {
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a', 'b']);
    await service.handleMessage({
      id: 'm1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'Big news',
      kind: 'announcement',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(2);
    expect(delivered).toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({
        title: 'Announcement from Sam Rivera',
        priority: 'URGENT',
        category: 'announcements',
      }),
    );
  });

  // The title and priority have always treated any channel *named*
  // `announcements` as an announcement, but the category keyed on `kind`
  // alone — so an ordinary `text` message here went out titled "New
  // Announcement" at URGENT while labelled `category: 'chat'`. Harmless until
  // URGENT became exempt from the category preference gate (#1041): after
  // that, the mismatch let these escape a member's coarse Chat switch. Pinning
  // the three together is what stops that.
  it('labels an ordinary message in an announcements channel as an announcement, not chat', async () => {
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a', 'b']);
    await service.handleMessage({
      id: 'm1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'Reminder about Saturday',
      kind: 'text',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({
        title: 'Announcement from Sam Rivera',
        priority: 'URGENT',
        category: 'announcements',
      }),
    );
    expect(delivered).not.toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({ category: 'chat' }),
    );
  });

  // Message threads (#3785): a reply pushes its followers only, never more
  // than the channel allows except an @mention, and never as an announcement,
  // because any reader may reply in a thread under one.
  describe('thread replies (#3785)', () => {
    afterEach(() => {
      threadRepoStub.findFollowStates.mockResolvedValue(new Map());
    });

    const threadReply = (mentions: string[] = []) => ({
      id: 'r1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'Can I bring a friend?',
      kind: 'text',
      mentions,
      thread_root_id: 'root-1',
      created_at: '',
    });

    it('pushes a follower, as chat at NORMAL, and skips everyone else', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a', 'b', 'c']);
      threadRepoStub.findFollowStates.mockResolvedValue(
        new Map([
          ['a', 'following'],
          ['b', 'muted'],
          ['c', 'unfollowed'],
        ]),
      );

      await service.handleMessage(threadReply());

      expect(threadRepoStub.findFollowStates).toHaveBeenCalledWith('root-1');
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'a',
        'chap-1',
        expect.objectContaining({
          category: 'chat',
          priority: 'NORMAL',
          data: expect.objectContaining({
            target: {
              screen: 'chat',
              channelId: ANNOUNCEMENT_CHANNEL.id,
              threadRootId: 'root-1',
            },
          }),
        }),
      );
    });

    it('still pushes an @mention to a member who muted the thread', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'b']);
      threadRepoStub.findFollowStates.mockResolvedValue(
        new Map([['b', 'muted']]),
      );

      await service.handleMessage(threadReply(['b']));

      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith('b', 'chap-1', expect.any(Object));
    });
  });

  // The positive control for the branch above: an ordinary channel must keep
  // `category: 'chat'` at NORMAL, so the shared predicate cannot be "fixed" by
  // simply labelling everything an announcement. Mentioned so the default
  // `mentions` tier lets the push through at all.
  it('still labels an ordinary channel message as chat at NORMAL', async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'a']);
    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: 'hello @a',
      kind: 'text',
      mentions: ['a'],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({
        title: 'Sam Rivera in #random',
        priority: 'NORMAL',
        category: 'chat',
      }),
    );
  });

  it('skips recipients currently in the channel (presence)', async () => {
    const general = { ...CHANNEL, id: 'ch-general', name: 'general' };
    service.__setChannelForTest(general);
    service.__setPresenceForTest(general.id, ['a']);
    setMembers(['sender', 'a', 'b']);
    await service.handleMessage({
      id: 'm1',
      channel_id: general.id,
      sender_id: 'sender',
      content: 'Who is around tonight?',
      kind: 'text',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(delivered).toHaveBeenCalledWith('b', 'chap-1', expect.any(Object));
  });

  it('pushes an announcement through presence', async () => {
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    service.__setPresenceForTest(ANNOUNCEMENT_CHANNEL.id, ['a']);
    setMembers(['sender', 'a', 'b']);
    await service.handleMessage({
      id: 'm1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'Big news',
      kind: 'announcement',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(2);
    expect(delivered).toHaveBeenCalledWith('a', 'chap-1', expect.any(Object));
    expect(delivered).toHaveBeenCalledWith('b', 'chap-1', expect.any(Object));
  });

  it('honors a per-channel off preference', async () => {
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a']);
    const pref: ChatNotificationPreferenceRow = {
      user_id: 'a',
      chapter_id: 'chap-1',
      scope: 'channel',
      scope_id: ANNOUNCEMENT_CHANNEL.id,
      scope_kind: null,
      level: 'off',
    };
    setPrefs({ a: [pref] });
    await service.handleMessage({
      id: 'm1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'Big news',
      kind: 'announcement',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(0);
  });

  /**
   * The point of #552: the preference lookup is made **once per message**, not
   * once per recipient. It used to be awaited inside the recipient loop, so a
   * 150-member channel issued ~150 queries per message on a Realtime path with
   * no backpressure.
   *
   * Asserting the call count alone would pass if the worker batched but asked
   * about the wrong people, so this also pins the argument: every recipient,
   * and the sender excluded.
   */
  it('reads preferences once per message regardless of recipient count', async () => {
    service.__setChannelForTest(CHANNEL);
    const recipients = Array.from({ length: 150 }, (_, i) => `user-${i}`);
    setMembers(['sender', ...recipients]);

    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: 'hello',
      kind: 'text',
      mentions: [],
      created_at: '',
    });

    expect(findForUsers).toHaveBeenCalledTimes(1);
    const [askedFor, chapterId] = findForUsers.mock.calls[0];
    expect([...askedFor].sort()).toEqual([...recipients].sort());
    expect(askedFor).not.toContain('sender');
    expect(chapterId).toBe('chap-1');
  });

  it('pushes a per-channel off recipient when they are @mentioned (mute override)', async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'a']);
    const pref: ChatNotificationPreferenceRow = {
      user_id: 'a',
      chapter_id: 'chap-1',
      scope: 'channel',
      scope_id: CHANNEL.id,
      scope_kind: null,
      level: 'off',
    };
    setPrefs({ a: [pref] });
    // `mentions` is a `users.id[]` column on `chat_messages`, resolved by the
    // API at send time (C1 of #937).
    //
    // This test used to build `{ a: true }` and pass, because the worker read
    // the field through a structural cast typed as a map — but no row has ever
    // carried it, since the column did not exist. So the mute override was
    // green here and had never fired once in production. Use the real shape.
    const row = {
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: 'hey @a can you cover tonight?',
      kind: 'text',
      created_at: '',
      mentions: ['a'],
    };
    await service.handleMessage(row);
    // The mute has to actually be IN PLAY for this to test an override, and
    // asserting the ARGUMENT is not enough to establish that — the worker can
    // ask about `'a'` and be handed nothing back.
    //
    // Without this, the test passes with the preference never delivered: `'a'`
    // falls to the channel default for a `text` message, the mention fires,
    // and `delivered` is called exactly once — the same assertions below,
    // reached with no mute to override. So assert what the worker was
    // RETURNED. A future "mentions override mutes anyway, skip the read"
    // optimisation is exactly what this catches.
    await expect(findForUsers.mock.results[0]?.value).resolves.toEqual(
      new Map([['a', [pref]]]),
    );
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(delivered).toHaveBeenCalledWith('a', 'chap-1', expect.any(Object));
  });

  // #3846: a photo or file sent with no text used to push an empty body, which
  // an iPhone shows as the bare word "Notification". The body has to say what
  // was sent, and the title still names the sender.
  it('says what was sent when a message is only a file', async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'a']);
    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: '',
      kind: 'text',
      mentions: ['a'],
      metadata: { attachment_count: 1 },
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({
        title: expect.stringMatching(/\S/),
        body: 'Sent an attachment',
      }),
    );
  });

  // #4864: a forward with no comment previews the copy, whose author is not
  // the sender. A recipient who blocked that author still gets the push (the
  // forwarder is not blocked), without the author's words.
  it("previews a forward's copy, withheld from whoever blocked its author", async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'blocker', 'bystander']);
    filterOutBlockers.mockImplementation(
      async (_chapterId: string, senderId: string | null, ids: string[]) =>
        senderId === 'author' ? ids.filter((id) => id !== 'blocker') : ids,
    );

    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: '',
      kind: 'text',
      mentions: ['blocker', 'bystander'],
      forwarded_from: { sender_id: 'author', content: 'grill is ready' },
      created_at: '',
    });

    expect(filterOutBlockers).toHaveBeenCalledWith('chap-1', 'author', [
      'blocker',
      'bystander',
    ]);
    expect(delivered).toHaveBeenCalledWith(
      'bystander',
      'chap-1',
      expect.objectContaining({ body: 'Forwarded: grill is ready' }),
    );
    expect(delivered).toHaveBeenCalledWith(
      'blocker',
      'chap-1',
      expect.objectContaining({ body: 'Forwarded a message' }),
    );
  });

  it('delivers the withheld forward preview in both the in-app row and the push through the real NotificationService', async () => {
    const createMany = jest.fn(
      async (
        rows: Array<{
          chapter_id: string;
          user_id: string;
          title: string;
          body: string;
          data?: Record<string, unknown>;
        }>,
      ) =>
        rows.map((row, idx) => ({
          id: `notif-${idx + 1}`,
          chapter_id: row.chapter_id,
          user_id: row.user_id,
          title: row.title,
          body: row.body,
          data: row.data ?? {},
          read_at: null,
          created_at: new Date().toISOString(),
        })),
    );
    const sendBatch = jest
      .fn()
      .mockResolvedValue({ invalidTokens: [], accepted: [] });
    const realBlockService = chapterBlocks((_chapterId, senderId, ids) =>
      senderId === 'author' ? ids.filter((id) => id !== 'blocker') : ids,
    );

    const mod = await Test.createTestingModule({
      providers: [
        ...commonWorkerProviders(),
        NotificationService,
        {
          provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
          useValue: { findForUsers },
        },
        ...channelAccessProviders(findPushRouting),
        {
          provide: CHAT_PUSH_DISPATCH_REPOSITORY,
          useValue: { claim, purgeBefore },
        },
        {
          provide: RbacService,
          useValue: { getEffectivePermissions, getChapterMemberAccess },
        },
        { provide: ChatBlockService, useValue: realBlockService },
        { provide: NOTIFICATION_REPOSITORY, useValue: { createMany } },
        {
          provide: PUSH_RECEIPT_TICKET_REPOSITORY,
          useValue: { insertMany: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: PUSH_TOKEN_REPOSITORY,
          useValue: {
            findByUserIds: jest.fn().mockResolvedValue([
              {
                id: 't-1',
                user_id: 'blocker',
                token: 'ExponentPushToken[blocker]',
                draws_chat_pushes: false,
                opens_shared_chats: false,
              },
              {
                id: 't-2',
                user_id: 'bystander',
                token: 'ExponentPushToken[bystander]',
                draws_chat_pushes: false,
                opens_shared_chats: false,
              },
            ]),
            deleteByToken: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: NOTIFICATION_PREFERENCE_REPOSITORY,
          useValue: {
            findByUsersChapterCategory: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: USER_SETTINGS_REPOSITORY,
          useValue: {
            findByUserIds: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: NOTIFICATION_PROVIDER,
          useValue: {
            sendToUser: jest.fn(),
            sendBatch,
          },
        },
      ],
    }).compile();

    const realWorker = mod.get(ChatPushWorkerService);
    realWorker.__setCatchUpPresenceSyncMsForTest(0);
    realWorker.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'blocker', 'bystander']);

    await realWorker.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: '',
      kind: 'text',
      mentions: ['blocker', 'bystander'],
      forwarded_from: { sender_id: 'author', content: 'grill is ready' },
      created_at: '',
    });

    // In-app rows written via createMany: blocker gets withheld preview, bystander gets full preview.
    expect(createMany).toHaveBeenCalledTimes(1);
    const insertedRows = createMany.mock.calls[0][0] as Array<{
      user_id: string;
      body: string;
    }>;
    expect(insertedRows.find((r) => r.user_id === 'blocker')?.body).toBe(
      'Forwarded a message',
    );
    expect(insertedRows.find((r) => r.user_id === 'bystander')?.body).toBe(
      'Forwarded: grill is ready',
    );

    // Expo batch entries: same per-recipient bodies, each stamped with its own notificationId.
    expect(sendBatch).toHaveBeenCalledTimes(1);
    const batchEntries = sendBatch.mock.calls[0][0] as Array<{
      targets: Array<{ token: string }>;
      payload: { body: string; data?: Record<string, unknown> };
    }>;
    const blockerPush = batchEntries.find(
      (e) => e.targets[0]?.token === 'ExponentPushToken[blocker]',
    );
    const bystanderPush = batchEntries.find(
      (e) => e.targets[0]?.token === 'ExponentPushToken[bystander]',
    );
    expect(blockerPush?.payload.body).toBe('Forwarded a message');
    expect(bystanderPush?.payload.body).toBe('Forwarded: grill is ready');
    expect(blockerPush?.payload.data?.notificationId).not.toBe(
      bystanderPush?.payload.data?.notificationId,
    );
  });

  it('asks nothing more of the block list for a forward with a comment', async () => {
    service.__setChannelForTest(CHANNEL);
    setMembers(['sender', 'a']);

    await service.handleMessage({
      id: 'm1',
      channel_id: CHANNEL.id,
      sender_id: 'sender',
      content: 'look at this',
      kind: 'text',
      mentions: ['a'],
      forwarded_from: { sender_id: 'author', content: 'grill is ready' },
      created_at: '',
    });

    expect(filterOutBlockers).toHaveBeenCalledTimes(1);
    expect(delivered).toHaveBeenCalledWith(
      'a',
      'chap-1',
      expect.objectContaining({ body: 'look at this' }),
    );
  });

  describe('chatPushPreview', () => {
    it("reads a title's words without its #s (#6415)", () => {
      expect(chatPushPreview({ content: '# Rush week\nsee #general' })).toBe(
        'Rush week\nsee #general',
      );
      expect(
        chatPushPreview({
          content: '',
          forwarded_from: { content: '## Formal', gif: null },
        }),
      ).toBe('Forwarded: Formal');
    });

    it('names a GIF message, which has no text (#4631)', () => {
      expect(
        chatPushPreview({
          content: '',
          metadata: { gif: { url: 'https://static.klipy.com/h.webp' } },
        }),
      ).toBe('Sent a GIF');
    });

    describe('a forward (#4864)', () => {
      const copy = { content: 'grill is in my garage', gif: null };

      it('is the comment when there is one', () => {
        expect(
          chatPushPreview({ content: 'see below', forwarded_from: copy }),
        ).toBe('see below');
      });

      it("quotes the copy's text when there is no comment", () => {
        expect(chatPushPreview({ content: '', forwarded_from: copy })).toBe(
          'Forwarded: grill is in my garage',
        );
        expect(
          chatPushPreview({
            content: '',
            forwarded_from: { content: 'y'.repeat(300) },
          }),
        ).toBe(`Forwarded: ${'y'.repeat(189)}`);
      });

      it('names a GIF, and anything else as a message', () => {
        expect(
          chatPushPreview({
            content: '',
            forwarded_from: { content: '', gif: { url: 'https://x/g.webp' } },
          }),
        ).toBe('Forwarded a GIF');
        expect(
          chatPushPreview({
            content: '',
            forwarded_from: { content: '', gif: null },
          }),
        ).toBe('Forwarded a message');
      });

      it('says only that something was forwarded when withheld or deleted', () => {
        expect(
          chatPushPreview(
            { content: '', forwarded_from: copy },
            { withholdForwarded: true },
          ),
        ).toBe('Forwarded a message');
        expect(
          chatPushPreview({
            content: '',
            forwarded_from: { ...copy, content: '', deleted: true },
          }),
        ).toBe('Forwarded a message');
      });
    });

    it('drops U+FFFC, which every surface drew as an "OBJ" box (#4346)', () => {
      expect(chatPushPreview({ content: 'take a look \uFFFC' })).toBe(
        'take a look',
      );
      expect(
        chatPushPreview({
          content: '\uFFFC',
          metadata: { attachment_count: 1 },
        }),
      ).toBe('Sent an attachment');
    });

    it('is the first 200 characters of the text', () => {
      expect(chatPushPreview({ content: 'x'.repeat(250) })).toBe(
        'x'.repeat(200),
      );
      expect(chatPushPreview({ content: '  hi  ' })).toBe('hi');
    });

    it('never splits an emoji at the cut', () => {
      const preview = chatPushPreview({ content: `${'a'.repeat(199)}😀x` });
      expect(preview).toBe(`${'a'.repeat(199)}😀`);
      expect(preview).not.toMatch(/[\uD800-\uDBFF]$/);
    });

    it('ignores an attachment count that is not a whole number', () => {
      expect(
        chatPushPreview({ content: '', metadata: { attachment_count: 2.5 } }),
      ).toBe('Sent a message');
    });

    it('never comes back blank', () => {
      expect(
        chatPushPreview({ content: '', metadata: { attachment_count: 3 } }),
      ).toBe('Sent 3 attachments');
      expect(
        chatPushPreview({ content: '   ', metadata: { attachment_count: 1 } }),
      ).toBe('Sent an attachment');
      for (const content of [null, '', '  \n ']) {
        expect(chatPushPreview({ content, metadata: null }).trim()).not.toBe(
          '',
        );
      }
    });
  });

  it('suppresses system_audit unless the user opted in', async () => {
    service.__setChannelForTest({
      ...CHANNEL,
      id: 'ch-audit',
      name: 'chapter-audit',
      is_read_only: true,
    });
    setMembers(['sender', 'a']);
    await service.handleMessage({
      id: 'm1',
      channel_id: 'ch-audit',
      sender_id: 'sender',
      content: 'config changed',
      kind: 'system_audit',
      mentions: [],
      created_at: '',
    });
    expect(delivered).toHaveBeenCalledTimes(0);
  });

  it('pushes every message of a quick burst with its own text', async () => {
    // A burst used to collapse at its third message into "3 new messages"
    // and push nothing for the rest of its minute; members want to read each
    // message from the lock screen (2026-12-06).
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a']);
    for (let i = 0; i < 5; i++) {
      await service.handleMessage({
        id: `m${i}`,
        channel_id: ANNOUNCEMENT_CHANNEL.id,
        sender_id: 'sender',
        content: `msg ${i}`,
        kind: 'announcement',
        mentions: [],
        created_at: '',
      });
    }
    expect(delivered).toHaveBeenCalledTimes(5);
    delivered.mock.calls.forEach((call, i) => {
      // Each push is tied to the message it quotes, so deleting the message
      // deletes its row (#4418).
      expect(call[2]).toMatchObject({
        body: `msg ${i}`,
        chatMessageId: `m${i}`,
        threadId: `chat:${ANNOUNCEMENT_CHANNEL.id}`,
      });
      expect(call[2]).not.toHaveProperty('data.bundled');
    });
  });
  it('does not push a private channel to a chapter member who is not in it', async () => {
    // The recipient list starts as the whole chapter roster, and `decidePush`
    // returns 'send' on a mention *before* the level check — so without a read
    // filter, mentioning a non-member in a DM would hand them a 200-character
    // preview of its body plus a persisted notification row, overriding even an
    // explicit `off`. This was inert until mentions resolved for real (C1).
    service.__setChannelForTest({
      id: 'dm-1',
      chapter_id: 'chap-1',
      name: 'alice-bob',
      default_notification_level: null,
      is_read_only: false,
      type: 'DM',
      member_ids: ['alice', 'bob'],
      who_can_see: null,
      who_can_post: null,
    });
    setMembers(['alice', 'bob', 'carol']);

    await service.handleMessage({
      id: 'm1',
      channel_id: 'dm-1',
      sender_id: 'alice',
      content: 'do not tell @carol we are cutting her',
      kind: 'text',
      created_at: '',
      mentions: ['carol'],
    });

    const notified = delivered.mock.calls.map((c) => c[0]);
    expect(notified).not.toContain('carol');
  });

  it('still pushes a DM to the other participant', async () => {
    // The filter must not silence the channel it is protecting.
    service.__setChannelForTest({
      id: 'dm-1',
      chapter_id: 'chap-1',
      name: 'alice-bob',
      default_notification_level: null,
      is_read_only: false,
      type: 'DM',
      member_ids: ['alice', 'bob'],
      who_can_see: null,
      who_can_post: null,
    });
    setMembers(['alice', 'bob', 'carol']);

    await service.handleMessage({
      id: 'm1',
      channel_id: 'dm-1',
      sender_id: 'alice',
      content: 'hey @bob',
      kind: 'text',
      created_at: '',
      mentions: ['bob'],
    });

    expect(delivered.mock.calls.map((c) => c[0])).toEqual(['bob']);
  });

  it('gates a channel with a who-can-see list on the recipient holding an entry in it', async () => {
    service.__setChannelForTest({
      id: 'ch-exec',
      chapter_id: 'chap-1',
      name: 'exec',
      default_notification_level: null,
      is_read_only: false,
      type: 'ROLE_GATED',
      member_ids: null,
      who_can_see: ['tier:00000000-0000-4000-8000-0000000000e1'],
      who_can_post: null,
    });
    setMembers(['sender', 'officer', 'pledge']);
    const exec = {
      ...MEMBER_ACCESS_HOLDER,
      entries: new Set(['tier:00000000-0000-4000-8000-0000000000e1']),
    };
    getChapterMemberAccess.mockResolvedValue([
      { user_id: 'sender', channel_access: exec },
      { user_id: 'officer', channel_access: exec },
      { user_id: 'pledge', channel_access: MEMBER_ACCESS_HOLDER },
    ]);

    await service.handleMessage({
      id: 'm1',
      channel_id: 'ch-exec',
      sender_id: 'sender',
      content: 'heads up @pledge @officer',
      kind: 'text',
      created_at: '',
      mentions: ['pledge', 'officer'],
    });

    expect(delivered.mock.calls.map((c) => c[0])).toEqual(['officer']);
  });

  // #5643: the chat routes and `can_read_chat_channel` refuse a member whose
  // roles carry no `members:view`, so the push audience does too, for every
  // channel type and even for a mention.
  it.each([
    ['a channel everyone sees', { type: 'PUBLIC', member_ids: null }],
    ['a DM they are in', { type: 'DM', member_ids: ['sender', 'pledge'] }],
  ] satisfies [string, Pick<CachedChannelRow, 'type' | 'member_ids'>][])(
    'pushes nothing from %s to a member without members:view',
    async (_label, shape) => {
      service.__setChannelForTest({ ...CHANNEL, ...shape });
      setMembers(['sender', 'officer', 'pledge']);
      getChapterMemberAccess.mockResolvedValue([
        { user_id: 'sender', channel_access: MEMBER_ACCESS_HOLDER },
        { user_id: 'officer', channel_access: MEMBER_ACCESS_HOLDER },
        { user_id: 'pledge', channel_access: EMPTY_ACCESS_HOLDER },
      ]);

      await service.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: 'heads up @pledge @officer',
        kind: 'text',
        created_at: '',
        mentions: ['pledge', 'officer'],
      });

      // One chapter-wide access read via ChannelAccessService.channelReaders ->
      // RbacService.getChapterMemberAccess (loads members and roles in parallel).
      expect(getChapterMemberAccess).toHaveBeenCalledTimes(1);
      expect(getChapterMemberAccess).toHaveBeenCalledWith(
        CHANNEL.chapter_id,
        false,
        undefined,
        false,
      );
      expect(delivered.mock.calls.map((c) => c[0])).toEqual(
        shape.type === 'DM' ? [] : ['officer'],
      );
    },
  );

  it('exits on an imported message before loading the chapter roster', async () => {
    // The early exit is deliberately upstream of `decidePush`, unlike the
    // `system_audit` one. `system_audit` is a row per admin action, so paying
    // for a channel resolve and a roster load before deciding costs nothing; an
    // import is thousands of rows arriving as fast as Postgres can write them,
    // through a Realtime handler with no backpressure. Asserting the roster was
    // never touched is what pins that ordering.
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a', 'b']);

    await service.handleMessage({
      id: 'm-import-1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: null,
      content: 'a message from 2019',
      kind: 'imported',
      mentions: [],
      created_at: '2019-03-04T00:00:00.000Z',
    });

    expect(delivered).not.toHaveBeenCalled();
    expect(getChapterMemberAccess).not.toHaveBeenCalled();
  });

  it('exits on a posted Frapp Intelligence answer: no push, no notification, no roster read (#4713)', async () => {
    service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
    setMembers(['sender', 'a', 'b']);

    await service.handleMessage({
      id: 'm-ask-answer-1',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: '00000000-0000-0000-0000-000000000000',
      content: 'Chapter meeting is Sunday at 7:00 PM.',
      kind: 'ask_answer',
      mentions: [],
      created_at: '2026-11-13T18:00:00.000Z',
    });

    expect(delivered).not.toHaveBeenCalled();
    expect(getChapterMemberAccess).not.toHaveBeenCalled();
  });

  it('does not push an imported message that mentions a member', async () => {
    // Imported prose is full of `@name` tokens. A mention overrides a muted
    // channel, so this is the case that would page people about 2019.
    service.__setChannelForTest(CHANNEL);
    setMembers(['a', 'recipient']);

    await service.handleMessage({
      id: 'm-import-2',
      channel_id: CHANNEL.id,
      sender_id: null,
      content: 'hey @recipient are you coming',
      kind: 'imported',
      mentions: ['recipient'],
      created_at: '2019-03-04T00:00:00.000Z',
    });

    expect(delivered).not.toHaveBeenCalled();
  });

  describe('one instance per message (#2846)', () => {
    const MESSAGE = {
      id: 'm-claim',
      channel_id: ANNOUNCEMENT_CHANNEL.id,
      sender_id: 'sender',
      content: 'chapter meeting moved to 8',
      kind: 'text',
      mentions: [],
      created_at: '',
    };

    /**
     * The database's half of the claim, in memory: a primary key on the
     * message id. The check and the add run with no await between them, so two
     * concurrent calls cannot both win, as two inserts cannot.
     */
    function sharedClaimStore() {
      const claimed = new Set<string>();
      return jest.fn(async (messageId: string) => {
        if (claimed.has(messageId)) return 'taken';
        claimed.add(messageId);
        return 'claimed';
      });
    }

    it('two instances receiving one INSERT notify each recipient exactly once', async () => {
      // Realtime hands the same row to every subscribed process. Before the
      // claim, each of them fanned it out.
      const store = sharedClaimStore();
      const first = await compileWorker({ claim: store });
      const second = await compileWorker({ claim: store });
      first.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      second.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a', 'b']);

      await Promise.all([
        first.handleMessage(MESSAGE),
        second.handleMessage(MESSAGE),
      ]);

      expect(store).toHaveBeenCalledTimes(2);
      expect(delivered.mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'b']);
      // The loser stopped at the claim: one access/roster load, not two.
      expect(getChapterMemberAccess).toHaveBeenCalledTimes(1);
    });

    async function assertDroppedFanOutReportsError(
      setupFailure: () => void,
      caughtAt: string,
    ): Promise<void> {
      const worker = await compileWorker({ claim: sharedClaimStore() });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setupFailure();
      jest.mocked(Sentry.captureException).mockClear();

      await expect(worker.handleMessage(MESSAGE)).resolves.toBeUndefined();

      expect(delivered).not.toHaveBeenCalled();
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(Sentry.captureException).mock.calls[0]?.[1],
      ).toMatchObject({
        level: 'error',
        tags: { caught_at: caughtAt },
      });
    }

    it('a caught failure that drops a claimed message reports to Sentry', async () => {
      // Past the claim no other instance will send this message, so the
      // failure is a dropped fan-out, not a log line.
      await assertDroppedFanOutReportsError(() => {
        setMembers(['sender', 'a']);
        filterOutBlockers.mockRejectedValue(new Error('block read failed'));
      }, 'chat-push-fan-out-failed');
    });

    it('reports a failed roster/access read to Sentry at error level and pushes nothing', async () => {
      // The members read now happens inside getChapterMemberAccess; if it
      // fails, the claimed message drops all pushes and must still page at
      // error level (Sentry rule 6297121).
      await assertDroppedFanOutReportsError(() => {
        getChapterMemberAccess.mockRejectedValueOnce(
          new Error('members table unreadable'),
        );
      }, 'chat-push-permission-lookup');
    });

    it('reports a failed push to one recipient as a warning, and pushes the rest', async () => {
      const worker = await compileWorker({ claim: sharedClaimStore() });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a', 'b']);
      notifyMembers.mockImplementationOnce(
        async (
          chapterId: string,
          userIds: readonly string[],
          payload: NotifyPayload,
        ) => {
          for (const userId of userIds) {
            delivered(userId, chapterId, payload);
          }
          const chunkCause = new Error('insert chunk failed');
          return {
            insertedUserIds: userIds.filter((id) => id !== 'a'),
            preferenceSkippedUserIds: [],
            failedUserIds: userIds.filter((id) => id === 'a'),
            failedChunks: [{ count: 1, cause: chunkCause }],
          };
        },
      );
      jest.mocked(Sentry.captureException).mockClear();

      await worker.handleMessage(MESSAGE);

      expect(notifyUser).not.toHaveBeenCalled();
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      expect(delivered.mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'b']);
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(Sentry.captureException).mock.calls[0]?.[0],
      ).toMatchObject({ message: 'insert chunk failed' });
      expect(
        jest.mocked(Sentry.captureException).mock.calls[0]?.[1],
      ).toMatchObject({
        level: 'warning',
        tags: { caught_at: 'chat-push-notify-recipient' },
      });
    });

    it('batches all decided chat recipients in one notifyMembers call with per-recipient overrides and never calls notifyUser', async () => {
      const worker = await compileWorker({ claim: sharedClaimStore() });
      worker.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'a', 'b', 'c']);
      setPrefs({
        a: [
          {
            user_id: 'a',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: CHANNEL.id,
            scope_kind: null,
            level: 'all',
          },
        ],
        b: [
          {
            user_id: 'b',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: CHANNEL.id,
            scope_kind: null,
            level: 'mentions',
          },
        ],
        c: [
          {
            user_id: 'c',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: CHANNEL.id,
            scope_kind: null,
            level: 'all',
          },
        ],
      });

      await worker.handleMessage({
        ...MESSAGE,
        channel_id: CHANNEL.id,
        mentions: ['b'],
      });

      expect(notifyUser).not.toHaveBeenCalled();
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      expect(findDisplayIdentitiesByIds).toHaveBeenCalledTimes(1);
      const [chapterId, userIds, payload, options] = notifyMembers.mock
        .calls[0] as [string, string[], NotifyPayload, NotifyMembersOptions];
      expect(chapterId).toBe('chap-1');
      expect(userIds).toEqual(['a', 'b', 'c']);
      expect(payload.data).not.toHaveProperty('mentioned');
      expect(options?.overridesByUser?.get('b')).toEqual({
        data: { mentioned: true },
      });
      expect(options?.overridesByUser?.has('a')).toBe(false);
    });

    it('the instance that loses the claim still joins the channel presence', async () => {
      // Presence is what keeps a push off the screen of someone already
      // reading the channel, and a subscription only knows the roster once it
      // has synced. If only the winner joined, each instance's first win in a
      // channel would read an empty roster.
      const store = sharedClaimStore();
      const openFirst = jest.fn(() => ({
        subscribe: jest.fn(),
        presenceState: () => ({}),
      }));
      const openSecond = jest.fn(() => ({
        subscribe: jest.fn(),
        presenceState: () => ({}),
      }));
      const first = await compileWorker({ claim: store }, openFirst);
      const second = await compileWorker({ claim: store }, openSecond);
      first.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      second.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      await first.handleMessage(MESSAGE);
      await second.handleMessage(MESSAGE);

      expect(delivered).toHaveBeenCalledTimes(1);
      for (const open of [openFirst, openSecond]) {
        expect(open).toHaveBeenCalledTimes(1);
        expect(open).toHaveBeenCalledWith(
          `chat:channel:${ANNOUNCEMENT_CHANNEL.id}`,
          expect.objectContaining({
            config: expect.objectContaining({ private: true }),
          }),
        );
      }
    });

    it('a redelivery to the same instance is not sent again', async () => {
      // A reconnecting socket can hand one process the same INSERT twice.
      const store = sharedClaimStore();
      const worker = await compileWorker({ claim: store });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      await worker.handleMessage(MESSAGE);
      await worker.handleMessage(MESSAGE);

      expect(delivered).toHaveBeenCalledTimes(1);
    });

    it.each(['taken', 'gone', 'failed'])(
      'sends nothing and reads nothing when the claim is %s',
      async (outcome) => {
        service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
        setMembers(['sender', 'a', 'b']);
        claim.mockResolvedValue(outcome);

        await service.handleMessage(MESSAGE);

        expect(claim).toHaveBeenCalledWith('m-claim');
        expect(getChapterMemberAccess).not.toHaveBeenCalled();
        expect(delivered).not.toHaveBeenCalled();
      },
    );

    it('survives a claim that throws, sending nothing', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);
      claim.mockRejectedValue(new Error('socket hang up'));

      await expect(service.handleMessage(MESSAGE)).resolves.toBeUndefined();

      expect(delivered).not.toHaveBeenCalled();
    });

    it('takes no claim for an imported message', async () => {
      // An import writes thousands of rows; none of them pushes, so none of
      // them should cost a claim row either.
      await service.handleMessage({ ...MESSAGE, kind: 'imported' });

      expect(claim).not.toHaveBeenCalled();
    });

    it('purges claims older than a day', async () => {
      const now = new Date('2026-09-30T12:00:00.000Z');
      purgeBefore.mockResolvedValue(3);

      await service.purgeDispatchClaims(now);

      expect(purgeBefore).toHaveBeenCalledWith(
        new Date('2026-09-29T12:00:00.000Z'),
      );
    });

    it('a failed purge is logged, not thrown out of the cron', async () => {
      purgeBefore.mockRejectedValue(new Error('pg down'));

      await expect(
        service.purgeDispatchClaims(new Date()),
      ).resolves.toBeUndefined();
    });

    it('reports a failed purge to Sentry once, as a warning', async () => {
      jest.mocked(Sentry.captureException).mockClear();
      purgeBefore.mockRejectedValue(new Error('pg down'));

      await service.purgeDispatchClaims(new Date());
      await service.purgeDispatchClaims(new Date());

      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(Sentry.captureException).mock.calls[0]?.[1],
      ).toMatchObject({
        level: 'warning',
        tags: { caught_at: 'chat-push-dispatch-claim-purge' },
      });
    });
  });

  describe('catch-up after a sleep or a dropped subscription (#6123)', () => {
    const NOW = new Date('2026-11-27T03:00:00.000Z');

    /** A stored row as `chat_push_unclaimed_messages` returns it. */
    function stored(
      id: string,
      overrides: Partial<ChatMessage> = {},
    ): ChatMessage {
      return {
        id,
        channel_id: ANNOUNCEMENT_CHANNEL.id,
        sender_id: 'sender',
        content: `message ${id}`,
        type: 'TEXT',
        kind: 'text',
        reply_to_id: null,
        metadata: {},
        is_pinned: false,
        pinned_at: null,
        mentions: [],
        created_at: '2026-11-27T02:58:00.000Z',
        ...overrides,
      } as ChatMessage;
    }

    it('reads the last 15 minutes and pushes each unclaimed message through the claim', async () => {
      const unclaimedSince = jest
        .fn()
        .mockResolvedValue([stored('m-1'), stored('m-2')]);
      const worker = await compileWorker({ claim, unclaimedSince });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      await worker.catchUp(NOW);

      expect(unclaimedSince).toHaveBeenCalledWith(
        new Date(NOW.getTime() - CHAT_PUSH_CATCH_UP_WINDOW_MS),
        CHAT_PUSH_CATCH_UP_LIMIT,
      );
      expect(claim.mock.calls.map((c) => c[0])).toEqual(['m-1', 'm-2']);
      expect(delivered).toHaveBeenCalledTimes(2);
      expect(delivered.mock.calls.every((c) => c[0] === 'a')).toBe(true);
    });

    it('says an event card’s time on the reader’s clock, as a live one does (#8956)', async () => {
      const unclaimedSince = jest.fn().mockResolvedValue([
        stored('m-1', {
          kind: 'event',
          content:
            'Jane scheduled "Spring formal" — Mar 6, 2027, 7:00 PM UTC at The Lodge',
          payload: { event_id: SPRING_ID, name: 'Spring formal' } as never,
        }),
      ]);
      const worker = await compileWorker({ claim, unclaimedSince });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setReaders({ sender: [BASE_ROLE.actives], a: [BASE_ROLE.actives] });

      await worker.catchUp(NOW);

      expect(delivered.mock.calls.map((c) => c[2].body)).toEqual([
        `Jane scheduled ${SPRING_LINE}`,
      ]);
    });

    it('a message Realtime also delivered is pushed once', async () => {
      // The subscription joins, Realtime delivers the insert, and the
      // catch-up reads the same row before its claim lands: the claim decides.
      const store = (() => {
        const claimed = new Set<string>();
        return jest.fn(async (messageId: string) => {
          if (claimed.has(messageId)) return 'taken';
          claimed.add(messageId);
          return 'claimed';
        });
      })();
      const row = stored('m-both');
      const unclaimedSince = jest.fn().mockResolvedValue([row]);
      const worker = await compileWorker({ claim: store, unclaimedSince });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      await Promise.all([
        worker.handleMessage({
          id: row.id,
          channel_id: row.channel_id,
          sender_id: row.sender_id,
          content: row.content,
          kind: 'text',
          mentions: [],
          created_at: row.created_at,
        }),
        worker.catchUp(NOW),
      ]);

      expect(delivered).toHaveBeenCalledTimes(1);
    });

    it('a failed read is reported and pushes nothing', async () => {
      const unclaimedSince = jest.fn().mockRejectedValue(new Error('pg down'));
      const worker = await compileWorker({ claim, unclaimedSince });

      await expect(worker.catchUp(NOW)).resolves.toBeUndefined();

      expect(claim).not.toHaveBeenCalled();
      expect(
        jest.mocked(Sentry.captureException).mock.calls.at(-1)?.[1],
      ).toMatchObject({
        level: 'warning',
        tags: { caught_at: 'chat-push-catch-up-read' },
      });
    });

    it('a second SUBSCRIBED while one runs reads once more after it, not alongside it', async () => {
      let release!: (rows: ChatMessage[]) => void;
      const unclaimedSince = jest
        .fn()
        .mockImplementationOnce(
          () => new Promise<ChatMessage[]>((resolve) => (release = resolve)),
        )
        .mockResolvedValue([]);
      const worker = await compileWorker({ claim, unclaimedSince });

      const first = worker.catchUp(NOW);
      await worker.catchUp(NOW);
      expect(unclaimedSince).toHaveBeenCalledTimes(1);

      release([]);
      await first;
      expect(unclaimedSince).toHaveBeenCalledTimes(2);
    });

    it('subscribing runs the catch-up', async () => {
      const unclaimedSince = jest.fn().mockResolvedValue([]);
      let onStatus: ((status: string) => void) | undefined;
      interface FakeChannel {
        on: jest.Mock;
        subscribe: jest.Mock;
        presenceState: () => Record<string, never>;
      }
      const openChannel = jest.fn(() => {
        const ch: FakeChannel = {
          on: jest.fn((): FakeChannel => ch),
          subscribe: jest.fn((cb: (status: string) => void): FakeChannel => {
            onStatus = cb;
            return ch;
          }),
          presenceState: () => ({}),
        };
        return ch;
      });
      const worker = await compileWorker(
        { claim, unclaimedSince },
        openChannel,
      );

      worker.onApplicationBootstrap();
      expect(unclaimedSince).not.toHaveBeenCalled();
      onStatus?.('SUBSCRIBED');
      await Promise.resolve();

      expect(unclaimedSince).toHaveBeenCalledTimes(1);
      await worker.onApplicationShutdown();
    });

    it('a dropped subscription that rejoins pushes each row inserted in the gap exactly once (#5938)', async () => {
      // The gap's row is unclaimed when the rejoin reads; once pushed, its
      // claim keeps the next read (and any late Realtime delivery) off it.
      const store = (() => {
        const claimed = new Set<string>();
        return jest.fn(async (messageId: string) => {
          if (claimed.has(messageId)) return 'taken';
          claimed.add(messageId);
          return 'claimed';
        });
      })();
      // Nothing is waiting at the first join; the drop's gap holds two rows,
      // which only a read on the rejoin can find.
      const unclaimedSince = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([stored('m-gap-1'), stored('m-gap-2')])
        .mockResolvedValue([]);
      let onStatus: ((status: string) => void) | undefined;
      const openChannel = jest.fn(() => {
        const ch: {
          on: jest.Mock;
          subscribe: jest.Mock;
          presenceState: () => object;
        } = {
          on: jest.fn(() => ch),
          subscribe: jest.fn((cb: (status: string) => void) => {
            onStatus = cb;
            return ch;
          }),
          presenceState: () => ({}),
        };
        return ch;
      });
      const worker = await compileWorker(
        { claim: store, unclaimedSince },
        openChannel,
      );
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      worker.onApplicationBootstrap();
      onStatus?.('SUBSCRIBED');
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(delivered).not.toHaveBeenCalled();

      onStatus?.('CHANNEL_ERROR');
      onStatus?.('SUBSCRIBED');
      for (let i = 0; i < 50 && delivered.mock.calls.length < 2; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }

      expect(unclaimedSince).toHaveBeenCalledTimes(2);
      expect(store.mock.calls.map((c) => c[0])).toEqual(['m-gap-1', 'm-gap-2']);
      expect(delivered).toHaveBeenCalledTimes(2);
      await worker.onApplicationShutdown();
    });

    it('pages through a backlog bigger than one read', async () => {
      const first = Array.from({ length: CHAT_PUSH_CATCH_UP_LIMIT }, (_, n) =>
        stored(`m-${n}`),
      );
      const unclaimedSince = jest
        .fn()
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce([stored('m-last')])
        .mockResolvedValue([]);
      const worker = await compileWorker({ claim, unclaimedSince });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);

      await worker.catchUp(NOW);

      expect(unclaimedSince).toHaveBeenCalledTimes(2);
      expect(claim).toHaveBeenCalledTimes(CHAT_PUSH_CATCH_UP_LIMIT + 1);
      expect(claim).toHaveBeenLastCalledWith('m-last');
    });

    it('stops when a full read brings back only rows it already tried', async () => {
      // A claim that failed leaves its row unclaimed, so the next read returns
      // it again: that must end the catch-up, not loop on it.
      const page = Array.from({ length: CHAT_PUSH_CATCH_UP_LIMIT }, (_, n) =>
        stored(`m-${n}`),
      );
      const unclaimedSince = jest.fn().mockResolvedValue(page);
      const failing = jest.fn().mockResolvedValue('failed');
      const worker = await compileWorker({ claim: failing, unclaimedSince });

      await worker.catchUp(NOW);

      expect(unclaimedSince).toHaveBeenCalledTimes(2);
      expect(failing).toHaveBeenCalledTimes(CHAT_PUSH_CATCH_UP_LIMIT);
      expect(unclaimedSince.mock.calls.length).toBeLessThanOrEqual(
        CHAT_PUSH_CATCH_UP_MAX_PAGES,
      );
    });

    it('waits for a just-opened presence channel to sync before fanning out', async () => {
      const unclaimedSince = jest.fn().mockResolvedValue([stored('m-1')]);
      const worker = await compileWorker({ claim, unclaimedSince });
      worker.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      worker.__setCatchUpPresenceSyncMsForTest(40);
      setMembers(['sender', 'a']);

      const startedAt = Date.now();
      await worker.catchUp(NOW);

      expect(claim).toHaveBeenCalledWith('m-1');
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(35);
    });

    it('reads 15 minutes back, well inside how long a claim is kept', () => {
      // A window past the claim purge would find day-old messages whose claims
      // were purged and push them again.
      expect(CHAT_PUSH_CATCH_UP_WINDOW_MS).toBe(15 * 60 * 1000);
      expect(CHAT_PUSH_CATCH_UP_WINDOW_MS).toBeLessThan(
        CHAT_PUSH_CLAIM_RETENTION_MS,
      );
    });
  });

  describe('one push path, sender-named titles, default levels (#2771)', () => {
    const DM = {
      ...CHANNEL,
      id: 'dm-1',
      name: 'dm-alice-sender',
      type: 'DM',
      member_ids: ['sender', 'alice'],
    } satisfies CachedChannelRow;
    const send = (
      channelId: string,
      over: Partial<Parameters<ChatPushWorkerService['handleMessage']>[0]> = {},
    ) =>
      service.handleMessage({
        id: 'm1',
        channel_id: channelId,
        sender_id: 'sender',
        content: 'hello',
        kind: 'text',
        mentions: [],
        created_at: '',
        ...over,
      });
    const titles = () =>
      delivered.mock.calls.map((c) => (c[2] as { title: string }).title);

    it('pushes every DM message by default, titled with the sender alone', async () => {
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice', 'carol']);
      await send(DM.id);
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'alice',
        'chap-1',
        expect.objectContaining({
          title: 'Sam Rivera',
          body: 'hello',
          category: 'chat',
          priority: 'NORMAL',
        }),
      );
    });

    it("titles the push with the sender's nickname in this chapter (#8231)", async () => {
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice']);
      findShownNicknames.mockResolvedValue(new Map([['sender', 'Sammy']]));
      await send(DM.id);
      expect(findShownNicknames).toHaveBeenCalledWith('chap-1', ['sender']);
      expect(delivered).toHaveBeenCalledWith(
        'alice',
        'chap-1',
        expect.objectContaining({ title: 'Sammy' }),
      );
    });

    it('falls back to the real name when the nickname read fails (#8231)', async () => {
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice']);
      findShownNicknames.mockRejectedValue(new Error('db down'));
      await send(DM.id);
      expect(delivered).toHaveBeenCalledWith(
        'alice',
        'chap-1',
        expect.objectContaining({ title: 'Sam Rivera' }),
      );
    });

    it('pushes nothing for a DM the recipient muted', async () => {
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice']);
      setPrefs({
        alice: [
          {
            user_id: 'alice',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: DM.id,
            scope_kind: null,
            level: 'off',
          },
        ],
      });
      await send(DM.id);
      expect(delivered).not.toHaveBeenCalled();
    });

    it('still pushes a muted DM that mentions the recipient, once', async () => {
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice']);
      setPrefs({
        alice: [
          {
            user_id: 'alice',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: DM.id,
            scope_kind: null,
            level: 'off',
          },
        ],
      });
      await send(DM.id, { content: 'hey @alice', mentions: ['alice'] });
      expect(delivered).toHaveBeenCalledTimes(1);
    });

    it('titles a named group DM with the sender and the group', async () => {
      service.__setChannelForTest({
        ...DM,
        id: 'gdm-1',
        name: 'Rush chairs',
        type: 'GROUP_DM',
        member_ids: ['sender', 'alice', 'bob'],
      });
      setMembers(['sender', 'alice', 'bob']);
      await send('gdm-1');
      expect(titles()).toEqual([
        'Sam Rivera in Rush chairs',
        'Sam Rivera in Rush chairs',
      ]);
    });

    it("never puts an unnamed group DM's placeholder name in a title", async () => {
      service.__setChannelForTest({
        ...DM,
        id: 'gdm-2',
        name: 'group-dm-1727000000000',
        type: 'GROUP_DM',
        member_ids: ['sender', 'alice'],
      });
      setMembers(['sender', 'alice']);
      await send('gdm-2');
      expect(titles()).toEqual(['Sam Rivera']);
    });

    it('pushes #general to everyone by default, naming the sender', async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
      });
      setMembers(['sender', 'a', 'b']);
      await send('ch-gen');
      expect(delivered.mock.calls.map((c) => c[0])).toEqual(['a', 'b']);
      expect(titles()).toEqual([
        'Sam Rivera in #general',
        'Sam Rivera in #general',
      ]);
    });

    it('follows the officer-set channel default over the built-in one', async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
        default_notification_level: 'mentions',
      });
      setMembers(['sender', 'a']);
      onChannelDefaults('a');
      await send('ch-gen');
      expect(delivered).not.toHaveBeenCalled();

      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-social',
        name: 'social',
        default_notification_level: 'all',
      });
      await send('ch-social');
      expect(delivered).toHaveBeenCalledTimes(1);
    });

    it("lets a member's own level beat the officer-set default", async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-social',
        name: 'social',
        default_notification_level: 'all',
      });
      setMembers(['sender', 'a']);
      setPrefs({
        a: [
          {
            user_id: 'a',
            chapter_id: 'chap-1',
            scope: 'channel',
            scope_id: 'ch-social',
            scope_kind: null,
            level: 'off',
          },
        ],
      });
      await send('ch-social');
      expect(delivered).not.toHaveBeenCalled();
    });

    it('treats a public read-only channel named like announcements as one', async () => {
      // The send used to fan these out itself. The worker now owns them,
      // so the announcement test has to cover them or they go silent.
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-exec-ann',
        name: 'chapter-announcements',
        is_read_only: true,
      });
      setMembers(['sender', 'a']);
      await send('ch-exec-ann');
      expect(delivered).toHaveBeenCalledWith(
        'a',
        'chap-1',
        expect.objectContaining({
          title: 'Announcement from Sam Rivera',
          priority: 'URGENT',
          category: 'announcements',
        }),
      );
    });

    it('does not treat a channel anyone can post in as announcements', async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-im',
        name: 'intramural-announcements',
        is_read_only: false,
      });
      setMembers(['sender', 'a']);
      onChannelDefaults('a');
      await send('ch-im');
      expect(delivered).not.toHaveBeenCalled();
    });

    it('keeps every message of an announcement burst URGENT and in its own category', async () => {
      service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
      setMembers(['sender', 'a']);
      for (let i = 0; i < 4; i++) {
        await send(ANNOUNCEMENT_CHANNEL.id, { id: `m${i}` });
      }
      expect(delivered).toHaveBeenCalledTimes(4);
      for (const call of delivered.mock.calls) {
        expect(call[2]).toEqual(
          expect.objectContaining({
            title: 'Announcement from Sam Rivera',
            priority: 'URGENT',
            category: 'announcements',
          }),
        );
      }
    });

    it('falls back to the old titles when the sender has no name', async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
      });
      service.__setChannelForTest(DM);
      setMembers(['nameless', 'sender', 'alice']);
      await send('ch-gen', { sender_id: 'nameless' });
      await send(DM.id, { sender_id: 'nameless', id: 'm2' });
      expect(titles()).toEqual([
        'New message in #general',
        'New message in #general',
        'New Message',
        'New Message',
      ]);
    });

    it('keeps the old titles for the system actor, never "Frapp System"', async () => {
      // An opted-in member's audit-bridge push, and a system DM they opened.
      findDisplayIdentitiesByIds.mockResolvedValue([
        {
          id: SYSTEM_SENDER_ID,
          display_name: 'Frapp System',
          avatar_url: null,
        },
      ]);
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
      });
      setMembers(['a']);
      await send('ch-gen', { sender_id: SYSTEM_SENDER_ID, kind: 'text' });
      expect(titles()).toEqual(['New message in #general']);
      expect(findDisplayIdentitiesByIds).not.toHaveBeenCalled();
    });

    it('ignores a client-supplied announcement kind outside an announcements channel', async () => {
      // `kind` comes from the client, and any member may post one in #general.
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
      });
      setMembers(['sender', 'a']);
      await send('ch-gen', { kind: 'announcement' });
      expect(delivered).toHaveBeenCalledWith(
        'a',
        'chap-1',
        expect.objectContaining({
          title: 'Sam Rivera in #general',
          priority: 'NORMAL',
          category: 'chat',
        }),
      );
    });

    it('does not treat a group DM named announcements as announcements', async () => {
      service.__setChannelForTest({
        ...DM,
        id: 'gdm-ann',
        name: 'announcements',
        type: 'GROUP_DM',
        member_ids: ['sender', 'alice'],
      });
      setMembers(['sender', 'alice']);
      await send('gdm-ann');
      expect(delivered).toHaveBeenCalledWith(
        'alice',
        'chap-1',
        expect.objectContaining({
          title: 'Sam Rivera in announcements',
          priority: 'NORMAL',
          category: 'chat',
        }),
      );
    });

    it('does not treat #announcements with read-only switched off as announcements', async () => {
      service.__setChannelForTest({
        ...ANNOUNCEMENT_CHANNEL,
        is_read_only: false,
      });
      setMembers(['sender', 'a']);
      onChannelDefaults('a');
      await send(ANNOUNCEMENT_CHANNEL.id);
      // An ordinary channel now: `mentions` by default, so no push at all.
      expect(delivered).not.toHaveBeenCalled();
    });

    it('still pushes when the sender name cannot be read', async () => {
      findDisplayIdentitiesByIds.mockRejectedValue(new Error('db down'));
      service.__setChannelForTest(DM);
      setMembers(['sender', 'alice']);
      await send(DM.id);
      expect(titles()).toEqual(['New Message']);
    });

    it('reads the sender name once per message, and not at all when nobody is pushed', async () => {
      service.__setChannelForTest({
        ...CHANNEL,
        id: 'ch-gen',
        name: 'general',
      });
      setMembers(['sender', 'a', 'b', 'c']);
      onChannelDefaults('a', 'b', 'c');
      await send('ch-gen');
      expect(findDisplayIdentitiesByIds).toHaveBeenCalledTimes(1);

      findDisplayIdentitiesByIds.mockClear();
      service.__setChannelForTest(CHANNEL); // `mentions` default, no mention
      await send(CHANNEL.id, { id: 'm2' });
      expect(findDisplayIdentitiesByIds).not.toHaveBeenCalled();
    });

    describe('who the push is from, for the phone to draw (#6024)', () => {
      const SENDER_PHOTO = 'chapters/chap-1/profiles/sender/photo.jpg';
      const communicationFor = (recipient: string) =>
        delivered.mock.calls
          .filter((c) => c[0] === recipient)
          .map((c) => (c[2] as { communication?: unknown }).communication);
      const withPhoto = (avatar_url: string | null) =>
        findDisplayIdentitiesByIds.mockImplementation(async (ids: string[]) =>
          ids
            .filter((id) => NAMES[id])
            .map((id) => ({
              id,
              display_name: NAMES[id],
              avatar_url: id === 'sender' ? avatar_url : null,
            })),
        );

      it("sends a DM as one-to-one, with the sender's signed photo", async () => {
        withPhoto(SENDER_PHOTO);
        service.__setChannelForTest(DM);
        setMembers(['sender', 'alice']);
        await send(DM.id);
        expect(communicationFor('alice')).toEqual([
          {
            senderId: 'sender',
            senderName: 'Sam Rivera',
            senderImageUrl: signedPhotoUrl(SENDER_PHOTO),
          },
        ]);
      });

      it('names a channel the way its title does, announcements included', async () => {
        withPhoto(SENDER_PHOTO);
        service.__setChannelForTest({
          ...CHANNEL,
          id: 'ch-gen',
          name: 'general',
        });
        service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
        setMembers(['sender', 'a']);
        await send('ch-gen');
        await send(ANNOUNCEMENT_CHANNEL.id, { id: 'm2' });
        expect(communicationFor('a')).toEqual([
          expect.objectContaining({ groupName: '#general' }),
          expect.objectContaining({ groupName: '#announcements' }),
        ]);
      });

      it('names a group DM by its own name, and an unnamed one by none', async () => {
        service.__setChannelForTest({
          ...DM,
          id: 'gdm-named',
          name: 'Rush chairs',
          type: 'GROUP_DM',
          member_ids: ['sender', 'alice', 'bob'],
        });
        service.__setChannelForTest({
          ...DM,
          id: 'gdm-unnamed',
          name: 'group-dm-1732500000000',
          type: 'GROUP_DM',
          member_ids: ['sender', 'alice', 'bob'],
        });
        setMembers(['sender', 'alice', 'bob']);
        await send('gdm-named');
        await send('gdm-unnamed', { id: 'm2' });
        const [named, unnamed] = communicationFor('alice') as Array<
          Record<string, unknown>
        >;
        expect(named).toMatchObject({ groupName: 'Rush chairs' });
        expect(unnamed).not.toHaveProperty('groupName');
      });

      it('leaves the photo off for a sender with none, or one outside their own folder', async () => {
        withPhoto(null);
        service.__setChannelForTest(DM);
        setMembers(['sender', 'alice']);
        await send(DM.id);
        withPhoto('chapters/chap-1/profiles/alice/photo.jpg');
        await send(DM.id, { id: 'm2' });
        for (const communication of communicationFor('alice')) {
          expect(communication).toEqual({
            senderId: 'sender',
            senderName: 'Sam Rivera',
          });
        }
      });

      it('sends none for the system actor or a sender with no name', async () => {
        service.__setChannelForTest(DM);
        setMembers(['sender', 'alice', 'nameless']);
        await send(DM.id, { sender_id: SYSTEM_SENDER_ID });
        await send(DM.id, { id: 'm2', sender_id: 'nameless' });
        expect(communicationFor('alice')).toEqual([undefined, undefined]);
      });

      it('never stores it on the in-app row', async () => {
        withPhoto(SENDER_PHOTO);
        service.__setChannelForTest(DM);
        setMembers(['sender', 'alice']);
        await send(DM.id);
        const [payload] = delivered.mock.calls.map(
          (c) => c[2] as { data: Record<string, unknown> },
        );
        expect(payload.data).not.toHaveProperty('communication');
      });
    });

    describe('what the in-app list draws a row by (#4346)', () => {
      const dataFor = (recipient: string) =>
        delivered.mock.calls
          .filter((c) => c[0] === recipient)
          .map((c) => (c[2] as { data: Record<string, unknown> }).data);

      it('marks a DM as one, with no channel name', async () => {
        service.__setChannelForTest(DM);
        setMembers(['sender', 'alice']);
        await send(DM.id);
        const [data] = dataFor('alice');
        expect(data).toMatchObject({ chatKind: 'dm', senderId: 'sender' });
        expect(data).not.toHaveProperty('channelName');
        expect(data).not.toHaveProperty('mentioned');
      });

      it('names a channel, and flags the mention only for the member it mentioned', async () => {
        service.__setChannelForTest({
          ...CHANNEL,
          id: 'ch-gen',
          name: 'general',
        });
        setMembers(['sender', 'alice', 'bob']);
        setPrefs({
          bob: [
            {
              user_id: 'bob',
              chapter_id: 'chap-1',
              scope: 'channel',
              scope_id: 'ch-gen',
              scope_kind: null,
              level: 'all',
            },
          ],
        });
        await send('ch-gen', { content: 'hey @alice', mentions: ['alice'] });
        expect(dataFor('alice')).toEqual([
          expect.objectContaining({
            chatKind: 'channel',
            channelName: 'general',
            mentioned: true,
          }),
        ]);
        const [bobs] = dataFor('bob');
        expect(bobs).toMatchObject({
          chatKind: 'channel',
          channelName: 'general',
        });
        expect(bobs).not.toHaveProperty('mentioned');
      });

      it('marks an announcement as one', async () => {
        service.__setChannelForTest(ANNOUNCEMENT_CHANNEL);
        setMembers(['sender', 'alice']);
        await send(ANNOUNCEMENT_CHANNEL.id);
        expect(dataFor('alice')[0]).toMatchObject({
          chatKind: 'announcement',
          channelName: 'announcements',
        });
      });

      it('marks only the messages of a burst that mention the recipient (#4359)', async () => {
        service.__setChannelForTest({
          ...CHANNEL,
          id: 'ch-gen',
          name: 'general',
        });
        setMembers(['sender', 'alice', 'bob']);
        setPrefs({
          alice: [
            {
              user_id: 'alice',
              chapter_id: 'chap-1',
              scope: 'channel',
              scope_id: 'ch-gen',
              scope_kind: null,
              level: 'all',
            },
          ],
          bob: [
            {
              user_id: 'bob',
              chapter_id: 'chap-1',
              scope: 'channel',
              scope_id: 'ch-gen',
              scope_kind: null,
              level: 'all',
            },
          ],
        });
        for (let i = 0; i < 5; i++) {
          await send('ch-gen', {
            id: `m${i}`,
            content: i === 3 ? '@alice can you cover saturday?' : `msg ${i}`,
            mentions: i === 3 ? ['alice'] : [],
          });
        }
        const alices = dataFor('alice');
        expect(alices).toHaveLength(5);
        alices.forEach((d, i) => {
          if (i === 3) expect(d).toMatchObject({ mentioned: true });
          else expect(d).not.toHaveProperty('mentioned');
        });
        const mentionPush = delivered.mock.calls.filter(
          (c) => c[0] === 'alice',
        )[3][2] as { body: string };
        expect(mentionPush.body).toContain('can you cover saturday');
        expect(dataFor('bob')).toHaveLength(5);
      });

      it('names a named group DM and leaves an unnamed one unnamed', async () => {
        const group = {
          ...DM,
          id: 'gdm-1',
          name: 'Rush chairs',
          type: 'GROUP_DM',
          member_ids: ['sender', 'alice', 'bob'],
        } satisfies CachedChannelRow;
        service.__setChannelForTest(group);
        setMembers(['sender', 'alice', 'bob']);
        await send(group.id);
        expect(dataFor('alice')[0]).toMatchObject({
          chatKind: 'group',
          channelName: 'Rush chairs',
        });

        delivered.mockClear();
        service.__setChannelForTest({
          ...group,
          id: 'gdm-2',
          name: 'group-dm-1700000000',
        });
        await send('gdm-2', { id: 'm2' });
        const [unnamed] = dataFor('alice');
        expect(unnamed).toMatchObject({ chatKind: 'group' });
        expect(unnamed).not.toHaveProperty('channelName');
      });
    });
  });

  describe('channel lookup (#3219)', () => {
    const MESSAGE = {
      id: 'm-lookup',
      channel_id: 'ch-uncached',
      sender_id: 'sender',
      content: 'hi',
      kind: 'text',
      mentions: [],
      created_at: '',
    };

    function warnSpy() {
      return jest.spyOn(
        (
          service as unknown as {
            logger: { warn: (...args: unknown[]) => void };
          }
        ).logger,
        'warn',
      );
    }

    it('reports and pushes nothing when the channel read fails', async () => {
      findPushRouting.mockRejectedValue(
        new SupabaseQueryError({ message: 'connection reset', code: '08006' }),
      );
      const error = jest
        .spyOn(
          (
            service as unknown as {
              logger: { error: (...args: unknown[]) => void };
            }
          ).logger,
          'error',
        )
        .mockImplementation(() => undefined);
      jest.mocked(Sentry.captureException).mockClear();

      await expect(service.handleMessage(MESSAGE)).resolves.toBeUndefined();

      expect(findPushRouting).toHaveBeenCalledWith('ch-uncached');
      // The lookup's own report, not the handler's catch-all: past the claim
      // the whole message's pushes are dropped, so it is an error.
      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0]?.[0])).toContain(
        'chat-push: channel lookup failed',
      );
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(Sentry.captureException).mock.calls[0]?.[1],
      ).toMatchObject({
        level: 'error',
        fingerprint: [
          'caught-failure',
          'chat-push-channel-lookup',
          'SupabaseQueryError:08006',
        ],
      });
      error.mockRestore();
      expect(getChapterMemberAccess).not.toHaveBeenCalled();
      expect(delivered).not.toHaveBeenCalled();
    });

    it('pushes nothing, quietly, when the channel is gone', async () => {
      const warn = warnSpy();

      await service.handleMessage(MESSAGE);

      expect(findPushRouting).toHaveBeenCalledWith('ch-uncached');
      expect(warn).not.toHaveBeenCalled();
      expect(getChapterMemberAccess).not.toHaveBeenCalled();
      expect(delivered).not.toHaveBeenCalled();
    });

    it('caches the row it read, so the next message does not read again', async () => {
      findPushRouting.mockResolvedValue({ ...CHANNEL, id: 'ch-uncached' });
      setMembers([]);

      await service.handleMessage(MESSAGE);
      await service.handleMessage({ ...MESSAGE, id: 'm-lookup-2' });

      expect(findPushRouting).toHaveBeenCalledTimes(1);
      expect(getChapterMemberAccess).toHaveBeenCalledWith(
        'chap-1',
        false,
        undefined,
        false,
      );
    });
  });

  describe('channel cache eviction race (#988)', () => {
    it('does not re-cache a channel read that resolves after a concurrent invalidate', async () => {
      // No `__setChannelForTest` here — the point is to exercise the real,
      // uncached `resolveChannel` read path with a controllable repository
      // response, so `channelCache.set()` gets called for real rather than
      // being bypassed by a pre-seeded cache hit.
      let resolveRead!: (value: typeof CHANNEL) => void;
      const readPromise = new Promise<typeof CHANNEL>((resolve) => {
        resolveRead = resolve;
      });
      // Signals the moment the read is actually issued, so the invalidate
      // below lands while the read is in flight rather than before it starts.
      // `handleMessage` awaits its dispatch claim first, so the read no longer
      // starts in the same tick the message arrives.
      let readStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        readStarted = resolve;
      });
      const findPushRouting = jest.fn(() => {
        readStarted();
        return readPromise;
      });
      const channelStub = {
        subscribe: jest.fn(),
        presenceState: () => ({}),
      };

      const channelCache = new ChannelCacheService();
      const raceFindByChapter = jest.fn().mockResolvedValue([]); // empty roster: handleMessage returns right after resolveChannel

      const mod = await Test.createTestingModule({
        providers: [
          ...commonWorkerProviders({
            openChannel: jest.fn(() => channelStub),
            findByChapterFn: raceFindByChapter,
            channelCache,
          }),
          {
            provide: NotificationService,
            useValue: {
              notifyUser: jest.fn().mockResolvedValue(undefined),
              notifyMembers: jest.fn().mockResolvedValue({
                insertedUserIds: [],
                preferenceSkippedUserIds: [],
                failedUserIds: [],
              }),
            },
          },
          {
            provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
            useValue: { findForUsers: jest.fn().mockResolvedValue(new Map()) },
          },
          ...channelAccessProviders(findPushRouting),
          {
            provide: CHAT_PUSH_DISPATCH_REPOSITORY,
            useValue: { claim: jest.fn().mockResolvedValue('claimed') },
          },
          {
            provide: RbacService,
            useValue: {
              getEffectivePermissions: jest.fn().mockResolvedValue([]),
              getChapterMemberAccess: jest.fn().mockResolvedValue([]),
            },
          },
          {
            // The roster is empty in this race fixture, so `handleMessage`
            // returns before the audience is filtered at all; the provider is
            // here to satisfy the injector, not to be consulted.
            provide: ChatBlockService,
            useValue: chapterBlocks(jest.fn()),
          },
        ],
      }).compile();
      const worker = mod.get(ChatPushWorkerService);

      // A message arrives for an uncached channel. `resolveChannel` misses
      // the cache and starts the read above, which stays pending until
      // `resolveRead` is called below.
      const handlePromise = worker.handleMessage({
        id: 'm1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: 'hi',
        kind: 'text',
        mentions: [],
        created_at: '',
      });

      // While that read is in flight, simulate the concurrent
      // ChatChannelService.updateChannel this issue is about: nothing is cached yet
      // (invalidate is a no-op on the map), but it bumps the epoch.
      await started;
      channelCache.invalidate(CHANNEL.id);

      // Now the in-flight read resolves with the pre-update row.
      resolveRead(CHANNEL);
      await handlePromise;

      // Without epoch fencing this would cache CHANNEL for a fresh 30s,
      // silently undoing the invalidate that raced it.
      expect(channelCache.get(CHANNEL.id)).toBeNull();
    });
  });

  describe('parallel fan-out stages and sequential hop depth', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('runs Stage 1 reads concurrently after resolveChannel and Stage 2 reads concurrently after readerIds', async () => {
      const accessGate = deferred<
        Array<{
          user_id: string;
          channel_access: typeof MEMBER_ACCESS_HOLDER;
        }>
      >();
      const threadGate = deferred<Map<string, 'following' | 'muted'>>();
      const senderGate =
        deferred<
          Array<{ id: string; display_name: string; avatar_url: string | null }>
        >();
      const senderBlockGate = deferred<string[]>();
      const forwardBlockGate = deferred<string[]>();
      const prefsGate =
        deferred<Map<string, ChatNotificationPreferenceRow[]>>();

      const events: string[] = [];

      service.__setChannelForTest(CHANNEL);
      getChapterMemberAccess.mockImplementation(() => {
        events.push('stage1:access');
        return accessGate.promise;
      });
      threadRepoStub.findFollowStates.mockImplementationOnce(() => {
        events.push('stage1:threads');
        return threadGate.promise;
      });
      findDisplayIdentitiesByIds.mockImplementationOnce(() => {
        events.push('lazy:sender');
        return senderGate.promise;
      });
      filterOutBlockers.mockImplementation(
        (_chapterId: string, senderId: string | null) => {
          if (senderId === 'sender') {
            events.push('stage2:sender-blocks');
            return senderBlockGate.promise;
          }
          events.push('stage2:forward-blocks');
          return forwardBlockGate.promise;
        },
      );
      findForUsers.mockImplementationOnce(() => {
        events.push('stage2:prefs');
        return prefsGate.promise;
      });

      const run = service.handleMessage({
        id: 'm-parallel-1',
        channel_id: CHANNEL.id,
        sender_id: 'sender',
        content: '',
        kind: 'text',
        mentions: ['alice', 'bob'],
        thread_root_id: 'root-1',
        forwarded_from: { sender_id: 'orig-author', content: 'original copy' },
        created_at: '',
      });

      // Flush claim microtask so Stage 1 begins (without reading the sender yet).
      await new Promise((r) => setImmediate(r));
      expect(events).toEqual(['stage1:access', 'stage1:threads']);
      expect(findDisplayIdentitiesByIds).not.toHaveBeenCalled();
      // ChannelAccessService.channelReaders invokes RbacService.getChapterMemberAccess
      // without a pre-fetched roster.
      expect(getChapterMemberAccess).toHaveBeenCalledWith(
        CHANNEL.chapter_id,
        false,
        undefined,
        false,
      );

      // Resolve Stage 1 -> Stage 2 must launch all three reads concurrently with readerIds.
      accessGate.resolve([
        { user_id: 'sender', channel_access: MEMBER_ACCESS_HOLDER },
        { user_id: 'alice', channel_access: MEMBER_ACCESS_HOLDER },
        { user_id: 'bob', channel_access: MEMBER_ACCESS_HOLDER },
      ]);
      threadGate.resolve(
        new Map([
          ['alice', 'following'],
          ['bob', 'following'],
        ]),
      );

      await new Promise((r) => setImmediate(r));
      expect(events).toEqual([
        'stage1:access',
        'stage1:threads',
        'stage2:sender-blocks',
        'stage2:forward-blocks',
        'stage2:prefs',
      ]);
      expect(findDisplayIdentitiesByIds).not.toHaveBeenCalled();
      // Both block checks receive the bounded readerIds set.
      expect(filterOutBlockers).toHaveBeenCalledWith('chap-1', 'sender', [
        'alice',
        'bob',
      ]);
      expect(filterOutBlockers).toHaveBeenCalledWith('chap-1', 'orig-author', [
        'alice',
        'bob',
      ]);
      expect(findForUsers).toHaveBeenCalledWith(['alice', 'bob'], 'chap-1');

      // alice did not block anyone; bob blocked orig-author (so gets withheld preview).
      senderBlockGate.resolve(['alice', 'bob']);
      forwardBlockGate.resolve(['alice']);
      prefsGate.resolve(new Map());

      await new Promise((r) => setImmediate(r));
      expect(events).toEqual([
        'stage1:access',
        'stage1:threads',
        'stage2:sender-blocks',
        'stage2:forward-blocks',
        'stage2:prefs',
        'lazy:sender',
      ]);

      senderGate.resolve([
        { id: 'sender', display_name: 'Sam Rivera', avatar_url: null },
      ]);

      await run;
      expect(delivered).toHaveBeenCalledWith(
        'alice',
        'chap-1',
        expect.objectContaining({ body: 'Forwarded: original copy' }),
      );
      expect(delivered).toHaveBeenCalledWith(
        'bob',
        'chap-1',
        expect.objectContaining({ body: 'Forwarded a message' }),
      );
    });

    it('fails closed when Stage 1 thread follow lookup rejects and skips Stage 2', async () => {
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'alice']);
      threadRepoStub.findFollowStates.mockRejectedValueOnce(
        new Error('threads down'),
      );

      await expect(
        service.handleMessage({
          id: 'm-thread-fail',
          channel_id: CHANNEL.id,
          sender_id: 'sender',
          content: 'reply',
          kind: 'text',
          mentions: ['alice'],
          thread_root_id: 'root-fail',
          created_at: '',
        }),
      ).resolves.toBeUndefined();

      expect(filterOutBlockers).not.toHaveBeenCalled();
      expect(findForUsers).not.toHaveBeenCalled();
      expect(delivered).not.toHaveBeenCalled();
    });

    it('fails closed when Stage 2 forwarded-author block check rejects', async () => {
      service.__setChannelForTest(CHANNEL);
      setMembers(['sender', 'alice']);
      filterOutBlockers.mockImplementation(
        async (_chapterId: string, senderId: string | null, ids: string[]) => {
          if (senderId === 'orig-author') {
            throw new Error('blocks table unreachable');
          }
          return ids;
        },
      );

      await expect(
        service.handleMessage({
          id: 'm-fwd-block-fail',
          channel_id: CHANNEL.id,
          sender_id: 'sender',
          content: '',
          kind: 'text',
          mentions: ['alice'],
          forwarded_from: { sender_id: 'orig-author', content: 'secret' },
          created_at: '',
        }),
      ).resolves.toBeUndefined();

      expect(delivered).not.toHaveBeenCalled();
    });

    it('completes a warm-cache fan-out in 7 sequential hops for NORMAL chat and 6 hops for URGENT announcements', async () => {
      const measureHops = async (
        channel: CachedChannelRow,
        message: Parameters<ChatPushWorkerService['handleMessage']>[0],
      ) => {
        let wave = 0;
        let inWave = false;
        const callWaves: Array<{ label: string; wave: number }> = [];

        const traced = <T>(label: string, fn: () => T): Promise<T> => {
          if (!inWave) {
            wave += 1;
            inWave = true;
            // End the current synchronous wave on the next macrotask so every
            // call launched in the same Promise.all shares the same wave number.
            setImmediate(() => {
              inWave = false;
            });
          }
          callWaves.push({ label, wave });
          return new Promise<T>((resolve) => {
            setImmediate(() => resolve(fn()));
          });
        };

        const sendBatch = jest.fn(() =>
          traced('push.sendBatch', () => ({ invalidTokens: [], accepted: [] })),
        );
        const mod = await Test.createTestingModule({
          providers: [
            ChatPushWorkerService,
            NotificationService,
            ChannelCacheService,
            { provide: TaskMentionService, useValue: taskMentionsStub },
            {
              provide: CHAPTER_REPOSITORY,
              useValue: {
                findById: jest.fn(() =>
                  traced('chapters.findById', () => ({
                    enabled_modules: null,
                  })),
                ),
              },
            },
            ...profilePhotoProviders(),
            ...eventNamesProviders({
              findByIds: jest.fn(
                (_ids: readonly string[], _chapterId: string) =>
                  traced('events.findByIds', () => [spring()]),
              ),
            }),
            {
              provide: CHAT_THREAD_REPOSITORY,
              useValue: {
                findFollowStates: jest.fn(() =>
                  traced(
                    'threads.findFollowStates',
                    () => new Map([['alice', 'following' as const]]),
                  ),
                ),
              },
            },
            {
              provide: USER_REPOSITORY,
              useValue: {
                findDisplayIdentitiesByIds: jest.fn(() =>
                  traced('users.findDisplayIdentitiesByIds', () => [
                    {
                      id: 'sender',
                      display_name: 'Sam Rivera',
                      avatar_url: null,
                    },
                  ]),
                ),
              },
            },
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
              provide: MEMBER_REPOSITORY,
              useValue: {
                findByChapter: jest.fn().mockResolvedValue([]),
                findShownNicknames: jest.fn().mockResolvedValue(new Map()),
              },
            },
            {
              provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
              useValue: {
                findForUsers: jest.fn(() =>
                  traced('chatPrefs.findForUsers', () => new Map()),
                ),
              },
            },
            ...channelAccessProviders(jest.fn()),
            {
              provide: CHAT_PUSH_DISPATCH_REPOSITORY,
              useValue: {
                claim: jest.fn(() =>
                  traced('dispatches.claim', () => 'claimed' as const),
                ),
              },
            },
            {
              provide: RbacService,
              useValue: {
                getChapterMemberAccess: jest.fn(() =>
                  traced('rbac.getChapterMemberAccess', () => [
                    { user_id: 'sender', channel_access: MEMBER_ACCESS_HOLDER },
                    {
                      user_id: 'alice',
                      channel_access: MEMBER_ACCESS_HOLDER,
                      permissions: new Set<string>(),
                      role_ids: [BASE_ROLE.actives],
                    },
                  ]),
                ),
              },
            },
            {
              provide: ChatBlockService,
              useValue: {
                ...chapterBlocks((_c, senderId, ids) =>
                  traced(`blocks.filterOutBlockers(${senderId})`, () => ids),
                ),
                listBlockedUserIds: jest.fn().mockResolvedValue([]),
              },
            },
            {
              provide: NOTIFICATION_PREFERENCE_REPOSITORY,
              useValue: {
                findByUsersChapterCategory: jest.fn().mockResolvedValue([]),
              },
            },
            {
              provide: USER_SETTINGS_REPOSITORY,
              useValue: {
                findByUserIds: jest.fn(() =>
                  traced('settings.findByUserIds', () => []),
                ),
              },
            },
            {
              provide: NOTIFICATION_REPOSITORY,
              useValue: {
                createMany: jest.fn((rows: Array<{ user_id: string }>) =>
                  traced('notifications.createMany', () =>
                    rows.map((r, i) => ({
                      id: `n-${i}`,
                      chapter_id: channel.chapter_id,
                      user_id: r.user_id,
                      title: '',
                      body: '',
                      data: {},
                      read_at: null,
                      created_at: '',
                    })),
                  ),
                ),
              },
            },
            {
              provide: PUSH_RECEIPT_TICKET_REPOSITORY,
              useValue: { insertMany: jest.fn().mockResolvedValue(undefined) },
            },
            {
              provide: PUSH_TOKEN_REPOSITORY,
              useValue: {
                findByUserIds: jest.fn(() =>
                  traced('pushTokens.findByUserIds', () => [
                    {
                      id: 'pt-1',
                      user_id: 'alice',
                      token: 'ExponentPushToken[alice]',
                      device_name: 'iPhone',
                      created_at: '',
                      last_registered_at: '',
                      notifications_enabled: true,
                      draws_chat_pushes: true,
                    },
                  ]),
                ),
                deleteByToken: jest.fn().mockResolvedValue(undefined),
              },
            },
            {
              provide: NOTIFICATION_PROVIDER,
              useValue: { sendToUser: jest.fn(), sendBatch },
            },
          ],
        }).compile();

        const worker = mod.get(ChatPushWorkerService);
        worker.__setChannelForTest(channel);
        await worker.handleMessage(message);

        expect(sendBatch).toHaveBeenCalledTimes(1);
        return { totalHops: wave, callWaves };
      };

      type HopMessage = Parameters<ChatPushWorkerService['handleMessage']>[0];
      const hopMessage = (
        channel: CachedChannelRow,
        overrides: Partial<HopMessage> & Pick<HopMessage, 'id'>,
      ): HopMessage => ({
        channel_id: channel.id,
        sender_id: 'sender',
        content: '',
        kind: 'text',
        mentions: ['alice'],
        created_at: '',
        ...overrides,
      });

      // Warm-cache NORMAL chat reply with thread + forwarded message = 7 hops
      // (claim -> Stage 1 -> Stage 2 -> lazy resolveSender -> settings+tokens -> createMany -> sendBatch)
      const normal = await measureHops(
        CHANNEL,
        hopMessage(CHANNEL, {
          id: 'm-hop-normal',
          thread_root_id: 'root-hop',
          forwarded_from: { sender_id: 'orig-author', content: 'forwarded' },
        }),
      );
      expect(normal.totalHops).toBe(7);

      // Warm-cache NORMAL chat with a task mention: `chapters.findById` runs in
      // Stage 1's wave alongside `rbac.getChapterMemberAccess` and
      // `threads.findFollowStates`, keeping the total at 7 hops.
      const withTaskMention = await measureHops(
        CHANNEL,
        hopMessage(CHANNEL, {
          id: 'm-hop-task-mention',
          content:
            'please check https://app.frapp.live/activity?task=0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f',
          thread_root_id: 'root-hop',
        }),
      );
      expect(withTaskMention.totalHops).toBe(7);
      const chapterWave = withTaskMention.callWaves.find(
        (c) => c.label === 'chapters.findById',
      )?.wave;
      const accessWave = withTaskMention.callWaves.find(
        (c) => c.label === 'rbac.getChapterMemberAccess',
      )?.wave;
      expect(chapterWave).toBe(2);
      expect(chapterWave).toBe(accessWave);

      // A mentioned event is read in the sender's wave: no hop of its own.
      const withEvent = await measureHops(
        CHANNEL,
        hopMessage(CHANNEL, {
          id: 'm-hop-event',
          content: SPRING_TOKEN,
          thread_root_id: 'root-hop',
        }),
      );
      expect(withEvent.totalHops).toBe(7);
      expect(
        withEvent.callWaves.filter((c) => c.label === 'events.findByIds'),
      ).toEqual([
        expect.objectContaining({
          wave: withEvent.callWaves.find(
            (c) => c.label === 'users.findDisplayIdentitiesByIds',
          )?.wave,
        }),
      ]);

      // Warm-cache URGENT announcement = 6 hops (createMany + pushTokens overlap)
      const urgent = await measureHops(
        ANNOUNCEMENT_CHANNEL,
        hopMessage(ANNOUNCEMENT_CHANNEL, {
          id: 'm-hop-urgent',
          content: 'important update',
          mentions: [],
        }),
      );
      expect(urgent.totalHops).toBe(6);
    });
  });
});
