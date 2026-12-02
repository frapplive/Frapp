"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/**
 * Which channel is open, for the shell and the chat page.
 *
 * The address will say this once Stage 2 builds chat (#6450): until then a
 * link that names a channel still opens today's chat
 * (`LEGACY_ADDRESS_PARAMS` in `preview.js`), so the new sidebar can't put
 * the channel in the address without leaving the new app. The shell keeps
 * it here instead, for as long as the window is open; with none chosen the
 * chat page opens the channel the app would land on.
 */
type OpenChannel = {
  channelId: string | null;
  open: (channelId: string) => void;
};

const OpenChannelContext = createContext<OpenChannel>({
  channelId: null,
  open: () => undefined,
});

export function OpenChannelProvider({ children }: { children: ReactNode }) {
  const [channelId, setChannelId] = useState<string | null>(null);
  const value = useMemo(() => ({ channelId, open: setChannelId }), [channelId]);
  return <OpenChannelContext value={value}>{children}</OpenChannelContext>;
}

export function useOpenChannel(): OpenChannel {
  return useContext(OpenChannelContext);
}
