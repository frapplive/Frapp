"use client";

import { useCallback, useContext, useMemo } from "react";
import {
  CHAT_CHANNEL_PARAM,
  CHAT_THREAD_PARAM,
  chatDeepLink,
  NO_PANES,
  type ChatView,
} from "@/lib/chat/chat-links";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { usePathname, useRouter } from "@repo/ui/web/page-move";
import { addressWith } from "@/lib/address/address";
import { partsOf } from "./opens-as";
import { CHAT_PATH, PLACE_PATHS } from "./pages";
import { paneKeyOf, rootOf } from "./screen";
import { moveTo, openInPlaceOf, readScreen } from "./screen-history";
import { PaneKeyContext, ScreenContext, useAddress } from "./use-address";

/**
 * Which conversation is open, for the shell's sidebar: the one the place the
 * window is at names (#6450), `/chat?channel=<id>` or
 * `/messages?channel=<id>`. What is opened over that page changes nothing
 * here, a second conversation at its side included: only a place lights a row
 * (`spec/ui/web-dashboard/README.md` § What opens where).
 */
type OpenChannel = {
  /** `null` off chat. */
  channelId: string | null;
  /**
   * The thread open beside it (`?thread=`), `null` with none: the rail
   * lights that thread's row under its channel, as Discord's does.
   */
  threadId: string | null;
};

const NOTHING_OPEN: OpenChannel = { channelId: null, threadId: null };

/** Which conversation, and which thread beside it, is open. */
export function useOpenChannel(): OpenChannel {
  const screen = useContext(ScreenContext);
  const address = screen && rootOf(screen).address;
  return useMemo(() => {
    if (address === null) return NOTHING_OPEN;
    const { pathname, query } = partsOf(address);
    const channelId = Object.values(CONVERSATION_PATHS).includes(pathname)
      ? query.get(CHANNEL_PARAM)
      : null;
    return channelId
      ? { channelId, threadId: query.get(CHAT_THREAD_PARAM) }
      : NOTHING_OPEN;
  }, [address]);
}

/**
 * Whether the chat page this is called in stands over another page, as a
 * conversation opened at the side does: it is that conversation alone, and
 * neither lands on another nor becomes the one chat opens at next time.
 */
export function useOverAPage(): boolean {
  const key = useContext(PaneKeyContext);
  const page = usePathname();
  return key !== null && key !== page;
}

/** The query parameter that names the conversation on both chat pages. */
export const CHANNEL_PARAM = CHAT_CHANNEL_PARAM;

/** Where each kind of conversation is read: channels in chat, the rest in Messages. */
export const CONVERSATION_PATHS: Record<ChatView, string> = {
  channels: CHAT_PATH,
  direct: PLACE_PATHS.messages,
};

/** New message, on Messages. */
export const NEW_MESSAGE_ADDRESS = `${CONVERSATION_PATHS.direct}?${ONE_SHOT_ADDRESS_PARAMS.new}=1`;

/**
 * A conversation's address: today's `/chat?channel=<id>` link
 * (`chatDeepLink`), or the same on Messages. A `/chat` link names no kind,
 * and the chat page sends a direct conversation on to Messages, as today's
 * address sync does.
 */
export function chatAddress(
  channelId: string,
  view: ChatView = "channels",
): string {
  const link = chatDeepLink({ channelId });
  return `${CONVERSATION_PATHS[view]}${link.slice(CONVERSATION_PATHS.channels.length)}`;
}

/**
 * Opens one of a conversation's own panes from outside it: the sidebar's and
 * Messages' menus (#7833, #7899), and its settings. In the conversation the
 * member is in, it is what its header's buttons do (`useConversationPanes`):
 * the pane takes the place of what is open there, and is one step from the
 * conversation. Any other is opened first (`onOpen`) and the pane a step after
 * it, in the conversation's own pane: what was pressed is in a page that one
 * has left, and the arrow still goes back there. So Back closes the pane, as
 * its arrow does.
 */
export function useOpenPane(
  onOpen: (channelId: string) => void,
  view?: ChatView,
): (channelId: string, pane: "details" | "pinned" | "members") => void {
  const router = useRouter();
  return useCallback(
    (channelId, pane) => {
      const now = readScreen();
      const root = rootOf(now);
      const bare = addressWith(root.address, NO_PANES);
      const beside = now.over === root && now.size === "side";
      const inIt =
        (now === root || beside) &&
        (bare === chatAddress(channelId) ||
          bare === chatAddress(channelId, "direct"));
      const to = addressWith(inIt ? bare : chatAddress(channelId, view), {
        [WEB_ADDRESS_PARAMS.chat.pane]: pane,
      });
      if (inIt && (beside || root.address !== bare)) {
        openInPlaceOf(paneKeyOf(root), to, NO_PANES);
        return;
      }
      if (!inIt) onOpen(channelId);
      const opened = rootOf(readScreen());
      if (opened.address === addressWith(to, NO_PANES)) {
        moveTo(to, { key: paneKeyOf(opened), mode: "push" });
      } else {
        // Not there yet: only Next leaves a page it drew itself.
        router.push(to);
      }
    },
    [onOpen, router, view],
  );
}

/**
 * A request between chapters, in the same pane, or every one waiting
 * (`REQUESTS_ALL`).
 */
export function requestAddress(id: string): string {
  return `${CONVERSATION_PATHS.direct}?${WEB_ADDRESS_PARAMS.messages.request}=${encodeURIComponent(id)}`;
}

/**
 * Leaves a conversation that is no longer the member's: back to the page it
 * was opened over, or to Messages' list. The answer can come after something
 * else was opened, which stays.
 */
export function useLeaveForMessages(): (channelId: string) => void {
  const go = useGoToConversation();
  const address = useAddress();
  const over = useOverAPage();
  return useCallback(
    (channelId) => {
      const { query } = partsOf(address.now());
      if (query.get(CHANNEL_PARAM) !== channelId) return;
      if (over) address.finish();
      // A new message is written over it, and keeps its own address.
      else if (query.has(ONE_SHOT_ADDRESS_PARAMS.new)) {
        address.replace({ [CHANNEL_PARAM]: null });
      } else {
        go(CONVERSATION_PATHS.direct, "replace");
      }
    },
    [go, address, over],
  );
}

/**
 * Opens a conversation's address (`chatAddress`), or any address a chat page
 * moves to. A replace adds no step to Back.
 */
export function useGoToConversation(): (
  address: string,
  mode?: "push" | "replace",
) => void {
  const router = useRouter();
  return useCallback(
    (address, mode = "push") => router[mode](address),
    [router],
  );
}
