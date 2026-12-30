import { Test, TestingModule } from '@nestjs/testing';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_CATEGORY_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
  CHAT_MESSAGE_ACTION_REPOSITORY,
  CHAT_MESSAGE_ATTACHMENT_REPOSITORY,
  CHANNEL_READ_RECEIPT_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChatCategoryRepository,
  IChatMessageActionRepository,
  IChatMessageAttachmentRepository,
  IChatMessageRepository,
  IChannelReadReceiptRepository,
} from '#domain/repositories/chat.repository.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { isBetweenChapters } from '@repo/validation';
import { CHAT_MESSAGE_REPORT_REPOSITORY } from '#domain/repositories/chat-moderation.repository.interface';
import { CHAT_SCHEDULED_MESSAGE_REPOSITORY } from '#domain/repositories/chat-scheduled-message.repository.interface';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import { memberFixture } from './entity-fixtures';
import { ChatChannelListService } from '../../src/application/services/chat-channel-list.service';
import { ChatChannelService } from '../../src/application/services/chat-channel.service';
import { ChatConversationService } from '../../src/application/services/chat-conversation.service';
import { ChatMessageReadService } from '../../src/application/services/chat-message-read.service';
import { ChatSendService } from '../../src/application/services/chat-send.service';
import { ChatForwardService } from '../../src/application/services/chat-forward.service';
import { ChatCardService } from '../../src/application/services/chat-card.service';
import { ChatEditService } from '../../src/application/services/chat-edit.service';
import { ChatMarkService } from '../../src/application/services/chat-mark.service';
import { ChatReadStateService } from '../../src/application/services/chat-read-state.service';
import { LinkPreviewSweepService } from '../../src/application/workers/link-preview-sweep.service';
import { CHAT_THREAD_REPOSITORY } from '#domain/repositories/chat-thread.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { ChatMentionService } from '../../src/application/services/chat-mention.service';
import { ChapterPresenceReader } from '../../src/application/services/chapter-presence-reader.service';
import { ChatAttachmentService } from '../../src/application/services/chat-attachment.service';
import { ChatNotificationPreferenceService } from '../../src/application/services/chat-notification-preference.service';
import { ChatCategoryService } from '../../src/application/services/chat-category.service';
import { ChatReactionService } from '../../src/application/services/chat-reaction.service';
import { ChatReactionNotifyService } from '../../src/application/services/chat-reaction-notify.service';
import { NotificationService } from '../../src/application/services/notification.service';
import { ActivationService } from '../../src/application/services/activation.service';
import { AnalyticsService } from '../../src/application/services/analytics.service';
import { RbacService } from '../../src/application/services/rbac.service';
import { ChannelAccessService } from '../../src/application/services/channel-access.service';
import { ChannelAccessListService } from '../../src/application/services/channel-access-list.service';
import { MEMBER_ACCESS_HOLDER } from '#domain/utils/channel-access';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import { createChapterGroupRepoMock } from './chapter-group-repo.mock';
import { ChatBlockService } from '../../src/application/services/chat-block.service';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import { ChannelCacheService } from '../../src/application/services/channel-cache.service';
import { eventNamesProviders, eventsRead } from './chat-event-names.fixture';

/**
 * The shared fixture for the chat service specs (#1380): one Nest testing
 * module wiring the services a message passes through, and
 * `ChatAttachmentService`, `ChatNotificationPreferenceService`,
 * `ChatCategoryService` and `ChatReactionService`, over the same mocked
 * repositories, so a case in any of their specs sees the services wired as
 * `ChatModule` wires them. `ChannelAccessService` is real, over the mocked channel, member
 * and RBAC reads, so the access rejections run the actual predicate.
 */
