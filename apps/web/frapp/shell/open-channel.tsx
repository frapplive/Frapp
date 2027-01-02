"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CHAT_CHANNEL_PARAM,
  CHAT_THREAD_PARAM,
  chatDeepLink,
  type ChatView,
} from "@/lib/chat/chat-links";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { usePathname, useRouter } from "@repo/ui/web/page-move";
import { partsOf } from "./opens-as";
import { CHAT_PATH, PLACE_PATHS } from "./pages";
import { rootOf } from "./screen";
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

/** What the sidebar asks of a conversation. */
type OpenChannelDesk = {
  /**
   * A pane the sidebar asked a conversation to open (its right click's
   * Channel details, Edit channel, Pinned messages or People, #7833, #7899),
   * until that conversation opens it and says so with `paneOpened`.
   */
  paneAsked: PaneAsk | null;
  askPane: (channelId: string, pane: AskablePane) => void;
  /** `askPane(channelId, "details")`. */
  askDetails: (channelId: string) => void;
  paneOpened: () => void;
};

/** The panes the sidebar can ask a conversation to open. */
export type AskablePane = "details" | "pinned" | "members";
export type PaneAsk = { channelId: string; pane: AskablePane };

const OpenChannelDeskContext = createContext<OpenChannelDesk>({
  paneAsked: null,
  askPane: () => undefined,
  askDetails: () => undefined,
  paneOpened: () => undefined,
});

export function OpenChannelProvider({ children }: { children: ReactNode }) {
  const [paneAsked, setPaneAsked] = useState<PaneAsk | null>(null);
  const desk = useMemo(
    () => ({
      paneAsked,
      askPane: (id: string, pane: AskablePane) =>
        setPaneAsked({ channelId: id, pane }),
      askDetails: (id: string) =>
        setPaneAsked({ channelId: id, pane: "details" }),
      paneOpened: () => setPaneAsked(null),
    }),
    [paneAsked],
  );
  return (
    <OpenChannelDeskContext value={desk}>{children}</OpenChannelDeskContext>
  );
}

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

/** Asking a conversation for one of its panes. */
export function useOpenChannelDesk(): OpenChannelDesk {
  return useContext(OpenChannelDeskContext);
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
