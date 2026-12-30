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
  chatDeepLink,
  type ChatView,
} from "@/lib/chat/chat-links";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { replaceAddress } from "@/lib/address/address";
import { CHAT_PATH, PLACE_PATHS } from "./pages";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * Which conversation is on screen, for the shell's sidebar.
 *
 * The address says it (#6450): `/chat?channel=<id>`, or
 * `/messages?channel=<id>` for a direct conversation, so Back, a reload and
 * a shared link land on it. The chat page reads the address
 * and tells the shell here, so the sidebar lights the row without reading
 * the address itself (a layout that read it would need a Suspense boundary
 * of its own). With none named, the chat page opens the channel the app
 * lands on and writes it into the address.
 */
type OpenChannel = {
  /** The conversation the chat page shows, `null` off chat. */
  channelId: string | null;
  /**
   * The thread open beside it (`?thread=`), `null` with none: the rail
   * lights that thread's row under its channel, as Discord's does.
   */
  threadId: string | null;
};

/**
 * What the chat page and the sidebar tell each other. Its own context, apart
 * from which conversation is open: the conversation reads this one, and is
 * not drawn a second time to be told that it is the one open (#7607).
 */
type OpenChannelDesk = {
  /**
   * The chat page says what it shows, and `null` as it leaves: the
   * conversation, and the thread its address names, if any.
   */
  show: (channelId: string | null, threadId?: string | null) => void;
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

const OpenChannelContext = createContext<OpenChannel>({
  channelId: null,
  threadId: null,
});

const OpenChannelDeskContext = createContext<OpenChannelDesk>({
  show: () => undefined,
  paneAsked: null,
  askPane: () => undefined,
  askDetails: () => undefined,
  paneOpened: () => undefined,
});

export function OpenChannelProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{
    channelId: string | null;
    threadId: string | null;
  }>({ channelId: null, threadId: null });
  const [paneAsked, setPaneAsked] = useState<PaneAsk | null>(null);
  const show = useCallback(
    (channelId: string | null, threadId: string | null = null) =>
      setShown((was) =>
        was.channelId === channelId && was.threadId === threadId
          ? was
          : { channelId, threadId: channelId ? threadId : null },
      ),
    [],
  );
  const desk = useMemo(
    () => ({
      show,
      paneAsked,
      askPane: (id: string, pane: AskablePane) =>
        setPaneAsked({ channelId: id, pane }),
      askDetails: (id: string) =>
        setPaneAsked({ channelId: id, pane: "details" }),
      paneOpened: () => setPaneAsked(null),
    }),
    [show, paneAsked],
  );
  return (
    <OpenChannelDeskContext value={desk}>
      <OpenChannelContext value={shown}>{children}</OpenChannelContext>
    </OpenChannelDeskContext>
  );
}

/** Which conversation, and which thread beside it, is open. */
export function useOpenChannel(): OpenChannel {
  return useContext(OpenChannelContext);
}

/** Saying what is open, and asking an open conversation for a pane. */
export function useOpenChannelDesk(): OpenChannelDesk {
  return useContext(OpenChannelDeskContext);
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
 * Back to Messages' list once a conversation has left it. The answer can come
 * after something else was opened, which stays.
 */
export function useLeaveForMessages(): (channelId: string) => void {
  const go = useGoToConversation();
  return useCallback(
    (channelId) => {
      const params = new URLSearchParams(window.location.search);
      if (params.get(CHANNEL_PARAM) !== channelId) return;
      // A new message is written over it, and keeps its own address.
      if (params.has(ONE_SHOT_ADDRESS_PARAMS.new)) {
        replaceAddress({ [CHANNEL_PARAM]: null });
      } else {
        go(CONVERSATION_PATHS.direct, "replace");
      }
    },
    [go],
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
