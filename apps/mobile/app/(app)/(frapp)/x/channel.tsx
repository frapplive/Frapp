import { useCallback } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CHANNEL_VIEW_WORDS,
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One channel (#6851): `/x/channel?channel=<id>`, pushed over Chat, with
 * `&message=<id>` to go to one message as it opens (#6993). The message
 * comes off the route once the jump is over, so coming back doesn't jump
 * again.
 */
export default function NewFrappChannel() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_LINK_MESSAGE_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const messageId = firstParam(params[CHAT_LINK_MESSAGE_PARAM]) ?? null;
  const consumeMessage = useCallback(
    () => router.setParams({ [CHAT_LINK_MESSAGE_PARAM]: undefined }),
    [router],
  );
  if (!channelId) return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  return (
    <ChannelScreen
      channelId={channelId}
      messageId={messageId}
      onMessageSettled={consumeMessage}
    />
  );
}
