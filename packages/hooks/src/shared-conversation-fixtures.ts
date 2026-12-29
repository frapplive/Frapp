import type { SharedPerson } from "./conversation-people";
import type {
  SharedConversation,
  SharedConversations,
} from "./shared-conversations-cache";

/** Conversations between chapters for specs, as the API answers them. */

const COUNCIL = "c0c0c0c0-0000-4000-8000-000000000001";

/** A council's Presidents: 17 of them and 2 of its officers, all read. */
export function sharedConversationFixture(
  id: string,
  over: Partial<SharedConversation> = {},
): SharedConversation {
  return {
    id,
    type: "COUNCIL_JOB",
    job: "President",
    name: "Presidents",
    can_post: true,
    can_remove: false,
    officers: 17,
    council_officers: 2,
    chapters: 17,
    unread: {
      channel_id: id,
      unread_count: 0,
      mention_count: 0,
      last_read_at: null,
      first_unread_at: null,
    },
    latest: null,
    notification: { channel_id: id, level: "all" },
    ...over,
  };
}

/** One council's conversations. */
export function sharedListFixture(
  channels: SharedConversation[],
  over: Partial<SharedConversations> = {},
): SharedConversations {
  return {
    stopped: null,
    finder: "none",
    direct: [],
    councils: [
      {
        id: COUNCIL,
        name: "State IFC",
        mark_text: null,
        color: "#1F4E79",
        channels,
      },
    ],
    ...over,
  };
}

/** Someone in one now, for the chapter `chapter_id`. */
export function sharedPersonFixture(
  user_id: string,
  over: Partial<SharedPerson> = {},
): SharedPerson {
  return {
    user_id,
    name: `Name of ${user_id}`,
    avatar_url: null,
    chapter_id: "chapter-1",
    here: true,
    council: false,
    title: "President",
    chapter_name: "Name of chapter-1",
    class_year: null,
    bio: null,
    ...over,
  };
}

type ChatReads = Record<
  | "useChannels"
  | "useChannelUnreadCounts"
  | "useChannelLatestMessages"
  | "useChannelNotificationPreferences",
  unknown
>;

/**
 * `./shared-conversations` for a member with nothing between chapters, over
 * the reads of `./use-chat` a spec put in place of the real ones.
 */
export function nothingShared(chat: ChatReads) {
  return {
    useSharedConversations: () => ({ data: undefined }),
    useAllChannels: chat.useChannels,
    useAllUnread: chat.useChannelUnreadCounts,
    useAllLatest: chat.useChannelLatestMessages,
    useAllLevels: chat.useChannelNotificationPreferences,
  };
}