export const baseMember = memberFixture({
  id: 'mem-1',
  role_ids: ['role-1'],
  has_completed_onboarding: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

export const baseChannel: ChatChannel = {
  id: 'ch-chan-1',
  chapter_id: 'ch-1',
  name: 'general',
  description: null,
  type: 'PUBLIC',
  required_permissions: null,
  who_can_see: null,
  who_can_post: null,
  member_ids: null,
  category_id: null,
  is_read_only: false,
  created_at: '2026-01-01T00:00:00.000Z',
  archived_at: null,
  default_notification_level: null,
  is_default: false,
  is_audit_log: false,
  display_locked: false,
  created_by: null,
};

export const baseMessage: ChatMessage = {
  id: 'msg-1',
  channel_id: 'ch-chan-1',
  sender_id: 'user-1',
  content: 'Hello world',
  type: 'TEXT',
  reply_to_id: null,
  metadata: {},
  is_pinned: false,
  pinned_at: null,
  edited_at: null,
  is_deleted: false,
  created_at: '2026-01-01T12:00:00.000Z',
};

export async function createChatServiceFixture() {
  const mockChannelRepo: jest.Mocked<IChatChannelRepository> = {
    findById: jest.fn(),
    findSharedById: jest.fn(),
    findByChapter: jest.fn(),
    findByIds: jest.fn(),
    findDm: jest.fn(),
    createDm: jest.fn(),
    findByName: jest.fn(),
    findAuditLog: jest.fn(),
    findPushRouting: jest.fn(),
    createMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    leaveGroupDm: jest.fn(),
    addPrivateChannelMember: jest.fn(),
    removePrivateChannelMember: jest.fn(),
    findInCategoryTakingLists: jest.fn().mockResolvedValue([]),
    removeUserFromPrivateChannels: jest.fn(),
    removeUserFromChannelAccessLists: jest.fn(),
    setDefault: jest.fn(),
    reorder: jest.fn(),
  };

  const mockCategoryRepo: jest.Mocked<IChatCategoryRepository> = {
    findByChapter: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    reorder: jest.fn(),
    setAccess: jest.fn(),
  };

  const mockMessageRepo: jest.Mocked<IChatMessageRepository> = {
    findById: jest.fn(),
    findDeletedAmong: jest.fn().mockResolvedValue([]),
    findBegan: jest.fn().mockResolvedValue(new Map()),
    findLiveEventCards: jest.fn().mockResolvedValue([]),
    findByChannel: jest.fn(),
    findLatestPerChannel: jest.fn().mockResolvedValue([]),
    findPinnedByChannel: jest.fn(),
    findImportantInChannel: jest.fn(),
    countPinnedByChannel: jest.fn(),
    readActivityCards: jest.fn(),
    findByClientMessageId: jest.fn(),
    findAuthorAvatarPaths: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
    insertIdempotent: jest.fn(),
    compareAndSetFlag: jest.fn(),
    updateIfLive: jest.fn(),
    updateIfLiveAndUnscheduled: jest.fn(),
    updateIfLiveAndUnended: jest.fn(),
    update: jest.fn(),
  };

  const mockActionRepo: jest.Mocked<IChatMessageActionRepository> = {
    create: jest.fn(),
    findOne: jest.fn(),
    updateForVote: jest.fn(),
    findActionsOnMessages: jest.fn(),
    findAllActionsOnMessages: jest.fn(),
    findEveryActionOnMessages: jest.fn().mockResolvedValue([]),
    claimSignupSlots: jest.fn(),
  };

  const mockAttachmentRepo: jest.Mocked<IChatMessageAttachmentRepository> = {
    createMany: jest.fn().mockResolvedValue([]),
    findByMessage: jest.fn().mockResolvedValue([]),
    findByMessages: jest.fn().mockResolvedValue([]),
    findSharedObjects: jest.fn().mockResolvedValue([]),
  };

  const mockReadReceiptRepo: jest.Mocked<IChannelReadReceiptRepository> = {
    upsert: jest.fn(),
    getUnreadCounts: jest.fn().mockResolvedValue([]),
    markRead: jest.fn(),
    hideDirectMessage: jest.fn(),
    unhideChannel: jest.fn().mockResolvedValue(undefined),
    findHiddenChannelIds: jest.fn().mockResolvedValue(new Set()),
  };

  const mockStorageProvider: jest.Mocked<IStorageProvider> = {
    getSignedUploadUrl: jest.fn(),
    getSignedDownloadUrl: jest.fn(),
    getSignedInlineAndAttachmentUrls: jest.fn(),
    getSignedDownloadUrls: jest.fn().mockResolvedValue({}),
    uploadFile: jest.fn(),
    downloadFile: jest.fn(),
    deleteFile: jest.fn(),
    listFiles: jest.fn(),
    listObjects: jest.fn().mockResolvedValue([]),
    // Every claimed file is there, and small: a send checks before it writes.
    statObject: jest.fn().mockResolvedValue({ sizeBytes: 1024 }),
    listFolders: jest.fn().mockResolvedValue([]),
    deleteFiles: jest.fn(),
  };

  const mockNotificationService: jest.Mocked<
    Pick<
      NotificationService,
      | 'notifyUser'
      | 'notifyChapter'
      | 'markChatChannelNotificationsRead'
      | 'rewriteChatMessagePreview'
      | 'timeZoneFor'
    >
  > = {
    notifyUser: jest.fn().mockResolvedValue(undefined),
    notifyChapter: jest.fn().mockResolvedValue(undefined),
    timeZoneFor: jest.fn().mockResolvedValue(null),
    markChatChannelNotificationsRead: jest.fn().mockResolvedValue(undefined),
    rewriteChatMessagePreview: jest.fn().mockResolvedValue(undefined),
  };

  const mockMemberRepo = {
    findByUserAndChapter: jest.fn(),
    findByChapter: jest.fn().mockResolvedValue([]),
    // Mention resolution reads the chapter roster through this one narrow
    // join (#986). Empty by default so the existing send tests resolve to no
    // mentions; the mention tests below seed it.
    findChapterMemberIdentities: jest.fn().mockResolvedValue([]),
  };

  const mockActivation: jest.Mocked<Pick<ActivationService, 'record'>> = {
    record: jest.fn().mockResolvedValue(true),
  };

  const mockChatNotificationPrefs = {
    findPreferencesForUser: jest.fn().mockResolvedValue([]),
    upsertChannelLevel: jest.fn(),
    findKindPreferencesForUser: jest.fn().mockResolvedValue([]),
    findChapterPreferencesForUser: jest.fn().mockResolvedValue([]),
    upsertChapterLevel: jest.fn(),
    deleteChannelLevel: jest.fn(),
    setChannelMute: jest.fn(),
  };

  const mockGroupRepo = createChapterGroupRepoMock();

  const mockChannelCache = {
    get: jest.fn(),
    set: jest.fn(),
    invalidate: jest.fn(),
  };

  // No open report holds anything unless a case says so (#2481).
  // What scheduled messages still name (#4971): nothing, unless a test says.
  // The rows a cascade is about to take (#5017): none, unless a test says.
  const mockScheduledRepo: {
    findPathsInUse: jest.Mock;
    findWithUploads: jest.Mock;
  } = {
    findPathsInUse: jest.fn().mockResolvedValue([]),
    findWithUploads: jest.fn().mockResolvedValue([]),
  };
  const mockReportRepo: { findHeldObjects: jest.Mock } = {
    findHeldObjects: jest.fn().mockResolvedValue([]),
  };

  // Nobody is blocked by default, so every case reads unmasked; the masking
  // tests seed it.
  const listBlockedUserIds = jest.fn().mockResolvedValue([]);
  /** Everyone the caller blocked in any chapter, for a channel between them. */
  const personBlocked = jest.fn().mockResolvedValue([]);
  const mockChatBlocks = {
    listBlockedUserIds,
    personBlocked,
    blockedIn: jest.fn(
      (
        channel: { type: string },
        chapterId: string,
        userId: string,
      ): Promise<string[]> =>
        isBetweenChapters(channel)
          ? personBlocked(userId)
          : listBlockedUserIds(chapterId, userId),
    ),
    // Nobody has blocked anybody: the audience passes through untouched.
    filterOutBlockers: jest.fn(
      (_chapterId: string, _senderId: string, ids: string[]) =>
        Promise.resolve(ids),
    ),
  };

  // Nobody has a place in a conversation between chapters unless a case says.
  const mockSharedRepo: jest.Mocked<ISharedConversationRepository> = {
    findSeats: jest.fn().mockResolvedValue([]),
    findForPerson: jest.fn().mockResolvedValue([]),
    findPeople: jest.fn().mockResolvedValue(null),
    findReaders: jest.fn().mockResolvedValue([]),
    findShownPeople: jest.fn().mockResolvedValue([]),
    findDirects: jest.fn().mockResolvedValue([]),
    findGroups: jest.fn().mockResolvedValue([]),
    findGroupPeople: jest.fn().mockResolvedValue([]),
    finderState: jest.fn().mockResolvedValue('none'),
    findFindableSetting: jest.fn().mockResolvedValue(null),
    setFindable: jest.fn().mockResolvedValue(null),
    findChaptersInReach: jest.fn().mockResolvedValue([]),
    findChapterInReach: jest.fn().mockResolvedValue(null),
    findPeopleInReach: jest.fn().mockResolvedValue([]),
    findPersonCard: jest.fn().mockResolvedValue(null),
    startDirect: jest.fn().mockResolvedValue({ refused: 'not_found' }),
    startGroup: jest.fn().mockResolvedValue({ refused: 'not_found' }),
    nameGroup: jest.fn().mockResolvedValue(false),
    leaveGroup: jest.fn().mockResolvedValue(false),
    findRequestsSent: jest.fn().mockResolvedValue([]),
    findRequestsReceived: jest.fn().mockResolvedValue([]),
    sendRequest: jest.fn().mockResolvedValue({ refused: 'not_found' }),
    openRequest: jest.fn().mockResolvedValue(false),
    acceptRequest: jest.fn().mockResolvedValue(null),
    declineRequest: jest.fn().mockResolvedValue(false),
    acceptRequestByWriting: jest.fn().mockResolvedValue(false),
    reportRequest: jest.fn().mockResolvedValue(null),
    reportPerson: jest.fn().mockResolvedValue(null),
    findStop: jest.fn().mockResolvedValue(null),
    stop: jest.fn().mockResolvedValue(undefined),
    liftStop: jest.fn().mockResolvedValue(undefined),
    findEnded: jest.fn().mockResolvedValue([]),
    deleteEnded: jest.fn().mockResolvedValue(true),
    forgetEnded: jest.fn().mockResolvedValue(undefined),
  };

  // Message threads (#3785): auto-follow and the read cursor on a thread send.
  const mockThreadRepo = {
    findReplies: jest.fn().mockResolvedValue([]),
    findFollow: jest.fn().mockResolvedValue(null),
    findFollowStates: jest.fn().mockResolvedValue(new Map()),
    ensureFollowing: jest.fn().mockResolvedValue(undefined),
    followOnReply: jest.fn().mockResolvedValue(undefined),
    setFollowState: jest.fn().mockResolvedValue(undefined),
    markRead: jest.fn().mockResolvedValue(undefined),
    findFollowedUnread: jest.fn().mockResolvedValue([]),
    findMemberThreads: jest.fn().mockResolvedValue([]),
    findFollowedChannelIds: jest.fn().mockResolvedValue([]),
    findMessagesByIds: jest.fn().mockResolvedValue([]),
  };

  const mockRbac = {
    getEffectivePermissions: jest.fn(),
    // What the caller holds for a channel's lists (#3722). Nothing by
    // default; tests on a who-can-see list override it.
    getChannelAccessHolder: jest.fn().mockResolvedValue(MEMBER_ACCESS_HOLDER),
    // The chapter's roles, for `@`-role resolution (`ChatMentionService`).
    findByChapter: jest.fn().mockResolvedValue([]),
    // Every chapter member's access, for a channel's readers (an edit's
    // notification rewrite, #4418). Nobody by default.
    getChapterMemberAccess: jest.fn().mockResolvedValue([]),
    // Nobody manages events unless a case says so.
    memberHasAnyPermission: jest.fn().mockResolvedValue(false),
  };

  // The events a message mentions, named to those who may see them (#8816).
  const mockEventRepo = eventsRead();

  // The chapter's roles and tiers, which a who-can-see or who-can-post list
  // names (`ChannelAccessListService`). None by default.
  const mockRoleRepo = { findByChapter: jest.fn().mockResolvedValue([]) };
  const mockTierRepo = { findByChapter: jest.fn().mockResolvedValue([]) };

  // A forward's copy names the original's author (#4864). Nobody by default.
  const mockUserRepo = {
    findDisplayIdentitiesByIds: jest.fn().mockResolvedValue([]),
  };

  // What was refused before a reply between chapters.
  const mockAnalytics = {
    trackForChapter: jest.fn().mockResolvedValue(undefined),
  };

  // A sent or edited link wakes the preview sweep (#6061 step 5).
  const mockLinkPreviews = { wake: jest.fn() };

  // Defaults: caller is a member of the chapter, channel resolves, no special
  // permissions. Individual tests override to exercise denial paths.
  mockChannelRepo.findById.mockResolvedValue(baseChannel);
  mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
  mockMessageRepo.findById.mockResolvedValue(baseMessage);
  mockRbac.getEffectivePermissions.mockResolvedValue([]);

  // Reaction notifications (#7559) have their own spec; here they are a seam.
  const mockReactionNotify: jest.Mocked<
    Pick<ChatReactionNotifyService, 'onReaction'>
  > = { onReaction: jest.fn().mockResolvedValue(undefined) };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ChatChannelListService,
      ChatChannelService,
      ChatConversationService,
      ChatMessageReadService,
      ChatSendService,
      ChatForwardService,
      ChatCardService,
      ChatEditService,
      ChatMarkService,
      ChatReadStateService,
      ChatMentionService,
      // `@here` reads the chapter's presence topic; no fixture sends one.
      {
        provide: ChapterPresenceReader,
        useValue: { onlineUserIds: jest.fn().mockResolvedValue(new Set()) },
      },
      ChatAttachmentService,
      ChatNotificationPreferenceService,
      ChatCategoryService,
      ChatReactionService,
      { provide: ChatReactionNotifyService, useValue: mockReactionNotify },
      { provide: CHAT_CHANNEL_REPOSITORY, useValue: mockChannelRepo },
      { provide: CHAT_CATEGORY_REPOSITORY, useValue: mockCategoryRepo },
      { provide: CHAT_MESSAGE_REPOSITORY, useValue: mockMessageRepo },
      {
        provide: CHAT_MESSAGE_ACTION_REPOSITORY,
        useValue: mockActionRepo,
      },
      {
        provide: CHAT_MESSAGE_ATTACHMENT_REPOSITORY,
        useValue: mockAttachmentRepo,
      },
      {
        provide: CHANNEL_READ_RECEIPT_REPOSITORY,
        useValue: mockReadReceiptRepo,
      },
      { provide: STORAGE_PROVIDER, useValue: mockStorageProvider },
      { provide: MEMBER_REPOSITORY, useValue: mockMemberRepo },
      { provide: NotificationService, useValue: mockNotificationService },
      { provide: RbacService, useValue: mockRbac },
      { provide: ActivationService, useValue: mockActivation },
      { provide: AnalyticsService, useValue: mockAnalytics },
      // They all authorize through the shared ChannelAccessService;
      // wire a real one over the same mocked channel/member/rbac so the
      // existing PRIVATE / ROLE_GATED rejection tests still exercise the
      // predicate end-to-end.
      ChannelAccessService,
      // Chat mutes (#6334): nobody is muted.
      {
        provide: CHAT_MUTE_REPOSITORY,
        useValue: { findApplying: jest.fn().mockResolvedValue(null) },
      },
      { provide: SHARED_CONVERSATION_REPOSITORY, useValue: mockSharedRepo },
      ChannelAccessListService,
      { provide: ROLE_REPOSITORY, useValue: mockRoleRepo },
      { provide: ROLE_TIER_REPOSITORY, useValue: mockTierRepo },
      { provide: CHAPTER_GROUP_REPOSITORY, useValue: mockGroupRepo },
      {
        provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
        useValue: mockChatNotificationPrefs,
      },
      { provide: ChannelCacheService, useValue: mockChannelCache },
      { provide: ChatBlockService, useValue: mockChatBlocks },
      { provide: CHAT_MESSAGE_REPORT_REPOSITORY, useValue: mockReportRepo },
      {
        provide: CHAT_SCHEDULED_MESSAGE_REPOSITORY,
        useValue: mockScheduledRepo,
      },
      { provide: CHAT_THREAD_REPOSITORY, useValue: mockThreadRepo },
      { provide: USER_REPOSITORY, useValue: mockUserRepo },
      { provide: LinkPreviewSweepService, useValue: mockLinkPreviews },
      ...eventNamesProviders(mockEventRepo),
    ],
  }).compile();

  return {
    chatChannelLists: module.get(ChatChannelListService),
    chatChannels: module.get(ChatChannelService),
    chatConversations: module.get(ChatConversationService),
    chatMessageReads: module.get(ChatMessageReadService),
    chatSends: module.get(ChatSendService),
    chatForwards: module.get(ChatForwardService),
    chatCards: module.get(ChatCardService),
    chatEdits: module.get(ChatEditService),
    chatMarks: module.get(ChatMarkService),
    chatReadState: module.get(ChatReadStateService),
    channelAccess: module.get(ChannelAccessService),
    linkPreviews: mockLinkPreviews,
    attachments: module.get(ChatAttachmentService),
    notificationPreferences: module.get(ChatNotificationPreferenceService),
    categories: module.get(ChatCategoryService),
    reactions: module.get(ChatReactionService),
    mockChannelRepo,
    mockCategoryRepo,
    mockMessageRepo,
    mockActionRepo,
    mockAttachmentRepo,
    mockReactionNotify,
    mockReadReceiptRepo,
    mockStorageProvider,
    mockNotificationService,
    mockMemberRepo,
    mockActivation,
    mockAnalytics,
    mockChatNotificationPrefs,
    mockChannelCache,
    mockRbac,
    mockRoleRepo,
    mockTierRepo,
    mockGroupRepo,
    mockChatBlocks,
    mockSharedRepo,
    mockReportRepo,
    mockScheduledRepo,
    mockThreadRepo,
    mockUserRepo,
    mockEventRepo,
  };
}

export type ChatServiceFixture = Awaited<
  ReturnType<typeof createChatServiceFixture>
>;
