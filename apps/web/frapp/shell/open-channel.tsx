"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { goWithinPage } from "@/lib/address/address";
import {
  CHAT_CHANNEL_PARAM,
  chatDeepLink,
  type ChatView,
} from "@/lib/chat/chat-links";
import { CHAT_PATH, PLACE_PATHS } from "./pages";

/**
 * Which conversation is on screen, for the shell's sidebar.
 *
 * The address says it (#6450): `/chat?channel=<id>`, or
 * `/messages?channel=<id>` for a direct conversation, so Back, a reload and
 * a shared link land on it (rulebook § 8). The chat page reads the address
 * and tells the shell here, so the sidebar lights the row without reading
 * the address itself (a layout that read it would need a Suspense boundary
 * of its own). With none named, the chat page opens the channel the app
 * lands on and writes it into the address.
 */
type OpenChannel = {
  /** The conversation the chat page shows, `null` off chat. */
  channelId: string | null;
  /** The chat page says what it shows, and `null` as it leaves. */
  show: (channelId: string | null) => void;
  /**
   * A channel whose Details the sidebar asked for (its right click's
   * Channel details or Edit channel, #7833), until its conversation opens
   * them and says so with `detailsOpened`.
   */
  detailsAsked: string | null;
  askDetails: (channelId: string) => void;
  detailsOpened: () => void;
};

const OpenChannelContext = createContext<OpenChannel>({
  channelId: null,
  show: () => undefined,
  detailsAsked: null,
  askDetails: () => undefined,
  detailsOpened: () => undefined,
});

export function OpenChannelProvider({ children }: { children: ReactNode }) {
  const [channelId, setChannelId] = useState<string | null>(null);
  const [detailsAsked, setDetailsAsked] = useState<string | null>(null);
  const value = useMemo(
    () => ({
      channelId,
      show: setChannelId,
      detailsAsked,
      askDetails: setDetailsAsked,
      detailsOpened: () => setDetailsAsked(null),
    }),
    [channelId, detailsAsked],
  );
  return <OpenChannelContext value={value}>{children}</OpenChannelContext>;
}

export function useOpenChannel(): OpenChannel {
  return useContext(OpenChannelContext);
}

/** The query parameter that names the conversation on both chat pages. */
export const CHANNEL_PARAM = CHAT_CHANNEL_PARAM;

/** Where each kind of conversation is read: channels in chat, the rest in Messages. */
export const CONVERSATION_PATHS: Record<ChatView, string> = {
  channels: CHAT_PATH,
  direct: PLACE_PATHS.messages,
};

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
 * Opens a conversation's address (`chatAddress`), or any address a chat page
 * moves to. Within the page already open, one conversation to the next, the
 * address moves in place and nothing is asked of the server
 * (`goWithinPage`); from another page the router goes there. A replace adds
 * no step to Back.
 */
export function useGoToConversation(): (
  address: string,
  mode?: "push" | "replace",
) => void {
  const router = useRouter();
  return useCallback(
    (address, mode = "push") => {
      if (goWithinPage(address, mode)) return;
      if (mode === "push") router.push(address);
      else router.replace(address);
    },
    [router],
  );
}
