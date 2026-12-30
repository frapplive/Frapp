import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { ExpoPushProvider } from '../../infrastructure/notifications/expo-push.provider';
import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  MAX_PUSH_TOKENS_PER_USER,
  NotificationService,
} from './notification.service';
import { ChatBlockService } from './chat-block.service';
import {
  NOTIFICATION_REPOSITORY,
  PUSH_TOKEN_REPOSITORY,
  PUSH_RECEIPT_TICKET_REPOSITORY,
  NOTIFICATION_PREFERENCE_REPOSITORY,
  USER_SETTINGS_REPOSITORY,
} from '#domain/repositories/notification.repository.interface';
import type {
  INotificationRepository,
  IPushTokenRepository,
  IPushReceiptTicketRepository,
  INotificationPreferenceRepository,
  IUserSettingsRepository,
} from '#domain/repositories/notification.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { NOTIFICATION_PROVIDER } from '#domain/adapters/notification.interface';
import type { INotificationProvider } from '#domain/adapters/notification.interface';
import type {
  Notification,
  PushToken,
  NotificationPreference,
  UserSettings,
} from '#domain/entities/notification.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  LIST_QUERY_LIMIT_DEFAULT,
  LIST_QUERY_LIMIT_MAX,
  LIST_QUERY_LIMIT_MIN,
} from '#domain/constants/list-query-limits';
import { memberFixture } from '#test/helpers/entity-fixtures';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

