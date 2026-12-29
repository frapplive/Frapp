const idList = (ids: readonly string[]) => [...new Set(ids)].sort().join(',');

/**
 * The keys a read-only scope keeps its rows under (`readOnceShared`), each
 * used by the repository that reads the rows and by the early reads that
 * fetch them for it (`readEarly`). One place, so the two can't drift.
 */
export const sharedReadKeys = {
  chapter: (chapterId: string) => `chapters:id:${chapterId}`,
  chapters: (chapterIds: readonly string[]) =>
    `chapters:ids:${idList(chapterIds)}`,
  currentSlugs: (chapterIds: readonly string[]) =>
    `tenant_slugs:current:${idList(chapterIds)}`,
  user: (userId: string) => `users:id:${userId}`,
  memberships: (userId: string) => `members:user:${userId}`,
  newFrappPreview: (userId: string) => `new_frapp_preview:${userId}`,
  releaseRing: (userId: string) => `release_ring_of:${userId}`,
  userSettings: (userId: string) => `user_settings:${userId}`,
  chapterEvents: (chapterId: string) => `events:chapter:${chapterId}`,
  firstFiles: (chapterId: string, limit: number) =>
    `chapter_documents:files:${chapterId}:${limit}`,
  /** Every file, the rows that file minutes among them. */
  everyFile: (chapterId: string) => `chapter_documents:chapter:${chapterId}`,
  /** What Resources opens with, for one member. */
  documentsSummary: (chapterId: string, userId: string) =>
    `chapter_documents:summary:${chapterId}:${userId}`,
  filesOpenPastFolder: (chapterId: string) =>
    `chapter_documents:open_past_folder:${chapterId}`,
  /** Covers folder names. */
  filesByFolder: (chapterId: string) =>
    `chapter_documents:by_folder:${chapterId}`,
  /** Covers meeting ids. */
  filesByMeeting: (chapterId: string) =>
    `chapter_documents:by_meeting:${chapterId}`,
  /** Covers meeting ids. */
  postedMinutes: (chapterId: string) => `meetings:posted:${chapterId}`,
  /** Covers event ids. */
  eventsById: (chapterId: string) => `events:ids:${chapterId}`,
  documentFolders: (chapterId: string) =>
    `chapter_document_folders:chapter:${chapterId}`,
  restrictedFolders: (chapterId: string) =>
    `chapter_document_folders:restricted:${chapterId}`,
  newestNotices: (chapterId: string, userId: string, limit: number) =>
    `notifications:other:${chapterId}:${userId}:${limit}`,
  /** For a member who blocks no one; a block list filters the read itself. */
  newestChatNotices: (chapterId: string, userId: string, limit: number) =>
    `notifications:chat:${chapterId}:${userId}:${limit}`,
  chatCategories: (chapterId: string) =>
    `chat_channel_categories:chapter:${chapterId}`,
  chatLevels: (chapterId: string, userId: string) =>
    `chat_notification_preferences:${chapterId}:${userId}`,
  sidebarPreferences: (chapterId: string, userId: string) =>
    `chat_sidebar_preferences:${chapterId}:${userId}`,
  sidebarPins: (chapterId: string, userId: string) =>
    `chat_sidebar_pins:${chapterId}:${userId}`,
  unreadCounts: (chapterId: string, userId: string) =>
    `get_channel_unread_counts:${chapterId}:${userId}`,
  hiddenChannels: (chapterId: string, userId: string) =>
    `get_hidden_channel_ids:${chapterId}:${userId}`,
  channel: (chapterId: string, channelId: string) =>
    `chat_channels:id:${chapterId}:${channelId}`,
  chapterChannels: (chapterId: string) => `chat_channels:chapter:${chapterId}`,
  roster: (chapterId: string) => `members:chapter:${chapterId}`,
  displayIdentities: (userIds: readonly string[]) =>
    `users:display:${idList(userIds)}`,
  chapterRoles: (chapterId: string) => `roles:chapter:${chapterId}`,
  chapterTiers: (chapterId: string) => `role_tiers:chapter:${chapterId}`,
  chapterGroups: (chapterId: string) => `chapter_groups:chapter:${chapterId}`,
  groupIdsOf: (chapterId: string, userId: string) =>
    `chapter_group_memberships:user:${chapterId}:${userId}`,
  groupMemberships: (chapterId: string) =>
    `chapter_group_memberships:chapter:${chapterId}`,
  blockedUserIds: (chapterId: string, blockerUserId: string) =>
    `chat_member_blocks:${chapterId}:${blockerUserId}`,
  personBlocked: (blockerUserId: string) =>
    `shared_blocked_user_ids:${blockerUserId}`,
  message: (messageId: string) => `chat_messages:id:${messageId}`,
  newestMessages: (channelId: string, limit: number) =>
    `chat_messages:newest:${channelId}:${limit}`,
  importantMessages: (channelId: string, limit: number) =>
    `chat_messages:important:${channelId}:${limit}`,
  /** Covers message ids. */
  importantSeen: (chapterId: string, userId: string) =>
    `chat_message_important_seen:${chapterId}:${userId}`,
  messageActions: 'message_rows:actions',
  messageAttachments: (channelId: string) =>
    `message_rows:attachments:${channelId}`,
  messageLinkImages: (channelId: string) =>
    `message_rows:link_images:${channelId}`,
} as const;
