import type { OutsidePerson } from "@repo/chat-core/first-message";
import type { SharedPerson } from "./conversation-people";
import type {
  ReceivedRequest,
  SentRequest,
  SharedConversation,
  SharedConversations,
  SharedDirect,
  SharedGroup,
} from "./shared-conversations-cache";

/** Conversations between chapters for specs, as the API answers them. */

const COUNCIL = "c0c0c0c0-0000-4000-8000-000000000001";
const DELTA = {
  id: "delta",
  name: "Delta Nu Rho",
  mark_text: "ΔΝΡ",
  color: "#7A4A2B",
};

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

/** Kai Reyes, President of Delta Nu Rho, who has written back. */
export function directFixture(
  id: string,
  over: Partial<SharedDirect> = {},
): SharedDirect {
  return {
    id,
    type: "SHARED_DM",
    request_id: null,
    created_at: "2026-12-28T12:00:00.000Z",
    person: {
      user_id: "kai",
      name: "Kai Reyes",
      avatar_url: "https://cdn.test/kai.png",
      title: "President",
    },
    chapter: DELTA,
    closed: null,
    can_post: true,
    texts_left: null,
    can_report: true,
    hidden: false,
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

/**
 * A group with Kai Reyes of Delta Nu Rho and Reid Miller of the member's own
 * chapter, where somebody of theirs has written.
 */
export function sharedGroupFixture(
  id: string,
  over: Partial<SharedGroup> = {},
): SharedGroup {
  return {
    id,
    type: "SHARED_GROUP",
    name: null,
    created_at: "2026-12-29T12:00:00.000Z",
    people: [
      {
        user_id: "kai",
        name: "Kai Reyes",
        avatar_url: "https://cdn.test/kai.png",
        chapter_id: "delta",
      },
      {
        user_id: "reid",
        name: "Reid Miller",
        avatar_url: null,
        chapter_id: "chapter-1",
      },
    ],
    chapters: [
      {
        id: "chapter-1",
        name: "Alpha Test",
        mark_text: null,
        color: "#1F4E79",
        kind: "chapter",
      },
      { ...DELTA, kind: "chapter" },
    ],
    my_chapter_id: "chapter-1",
    closed: null,
    can_post: true,
    texts_left: null,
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

/** The same person as the finder answers them. */
export function outsidePersonFixture(
  over: Partial<OutsidePerson> = {},
): OutsidePerson {
  return {
    user_id: "kai",
    name: "Kai Reyes",
    avatar_url: "https://cdn.test/kai.png",
    title: "President",
    chapter: { ...DELTA, kind: "chapter" },
    reach: "open",
    can_group: true,
    ...over,
  };
}

/** One the member sent Kai Reyes, which waits for them. */
export function sentRequestFixture(
  id: string,
  over: Partial<SentRequest> = {},
): SentRequest {
  const { user_id, name, avatar_url, chapter } = outsidePersonFixture();
  return {
    id,
    person: { user_id, name, avatar_url, title: "Treasurer" },
    chapter,
    content: "Can we split the bus?",
    sent_at: "2026-12-28T15:00:00.000Z",
    ...over,
  };
}

/** One they sent the member, not looked at yet. */
export function receivedRequestFixture(
  id: string,
  over: Partial<ReceivedRequest> = {},
): ReceivedRequest {
  return { ...sentRequestFixture(id), opened: false, ...over };
}

/** One council's conversations. */
export function sharedListFixture(
  channels: SharedConversation[],
  over: Partial<SharedConversations> = {},
): SharedConversations {
  return {
    stopped: null,
    finder: "none",
    // As the API answers an officer. A member who can be found says so in `over`.
    finds_people: over.finder === "open",
    findable: null,
    direct: [],
    groups: [],
    requests: { received: [], sent: [] },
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
    useFindableOffered: () => false,
    useSharedLatest: () => ({ data: undefined }),
    useAllChannels: chat.useChannels,
    useAllUnread: chat.useChannelUnreadCounts,
    useAllLatest: chat.useChannelLatestMessages,
    useAllLevels: chat.useChannelNotificationPreferences,
  };
}

/**
 * `./other-chapters` and `./other-chapters-view` for a member who can message
 * nobody at another chapter: what New message reads of each.
 */
export function noOtherChapters() {
  return {
    useFinderState: () => "none" as const,
    useFindsPeople: () => false,
    useOtherChaptersRow: () => null,
    useOutsidePeople: () => ({
      people: [],
      asked: false,
      coming: false,
      failed: false,
      error: null,
      retry: () => undefined,
      retrying: false,
    }),
    useOutsidePerson: () => ({ data: undefined }),
    useGroupPeople: () => ({ data: undefined, isError: false }),
    useAskWhoCantGroup: () => () => Promise.resolve(new Set<string>()),
    useStartDirect: () => ({ mutateAsync: () => Promise.reject(new Error()) }),
    useStartGroup: () => ({ mutateAsync: () => Promise.reject(new Error()) }),
  };
}

/** `./message-requests` for a member who sends none: what New message reads. */
export function noRequests() {
  return {
    useSendRequest: () => ({ mutateAsync: () => Promise.reject(new Error()) }),
  };
}