describe('NotificationService', () => {
  let service: NotificationService;
  let mockNotificationRepo: jest.Mocked<INotificationRepository>;
  let mockPushTokenRepo: jest.Mocked<IPushTokenRepository>;
  let mockReceiptTicketRepo: jest.Mocked<IPushReceiptTicketRepository>;
  let mockPreferenceRepo: jest.Mocked<INotificationPreferenceRepository>;
  let mockSettingsRepo: jest.Mocked<IUserSettingsRepository>;
  let mockMemberRepo: jest.Mocked<IMemberRepository>;
  let mockPushProvider: jest.Mocked<INotificationProvider>;
  let listBlockedUserIds: jest.Mock;
  /** Everyone the caller blocked in any chapter, which counts between them. */
  let blockedIn: jest.Mock;
  let findSeats: jest.Mock;
  let findRequestsReceived: jest.Mock;

  beforeEach(async () => {
    captureException.mockClear();
    mockNotificationRepo = {
      create: jest.fn(),
      createMany: jest.fn(),
      findByUser: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      markRead: jest.fn(),
      markChatChannelRead: jest.fn(),
      markRequestRead: jest.fn(),
      markAllRead: jest.fn(),
      deleteMany: jest.fn(),
      deleteConversation: jest.fn(),
      rewriteChatMessageBody: jest.fn(),
      deleteTaskCompletionRows: jest.fn(),
    };
    mockPushTokenRepo = {
      create: jest.fn(),
      findByUser: jest.fn(),
      findByUserIds: jest.fn(),
      findById: jest.fn(),
      findByToken: jest.fn(),
      markRegistered: jest.fn(),
      delete: jest.fn(),
      deleteByToken: jest.fn(),
      deleteIfRegisteredBefore: jest.fn(),
    };
    mockPreferenceRepo = {
      findByUserAndChapter: jest.fn(),
      upsert: jest.fn(),
      findByUserChapterCategory: jest.fn(),
      findByUsersChapterCategory: jest.fn(),
    };
    mockSettingsRepo = {
      findByUser: jest.fn(),
      findByUserIds: jest.fn(),
      upsert: jest.fn(),
      setTimeZone: jest.fn(),
    };
    mockMemberRepo = {
      completeOnboarding: jest.fn(),
      clearChatTimeout: jest.fn(),
      findEndedChatTimeouts: jest.fn(),
      findById: jest.fn(),
      findByUserAndChapter: jest.fn(),
      findByChapter: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findByUser: jest.fn(),
      findChapterMemberIdentities: jest.fn(),
      transferPresidencyAtomic: jest.fn(),
      claimPresidencyAtomic: jest.fn(),
      setRoleIds: jest.fn(),
      setSelfAssignedRole: jest.fn(),
      countByChapter: jest.fn(),
      findShownNicknames: jest.fn().mockResolvedValue(new Map()),
    };
    mockReceiptTicketRepo = {
      insertMany: jest.fn().mockResolvedValue(undefined),
      findPageSentBefore: jest.fn().mockResolvedValue([]),
      deleteByTicketIds: jest.fn().mockResolvedValue(undefined),
      deleteSentBefore: jest.fn().mockResolvedValue(0),
    };
    mockPushProvider = {
      sendToUser: jest
        .fn()
        .mockResolvedValue({ invalidTokens: [], accepted: [] }),
      sendBatch: jest
        .fn()
        .mockResolvedValue({ invalidTokens: [], accepted: [] }),
      checkReceipts: jest.fn().mockResolvedValue({ read: [], dead: [] }),
    };
    // Default: the caller has blocked nobody.
    listBlockedUserIds = jest.fn().mockResolvedValue([]);
    blockedIn = jest.fn().mockResolvedValue([]);
    findSeats = jest.fn().mockResolvedValue([]);
    findRequestsReceived = jest.fn().mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: NOTIFICATION_REPOSITORY, useValue: mockNotificationRepo },
        { provide: PUSH_TOKEN_REPOSITORY, useValue: mockPushTokenRepo },
        {
          provide: PUSH_RECEIPT_TICKET_REPOSITORY,
          useValue: mockReceiptTicketRepo,
        },
        {
          provide: NOTIFICATION_PREFERENCE_REPOSITORY,
          useValue: mockPreferenceRepo,
        },
        { provide: USER_SETTINGS_REPOSITORY, useValue: mockSettingsRepo },
        { provide: MEMBER_REPOSITORY, useValue: mockMemberRepo },
        { provide: NOTIFICATION_PROVIDER, useValue: mockPushProvider },
        {
          provide: ChatBlockService,
          useValue: { listBlockedUserIds, blockedIn },
        },
        {
          provide: SHARED_CONVERSATION_REPOSITORY,
          useValue: { findSeats, findRequestsReceived },
        },
      ],
    }).compile();

    service = module.get(NotificationService);
  });

  const baseNotification: Notification = {
    id: 'n-1',
    chapter_id: 'ch-1',
    user_id: 'u-1',
    title: 'Test',
    body: 'Body',
    data: {},
    read_at: null,
    created_at: '2026-02-27T00:00:00.000Z',
  };

  const basePushToken: PushToken = {
    id: 'pt-1',
    user_id: 'u-1',
    token: 'ExponentPushToken[xxx]',
    device_name: 'iPhone',
    created_at: '2026-02-27T00:00:00.000Z',
    last_registered_at: '2026-02-27T00:00:00.000Z',
    notifications_enabled: null,
    draws_chat_pushes: false,
    opens_shared_chats: false,
    opens_shared_direct: false,
    opens: [],
  };
  /** What `basePushToken` goes to the provider as. */
  const basePushTarget = {
    token: basePushToken.token,
    drawsChatPushes: false,
  };

  const basePreference: NotificationPreference = {
    id: 'np-1',
    user_id: 'u-1',
    chapter_id: 'ch-1',
    category: 'events',
    is_enabled: true,
    updated_at: '2026-02-27T00:00:00.000Z',
  };

  const baseSettings: UserSettings = {
    id: 'us-1',
    user_id: 'u-1',
    quiet_hours_start: '22:00:00',
    quiet_hours_end: '08:00:00',
    quiet_hours_tz: 'America/New_York',
    theme: 'system',
    updated_at: '2026-02-27T00:00:00.000Z',
  };

  const chapterMember = (
    userId: string,
    overrides: Partial<Member> = {},
  ): Member =>
    memberFixture({
      id: `m-${userId}`,
      user_id: userId,
      created_at: '',
      updated_at: '',
      ...overrides,
    });

  const notificationsFor = (userIds: string[]): Notification[] =>
    userIds.map((userId, index) => ({
      ...baseNotification,
      id: index === 0 && userId === 'u-1' ? baseNotification.id : `n-${userId}`,
      user_id: userId,
    }));

  const tokensFor = (userIds: string[]): PushToken[] =>
    userIds.map((userId, index) =>
      index === 0 && userId === 'u-1'
        ? basePushToken
        : { ...basePushToken, id: `pt-${userId}`, user_id: userId },
    );

  const echoCreateMany = async (
    rows: Partial<Notification>[],
  ): Promise<Notification[]> =>
    rows.map((row, index) => ({
      ...baseNotification,
      id: `n-${row.user_id ?? index}`,
      user_id: row.user_id ?? `missing-${index}`,
    }));

  const spyWarn = () =>
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

  const expectSilentPush = () => {
    expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
      [basePushTarget],
      expect.objectContaining({ priority: 'SILENT' }),
    );
  };

  const expectSilentBatchPush = () => {
    expect(mockPushProvider.sendBatch).toHaveBeenCalledWith([
      {
        targets: [basePushTarget],
        payload: expect.objectContaining({ priority: 'SILENT' }),
      },
    ]);
  };

  const stubChapterNotify = ({
    userIds = ['u-1'],
    members,
    prefs = [],
    settings = [],
    created,
    tokens,
    createManyImpl,
  }: {
    userIds?: string[];
    members?: Member[];
    prefs?: NotificationPreference[];
    settings?: UserSettings[];
    created?: Notification[];
    tokens?: PushToken[];
    createManyImpl?: (rows: Partial<Notification>[]) => Promise<Notification[]>;
  } = {}): string[] => {
    mockMemberRepo.findByChapter.mockResolvedValue(
      members ?? userIds.map((id) => chapterMember(id)),
    );
    mockPreferenceRepo.findByUsersChapterCategory.mockResolvedValue(prefs);
    mockSettingsRepo.findByUserIds.mockResolvedValue(settings);
    if (createManyImpl) {
      mockNotificationRepo.createMany.mockImplementation(createManyImpl);
    } else {
      mockNotificationRepo.createMany.mockResolvedValue(
        created ?? notificationsFor(userIds),
      );
    }
    mockPushTokenRepo.findByUserIds.mockResolvedValue(
      tokens ?? tokensFor(userIds),
    );
    return userIds;
  };

  describe('timeZonesFor (#4788)', () => {
    it('reads every member in one batch, null for one with no zone', async () => {
      mockSettingsRepo.findByUserIds.mockResolvedValueOnce([
        { user_id: 'user-1', time_zone: 'Asia/Tokyo', quiet_hours_tz: null },
        {
          user_id: 'user-2',
          time_zone: null,
          quiet_hours_tz: 'America/Denver',
        },
      ] as never);

      const zones = await service.timeZonesFor([
        'user-1',
        'user-2',
        'user-3',
        'user-1',
      ]);

      expect(mockSettingsRepo.findByUserIds).toHaveBeenCalledWith([
        'user-1',
        'user-2',
        'user-3',
      ]);
      expect([...zones]).toEqual([
        ['user-1', 'Asia/Tokyo'],
        ['user-2', 'America/Denver'],
        ['user-3', null],
      ]);
    });
  });

  describe('timeZoneFor', () => {
    it('reads the zone on file, else the quiet-hours zone', async () => {
      mockSettingsRepo.findByUser.mockResolvedValueOnce({
        time_zone: 'America/Chicago',
        quiet_hours_tz: 'Europe/London',
      } as never);
      await expect(service.timeZoneFor('user-1')).resolves.toBe(
        'America/Chicago',
      );
      mockSettingsRepo.findByUser.mockResolvedValueOnce({
        time_zone: null,
        quiet_hours_tz: 'Europe/London',
      } as never);
      await expect(service.timeZoneFor('user-1')).resolves.toBe(
        'Europe/London',
      );
    });

    // #4505: a series' meetings are stored stepped in this zone, so a failed
    // read is reported rather than only read as "no zone".
    it('reports a failed read and answers null', async () => {
      const logged = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      mockSettingsRepo.findByUser.mockRejectedValueOnce(new Error('timeout'));

      await expect(service.timeZoneFor('user-1')).resolves.toBeNull();

      expect(captureException).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'warning',
          tags: { caught_at: 'notification-time-zone-read' },
        }),
      );
      logged.mockRestore();
    });
  });

  describe('notifyUser', () => {
    it('should skip when preference is disabled for category', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue({
        ...basePreference,
        is_enabled: false,
      });
      mockSettingsRepo.findByUser.mockResolvedValue(null);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Test',
        body: 'Body',
        category: 'events',
      });

      expect(mockNotificationRepo.create).not.toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
    });

    // 2026-11-06: the Chat switch was dropped from both surfaces in favour of
    // per-channel and per-DM levels. A `chat` row an older build wrote must not
    // keep a member muted with no control left to undo it, so a preference is
    // only read for a category a member can still switch.
    it('delivers chat even when an old chat preference row says off', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue({
        ...basePreference,
        category: 'chat',
        is_enabled: false,
      });
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushProvider.sendToUser.mockResolvedValue({
        invalidTokens: [],
        accepted: [],
      });

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Alex in #general',
        body: 'Hello',
        category: 'chat',
      });

      expect(
        mockPreferenceRepo.findByUserChapterCategory,
      ).not.toHaveBeenCalled();
      expect(mockNotificationRepo.create).toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).toHaveBeenCalledTimes(1);
    });

    describe('a row about one chat message (#4418)', () => {
      beforeEach(() => {
        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
        mockSettingsRepo.findByUser.mockResolvedValue(null);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
        mockPushProvider.sendToUser.mockResolvedValue({
          invalidTokens: [],
          accepted: [],
        });
      });

      it('stores the message id on the row and sends it in the push', async () => {
        mockNotificationRepo.create.mockResolvedValue(baseNotification);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Alex in #general',
          body: 'Hello',
          category: 'chat',
          data: { target: { screen: 'chat', channelId: 'c-1' } },
          chatMessageId: 'm-1',
        });

        expect(mockNotificationRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ chat_message_id: 'm-1' }),
        );
        // What it was sent as goes along, for the app's record of opening it.
        expect(mockNotificationRepo.create.mock.calls[0][0].data).toEqual({
          target: { screen: 'chat', channelId: 'c-1' },
          category: 'chat',
          priority: 'NORMAL',
        });
        expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
          [basePushTarget],
          expect.objectContaining({
            data: expect.objectContaining({
              messageId: 'm-1',
              category: 'chat',
              notificationId: baseNotification.id,
              // The row's chapter, so a tap from another chapter can switch
              // to it first (#3805).
              chapterId: 'ch-1',
            }),
          }),
        );
      });

      it('writes no message id on a row that is not about one message', async () => {
        mockNotificationRepo.create.mockResolvedValue(baseNotification);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Alex in #general',
          body: '3 new messages',
          category: 'chat',
        });

        expect(mockNotificationRepo.create.mock.calls[0][0]).not.toHaveProperty(
          'chat_message_id',
        );
        expect(
          mockPushProvider.sendToUser.mock.calls[0][1].data,
        ).not.toHaveProperty('messageId');
      });

      it('sends no push when the database dropped the row because the message was deleted', async () => {
        mockNotificationRepo.create.mockResolvedValue(null);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Alex in #general',
          body: 'Hello',
          category: 'chat',
          chatMessageId: 'm-gone',
        });

        expect(mockPushTokenRepo.findByUser).not.toHaveBeenCalled();
        expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      });
    });

    it('cleans U+FFFC, the "OBJ" box, from the stored row and the push (#4346)', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushProvider.sendToUser.mockResolvedValue({
        invalidTokens: [],
        accepted: [],
      });

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Book the venue \uFFFC',
        body: 'Due\uFFFCFriday',
        category: 'tasks',
      });

      expect(mockNotificationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Book the venue',
          body: 'Due Friday',
        }),
      );
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: 'Book the venue',
          body: 'Due Friday',
        }),
      );
    });

    it('keeps the in-app row and reports at error level when the push-token read fails (#4096)', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockRejectedValue(
        new Error('relation "push_tokens" does not exist'),
      );
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
          category: 'events',
        }),
      ).resolves.toBe('n-1');

      expect(mockNotificationRepo.create).toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'error',
          site: 'notify-user-push-tokens-read',
        }),
      );
      reported.mockRestore();
    });

    // #1041: the category gate used to run *before* the priority check, so
    // switching a category off also muted URGENT traffic in it — chapter
    // emergency announcements and the president's subscription-status alert
    // among them. A member must not be able to mute an emergency from a
    // settings screen.
    it('should deliver URGENT even when the category preference is disabled', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue({
        ...basePreference,
        category: 'announcements',
        is_enabled: false,
      });
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'New Announcement',
        body: 'Chapter meeting moved to 6pm',
        priority: 'URGENT',
        category: 'announcements',
      });

      // The in-app row as well as the push: suppressing the row would leave a
      // member who muted the category with no trace of the broadcast anywhere.
      expect(mockNotificationRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        user_id: 'u-1',
        title: 'New Announcement',
        body: 'Chapter meeting moved to 6pm',
        data: { category: 'announcements', priority: 'URGENT' },
      });
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({ priority: 'URGENT' }),
      );
    });

    it('forwards threadId to the push and keeps it off the in-app row', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Shawn in #academics',
        body: 'hi',
        category: 'chat',
        threadId: 'chat:channel-1',
      });

      expect(mockNotificationRepo.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ threadId: expect.anything() }),
      );
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({ threadId: 'chat:channel-1' }),
      );
    });

    it('forwards who a chat push is from and keeps it off the in-app row (#6024)', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      const communication = { senderId: 'u-sam', senderName: 'Sam Rivera' };

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Sam Rivera',
        body: 'hi',
        category: 'chat',
        communication,
      });

      const [row] = mockNotificationRepo.create.mock.calls[0] as [
        Record<string, unknown>,
      ];
      expect(row).not.toHaveProperty('communication');
      expect(row.data).not.toHaveProperty('communication');
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({ communication }),
      );
    });

    it('forwards categoryId to the push and keeps it off the in-app row (#4686)', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: "Sam can't make Chapter meeting",
        body: 'Exam review',
        category: 'events',
        categoryId: 'event-excuse',
      });

      expect(mockNotificationRepo.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ categoryId: expect.anything() }),
      );
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({ categoryId: 'event-excuse' }),
      );
    });

    // The exemption is implemented by gating the lookup rather than reordering
    // it, so an URGENT payload never reads the preference at all. Pinned
    // because a later refactor back to "read, then check priority" would be
    // behaviourally identical but cost every emergency broadcast one query per
    // recipient on `notifyUser` — `notifyChapter` skips the batched preference
    // read entirely for URGENT.
    it('should not read the category preference at all for URGENT', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'New Announcement',
        body: 'Body',
        priority: 'URGENT',
        category: 'announcements',
      });

      expect(
        mockPreferenceRepo.findByUserChapterCategory,
      ).not.toHaveBeenCalled();
    });

    it('should deliver when preference is enabled', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
        basePreference,
      );
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Test',
        body: 'Body',
        category: 'events',
      });

      expect(mockNotificationRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        user_id: 'u-1',
        title: 'Test',
        body: 'Body',
        data: { category: 'events', priority: 'NORMAL' },
      });
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({
          title: 'Test',
          body: 'Body',
          priority: 'NORMAL',
        }),
      );
    });

    it('should downgrade to SILENT during quiet hours for NORMAL priority', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-15T15:00:00Z'));

      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
        basePreference,
      );
      mockSettingsRepo.findByUser.mockResolvedValue({
        ...baseSettings,
        quiet_hours_start: '00:00:00',
        quiet_hours_end: '23:59:00',
      });
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Test',
        body: 'Body',
        priority: 'NORMAL',
        data: { target: { screen: 'events' } },
      });

      expectSilentPush();
      // The row says so too, for a client that raises its own banner (#4842).
      expect(mockNotificationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            target: { screen: 'events' },
            priority: 'SILENT',
            quieted: true,
          },
        }),
      );

      jest.useRealTimers();
    });

    it('should NOT downgrade URGENT during quiet hours', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
        basePreference,
      );
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Urgent',
        body: 'Emergency',
        priority: 'URGENT',
      });

      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({
          priority: 'URGENT',
        }),
      );
    });

    describe('Do Not Disturb (#3845)', () => {
      const noWindow = {
        ...baseSettings,
        quiet_hours_start: null,
        quiet_hours_end: null,
      };

      beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-11-09T18:00:00Z'));
        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('downgrades NORMAL to SILENT while DND is on', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...noWindow,
          status: 'dnd',
          status_expires_at: null,
        });

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Alex in #general',
          body: 'Hello',
          category: 'chat',
          priority: 'NORMAL',
        });

        expectSilentPush();
      });

      it('still rings URGENT while DND is on', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...noWindow,
          status: 'dnd',
        });

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Urgent',
          body: 'Emergency',
          priority: 'URGENT',
        });

        expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
          [basePushTarget],
          expect.objectContaining({ priority: 'URGENT' }),
        );
      });

      it('rings again once DND has ended', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...noWindow,
          status: 'dnd',
          status_expires_at: '2026-11-09T17:59:00.000Z',
        });

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
          priority: 'NORMAL',
        });

        expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
          [basePushTarget],
          expect.objectContaining({ priority: 'NORMAL' }),
        );
      });

      it.each(['idle', 'invisible'] as const)(
        'does not quiet a member who is only %s',
        async (status) => {
          mockSettingsRepo.findByUser.mockResolvedValue({
            ...noWindow,
            status,
          });

          await service.notifyUser('u-1', 'ch-1', {
            title: 'Test',
            body: 'Body',
            priority: 'NORMAL',
          });

          expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
            [basePushTarget],
            expect.objectContaining({ priority: 'NORMAL' }),
          );
        },
      );
    });

    describe('pruning invalid tokens', () => {
      it('deletes a token the provider reports as invalid', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(null);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
        mockPushProvider.sendToUser.mockResolvedValue({
          accepted: [],
          invalidTokens: [basePushToken.token],
        });

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
          category: 'events',
        });

        expect(mockPushTokenRepo.deleteByToken).toHaveBeenCalledWith(
          basePushToken.token,
        );
      });

      it('deletes nothing when the provider reports no invalid tokens', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(null);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
        mockPushProvider.sendToUser.mockResolvedValue({
          invalidTokens: [],
          accepted: [],
        });

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
          category: 'events',
        });

        expect(mockPushTokenRepo.deleteByToken).not.toHaveBeenCalled();
      });

      it('does not let a pruning failure read as a push delivery failure', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(null);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
        mockPushProvider.sendToUser.mockResolvedValue({
          accepted: [],
          invalidTokens: [basePushToken.token],
        });
        mockPushTokenRepo.deleteByToken.mockRejectedValue(
          new Error('db unavailable'),
        );
        const warnSpy = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        await expect(
          service.notifyUser('u-1', 'ch-1', {
            title: 'Test',
            body: 'Body',
            category: 'events',
          }),
        ).resolves.toBe('n-1');

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Failed to prune invalid push token'),
        );
        expect(
          warnSpy.mock.calls.every((args) =>
            String(args[0]).includes('Failed to prune invalid push token')
              ? args.length === 1
              : true,
          ),
        ).toBe(true);
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('Push delivery failed'),
          expect.anything(),
        );
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('Push delivery failed'),
        );
        warnSpy.mockRestore();
      });
    });

    // #687: `quiet_hours_tz` predates server-side validation, so stored rows can
    // still hold a zone `Intl.DateTimeFormat` throws on. That throw happened
    // before `notificationRepo.create`, so the member silently lost the push AND
    // the in-app row. The chapter-wide path used to hide that throw behind
    // `Promise.allSettled`; it now evaluates the same helper in memory.
    describe('invalid quiet_hours_tz', () => {
      const invalidSettings: UserSettings = {
        ...baseSettings,
        quiet_hours_tz: 'Mars/Olympus',
      };

      it('still creates the notification row and attempts push', async () => {
        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue(invalidSettings);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await expect(
          service.notifyUser('u-1', 'ch-1', { title: 'Test', body: 'Body' }),
        ).resolves.toBe('n-1');

        expect(mockNotificationRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ user_id: 'u-1', title: 'Test' }),
        );
        expect(mockPushProvider.sendToUser).toHaveBeenCalled();
      });

      it('logs a warning naming the user and the offending zone', async () => {
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue(invalidSettings);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
        });

        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('Mars/Olympus'),
        );
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('u-1'));

        warn.mockRestore();
      });

      // Discriminates the two possible fallbacks: UTC keeps enforcing the
      // window, skipping quiet hours entirely would leave this NORMAL.
      it('falls back to UTC rather than skipping quiet hours', async () => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-06-15T15:00:00Z'));

        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...invalidSettings,
          quiet_hours_start: '14:00:00',
          quiet_hours_end: '16:00:00',
        });
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
          priority: 'NORMAL',
        });

        expectSilentPush();

        jest.useRealTimers();
      });

      // Pins `||` over `??` at the tz resolution. A blank stored zone means
      // "unset", not "invalid" — rows predating validation hold `''`, and `??`
      // would push that into the formatter to throw and warn on every delivery.
      it('treats a blank stored zone as unset rather than invalid', async () => {
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          quiet_hours_tz: '',
        });
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
        });

        expect(warn).not.toHaveBeenCalled();
        expect(mockPushProvider.sendToUser).toHaveBeenCalled();

        warn.mockRestore();
      });

      // The dedupe is specified in spec/behavior/notifications.md ("warns once
      // per member and zone per process"). Without it a chapter-wide send emits
      // one line per affected member per delivery, which is how a real signal
      // turns into the noise that hides the next problem.
      it('warns once per member and zone, not once per delivery', async () => {
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue(invalidSettings);
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await service.notifyUser('u-1', 'ch-1', { title: 'A', body: 'B' });
        await service.notifyUser('u-1', 'ch-1', { title: 'C', body: 'D' });
        await service.notifyUser('u-1', 'ch-1', { title: 'E', body: 'F' });

        expect(warn).toHaveBeenCalledTimes(1);
        expect(mockNotificationRepo.create).toHaveBeenCalledTimes(3);

        warn.mockRestore();
      });

      // The zone is legacy free text, so it can carry newlines that would forge
      // a second log line out of a quoted field.
      it('escapes control characters in the logged zone', async () => {
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
          basePreference,
        );
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          quiet_hours_tz: 'Bad\nERROR [Auth] forged line',
        });
        mockNotificationRepo.create.mockResolvedValue(baseNotification);
        mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);

        await service.notifyUser('u-1', 'ch-1', {
          title: 'Test',
          body: 'Body',
        });

        const logged = warn.mock.calls[0]?.[0] as string;
        expect(logged).not.toContain('\n');
        expect(logged).toContain('\\n');

        warn.mockRestore();
      });

      it('does not drop the member from a chapter-wide notify', async () => {
        stubChapterNotify({
          prefs: [basePreference],
          settings: [invalidSettings],
        });

        await service.notifyChapter('ch-1', { title: 'Test', body: 'Body' });

        expect(mockNotificationRepo.createMany).toHaveBeenCalledTimes(1);
        expect(mockNotificationRepo.create).not.toHaveBeenCalled();
      });
    });

    it('should not send push when user has no push tokens', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
        basePreference,
      );
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([]);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Test',
        body: 'Body',
      });

      expect(mockNotificationRepo.create).toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
    });
  });

  // Pushes name times in the reader's own zone (notifications.md § What a
  // push says), so the per-recipient copy has to reach both the in-app row and
  // the push, with that recipient's zone.
  describe('personalized copy', () => {
    const personalize = jest.fn(
      ({ userId, timeZone }: { userId: string; timeZone: string | null }) => ({
        title: `for ${userId}`,
        body: `zone ${timeZone ?? 'none'}`,
      }),
    );

    beforeEach(() => personalize.mockClear());

    it('writes each member their own copy, in their reported zone, on the batched path', async () => {
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        settings: [
          {
            ...baseSettings,
            user_id: 'u-1',
            quiet_hours_start: null,
            quiet_hours_end: null,
            time_zone: 'America/Chicago',
          },
          {
            ...baseSettings,
            user_id: 'u-2',
            quiet_hours_start: null,
            quiet_hours_end: null,
            quiet_hours_tz: 'Europe/London',
          },
        ],
        createManyImpl: echoCreateMany,
      });
      mockPushProvider.sendBatch.mockResolvedValue({
        invalidTokens: [],
        accepted: [],
      });

      await service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'fallback',
        body: 'fallback',
        priority: 'SILENT',
        category: 'events',
        personalize,
      });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({
          user_id: 'u-1',
          title: 'for u-1',
          body: 'zone America/Chicago',
          // Its sender's own SILENT, not the member's quiet hours (#4842).
          data: { category: 'events', priority: 'SILENT' },
        }),
        expect.objectContaining({
          user_id: 'u-2',
          title: 'for u-2',
          // No reported zone: quiet hours' zone is the next best.
          body: 'zone Europe/London',
        }),
      ]);
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      expect(mockPushProvider.sendBatch).toHaveBeenCalledWith(
        expect.arrayContaining([
          {
            targets: [basePushTarget],
            payload: expect.objectContaining({
              title: 'for u-1',
              body: 'zone America/Chicago',
            }),
          },
        ]),
      );
    });

    it('reads settings for zones even for an URGENT personalized send', async () => {
      stubChapterNotify({ userIds: ['u-1'], createManyImpl: echoCreateMany });
      mockPushProvider.sendBatch.mockResolvedValue({
        invalidTokens: [],
        accepted: [],
      });

      await service.notifyMembers('ch-1', ['u-1'], {
        title: 'fallback',
        body: 'fallback',
        priority: 'URGENT',
        personalize,
      });

      expect(mockSettingsRepo.findByUserIds).toHaveBeenCalled();
      expect(personalize).toHaveBeenCalledWith({
        userId: 'u-1',
        timeZone: null,
      });
    });

    it('notifies only the members it is given', async () => {
      stubChapterNotify({ userIds: ['u-2'], createManyImpl: echoCreateMany });

      await service.notifyMembers('ch-1', ['u-2', 'u-2'], {
        title: 'Hi',
        body: 'There',
      });

      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({ user_id: 'u-2' }),
      ]);
    });

    it('personalizes a single send too', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue({
        ...baseSettings,
        quiet_hours_start: null,
        quiet_hours_end: null,
        time_zone: 'Not/AZone',
      });
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushProvider.sendToUser.mockResolvedValue({
        invalidTokens: [],
        accepted: [],
      });

      await service.notifyUser('u-1', 'ch-1', {
        title: 'fallback',
        body: 'fallback',
        personalize,
      });

      // An unresolvable reported zone falls back to quiet hours' zone.
      expect(mockNotificationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'for u-1',
          body: 'zone America/New_York',
        }),
      );
      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [basePushTarget],
        expect.objectContaining({ body: 'zone America/New_York' }),
      );
    });
  });

  describe('notifyChapter', () => {
    const roster = (n: number) => Array.from({ length: n }, (_, i) => `u-${i}`);

    it('should notify all chapter members', async () => {
      stubChapterNotify({ userIds: ['u-1', 'u-2'] });

      await service.notifyChapter('ch-1', {
        title: 'Chapter Announcement',
        body: 'Hello everyone',
      });

      expect(mockMemberRepo.findByChapter).toHaveBeenCalledWith('ch-1');
      expect(mockNotificationRepo.createMany).toHaveBeenCalledTimes(1);
      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({ user_id: 'u-1' }),
        expect.objectContaining({ user_id: 'u-2' }),
      ]);
      expect(mockNotificationRepo.create).not.toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      const [entries] = mockPushProvider.sendBatch.mock.calls[0];
      expect(entries).toHaveLength(2);
      // Each push names the chapter its row is in (#3805).
      for (const entry of entries) {
        expect(entry.payload.data).toEqual(
          expect.objectContaining({ chapterId: 'ch-1' }),
        );
      }
    });

    it('skips members who disabled the category and still delivers the rest', async () => {
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        prefs: [{ ...basePreference, user_id: 'u-1', is_enabled: false }],
        created: notificationsFor(['u-2']),
        tokens: tokensFor(['u-2']),
      });

      await service.notifyChapter('ch-1', {
        title: 'Chapter Announcement',
        body: 'Hello everyone',
        category: 'events',
      });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({ user_id: 'u-2' }),
      ]);
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      expect(mockPushProvider.sendBatch.mock.calls[0][0]).toHaveLength(1);
    });

    it('reads no preference for a category without a member switch', async () => {
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        prefs: [
          {
            ...basePreference,
            user_id: 'u-1',
            category: 'chat',
            is_enabled: false,
          },
        ],
      });

      await service.notifyChapter('ch-1', {
        title: 'New message',
        body: 'Hello',
        category: 'chat',
      });

      expect(
        mockPreferenceRepo.findByUsersChapterCategory,
      ).not.toHaveBeenCalled();
      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({ user_id: 'u-1' }),
        expect.objectContaining({ user_id: 'u-2' }),
      ]);
    });

    it('does not read category preferences for an URGENT chapter broadcast', async () => {
      stubChapterNotify();

      await service.notifyChapter('ch-1', {
        title: 'Emergency',
        body: 'Evacuate',
        priority: 'URGENT',
        category: 'announcements',
      });

      expect(
        mockPreferenceRepo.findByUsersChapterCategory,
      ).not.toHaveBeenCalled();
      expect(mockSettingsRepo.findByUserIds).not.toHaveBeenCalled();
      expect(mockNotificationRepo.createMany).toHaveBeenCalled();
    });

    it('deduplicates roster rows that share a user_id', async () => {
      stubChapterNotify({
        members: [chapterMember('u-1'), chapterMember('u-1', { id: 'm-dup' })],
      });

      await service.notifyChapter('ch-1', { title: 'Test', body: 'Body' });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({ user_id: 'u-1' }),
      ]);
    });

    it('downgrades NORMAL to SILENT during quiet hours on the batched path', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-15T15:00:00Z'));

      stubChapterNotify({
        settings: [
          {
            ...baseSettings,
            quiet_hours_start: '00:00:00',
            quiet_hours_end: '23:59:00',
          },
        ],
      });

      await service.notifyChapter('ch-1', {
        title: 'Test',
        body: 'Body',
        priority: 'NORMAL',
      });

      expectSilentBatchPush();
      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({
          data: { priority: 'SILENT', quieted: true },
        }),
      ]);

      jest.useRealTimers();
    });

    it('downgrades NORMAL to SILENT for a member with DND on, on the batched path (#3845)', async () => {
      stubChapterNotify({
        settings: [
          {
            ...baseSettings,
            quiet_hours_start: null,
            quiet_hours_end: null,
            status: 'dnd',
          },
        ],
      });

      await service.notifyChapter('ch-1', {
        title: 'Test',
        body: 'Body',
        priority: 'NORMAL',
      });

      expectSilentBatchPush();
    });

    it('still rings URGENT for a member with DND on, on the batched path (#3845)', async () => {
      stubChapterNotify({
        settings: [
          {
            ...baseSettings,
            quiet_hours_start: null,
            quiet_hours_end: null,
            status: 'dnd',
          },
        ],
      });

      await service.notifyChapter('ch-1', {
        title: 'Urgent',
        body: 'Emergency',
        priority: 'URGENT',
      });

      expect(mockPushProvider.sendBatch).toHaveBeenCalledWith([
        {
          targets: [basePushTarget],
          payload: expect.objectContaining({ priority: 'URGENT' }),
        },
      ]);
    });

    it('reports a failed insert chunk once and still delivers the surviving chunk', async () => {
      const warn = spyWarn();
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const users = roster(150);
      stubChapterNotify({
        userIds: users,
        createManyImpl: echoCreateMany,
        tokens: tokensFor(users.slice(100)),
      });
      mockNotificationRepo.createMany.mockRejectedValueOnce(
        new Error('insert failed'),
      );

      await service.notifyChapter('ch-1', { title: 'Test', body: 'Body' });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledTimes(2);
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      expect(mockPushProvider.sendBatch.mock.calls[0][0]).toHaveLength(50);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('insert failed for 100 of 150'),
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining(
          'Chapter notify insert failed for 100 recipients in ch-1',
        ),
        expect.any(String),
      );
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'insert failed' }),
        expect.objectContaining({
          level: 'error',
          tags: { caught_at: 'chapter-notify-insert-failed' },
          fingerprint: [
            'caught-failure',
            'chapter-notify-insert-failed',
            'Error',
          ],
        }),
      );

      warn.mockRestore();
      error.mockRestore();
    });

    it('skips a failed preference chunk and still delivers the rest', async () => {
      const warn = spyWarn();
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const users = roster(150);
      stubChapterNotify({
        userIds: users,
        createManyImpl: echoCreateMany,
        tokens: tokensFor(users.slice(100)),
      });
      mockPreferenceRepo.findByUsersChapterCategory
        .mockRejectedValueOnce(new Error('prefs failed'))
        .mockResolvedValue([]);

      await service.notifyChapter('ch-1', {
        title: 'Test',
        body: 'Body',
        category: 'events',
      });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith(
        users
          .slice(100)
          .map((userId) => expect.objectContaining({ user_id: userId })),
      );
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      expect(mockPushProvider.sendBatch.mock.calls[0][0]).toHaveLength(50);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('preference lookup failed for 100 of 150'),
      );
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'prefs failed' }),
        expect.objectContaining({
          level: 'error',
          tags: {
            lookup: 'preference lookup',
            caught_at: 'chapter-notify-chunk-lookup-failed',
          },
          fingerprint: [
            'caught-failure',
            'chapter-notify-chunk-lookup-failed',
            'Error',
          ],
        }),
      );

      warn.mockRestore();
      error.mockRestore();
    });

    it('keeps query count bounded for a 200-member chapter', async () => {
      const users = roster(200);
      stubChapterNotify({
        userIds: users,
        createManyImpl: echoCreateMany,
        tokens: tokensFor(users),
      });

      await service.notifyChapter('ch-1', {
        title: 'Chapter Announcement',
        body: 'Hello everyone',
        category: 'events',
      });

      expect(mockMemberRepo.findByChapter).toHaveBeenCalledTimes(1);
      expect(
        mockPreferenceRepo.findByUsersChapterCategory,
      ).toHaveBeenCalledTimes(2);
      expect(
        mockPreferenceRepo.findByUsersChapterCategory,
      ).toHaveBeenCalledWith(users.slice(0, 100), 'ch-1', 'events');
      expect(mockSettingsRepo.findByUserIds).toHaveBeenCalledTimes(2);
      expect(mockNotificationRepo.createMany).toHaveBeenCalledTimes(2);
      expect(mockPushTokenRepo.findByUserIds).toHaveBeenCalledTimes(2);
      expect(mockNotificationRepo.create).not.toHaveBeenCalled();
      expect(
        mockPreferenceRepo.findByUserChapterCategory,
      ).not.toHaveBeenCalled();
      expect(mockSettingsRepo.findByUser).not.toHaveBeenCalled();
      expect(mockPushTokenRepo.findByUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      expect(mockPushProvider.sendBatch.mock.calls[0][0]).toHaveLength(200);
    });
  });

  describe('notifyMembers per-recipient overrides, summary, and batching', () => {
    it('applies per-recipient mentioned and withheldPreview overrides, cleans U+FFFC, and returns delivery summary', async () => {
      stubChapterNotify({
        userIds: ['u-plain', 'u-mentioned', 'u-withheld', 'u-skipped'],
        prefs: [{ ...basePreference, user_id: 'u-skipped', is_enabled: false }],
        settings: [
          {
            ...baseSettings,
            user_id: 'u-mentioned',
            quiet_hours_start: null,
            quiet_hours_end: null,
            status: 'dnd',
          },
        ],
        createManyImpl: echoCreateMany,
        tokens: tokensFor(['u-plain', 'u-mentioned', 'u-withheld']),
      });

      const overridesByUser = new Map([
        ['u-mentioned', { data: { mentioned: true } }],
        ['u-withheld', { body: 'Forwarded a message\uFFFC' }],
      ]);

      const result = await service.notifyMembers(
        'ch-1',
        ['u-plain', 'u-mentioned', 'u-withheld', 'u-skipped'],
        {
          title: 'Sam in #general',
          body: 'Original preview',
          category: 'events',
          priority: 'NORMAL',
          chatMessageId: 'msg-1',
          data: { target: { screen: 'chat', channelId: 'c-1' } },
        },
        { overridesByUser },
      );

      expect(result).toEqual({
        insertedUserIds: ['u-plain', 'u-mentioned', 'u-withheld'],
        preferenceSkippedUserIds: ['u-skipped'],
        failedUserIds: [],
        failedChunks: [],
      });

      expect(mockNotificationRepo.createMany).toHaveBeenCalledWith([
        expect.objectContaining({
          user_id: 'u-plain',
          body: 'Original preview',
          chat_message_id: 'msg-1',
          data: {
            target: { screen: 'chat', channelId: 'c-1' },
            category: 'events',
            priority: 'NORMAL',
          },
        }),
        expect.objectContaining({
          user_id: 'u-mentioned',
          body: 'Original preview',
          data: {
            target: { screen: 'chat', channelId: 'c-1' },
            category: 'events',
            mentioned: true,
            priority: 'SILENT',
            quieted: true,
          },
        }),
        expect.objectContaining({
          user_id: 'u-withheld',
          body: 'Forwarded a message',
          data: {
            target: { screen: 'chat', channelId: 'c-1' },
            category: 'events',
            priority: 'NORMAL',
          },
        }),
      ]);

      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      const [entries] = mockPushProvider.sendBatch.mock.calls[0];
      expect(entries).toHaveLength(3);
      expect(entries[1].payload).toMatchObject({
        priority: 'SILENT',
        data: expect.objectContaining({
          mentioned: true,
          notificationId: 'n-u-mentioned',
          chapterId: 'ch-1',
          messageId: 'msg-1',
        }),
      });
      expect(entries[2].payload).toMatchObject({
        body: 'Forwarded a message',
        data: expect.objectContaining({
          notificationId: 'n-u-withheld',
          chapterId: 'ch-1',
          messageId: 'msg-1',
        }),
      });
    });

    it('drops rows silently with no pushes or errors when notifications_skip_deleted_message returns empty', async () => {
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        created: [],
      });

      const result = await service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Sam in #general',
        body: 'deleted message',
        category: 'chat',
        chatMessageId: 'msg-deleted',
      });

      expect(result).toEqual({
        insertedUserIds: [],
        preferenceSkippedUserIds: [],
        failedUserIds: [],
        failedChunks: [],
      });
      // Push tokens are prefetched in parallel with settings (intended), but no
      // pushes are dispatched when no notification rows were inserted.
      expect(mockPushTokenRepo.findByUserIds).toHaveBeenCalledWith([
        'u-1',
        'u-2',
      ]);
      expect(mockPushProvider.sendBatch).not.toHaveBeenCalled();
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
    });

    it('deduplicates invalid tokens returned by sendBatch before pruning', async () => {
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        createManyImpl: echoCreateMany,
        tokens: tokensFor(['u-1', 'u-2']),
      });
      mockPushProvider.sendBatch.mockResolvedValue({
        accepted: [],
        invalidTokens: [
          'ExponentPushToken[dead-1]',
          'ExponentPushToken[dead-1]',
          'ExponentPushToken[dead-2]',
        ],
      });
      mockPushTokenRepo.deleteByToken.mockResolvedValue(undefined);

      await service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Hi',
        body: 'There',
      });

      expect(mockPushTokenRepo.deleteByToken).toHaveBeenCalledTimes(2);
      expect(mockPushTokenRepo.deleteByToken).toHaveBeenCalledWith(
        'ExponentPushToken[dead-1]',
      );
      expect(mockPushTokenRepo.deleteByToken).toHaveBeenCalledWith(
        'ExponentPushToken[dead-2]',
      );
    });

    it('never rejects notifyMembers when sendBatch throws after in-app rows commit', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        createManyImpl: echoCreateMany,
        tokens: tokensFor(['u-1', 'u-2']),
      });
      mockPushProvider.sendBatch.mockRejectedValue(new Error('expo down'));

      const result = await service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Hi',
        body: 'There',
      });

      expect(result).toEqual({
        insertedUserIds: ['u-1', 'u-2'],
        preferenceSkippedUserIds: [],
        failedUserIds: [],
        failedChunks: [],
      });
      errorSpy.mockRestore();
    });

    it('records failedChunks with chunk count and cause when an insert chunk fails', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const cause = new Error('insert timeout');
      stubChapterNotify({
        userIds: ['u-1', 'u-2'],
        createManyImpl: () => Promise.reject(cause),
      });

      const result = await service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Hi',
        body: 'There',
        category: 'chat',
      });

      expect(result).toEqual({
        insertedUserIds: [],
        preferenceSkippedUserIds: [],
        failedUserIds: ['u-1', 'u-2'],
        failedChunks: [{ count: 2, cause }],
      });
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    });

    it('benchmark: 150-recipient (180-token) fan-out drops DB calls from 600+ to <15 and Expo HTTP calls from 150 to 2', async () => {
      const recipients = Array.from({ length: 150 }, (_, i) => `u-${i}`);
      const allTokens: PushToken[] = [];
      const tokensByUserId = new Map<string, PushToken[]>();
      for (let i = 0; i < recipients.length; i++) {
        const userId = recipients[i];
        const userTokens: PushToken[] = [
          {
            ...basePushToken,
            id: `pt-${i}-a`,
            user_id: userId,
            token: `ExponentPushToken[user-${i}-a]`,
          },
        ];
        if (i < 30) {
          userTokens.push({
            ...basePushToken,
            id: `pt-${i}-b`,
            user_id: userId,
            token: `ExponentPushToken[user-${i}-b]`,
          });
        }
        tokensByUserId.set(userId, userTokens);
        allTokens.push(...userTokens);
      }
      expect(allTokens).toHaveLength(180);

      // Stub a real ExpoPushProvider with a 100-message chunker and a counted
      // `sendPushNotificationsAsync` transport so we measure actual Expo HTTP calls.
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const expoProvider = new ExpoPushProvider();
      const sendPushNotificationsAsync = jest.fn(async (chunk: unknown[]) =>
        chunk.map((_, idx) => ({ status: 'ok' as const, id: `ticket-${idx}` })),
      );
      const chunkPushNotifications = jest.fn((messages: unknown[]) => {
        const chunks: unknown[][] = [];
        for (let i = 0; i < messages.length; i += 100) {
          chunks.push(messages.slice(i, i + 100));
        }
        return chunks;
      });
      (
        expoProvider as unknown as {
          expo: {
            chunkPushNotifications: typeof chunkPushNotifications;
            sendPushNotificationsAsync: typeof sendPushNotificationsAsync;
          };
        }
      ).expo = { chunkPushNotifications, sendPushNotificationsAsync };

      const benchService = new NotificationService(
        mockNotificationRepo,
        mockPushTokenRepo,
        mockReceiptTicketRepo,
        mockPreferenceRepo,
        mockSettingsRepo,
        mockMemberRepo,
        expoProvider,
        { listBlockedUserIds } as unknown as ChatBlockService,
        { findSeats } as unknown as ISharedConversationRepository,
      );

      // --- Baseline: sequential notifyUser per recipient ---
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockImplementation(async (row) => ({
        ...baseNotification,
        id: `n-${row.user_id}`,
        user_id: row.user_id ?? 'u',
      }));
      mockPushTokenRepo.findByUser.mockImplementation(
        async (userId) => tokensByUserId.get(userId) ?? [],
      );

      for (const userId of recipients) {
        await benchService.notifyUser(userId, 'ch-1', {
          title: 'Event starting soon',
          body: 'Chapter meeting in 1 hour',
          category: 'events',
        });
      }

      const baselineCounts = {
        preferenceRepo:
          mockPreferenceRepo.findByUserChapterCategory.mock.calls.length +
          mockPreferenceRepo.findByUsersChapterCategory.mock.calls.length,
        settingsRepo:
          mockSettingsRepo.findByUser.mock.calls.length +
          mockSettingsRepo.findByUserIds.mock.calls.length,
        notificationRepo:
          mockNotificationRepo.create.mock.calls.length +
          mockNotificationRepo.createMany.mock.calls.length,
        pushTokenRepo:
          mockPushTokenRepo.findByUser.mock.calls.length +
          mockPushTokenRepo.findByUserIds.mock.calls.length,
        expoHttpCalls: sendPushNotificationsAsync.mock.calls.length,
      };
      const baselineDbCalls =
        baselineCounts.preferenceRepo +
        baselineCounts.settingsRepo +
        baselineCounts.notificationRepo +
        baselineCounts.pushTokenRepo;

      expect(baselineCounts).toEqual({
        preferenceRepo: 150,
        settingsRepo: 150,
        notificationRepo: 150,
        pushTokenRepo: 150,
        expoHttpCalls: 150,
      });
      expect(baselineDbCalls).toBe(600);

      // --- Post-fix: batched notifyMembers + ExpoPushProvider.sendBatch ---
      jest.clearAllMocks();
      mockPreferenceRepo.findByUsersChapterCategory.mockResolvedValue([]);
      mockSettingsRepo.findByUserIds.mockResolvedValue([]);
      mockNotificationRepo.createMany.mockImplementation(echoCreateMany);
      mockPushTokenRepo.findByUserIds.mockImplementation(async (ids) =>
        ids.flatMap((id) => tokensByUserId.get(id) ?? []),
      );

      const summary = await benchService.notifyMembers('ch-1', recipients, {
        title: 'Event starting soon',
        body: 'Chapter meeting in 1 hour',
        category: 'events',
      });

      const postFixCounts = {
        preferenceRepo:
          mockPreferenceRepo.findByUserChapterCategory.mock.calls.length +
          mockPreferenceRepo.findByUsersChapterCategory.mock.calls.length,
        settingsRepo:
          mockSettingsRepo.findByUser.mock.calls.length +
          mockSettingsRepo.findByUserIds.mock.calls.length,
        notificationRepo:
          mockNotificationRepo.create.mock.calls.length +
          mockNotificationRepo.createMany.mock.calls.length,
        pushTokenRepo:
          mockPushTokenRepo.findByUser.mock.calls.length +
          mockPushTokenRepo.findByUserIds.mock.calls.length,
        expoHttpCalls: sendPushNotificationsAsync.mock.calls.length,
      };
      const postFixDbCalls =
        postFixCounts.preferenceRepo +
        postFixCounts.settingsRepo +
        postFixCounts.notificationRepo +
        postFixCounts.pushTokenRepo;

      expect(summary.insertedUserIds).toHaveLength(150);
      expect(postFixCounts).toEqual({
        preferenceRepo: 2,
        settingsRepo: 2,
        notificationRepo: 2,
        pushTokenRepo: 2,
        expoHttpCalls: 2,
      });
      expect(postFixDbCalls).toBe(8);
      expect(postFixDbCalls).toBeLessThan(15);

      logSpy.mockRestore();
    });
  });

  describe('push token management', () => {
    it('should register new push token', async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(null);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
        { deviceName: 'iPhone' },
      );

      expect(mockPushTokenRepo.create).toHaveBeenCalledWith({
        user_id: 'u-1',
        token: 'ExponentPushToken[xxx]',
        device_name: 'iPhone',
        notifications_enabled: null,
        draws_chat_pushes: false,
        opens_shared_chats: false,
        opens_shared_direct: false,
        opens: [],
      });
      expect(result).toEqual(basePushToken);
    });

    it("stores whether the phone's notifications are on with a new token", async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(null);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);

      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]', {
        deviceName: 'ios 26.1 · iPhone',
        notificationsEnabled: false,
      });

      expect(mockPushTokenRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ notifications_enabled: false }),
      );
    });

    it("passes a re-register's notifications answer through, and leaves it alone when the phone sends none", async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(basePushToken);
      mockPushTokenRepo.markRegistered.mockResolvedValue(basePushToken);

      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]', {
        notificationsEnabled: true,
      });
      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]');

      const [answered, silent] = mockPushTokenRepo.markRegistered.mock.calls;
      expect(answered[2].notifications_enabled).toBe(true);
      expect(silent[2]).not.toHaveProperty('notifications_enabled');
    });

    it('stores what the build can open between chapters, and silence as nothing', async () => {
      const register = (
        phone?: Parameters<typeof service.registerPushToken>[2],
      ) => service.registerPushToken('u-1', 'ExponentPushToken[xxx]', phone);
      const everything = {
        opensSharedChats: true,
        opensSharedDirect: true,
        opens: ['requests', 'a_newer_screen'],
      };
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);
      mockPushTokenRepo.markRegistered.mockResolvedValue(basePushToken);

      mockPushTokenRepo.findByToken.mockResolvedValueOnce(null);
      await register(everything);
      expect(mockPushTokenRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          opens_shared_chats: true,
          opens_shared_direct: true,
          opens: ['requests', 'a_newer_screen'],
        }),
      );

      mockPushTokenRepo.findByToken.mockResolvedValue(basePushToken);
      await register(everything);
      await register({ opensSharedChats: true });
      await register();
      expect(
        mockPushTokenRepo.markRegistered.mock.calls.map(([, , phone]) => [
          phone.opens_shared_chats,
          phone.opens_shared_direct,
          phone.opens,
        ]),
      ).toEqual([
        [true, true, ['requests', 'a_newer_screen']],
        [true, false, []],
        [false, false, []],
      ]);
    });

    it('stores whether the build draws chat pushes, and a register that says nothing as no (#6035)', async () => {
      mockPushTokenRepo.findByToken.mockResolvedValueOnce(null);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);
      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]', {
        deviceName: 'android 15 · Pixel 9',
        notificationsEnabled: true,
        drawsChatPushes: true,
      });
      expect(mockPushTokenRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ draws_chat_pushes: true }),
      );

      // A re-register always writes the answer: a `true` stored by one build
      // must not outlive it into a build that can't show data-only pushes.
      mockPushTokenRepo.findByToken.mockResolvedValue(basePushToken);
      mockPushTokenRepo.markRegistered.mockResolvedValue(basePushToken);
      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]', {
        drawsChatPushes: true,
      });
      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]');
      const [draws, silent] = mockPushTokenRepo.markRegistered.mock.calls;
      expect(draws[2].draws_chat_pushes).toBe(true);
      expect(silent[2].draws_chat_pushes).toBe(false);
    });

    it('sends each device the shape its build can draw (#6035)', async () => {
      mockPushTokenRepo.findByUser.mockResolvedValue([
        basePushToken,
        {
          ...basePushToken,
          id: 'pt-2',
          token: 'ExponentPushToken[yyy]',
          draws_chat_pushes: true,
        },
      ]);
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(
        basePreference,
      );
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Sam Rivera in #general',
        body: 'hi',
        category: 'chat',
      });

      expect(mockPushProvider.sendToUser).toHaveBeenCalledWith(
        [
          basePushTarget,
          { token: 'ExponentPushToken[yyy]', drawsChatPushes: true },
        ],
        expect.anything(),
      );
    });

    it('moves a token another account registered to the caller, and logs the move without the token', async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue({
        ...basePushToken,
        user_id: 'u-2',
      });
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      const warn = jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation(() => undefined);

      await service.registerPushToken('u-1', 'ExponentPushToken[xxx]');

      expect(mockPushTokenRepo.deleteByToken).toHaveBeenCalledWith(
        'ExponentPushToken[xxx]',
      );
      expect(mockPushTokenRepo.create).toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('push_token_moved');
      expect(String(warn.mock.calls[0][0])).not.toContain('ExponentPushToken');
    });

    it(`keeps the ${MAX_PUSH_TOKENS_PER_USER} devices registered most recently, dropping the rest`, async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(null);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);
      // pt-0 was stored first but re-registered last (the phone in daily
      // use), so it stays; pt-1 and pt-2 were registered longest ago.
      const rows = Array.from(
        { length: MAX_PUSH_TOKENS_PER_USER + 2 },
        (_, i) => ({
          ...basePushToken,
          id: `pt-${i}`,
          created_at: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(),
          last_registered_at: new Date(
            Date.UTC(2026, 10, i === 0 ? 30 : 1 + i),
          ).toISOString(),
        }),
      );
      mockPushTokenRepo.findByUser.mockResolvedValue(rows);

      await service.registerPushToken('u-1', 'ExponentPushToken[new]');

      expect(mockPushTokenRepo.delete).toHaveBeenCalledTimes(2);
      expect(mockPushTokenRepo.delete).toHaveBeenCalledWith('pt-1', 'u-1');
      expect(mockPushTokenRepo.delete).toHaveBeenCalledWith('pt-2', 'u-1');
      expect(mockPushTokenRepo.delete).not.toHaveBeenCalledWith('pt-0', 'u-1');
    });

    it('returns the stored registration when trimming to the cap fails, and logs it without the token', async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(null);
      mockPushTokenRepo.create.mockResolvedValue(basePushToken);
      mockPushTokenRepo.findByUser.mockRejectedValue(new Error('db down'));
      const warn = jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation(() => undefined);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
      );

      expect(result).toEqual(basePushToken);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0][0]);
      expect(line).toContain('push_token_cap_failed');
      expect(line).toContain('u-1');
      expect(line).not.toContain('ExponentPushToken');
    });

    it('stamps the registration time when the same user re-registers, without touching the label', async () => {
      const stamped = {
        ...basePushToken,
        last_registered_at: '2026-11-17T12:00:00.000Z',
      };
      mockPushTokenRepo.findByToken.mockResolvedValue(basePushToken);
      mockPushTokenRepo.markRegistered.mockResolvedValue(stamped);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
      );

      expect(mockPushTokenRepo.create).not.toHaveBeenCalled();
      expect(mockPushTokenRepo.markRegistered).toHaveBeenCalledWith(
        basePushToken.id,
        'u-1',
        {
          last_registered_at: expect.any(String),
          draws_chat_pushes: false,
          opens_shared_chats: false,
          opens_shared_direct: false,
          opens: [],
        },
      );
      const [, , { last_registered_at: now }] =
        mockPushTokenRepo.markRegistered.mock.calls[0];
      expect(Number.isNaN(Date.parse(now))).toBe(false);
      expect(result).toEqual(stamped);
    });

    it('fills the device name on an existing row that has none (#4563)', async () => {
      const unlabelled = { ...basePushToken, device_name: null };
      const labelled = { ...basePushToken, device_name: 'ios 26.1 · iPhone' };
      mockPushTokenRepo.findByToken.mockResolvedValue(unlabelled);
      mockPushTokenRepo.markRegistered.mockResolvedValue(labelled);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
        { deviceName: 'ios 26.1 · iPhone' },
      );

      expect(mockPushTokenRepo.markRegistered).toHaveBeenCalledWith(
        basePushToken.id,
        'u-1',
        {
          last_registered_at: expect.any(String),
          device_name: 'ios 26.1 · iPhone',
          draws_chat_pushes: false,
          opens_shared_chats: false,
          opens_shared_direct: false,
          opens: [],
        },
      );
      expect(mockPushTokenRepo.create).not.toHaveBeenCalled();
      expect(result).toEqual(labelled);
    });

    it('refreshes a stored device name that has changed, such as after an OS update', async () => {
      const before = { ...basePushToken, device_name: 'ios 26.1 · iPhone' };
      const after = { ...basePushToken, device_name: 'ios 26.2 · iPhone' };
      mockPushTokenRepo.findByToken.mockResolvedValue(before);
      mockPushTokenRepo.markRegistered.mockResolvedValue(after);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
        { deviceName: 'ios 26.2 · iPhone' },
      );

      expect(mockPushTokenRepo.markRegistered).toHaveBeenCalledWith(
        basePushToken.id,
        'u-1',
        {
          last_registered_at: expect.any(String),
          device_name: 'ios 26.2 · iPhone',
          draws_chat_pushes: false,
          opens_shared_chats: false,
          opens_shared_direct: false,
          opens: [],
        },
      );
      expect(result).toEqual(after);
    });

    it('returns the row as read when it was deleted before the re-register write', async () => {
      const unlabelled = { ...basePushToken, device_name: null };
      mockPushTokenRepo.findByToken.mockResolvedValue(unlabelled);
      mockPushTokenRepo.markRegistered.mockResolvedValue(null);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
        { deviceName: 'ios 26.1 · iPhone' },
      );

      expect(result).toEqual(unlabelled);
    });

    it('stamps the time but leaves the label alone when it already matches', async () => {
      mockPushTokenRepo.findByToken.mockResolvedValue(basePushToken);
      mockPushTokenRepo.markRegistered.mockResolvedValue(basePushToken);

      const result = await service.registerPushToken(
        'u-1',
        'ExponentPushToken[xxx]',
        { deviceName: basePushToken.device_name ?? undefined },
      );

      expect(mockPushTokenRepo.markRegistered).toHaveBeenCalledWith(
        basePushToken.id,
        'u-1',
        {
          last_registered_at: expect.any(String),
          draws_chat_pushes: false,
          opens_shared_chats: false,
          opens_shared_direct: false,
          opens: [],
        },
      );
      expect(result).toEqual(basePushToken);
    });

    it('should remove push token', async () => {
      mockPushTokenRepo.findById.mockResolvedValue(basePushToken);
      mockPushTokenRepo.delete.mockResolvedValue();

      await service.removePushToken('pt-1', 'u-1');

      expect(mockPushTokenRepo.delete).toHaveBeenCalledWith('pt-1', 'u-1');
    });

    it('should throw NotFoundError when removing token not owned by user', async () => {
      mockPushTokenRepo.findById.mockResolvedValue({
        ...basePushToken,
        user_id: 'u-2',
      });

      await expect(service.removePushToken('pt-1', 'u-1')).rejects.toThrow(
        NotFoundError,
      );
      await expect(service.removePushToken('pt-1', 'u-1')).rejects.toThrow(
        'Push token not found',
      );
    });
  });

  describe('mark notification as read', () => {
    it('should mark notification as read', async () => {
      mockNotificationRepo.findById.mockResolvedValue(baseNotification);
      mockNotificationRepo.markRead.mockResolvedValue({
        ...baseNotification,
        read_at: '2026-02-27T01:00:00.000Z',
      });

      const result = await service.markNotificationRead('n-1', 'u-1', 'ch-1');

      expect(mockNotificationRepo.findById).toHaveBeenCalledWith('n-1', 'ch-1');
      expect(mockNotificationRepo.markRead).toHaveBeenCalledWith(
        'n-1',
        'u-1',
        'ch-1',
      );
      expect(result.read_at).toBe('2026-02-27T01:00:00.000Z');
    });

    describe('a chat row the list withholds (#2715)', () => {
      const chatRow = (data: Record<string, unknown>): Notification => ({
        ...baseNotification,
        title: 'Blocked Member',
        body: 'something unkind',
        data,
        read_at: '2026-02-27T01:00:00.000Z',
      });
      const target = { screen: 'chat', channelId: 'c-1' };

      async function markReadAs(data: Record<string, unknown>) {
        listBlockedUserIds.mockResolvedValue(['b-1']);
        mockNotificationRepo.findById.mockResolvedValue(chatRow(data));
        mockNotificationRepo.markRead.mockResolvedValue(chatRow(data));
        const result = await service.markNotificationRead('n-1', 'u-1', 'ch-1');
        expect(mockNotificationRepo.markRead).toHaveBeenCalled();
        expect(result.read_at).toBe('2026-02-27T01:00:00.000Z');
        return result;
      }

      it('marks a blocked member chat row read without handing its text back', async () => {
        const result = await markReadAs({ target, senderId: 'b-1' });

        expect(result).toMatchObject({ id: 'n-1', title: '', body: '' });
      });

      it('marks a chat row that records no sender read without handing its text back', async () => {
        const result = await markReadAs({ target });

        expect(result).toMatchObject({ id: 'n-1', title: '', body: '' });
      });

      it('returns a chat row from anyone else, and any non-chat row, as it is', async () => {
        listBlockedUserIds.mockResolvedValue(['b-1']);
        for (const data of [
          { target, senderId: 'other' },
          { target: { screen: 'tasks', taskId: 't-1' } },
          {},
        ]) {
          mockNotificationRepo.findById.mockResolvedValue(chatRow(data));
          mockNotificationRepo.markRead.mockResolvedValue(chatRow(data));

          const result = await service.markNotificationRead(
            'n-1',
            'u-1',
            'ch-1',
          );

          expect(result.body).toBe('something unkind');
        }
      });

      it('changes nothing when the block list cannot be read', async () => {
        listBlockedUserIds.mockRejectedValue(new Error('blocks unreadable'));
        mockNotificationRepo.findById.mockResolvedValue(
          chatRow({ target, senderId: 'b-1' }),
        );

        await expect(
          service.markNotificationRead('n-1', 'u-1', 'ch-1'),
        ).rejects.toThrow('blocks unreadable');
        expect(mockNotificationRepo.markRead).not.toHaveBeenCalled();
      });
    });

    it('should throw NotFoundError when notification not found', async () => {
      mockNotificationRepo.findById.mockResolvedValue(null);

      await expect(
        service.markNotificationRead('n-999', 'u-1', 'ch-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockNotificationRepo.markRead).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when notification belongs to another user', async () => {
      mockNotificationRepo.findById.mockResolvedValue({
        ...baseNotification,
        user_id: 'u-2',
      });

      await expect(
        service.markNotificationRead('n-1', 'u-1', 'ch-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockNotificationRepo.markRead).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when the row is in another chapter', async () => {
      mockNotificationRepo.findById.mockResolvedValue(null);

      await expect(
        service.markNotificationRead('n-1', 'u-1', 'ch-other'),
      ).rejects.toThrow(NotFoundError);
      expect(mockNotificationRepo.findById).toHaveBeenCalledWith(
        'n-1',
        'ch-other',
      );
      expect(mockNotificationRepo.markRead).not.toHaveBeenCalled();
    });
  });

  describe('markChatChannelNotificationsRead (#3788)', () => {
    it('clears the channel rows the read covers, for this member in this chapter', async () => {
      mockNotificationRepo.markChatChannelRead.mockResolvedValue(undefined);

      await service.markChatChannelNotificationsRead(
        'user-1',
        'chapter-1',
        'channel-1',
        '2026-11-09T05:00:00.000Z',
      );

      expect(mockNotificationRepo.markChatChannelRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        'channel-1',
        '2026-11-09T05:00:00.000Z',
        undefined,
      );
    });
  });

  describe('rewriteChatMessagePreview (#4418)', () => {
    it("rewrites the rows that quote the message, in the message's chapter", async () => {
      mockNotificationRepo.rewriteChatMessageBody.mockResolvedValue(undefined);

      await service.rewriteChatMessagePreview('chapter-1', 'm-1', 'fixed', [
        'u-1',
      ]);

      expect(mockNotificationRepo.rewriteChatMessageBody).toHaveBeenCalledWith(
        'chapter-1',
        'm-1',
        'fixed',
        ['u-1'],
      );
    });

    it('writes nothing when nobody can read the channel', async () => {
      await service.rewriteChatMessagePreview('chapter-1', 'm-1', 'fixed', []);

      expect(
        mockNotificationRepo.rewriteChatMessageBody,
      ).not.toHaveBeenCalled();
    });

    it('reports a failed rewrite instead of failing the edit', async () => {
      mockNotificationRepo.rewriteChatMessageBody.mockRejectedValue(
        new Error('db down'),
      );

      await expect(
        service.rewriteChatMessagePreview('chapter-1', 'm-1', 'fixed', ['u-1']),
      ).resolves.toBeUndefined();
      expect(captureException).toHaveBeenCalled();
    });
  });

  describe('clearNotifications (#3948)', () => {
    it('deletes the named rows, once each, scoped to the caller and chapter', async () => {
      mockNotificationRepo.deleteMany.mockResolvedValue(2);

      const result = await service.clearNotifications('user-1', 'chapter-1', [
        'n-1',
        'n-2',
        'n-1',
      ]);

      expect(mockNotificationRepo.deleteMany).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        ['n-1', 'n-2'],
      );
      expect(result).toEqual({ cleared: 2 });
      expect(mockNotificationRepo.deleteConversation).not.toHaveBeenCalled();
    });

    it('with a conversation, also clears its rows past the ids, up to now', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-11-13T19:00:00.000Z'));
      mockNotificationRepo.deleteMany.mockResolvedValue(2);
      mockNotificationRepo.deleteConversation.mockResolvedValue(5);

      const result = await service.clearNotifications(
        'user-1',
        'chapter-1',
        ['n-1', 'n-2'],
        { channelId: 'c-1', threadRootId: 'm-1' },
      );

      expect(mockNotificationRepo.deleteConversation).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        { channelId: 'c-1', threadRootId: 'm-1' },
        '2026-11-13T19:00:00.000Z',
      );
      expect(result).toEqual({ cleared: 7 });
      jest.useRealTimers();
    });
  });

  describe('foldIntoRow (#7559)', () => {
    it("retitles the member's row, keeps its data, and marks it unread", async () => {
      mockNotificationRepo.findById.mockResolvedValue({
        ...baseNotification,
        data: { target: { screen: 'chat', channelId: 'c-1' }, senderId: 'a' },
        read_at: '2026-12-10T12:00:00.000Z',
      });

      await expect(
        service.foldIntoRow('n-1', 'u-1', 'ch-1', {
          title: 'Sam and Alex reacted to your message',
          data: { senderId: 'b' },
        }),
      ).resolves.toBe(true);

      expect(mockNotificationRepo.update).toHaveBeenCalledWith(
        'n-1',
        'u-1',
        'ch-1',
        {
          title: 'Sam and Alex reacted to your message',
          data: { target: { screen: 'chat', channelId: 'c-1' }, senderId: 'b' },
          read_at: null,
          created_at: expect.any(String),
        },
      );
      expect(mockPushProvider.sendToUser).not.toHaveBeenCalled();
    });

    it("leaves a row that is gone, or someone else's, alone", async () => {
      mockNotificationRepo.findById.mockResolvedValueOnce(null);
      await expect(
        service.foldIntoRow('n-1', 'u-1', 'ch-1', { title: 't', data: {} }),
      ).resolves.toBe(false);

      mockNotificationRepo.findById.mockResolvedValueOnce({
        ...baseNotification,
        user_id: 'u-2',
      });
      await expect(
        service.foldIntoRow('n-1', 'u-1', 'ch-1', { title: 't', data: {} }),
      ).resolves.toBe(false);
      expect(mockNotificationRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('markNotificationsRead (#3929)', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-11-09T22:00:00.000Z'));
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('marks every unread row read through now and answers with the stamp', async () => {
      mockNotificationRepo.markAllRead.mockResolvedValue(20);

      const result = await service.markNotificationsRead('user-1', 'chapter-1');

      expect(mockNotificationRepo.markAllRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        '2026-11-09T22:00:00.000Z',
        undefined,
        undefined,
      );
      expect(result).toEqual({
        read_at: '2026-11-09T22:00:00.000Z',
        updated: 20,
      });
    });

    it('narrows to the named rows, once each (#3948)', async () => {
      mockNotificationRepo.markAllRead.mockResolvedValue(2);

      await service.markNotificationsRead('user-1', 'chapter-1', {
        ids: ['n-1', 'n-2', 'n-1'],
      });

      expect(mockNotificationRepo.markAllRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        '2026-11-09T22:00:00.000Z',
        undefined,
        ['n-1', 'n-2'],
      );
    });

    it('narrows to the named screens, once each', async () => {
      mockNotificationRepo.markAllRead.mockResolvedValue(2);

      await service.markNotificationsRead('user-1', 'chapter-1', {
        screens: ['tasks', 'points', 'tasks'],
      });

      expect(mockNotificationRepo.markAllRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        '2026-11-09T22:00:00.000Z',
        ['tasks', 'points'],
        undefined,
      );
    });

    it('treats an empty screen list as every row, never as none', async () => {
      mockNotificationRepo.markAllRead.mockResolvedValue(0);

      await service.markNotificationsRead('user-1', 'chapter-1', {
        screens: [],
      });

      expect(mockNotificationRepo.markAllRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        '2026-11-09T22:00:00.000Z',
        undefined,
        undefined,
      );
    });
  });

  describe('notification preferences', () => {
    const baseMember = memberFixture({
      id: 'm-1',
      user_id: 'u-1',
      has_completed_onboarding: true,
      created_at: '',
      updated_at: '',
    });

    it('should get preferences for user and chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockPreferenceRepo.findByUserAndChapter.mockResolvedValue([
        basePreference,
      ]);

      const result = await service.getPreferences('u-1', 'ch-1');

      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
      );
      expect(mockPreferenceRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
      );
      expect(result).toEqual([basePreference]);
    });

    it('should update preference', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockPreferenceRepo.upsert.mockResolvedValue({
        ...basePreference,
        is_enabled: false,
      });

      const result = await service.updatePreference(
        'u-1',
        'ch-1',
        'chat',
        false,
      );

      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
      );
      expect(mockPreferenceRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        chapter_id: 'ch-1',
        category: 'chat',
        is_enabled: false,
      });
      expect(result.is_enabled).toBe(false);
    });

    it('should reject reading preferences for a chapter the user is not in', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(service.getPreferences('u-1', 'ch-other')).rejects.toThrow(
        NotAllowedError,
      );
      expect(mockPreferenceRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('should reject updating preferences for a chapter the user is not in', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        service.updatePreference('u-1', 'ch-other', 'chat', false),
      ).rejects.toThrow(NotAllowedError);
      expect(mockPreferenceRepo.upsert).not.toHaveBeenCalled();
    });
  });

  describe('user settings', () => {
    /** The status fields of a member who never picked one (#3845). */
    const NO_STATUS = {
      status: 'online',
      status_expires_at: null,
      custom_status: null,
      custom_status_expires_at: null,
      // Read receipts are on until the member turns them off (#5519).
      read_receipts: true,
      // GIFs play until the member turns Play GIFs automatically off.
      autoplay_gifs: true,
      shape: 'soft',
      desktop_app_windows: false,
      desktop_app_mac: false,
    } as const;

    // `toStrictEqual`, not `toEqual`: the response is the editable
    // fields, and a row's `id`, `user_id` and `updated_at` must not leak
    // through, because a member with no row has none of them to send.
    it('should get user settings as the editable fields of the row', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);

      const result = await service.getSettings('u-1');

      expect(mockSettingsRepo.findByUser).toHaveBeenCalledWith('u-1');
      expect(result).toStrictEqual({
        quiet_hours_start: '22:00:00',
        quiet_hours_end: '08:00:00',
        quiet_hours_tz: 'America/New_York',
        theme: 'system',
        ...NO_STATUS,
      });
    });

    // #2885. This used to return `null`, which Nest sends as an empty body.
    // The SDK read that as `data: undefined`, TanStack Query refused it, and
    // both clients showed their error state to every member who had never
    // saved settings, which is every new member.
    it('should return the defaults when the member has no settings row', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(null);

      const result = await service.getSettings('u-1');

      expect(result).toStrictEqual({
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
        theme: 'system',
        ...NO_STATUS,
      });
    });

    it('should hand each caller its own defaults object', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(null);

      const first = await service.getSettings('u-1');
      first.theme = 'dark';
      const second = await service.getSettings('u-2');

      expect(second.theme).toBe('system');
    });

    // The defaults stand for "no row", never for "the read failed": serving
    // them on an outage would tell a member who has a window that they have
    // none.
    it('should propagate a failed read rather than answer with the defaults', async () => {
      mockSettingsRepo.findByUser.mockRejectedValue(new Error('read failed'));

      await expect(service.getSettings('u-1')).rejects.toThrow('read failed');
    });

    it('should update user settings', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);
      mockSettingsRepo.upsert.mockResolvedValue({
        ...baseSettings,
        theme: 'dark',
        ...NO_STATUS,
      });

      const result = await service.updateSettings('u-1', { theme: 'dark' });

      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u-1',
          theme: 'dark',
        }),
      );
      // The same fields `getSettings` answers with, so the two routes
      // share one response schema.
      expect(result).toStrictEqual({
        quiet_hours_start: '22:00:00',
        quiet_hours_end: '08:00:00',
        quiet_hours_tz: 'America/New_York',
        theme: 'dark',
        ...NO_STATUS,
      });
    });

    it('should create the row from the defaults on a first save', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockSettingsRepo.upsert.mockResolvedValue({
        ...baseSettings,
        quiet_hours_tz: null,
      });

      await service.updateSettings('u-1', {
        quiet_hours_start: '22:00',
        quiet_hours_end: '08:00',
      });

      // Only the named fields: a new row takes the column defaults for the rest.
      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        quiet_hours_start: '22:00',
        quiet_hours_end: '08:00',
      });
    });

    // Omitted fields are left out of the write, so the upsert keeps what is
    // stored, including a value another device saved after this request began
    // (#3924). Writing back an earlier read would undo that change.
    it('should leave omitted quiet-hour fields out of the write', async () => {
      mockSettingsRepo.upsert.mockResolvedValue(baseSettings);

      await service.updateSettings('u-1', { theme: 'dark' });

      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        theme: 'dark',
      });
      expect(mockSettingsRepo.findByUser).not.toHaveBeenCalled();
    });

    // The test above passes a plain object literal, which is NOT what the
    // controller hands this method: class-transformer materializes every
    // declared DTO property as an own key (undefined when the caller omitted
    // it). Under a `field in data` check that reads as an explicit clear, so a
    // theme-only PATCH wiped the member's whole quiet-hours window while the
    // literal-based test stayed green. Reproduce the real shape.
    it('preserves the window when a DTO instance omits the quiet-hour fields', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);
      mockSettingsRepo.upsert.mockResolvedValue(baseSettings);

      const dtoShaped = Object.assign(Object.create(null), {
        quiet_hours_start: undefined,
        quiet_hours_end: undefined,
        quiet_hours_tz: undefined,
        theme: 'dark' as const,
      });

      await service.updateSettings('u-1', dtoShaped);

      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        theme: 'dark',
      });
    });

    it('should clear quiet-hour fields when null is passed explicitly', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);
      mockSettingsRepo.upsert.mockResolvedValue({
        ...baseSettings,
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
      });

      const result = await service.updateSettings('u-1', {
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
      });

      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
      });
      expect(result.quiet_hours_start).toBeNull();
      expect(result.quiet_hours_end).toBeNull();
      expect(result.quiet_hours_tz).toBeNull();
    });

    it('should clear only the fields explicitly set to null', async () => {
      mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);
      mockSettingsRepo.upsert.mockResolvedValue(baseSettings);

      await service.updateSettings('u-1', { quiet_hours_tz: null });

      expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
        user_id: 'u-1',
        quiet_hours_tz: null,
      });
    });

    describe('member status (#3845)', () => {
      const NOW = new Date('2026-11-09T18:00:00Z');
      const LATER = '2026-11-09T19:00:00.000Z';
      const EARLIER = '2026-11-09T17:00:00.000Z';

      beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(NOW);
        mockSettingsRepo.upsert.mockImplementation((row) =>
          Promise.resolve({
            ...baseSettings,
            ...row,
          }),
        );
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('reads a status and custom line that have not ended', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          status: 'dnd',
          status_expires_at: LATER,
          custom_status: 'At practice till 6',
          custom_status_expires_at: LATER,
        });

        const result = await service.getSettings('u-1');

        expect(result).toMatchObject({
          status: 'dnd',
          status_expires_at: LATER,
          custom_status: 'At practice till 6',
          custom_status_expires_at: LATER,
        });
      });

      it('reads an ended status as online and an ended line as none', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          status: 'dnd',
          status_expires_at: EARLIER,
          custom_status: 'At practice till 6',
          custom_status_expires_at: EARLIER,
        });

        const result = await service.getSettings('u-1');

        expect(result).toMatchObject(NO_STATUS);
      });

      it('replaces the end time when a new status is picked', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          status: 'dnd',
          status_expires_at: LATER,
        });

        await service.updateSettings('u-1', { status: 'invisible' });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            status: 'invisible',
            status_expires_at: null,
          }),
        );
      });

      it('saves a status with its end time', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(null);

        const result = await service.updateSettings('u-1', {
          status: 'dnd',
          status_expires_at: LATER,
        });

        expect(result).toMatchObject({
          status: 'dnd',
          status_expires_at: LATER,
        });
      });

      it('never gives online an end time', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);

        await service.updateSettings('u-1', {
          status: 'online',
          status_expires_at: LATER,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            status: 'online',
            status_expires_at: null,
          }),
        );
      });

      it('rejects an end time in the past', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);

        await expect(
          service.updateSettings('u-1', {
            status: 'dnd',
            status_expires_at: EARLIER,
          }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        await expect(
          service.updateSettings('u-1', {
            custom_status: 'Studying',
            custom_status_expires_at: EARLIER,
          }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(mockSettingsRepo.upsert).not.toHaveBeenCalled();
      });

      it('rejects an end time sent without its status', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);

        await expect(
          service.updateSettings('u-1', { status_expires_at: LATER }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        await expect(
          service.updateSettings('u-1', { custom_status_expires_at: LATER }),
        ).rejects.toBeInstanceOf(InvalidInputError);
      });

      it('clears the custom line and its end time together', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          custom_status: 'At practice till 6',
          custom_status_expires_at: LATER,
        });

        await service.updateSettings('u-1', { custom_status: null });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            custom_status: null,
            custom_status_expires_at: null,
          }),
        );
      });

      // An unrelated save must not write the status back: a value read before
      // another device switched DND on would undo it.
      it('leaves the status and line out of an unrelated save', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          status: 'idle',
          custom_status: 'Studying',
          custom_status_expires_at: LATER,
        });

        await service.updateSettings('u-1', { theme: 'dark' });

        const written = mockSettingsRepo.upsert.mock.calls[0][0];
        expect(written).not.toHaveProperty('status');
        expect(written).not.toHaveProperty('status_expires_at');
        expect(written).not.toHaveProperty('custom_status');
        expect(written).not.toHaveProperty('custom_status_expires_at');
      });

      it('clears the end time with the line even when one is sent', async () => {
        await service.updateSettings('u-1', {
          custom_status: null,
          custom_status_expires_at: LATER,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            custom_status: null,
            custom_status_expires_at: null,
          }),
        );
      });

      // #5519: the read-receipts switch is written only when it is sent, and
      // read back from the row, so turning it off on one device sticks.
      it('writes the read-receipts switch only when it is sent', async () => {
        mockSettingsRepo.upsert.mockResolvedValue({
          ...baseSettings,
          read_receipts: false,
        });

        const result = await service.updateSettings('u-1', {
          read_receipts: false,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          read_receipts: false,
        });
        expect(result.read_receipts).toBe(false);

        mockSettingsRepo.upsert.mockClear();
        await service.updateSettings('u-1', { theme: 'dark' });
        expect(mockSettingsRepo.upsert.mock.calls[0][0]).not.toHaveProperty(
          'read_receipts',
        );
      });

      it('writes the Play GIFs automatically switch only when it is sent', async () => {
        mockSettingsRepo.upsert.mockResolvedValue({
          ...baseSettings,
          autoplay_gifs: false,
        });

        const result = await service.updateSettings('u-1', {
          autoplay_gifs: false,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          autoplay_gifs: false,
        });
        expect(result.autoplay_gifs).toBe(false);

        mockSettingsRepo.upsert.mockClear();
        await service.updateSettings('u-1', { theme: 'dark' });
        expect(mockSettingsRepo.upsert.mock.calls[0][0]).not.toHaveProperty(
          'autoplay_gifs',
        );
      });

      it('writes the corners-and-spacing set only when it is sent, and nothing beside it (#6720)', async () => {
        mockSettingsRepo.upsert.mockResolvedValue({
          ...baseSettings,
          shape: 'crisp',
        });

        const result = await service.updateSettings('u-1', { shape: 'crisp' });

        // Quiet hours and the theme are not in the write, so they stay as
        // stored.
        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          shape: 'crisp',
        });
        expect(result.shape).toBe('crisp');

        mockSettingsRepo.upsert.mockClear();
        await service.updateSettings('u-1', { theme: 'dark' });
        expect(mockSettingsRepo.upsert.mock.calls[0][0]).not.toHaveProperty(
          'shape',
        );
      });

      it('treats shape: null as not supplied, since the column is NOT NULL', async () => {
        await service.updateSettings('u-1', { shape: null as never });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
        });
      });

      it('writes a desktop app flag only when it is sent', async () => {
        mockSettingsRepo.upsert.mockResolvedValue({
          ...baseSettings,
          desktop_app_windows: true,
        });

        const result = await service.updateSettings('u-1', {
          desktop_app_windows: true,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          desktop_app_windows: true,
        });
        expect(result.desktop_app_windows).toBe(true);
        expect(result.desktop_app_mac).toBe(false);
      });

      it('records the desktop app copy a member runs, and when (#6614)', async () => {
        mockSettingsRepo.upsert.mockResolvedValue({ ...baseSettings });

        const result = await service.updateSettings('u-1', {
          desktop_app_version: '0.1.3061',
          desktop_app_platform: 'windows',
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          desktop_app_version: '0.1.3061',
          desktop_app_platform: 'windows',
          desktop_app_seen_at: expect.any(String),
        });
        expect(result).not.toHaveProperty('desktop_app_version');
      });

      it('refuses a desktop app version without its kind of computer', async () => {
        await expect(
          service.updateSettings('u-1', { desktop_app_version: '0.1.3061' }),
        ).rejects.toThrow(InvalidInputError);
        expect(mockSettingsRepo.upsert).not.toHaveBeenCalled();
      });

      it('treats autoplay_gifs: null as not supplied, since the column is NOT NULL', async () => {
        await service.updateSettings('u-1', { autoplay_gifs: null as never });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
        });
      });

      it('treats read_receipts: null as not supplied, since the column is NOT NULL', async () => {
        await service.updateSettings('u-1', { read_receipts: null as never });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
        });
      });

      it('treats theme: null as not supplied, since the column is NOT NULL', async () => {
        await service.updateSettings('u-1', { theme: null as never });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
        });
      });

      // A null end time on its own asks for nothing, so it must not fail the
      // save and take the member's other edits with it.
      it('ignores a null end time sent without its status', async () => {
        await service.updateSettings('u-1', {
          theme: 'dark',
          status_expires_at: null,
          custom_status_expires_at: null,
        });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith({
          user_id: 'u-1',
          theme: 'dark',
        });
      });

      it('gives a new custom line its own end time, not the old one', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue({
          ...baseSettings,
          custom_status: 'At practice',
          custom_status_expires_at: LATER,
        });

        await service.updateSettings('u-1', { custom_status: 'Studying' });

        expect(mockSettingsRepo.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            custom_status: 'Studying',
            custom_status_expires_at: null,
          }),
        );
      });

      it('rejects an end time on a day that does not exist', async () => {
        mockSettingsRepo.findByUser.mockResolvedValue(baseSettings);

        await expect(
          service.updateSettings('u-1', {
            status: 'dnd',
            status_expires_at: '2027-02-30T10:00:00Z',
          }),
        ).rejects.toBeInstanceOf(InvalidInputError);
      });
    });
  });

  describe('conversations between chapters', () => {
    const SINCE = '2026-12-10T00:00:00.000+00:00';
    const notice = (
      id: string,
      channelId: string,
      over: Partial<Notification> = {},
    ): Notification => ({
      ...baseNotification,
      id,
      title: 'Theo Grant, Kappa Tau, in #presidents, Greek Council',
      body: 'dues are late again',
      created_at: '2026-12-12T00:00:00.000+00:00',
      ...over,
      data: {
        target: { screen: 'chat', channelId },
        senderId: 'theo',
        between: true,
        ...over.data,
      },
    });
    const seatIn = (id: string, since: string | null = SINCE) => ({
      channel: {
        id,
        type: 'COUNCIL_JOB',
        chapter_id: 'council',
        seat: { chapter_id: 'ch-1', since, council: false },
      },
      stopped: false,
    });
    const listed = async (limit = 20) =>
      (await service.listNotifications('u-1', 'ch-1', { limit })).map(
        ({ id }) => id,
      );

    it('shows a row only while its reader has a place there that reaches back to it', async () => {
      findSeats.mockResolvedValue([seatIn('presidents')]);
      mockNotificationRepo.findByUser.mockResolvedValue([
        notice('kept', 'presidents'),
        notice('job lost', 'treasurers'),
        notice('from before they came back', 'presidents', {
          created_at: '2026-12-09T23:59:59.000+00:00',
        }),
        baseNotification,
      ]);

      expect(await listed()).toEqual(['kept', baseNotification.id]);
      expect(findSeats).toHaveBeenCalledWith('u-1', 'ch-1');
    });

    it('shows none of them to someone with no place left, and all of the rest', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([
        notice('old words', 'presidents'),
        baseNotification,
      ]);

      expect(await listed()).toEqual([baseNotification.id]);
    });

    it('leaves out the rows of someone the reader blocked in any chapter', async () => {
      findSeats.mockResolvedValue([seatIn('presidents')]);
      blockedIn.mockResolvedValue(['theo']);
      mockNotificationRepo.findByUser.mockResolvedValue([
        notice('from theo', 'presidents'),
        notice('from ana', 'presidents', { data: { senderId: 'ana' } }),
      ]);

      expect(await listed()).toEqual(['from ana']);
    });

    it('fills the page from behind the rows it left out, by the same rule', async () => {
      findSeats.mockResolvedValue([seatIn('presidents')]);
      blockedIn.mockResolvedValue(['theo']);
      findRequestsReceived.mockResolvedValue([{ id: 'request-1' }]);
      const mine = [1, 2].map((n) =>
        notice(`mine ${n}`, 'dm', { data: { between: undefined } }),
      );
      mockNotificationRepo.findByUser
        .mockResolvedValueOnce([
          notice('gone 1', 'treasurers'),
          notice('gone 2', 'treasurers'),
        ])
        .mockResolvedValueOnce([notice('gone 3', 'treasurers'), ...mine]);

      expect(await listed(2)).toEqual(['mine 1', 'mine 2']);
      expect(mockNotificationRepo.findByUser).toHaveBeenLastCalledWith(
        'u-1',
        'ch-1',
        {
          limit: 2,
          between: {
            places: [{ channelId: 'presidents', since: SINCE }],
            requests: ['request-1'],
            withholdFrom: ['theo'],
          },
        },
      );
    });

    const asked = (id: string, requestId: string) =>
      notice(id, 'none', {
        data: { target: { screen: 'chat', requestId }, direct: true },
      });

    // Answered, or sent by someone blocked since, it is no longer in the list
    // the database gives, and its row would open nothing.
    it('shows a request while it waits for its reader, though they have a place nowhere', async () => {
      findRequestsReceived.mockResolvedValue([{ id: 'waits' }]);
      mockNotificationRepo.findByUser.mockResolvedValue([
        asked('kept', 'waits'),
        asked('answered', 'accepted'),
      ]);

      expect(await listed()).toEqual(['kept']);
      expect(findRequestsReceived).toHaveBeenCalledWith('ch-1', 'u-1');
    });

    it('marks an answered request read without its words', async () => {
      const row = { ...asked('n-1', 'accepted'), user_id: 'u-1' };
      mockNotificationRepo.findById.mockResolvedValue(row);
      mockNotificationRepo.markRead.mockResolvedValue(row);

      expect(
        await service.markNotificationRead('n-1', 'u-1', 'ch-1'),
      ).toMatchObject({ title: '', body: '' });
    });

    it('clears the row of a request that was opened, and never fails that', async () => {
      await service.markRequestNotificationRead('u-1', 'ch-1', 'request-1');
      expect(mockNotificationRepo.markRequestRead).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        'request-1',
      );

      mockNotificationRepo.markRequestRead.mockRejectedValue(new Error('down'));
      await expect(
        service.markRequestNotificationRead('u-1', 'ch-1', 'request-1'),
      ).resolves.toBeUndefined();
    });

    it('pushes a request only to a phone that says it has the screen', async () => {
      const older = {
        ...basePushToken,
        opens_shared_chats: true,
        opens_shared_direct: true,
      };
      mockPushTokenRepo.findByUser.mockResolvedValue([
        { ...older, token: 'before requests' },
        { ...older, token: 'has it', opens: ['groups', 'requests'] },
      ]);
      const row = asked('n-1', 'request-1');
      mockNotificationRepo.create.mockResolvedValue(row);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Theo Grant, Kappa Tau',
        body: 'Sent you a request',
        data: row.data,
      });
      expect(
        mockPushProvider.sendToUser.mock.calls[0][0].map(({ token }) => token),
      ).toEqual(['has it']);
    });

    it('pushes one about a group only to a phone that says it opens them', async () => {
      const older = {
        ...basePushToken,
        opens_shared_chats: true,
        opens_shared_direct: true,
      };
      mockPushTokenRepo.findByUser.mockResolvedValue([
        { ...older, token: 'job channels only', opens_shared_direct: false },
        { ...older, token: 'before groups', opens: ['requests'] },
        { ...older, token: 'has them', opens: ['requests', 'groups'] },
      ]);
      const row = notice('n-1', 'formal', { data: { group: true } });
      mockNotificationRepo.create.mockResolvedValue(row);

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Formal',
        body: 'Theo Grant: Friday?',
        data: row.data,
      });
      expect(
        mockPushProvider.sendToUser.mock.calls[0][0].map(({ token }) => token),
      ).toEqual(['has them']);
    });

    it('fails rather than show a row it could not check', async () => {
      findSeats.mockRejectedValue(new Error('seats unreadable'));
      mockNotificationRepo.findByUser.mockResolvedValue([
        notice('unchecked', 'presidents'),
      ]);

      await expect(listed()).rejects.toThrow('seats unreadable');
    });

    it('asks nothing more of a list that holds none', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      await listed();

      expect(findSeats).not.toHaveBeenCalled();
    });

    it.each([
      [
        'with its words, while they have the place',
        [seatIn('presidents')],
        'x',
      ],
      ['without its words, once they lost it', [], ''],
    ])('marks one read %s', async (_label, seats, words) => {
      const row = notice('n-1', 'presidents', { title: words, body: words });
      findSeats.mockResolvedValue(seats);
      mockNotificationRepo.findById.mockResolvedValue({
        ...row,
        title: 'x',
        body: 'x',
        user_id: 'u-1',
      });
      mockNotificationRepo.markRead.mockResolvedValue({
        ...row,
        title: 'x',
        body: 'x',
      });

      expect(
        await service.markNotificationRead('n-1', 'u-1', 'ch-1'),
      ).toMatchObject({ title: words, body: words });
      expect(mockNotificationRepo.markRead).toHaveBeenCalled();
    });

    it.each([
      ['one person', false, ['councils', 'both']],
      ['several', false, ['councils', 'both']],
      ['one person', true, ['both']],
      ['several', true, ['both']],
    ])(
      'pushes %s (between two people: %s) only on a phone that can open it, and still writes the row',
      async (audience, direct, opens) => {
        const tokens: PushToken[] = [
          { ...basePushToken, token: 'neither' },
          { ...basePushToken, token: 'councils', opens_shared_chats: true },
          {
            ...basePushToken,
            token: 'both',
            opens_shared_chats: true,
            opens_shared_direct: true,
          },
        ];
        const row = notice('n-1', 'presidents');
        const payload = {
          title: row.title,
          body: row.body,
          data: { ...row.data, ...(direct ? { direct } : {}) },
        };
        mockPushTokenRepo.findByUser.mockResolvedValue(tokens);
        mockPushTokenRepo.findByUserIds.mockResolvedValue(tokens);
        mockSettingsRepo.findByUserIds.mockResolvedValue([]);
        mockNotificationRepo.create.mockResolvedValue(row);
        mockNotificationRepo.createMany.mockResolvedValue([row]);

        if (audience === 'one person') {
          await service.notifyUser(row.user_id, 'ch-1', payload);
        } else {
          const { insertedUserIds } = await service.notifyMembers(
            'ch-1',
            [row.user_id],
            payload,
          );
          expect(insertedUserIds).toEqual([row.user_id]);
        }

        const pushed =
          audience === 'one person'
            ? mockPushProvider.sendToUser.mock.calls[0]?.[0]
            : mockPushProvider.sendBatch.mock.calls[0]?.[0][0]?.targets;
        expect(pushed?.map(({ token }) => token)).toEqual(opens);
      },
    );
  });

  describe('listNotifications', () => {
    it('should clamp an omitted limit to the default page rather than an unbounded read', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      const result = await service.listNotifications('u-1', 'ch-1');

      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        {
          limit: LIST_QUERY_LIMIT_DEFAULT,
        },
      );
      expect(result).toEqual([baseNotification]);
    });

    it('should list notifications for user in the given chapter', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      const result = await service.listNotifications('u-1', 'ch-1', {
        limit: 20,
      });

      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        {
          limit: 20,
        },
      );
      expect(result).toEqual([baseNotification]);
    });

    it('reads the block list as the caller, in the caller chapter', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([]);

      await service.listNotifications('u-1', 'ch-1');

      expect(listBlockedUserIds).toHaveBeenCalledWith('ch-1', 'u-1');
    });

    it('withholds the chat rows of a member the caller has blocked, including ones written before the block', async () => {
      // #2715: the push worker drops a blocker from the audience of every
      // message sent after the block, but a row written before it carries the
      // blocked member's text. The list asks the query to leave those out.
      listBlockedUserIds.mockResolvedValue(['blocked-1', 'blocked-2']);
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      const result = await service.listNotifications('u-1', 'ch-1', {
        limit: 20,
      });

      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        { limit: 20, withholdChatFrom: ['blocked-1', 'blocked-2'] },
      );
      expect(result).toEqual([baseNotification]);
    });

    it('serves the history unfiltered to the blocked member and to other recipients, whose own lists are empty', async () => {
      // A block hides the blocked member from the blocker, not the other way
      // round: only the caller's own list decides what is withheld.
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      await service.listNotifications('blocked-1', 'ch-1');

      expect(listBlockedUserIds).toHaveBeenCalledWith('ch-1', 'blocked-1');
      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'blocked-1',
        'ch-1',
        { limit: LIST_QUERY_LIMIT_DEFAULT },
      );
    });

    it('fails closed when the block list cannot be read', async () => {
      // A list that can't be read is not an empty list: serving the history
      // unfiltered would hand back the text the block hides.
      listBlockedUserIds.mockRejectedValue(new Error('blocks unreadable'));

      await expect(service.listNotifications('u-1', 'ch-1')).rejects.toThrow(
        'blocks unreadable',
      );
      expect(mockNotificationRepo.findByUser).not.toHaveBeenCalled();
    });

    it('should clamp a zero or oversized limit before the repository', async () => {
      mockNotificationRepo.findByUser.mockResolvedValue([baseNotification]);

      await service.listNotifications('u-1', 'ch-1', { limit: 0 });
      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        {
          limit: LIST_QUERY_LIMIT_MIN,
        },
      );

      await service.listNotifications('u-1', 'ch-1', { limit: 999 });
      expect(mockNotificationRepo.findByUser).toHaveBeenCalledWith(
        'u-1',
        'ch-1',
        {
          limit: LIST_QUERY_LIMIT_MAX,
        },
      );
    });
  });

  describe('notifyMembers parallel prefetching and token filtering', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('overlaps settingsRepo.findByUserIds and pushTokenRepo.findByUserIds for NORMAL pushes', async () => {
      const settingsGate = deferred<UserSettings[]>();
      const tokensGate = deferred<PushToken[]>();
      const events: string[] = [];

      mockSettingsRepo.findByUserIds.mockImplementation(() => {
        events.push('settings:start');
        return settingsGate.promise;
      });
      mockPushTokenRepo.findByUserIds.mockImplementation(() => {
        events.push('tokens:start');
        return tokensGate.promise;
      });
      mockNotificationRepo.createMany.mockImplementation(async (rows) => {
        events.push('insert:start');
        return echoCreateMany(rows);
      });

      const run = service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Sam in #general',
        body: 'hello',
        category: 'chat',
        priority: 'NORMAL',
      });

      await Promise.resolve();
      // Both settings and tokens must be in-flight concurrently before either resolves,
      // and insert must not start until settings resolves.
      expect(events).toEqual(['settings:start', 'tokens:start']);

      settingsGate.resolve([]);
      tokensGate.resolve(tokensFor(['u-1', 'u-2']));

      const result = await run;
      expect(result.insertedUserIds).toEqual(['u-1', 'u-2']);
      expect(events).toEqual([
        'settings:start',
        'tokens:start',
        'insert:start',
      ]);
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
    });

    it('overlaps notificationRepo.createMany and pushTokenRepo.findByUserIds for non-personalized URGENT pushes', async () => {
      const insertGate = deferred<Notification[]>();
      const tokensGate = deferred<PushToken[]>();
      const events: string[] = [];

      mockNotificationRepo.createMany.mockImplementation(() => {
        events.push('insert:start');
        return insertGate.promise;
      });
      mockPushTokenRepo.findByUserIds.mockImplementation(() => {
        events.push('tokens:start');
        return tokensGate.promise;
      });

      const run = service.notifyMembers('ch-1', ['u-1', 'u-2'], {
        title: 'Urgent announcement',
        body: 'meeting now',
        category: 'announcements',
        priority: 'URGENT',
      });

      await Promise.resolve();
      expect(mockSettingsRepo.findByUserIds).not.toHaveBeenCalled();
      expect(events).toEqual(['insert:start', 'tokens:start']);

      insertGate.resolve(notificationsFor(['u-1', 'u-2']));
      tokensGate.resolve(tokensFor(['u-1', 'u-2']));

      const result = await run;
      expect(result.insertedUserIds).toEqual(['u-1', 'u-2']);
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
    });

    it('overlaps settingsRepo.findByUserIds and pushTokenRepo.findByUserIds for personalized URGENT pushes', async () => {
      const settingsGate = deferred<UserSettings[]>();
      const tokensGate = deferred<PushToken[]>();
      const events: string[] = [];

      mockSettingsRepo.findByUserIds.mockImplementation(() => {
        events.push('settings:start');
        return settingsGate.promise;
      });
      mockPushTokenRepo.findByUserIds.mockImplementation(() => {
        events.push('tokens:start');
        return tokensGate.promise;
      });
      mockNotificationRepo.createMany.mockImplementation(async (rows) => {
        events.push('insert:start');
        return echoCreateMany(rows);
      });

      const run = service.notifyMembers('ch-1', ['u-1'], {
        title: 'Urgent',
        body: 'fallback',
        category: 'announcements',
        priority: 'URGENT',
        personalize: () => ({ title: 'Urgent', body: 'personalized' }),
      });

      await Promise.resolve();
      expect(events).toEqual(['settings:start', 'tokens:start']);

      settingsGate.resolve([baseSettings]);
      tokensGate.resolve(tokensFor(['u-1']));

      const result = await run;
      expect(result.insertedUserIds).toEqual(['u-1']);
      expect(events).toEqual([
        'settings:start',
        'tokens:start',
        'insert:start',
      ]);
    });

    it('sends pushes only for created rows when inserts partially fail despite prefetched tokens', async () => {
      // Pins that `batchEntries` iterates `created`, so recipients whose insert
      // chunk failed never receive a push even though their tokens were prefetched.
      const userIds = Array.from({ length: 120 }, (_, i) => `u-${i + 1}`);
      mockSettingsRepo.findByUserIds.mockResolvedValue([]);
      mockPushTokenRepo.findByUserIds.mockImplementation(async (chunk) =>
        tokensFor(chunk),
      );
      // First chunk (100 users) succeeds; second chunk (20 users) fails.
      mockNotificationRepo.createMany
        .mockImplementationOnce(echoCreateMany)
        .mockRejectedValueOnce(new Error('insert chunk 2 failed'));

      const warn = spyWarn();
      const result = await service.notifyMembers('ch-1', userIds, {
        title: 'Update',
        body: 'body',
        category: 'chat',
        priority: 'NORMAL',
      });
      warn.mockRestore();

      expect(result.insertedUserIds).toHaveLength(100);
      expect(result.failedUserIds).toHaveLength(20);
      expect(mockPushProvider.sendBatch).toHaveBeenCalledTimes(1);
      const sentEntries = mockPushProvider.sendBatch.mock.calls[0][0];
      expect(sentEntries).toHaveLength(100);
      const sentNotificationIds = new Set(
        sentEntries.map((entry) => entry.payload.data?.notificationId),
      );
      for (let i = 101; i <= 120; i++) {
        expect(sentNotificationIds.has(`n-u-${i}`)).toBe(false);
      }
    });
  });
  describe('push receipts (#1517, #8049)', () => {
    const NOW = new Date('2026-12-16T12:00:00.000Z');

    it('keeps the ticket of every accepted push, by its token row', async () => {
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushProvider.sendToUser.mockResolvedValue({
        invalidTokens: [],
        accepted: [
          { ticketId: 'r-1', token: basePushToken.token, category: 'tasks' },
        ],
      });

      await service.notifyUser('u-1', 'ch-1', {
        title: 'Task',
        body: 'Due tomorrow',
        category: 'tasks',
      });

      // The row's id, never the token itself (a device credential).
      expect(mockReceiptTicketRepo.insertMany).toHaveBeenCalledWith([
        {
          ticket_id: 'r-1',
          push_token_id: basePushToken.id,
          category: 'tasks',
        },
      ]);
    });

    it('keeps the tickets of a chapter-wide send', async () => {
      const tokens: PushToken[] = [
        {
          ...basePushToken,
          id: 'pt-a',
          user_id: 'u-1',
          token: 'ExponentPushToken[a]',
        },
        {
          ...basePushToken,
          id: 'pt-b',
          user_id: 'u-2',
          token: 'ExponentPushToken[b]',
        },
      ];
      stubChapterNotify({ userIds: ['u-1', 'u-2'], tokens });
      mockPushProvider.sendBatch.mockResolvedValue({
        invalidTokens: [],
        accepted: [
          { ticketId: 'r-a', token: 'ExponentPushToken[a]', category: 'tasks' },
          { ticketId: 'r-b', token: 'ExponentPushToken[b]', category: 'tasks' },
        ],
      });

      await service.notifyChapter('ch-1', {
        title: 'Task',
        body: 'Due tomorrow',
        category: 'tasks',
      });

      expect(mockReceiptTicketRepo.insertMany).toHaveBeenCalledWith([
        { ticket_id: 'r-a', push_token_id: 'pt-a', category: 'tasks' },
        { ticket_id: 'r-b', push_token_id: 'pt-b', category: 'tasks' },
      ]);
    });

    it('never fails a send when its ticket cannot be kept', async () => {
      const reported = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      mockPreferenceRepo.findByUserChapterCategory.mockResolvedValue(null);
      mockSettingsRepo.findByUser.mockResolvedValue(null);
      mockNotificationRepo.create.mockResolvedValue(baseNotification);
      mockPushTokenRepo.findByUser.mockResolvedValue([basePushToken]);
      mockPushProvider.sendToUser.mockResolvedValue({
        invalidTokens: [],
        accepted: [
          { ticketId: 'r-1', token: basePushToken.token, category: 'tasks' },
        ],
      });
      mockReceiptTicketRepo.insertMany.mockRejectedValue(new Error('down'));

      await expect(
        service.notifyUser('u-1', 'ch-1', {
          title: 'Task',
          body: 'Due tomorrow',
          category: 'tasks',
        }),
      ).resolves.toBe(baseNotification.id);
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'push-receipt-ticket-write' }),
      );
    });

    it('reads tickets 15 minutes to a day old, prunes a dead device only if not registered since, and drops what it read', async () => {
      mockReceiptTicketRepo.findPageSentBefore.mockResolvedValueOnce([
        {
          ticket_id: 'r-1',
          push_token_id: 'pt-a',
          category: 'tasks',
          sent_at: '2026-12-16T11:00:00.000Z',
        },
        {
          ticket_id: 'r-1b',
          push_token_id: 'pt-a',
          category: 'tasks',
          sent_at: '2026-12-16T11:05:00.000Z',
        },
        {
          ticket_id: 'r-2',
          push_token_id: 'pt-b',
          category: 'tasks',
          sent_at: '2026-12-16T11:10:00.000Z',
        },
      ]);
      mockPushTokenRepo.deleteIfRegisteredBefore.mockResolvedValue(undefined);
      mockPushProvider.checkReceipts.mockResolvedValue({
        read: ['r-1', 'r-1b'],
        dead: ['r-1', 'r-1b'],
      });

      await expect(service.sweepPushReceipts(NOW)).resolves.toEqual({
        read: 2,
        pruned: 1,
        expired: 0,
      });

      expect(mockReceiptTicketRepo.deleteSentBefore).toHaveBeenCalledWith(
        '2026-12-15T12:00:00.000Z',
      );
      expect(mockReceiptTicketRepo.findPageSentBefore).toHaveBeenCalledWith(
        '2026-12-15T12:00:00.000Z',
        '2026-12-16T11:45:00.000Z',
        null,
        1000,
      );
      expect(mockPushProvider.checkReceipts).toHaveBeenCalledWith([
        { ticketId: 'r-1', category: 'tasks' },
        { ticketId: 'r-1b', category: 'tasks' },
        { ticketId: 'r-2', category: 'tasks' },
      ]);
      // Once per device, against its latest dead push.
      expect(mockPushTokenRepo.deleteIfRegisteredBefore).toHaveBeenCalledTimes(
        1,
      );
      expect(mockPushTokenRepo.deleteIfRegisteredBefore).toHaveBeenCalledWith(
        'pt-a',
        '2026-12-16T11:05:00.000Z',
      );
      expect(mockPushTokenRepo.deleteByToken).not.toHaveBeenCalled();
      // `r-2` had no receipt yet, so it stays for the next sweep.
      expect(mockReceiptTicketRepo.deleteByTicketIds).toHaveBeenCalledWith([
        'r-1',
        'r-1b',
      ]);
    });

    it('pages past a full page from its last row, and stops at a short one', async () => {
      const page = (n: number, prefix: string) =>
        Array.from({ length: n }, (_, i) => ({
          ticket_id: `${prefix}-${String(i).padStart(4, '0')}`,
          push_token_id: 'pt-a',
          category: 'chat',
          sent_at: '2026-12-16T11:00:00.000Z',
        }));
      const first = page(1000, 'a');
      mockReceiptTicketRepo.findPageSentBefore
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(page(3, 'b'));
      mockPushProvider.checkReceipts.mockResolvedValue({ read: [], dead: [] });

      await service.sweepPushReceipts(NOW);

      expect(mockReceiptTicketRepo.findPageSentBefore).toHaveBeenCalledTimes(2);
      expect(mockReceiptTicketRepo.findPageSentBefore).toHaveBeenLastCalledWith(
        expect.any(String),
        expect.any(String),
        first[999],
        1000,
      );
    });

    it('reports tickets that passed a day unread', async () => {
      const reported = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      mockReceiptTicketRepo.deleteSentBefore.mockResolvedValue(42);

      await expect(service.sweepPushReceipts(NOW)).resolves.toEqual({
        read: 0,
        pruned: 0,
        expired: 42,
      });
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'push-receipt-expired-unread' }),
      );
    });

    it('asks Expo for nothing when no ticket is waiting', async () => {
      await expect(service.sweepPushReceipts(NOW)).resolves.toEqual({
        read: 0,
        pruned: 0,
        expired: 0,
      });
      expect(mockPushProvider.checkReceipts).not.toHaveBeenCalled();
    });
  });
});
