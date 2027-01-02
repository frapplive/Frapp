import { useEffect } from "react";
import { chatRealtime } from "@repo/chat-core/realtime-manager";

/**
 * Says the member can see `channelId`'s messages, its timeline or one of its
 * threads, while `onScreen` holds. That is what puts them in the channel's
 * presence, which holds back its pushes on every device
 * (`chatRealtime.showChannel`). Both apps' conversation and thread come
 * through here, by the flag that also decides what they read, so a push is
 * held back only for what is being read.
 */
export function useChannelOnScreen(channelId: string, onScreen: boolean): void {
  useEffect(
    () => (onScreen ? chatRealtime.showChannel(channelId) : undefined),
    [channelId, onScreen],
  );
}
