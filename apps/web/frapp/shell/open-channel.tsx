"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";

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
};

const OpenChannelContext = createContext<OpenChannel>({
  channelId: null,
  show: () => undefined,
});

export function OpenChannelProvider({ children }: { children: ReactNode }) {
  const [channelId, setChannelId] = useState<string | null>(null);
  const value = useMemo(() => ({ channelId, show: setChannelId }), [channelId]);
  return <OpenChannelContext value={value}>{children}</OpenChannelContext>;
}

export function useOpenChannel(): OpenChannel {
  return useContext(OpenChannelContext);
}

/** The query parameter that names the conversation on both chat pages. */
export const CHANNEL_PARAM = WEB_ADDRESS_PARAMS.chat.channel;

/** `/chat?channel=<id>`: a channel, or any conversation, in chat. */
export function chatAddress(channelId: string, path = "/chat"): string {
  return `${path}?${CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}
