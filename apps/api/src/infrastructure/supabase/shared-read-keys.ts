/**
 * The keys a read-only scope keeps its rows under (`readOnceShared`), each
 * used by the repository that reads the rows and by the early reads that
 * fetch them for it (`readEarly`). One place, so the two can't drift.
 */
export const sharedReadKeys = {
  chapter: (chapterId: string) => `chapters:id:${chapterId}`,
  channel: (chapterId: string, channelId: string) =>
    `chat_channels:id:${chapterId}:${channelId}`,
  chapterChannels: (chapterId: string) => `chat_channels:chapter:${chapterId}`,
  roster: (chapterId: string) => `members:chapter:${chapterId}`,
  displayIdentities: (userIds: readonly string[]) =>
    `users:display:${[...new Set(userIds)].sort().join(',')}`,
  chapterRoles: (chapterId: string) => `roles:chapter:${chapterId}`,
  chapterTiers: (chapterId: string) => `role_tiers:chapter:${chapterId}`,
  chapterGroups: (chapterId: string) => `chapter_groups:chapter:${chapterId}`,
  groupMemberships: (chapterId: string) =>
    `chapter_group_memberships:chapter:${chapterId}`,
  blockedUserIds: (chapterId: string, blockerUserId: string) =>
    `chat_member_blocks:${chapterId}:${blockerUserId}`,
  message: (messageId: string) => `chat_messages:id:${messageId}`,
  newestMessages: (channelId: string, limit: number) =>
    `chat_messages:newest:${channelId}:${limit}`,
  messageActions: 'message_rows:actions',
  messageAttachments: (channelId: string) =>
    `message_rows:attachments:${channelId}`,
  messageLinkImages: (channelId: string) =>
    `message_rows:link_images:${channelId}`,
} as const;
