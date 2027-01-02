import { useEffect } from "react";
import { useRequestChatUploadUrls } from "@repo/hooks";
import { flushOutbox } from "@repo/chat-core/chat-client";
import { chatNetworkState } from "./chat-network-state";
import { bringBackPhotos, sendingPhotos } from "./sending-photos";
import { bootChatAdapters, useChatActionContext } from "./use-chat-runtime";
import { purgeOldVideoFiles } from "./video-files";

/**
 * Sends what waits in the member's outbox, whatever screen they are on: at
 * launch, and each time the phone is back online. A message whose photos were
 * still going up when Frapp closed takes them up again first (#9543).
 *
 * Mounted once, by the shell (`frapp/shell/frapp-shell.tsx`).
 */
export function useSendingRuntime(): void {
  const { ctx } = useChatActionContext();
  const { mutateAsync: requestUploadUrls } = useRequestChatUploadUrls();

  // A copy nothing came back for is not kept for ever.
  useEffect(() => purgeOldVideoFiles(), []);

  useEffect(() => {
    if (!ctx) return;
    void bootChatAdapters().then(() => flushOutbox(ctx));
    return chatNetworkState.subscribe((online) => {
      if (online) void flushOutbox(ctx);
    });
  }, [ctx]);

  // `FrappProvider` drops every photo waiting when the member or their chapter
  // changes, in an effect that runs after this one. What this brings back
  // lands after that, because it reads the phone first.
  useEffect(() => {
    if (!ctx) return;
    const left = new AbortController();
    void bootChatAdapters().then(() =>
      sendingPhotos.resume(
        ctx,
        (row) => bringBackPhotos(row, requestUploadUrls),
        left.signal,
      ),
    );
    return () => left.abort();
  }, [ctx, requestUploadUrls]);
}
