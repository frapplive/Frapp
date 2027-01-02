import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";

/**
 * The web chat deep-link contract: `/chat?channel=<id>&message=<id>`.
 *
 * Three call sites build links into `/chat` — the notification drawer, the
 * command-palette search results, and `ChatPage`'s own param reader — and
 * they only work if they agree on the query-param names. The names themselves
 * live in `@repo/validation`'s `message-link.ts` (#3723), which the phone's
 * Copy message link builds absolute links from, so a link copied on the phone
 * lands here: rename them there, never by replacing these aliases.
 */
export const CHAT_CHANNEL_PARAM = CHAT_LINK_CHANNEL_PARAM;
export const CHAT_MESSAGE_PARAM = CHAT_LINK_MESSAGE_PARAM;
/** The open thread's root message on `/chat` (#6041). */
export const CHAT_THREAD_PARAM = WEB_ADDRESS_PARAMS.chat.thread;

const { pane: PANE_PARAM, item: ITEM_PARAM } = WEB_ADDRESS_PARAMS.chat;

/** What closing a pane takes off the address. */
export const PANE_PARAMS = [PANE_PARAM, ITEM_PARAM] as const;

/**
 * What closing a thread takes off the address: `thread=`, and the
 * `message=` beside it, which names a reply in that thread (#7194). Left
 * behind, that reply would become a jump in the timeline, which never holds
 * it, and end on "can't reach".
 */
export const THREAD_PARAMS = [CHAT_THREAD_PARAM, CHAT_MESSAGE_PARAM] as const;

/** Everything a conversation has open of its own, and its address with none. */
export const PANES_PARAMS = [...PANE_PARAMS, ...THREAD_PARAMS] as const;
export const NO_PANES: Readonly<Record<string, null>> = Object.fromEntries(
  PANES_PARAMS.map((name) => [name, null]),
);

/**
 * The two kinds of conversation, and the two lists that hold them: the
 * chapter's channels, which live in the sidebar, and the member's direct and
 * group messages, which the Messages page (`/messages`) lists. A link that
 * names a conversation needs to say neither: the shell follows its kind, so a
 * notification for a DM opens on Messages without knowing it is one
 * (`chat-shell.tsx`'s address sync).
 */
export type ChatView = "channels" | "direct";

export interface ChatLinkTarget {
  channelId?: string | null;
  messageId?: string | null;
  /**
   * The thread the message is a reply in (its first message's id). The link
   * opens that thread and scrolls it to the reply (#4975), as the phone's
   * `/chat-thread` does with `focusMessageId`; the channel's timeline doesn't
   * hold replies.
   */
  threadRootId?: string | null;
}

/**
 * Builds a `/chat` URL carrying whichever of `channelId` / `threadRootId` /
 * `messageId` are present. None is required — `chatDeepLink()` is a bare
 * `/chat`, matching every existing caller that has no target to carry. A
 * message that is the thread's own first message opens the thread alone.
 */
export function chatDeepLink(target: ChatLinkTarget = {}): string {
  const params = new URLSearchParams();
  if (target.channelId) params.set(CHAT_CHANNEL_PARAM, target.channelId);
  if (target.threadRootId) params.set(CHAT_THREAD_PARAM, target.threadRootId);
  if (target.messageId && target.messageId !== target.threadRootId) {
    params.set(CHAT_MESSAGE_PARAM, target.messageId);
  }
  const query = params.toString();
  return query ? `/chat?${query}` : "/chat";
}
